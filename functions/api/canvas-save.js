// Cloudflare Pages Function — POST /api/canvas-save
//
// Body: { theme, kind: 'evolve' | 'share', patch: 'gc1.…', session, parentId? }
//   evolve: auto-save after each Evolve. The visitor's held cells join the live
//           wall (wall:<theme> in mother_display) as a rolling aggregate.
//   share:  stores the same compact patch under a short id for a share link.
// Server-side: origin allow-list, size cap, strict payload decoding, per-tab /
// per-network / global rate limits, server-assigned generation, compact storage
// (≈ 5 bytes per held cell instead of a 1.6 MB canvas) and pruning of old
// auto-save rows once they have been composited into the wall.
import { createClient } from '@supabase/supabase-js';
import { validateTheme, validateShareId } from '../../lib/validate.js';
import { decodeContrib, decodeWall, encodeWall, emptyWall, decayWall, mergeContrib, legacyToWall, nowMinutes, MAX_CONTRIB, emptyWallBcell, mergeContribBcell, matureOnly } from '../../lib/wall.js';
import { corsHeaders, preflight, originAllowed, anonTags, checkRateLimit, SESSION_RE } from '../../lib/guard.js';
import { previewDetail } from '../../lib/guard.js';

export const MAX_SAVE_BYTES = Math.ceil(MAX_CONTRIB * 5 / 3) * 4 + 4096;
const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
function shortId(){ const b = crypto.getRandomValues(new Uint8Array(8)); return [...b].map(x => ID_CHARS[x % ID_CHARS.length]).join(''); }

export async function onRequestPost(context){
  const { request, env } = context;
  const headers = corsHeaders(request);
  const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...headers, ...extra } });
  if(!originAllowed(request.headers.get('Origin'))) return json({ error: 'Origin not allowed' }, 403);
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return json({ error: 'Server not configured' }, 503);
  if(Number(request.headers.get('Content-Length') || 0) > MAX_SAVE_BYTES) return json({ error: 'Payload too large' }, 413);

  let body;
  try{
    const text = await request.text();
    if(text.length > MAX_SAVE_BYTES) return json({ error: 'Payload too large' }, 413);
    body = JSON.parse(text);
  }catch(e){ return json({ error: 'Invalid JSON body' }, 400); }
  if(!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'body must be a JSON object' }, 400);

  const t = validateTheme(body.theme); if(!t.ok) return json({ error: t.error }, 400);
  const theme = t.value;
  const kind = body.kind === 'share' ? 's' : body.kind === 'evolve' ? 'e' : null;
  if(!kind) return json({ error: "kind must be 'evolve' or 'share'" }, 400);
  if(typeof body.session !== 'string' || !SESSION_RE.test(body.session)) return json({ error: 'invalid session' }, 400);
  const decoded = decodeContrib(body.patch);
  if(!decoded) return json({ error: 'invalid patch' }, 400);
  // B-cell rules (theme 'bcell', wall 'gw2.'): only matured, coloured cells are accepted.
  const bcell = theme === 'bcell' || theme.startsWith('v39-');
  const contrib = bcell ? matureOnly(decoded) : decoded;
  if(contrib.held < 1) return json({ error: 'nothing selected' }, 400);
  let parentId = null;
  if(body.parentId){ const p = validateShareId(body.parentId); if(!p.ok) return json({ error: 'invalid parentId' }, 400); parentId = p.value; }

  try{
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const tags = await anonTags(request, env, body.session);
    const limited = await checkRateLimit(supabase, kind, tags);
    if(limited) return json({ error: limited.error }, 429, { 'Retry-After': String(limited.retryAfter) });

    const wallKey = 'wall:' + theme;
    const nowMin = nowMinutes();
    let result = { generation: 0, contributors: 0, ff: null };

    if(kind === 'e'){
      // First save from this tab today counts as a new contributor.
      const { count: seenToday } = await supabase.from('canvas_states').select('id', { count: 'exact', head: true })
        .like('contributor_id', '_:%:' + tags.sesTag);
      // Compare-and-swap on generation so concurrent saves never overwrite each other.
      for(let attempt = 0; attempt < 4; attempt++){
        const { data: row, error: rErr } = await supabase.from('mother_display')
          .select('generation,cell_data,contributor_count').eq('theme', wallKey).maybeSingle();
        if(rErr) throw rErr;
        let wall = row && decodeWall(row.cell_data), base = { generation: 0, contributors: 0 };
        if(bcell && wall && wall.v !== 2) wall = null;
        if(!wall && bcell){ wall = emptyWallBcell(nowMin); }
        else if(!wall){
          // First save on this theme: the legacy live canvas (if any) seeds the wall, keeping its counts.
          const { data: legacy } = await supabase.from('mother_display').select('cell_data,generation,contributor_count').eq('theme', theme).maybeSingle();
          const ok = legacy && legacy.cell_data && !legacy.cell_data.startsWith('g');
          wall = ok ? legacyToWall(legacy.cell_data, nowMin) : emptyWall(nowMin);
          if(ok) base = { generation: legacy.generation || 0, contributors: legacy.contributor_count || 0 };
        }
        decayWall(wall, nowMin);
        const m = bcell ? mergeContribBcell(wall, contrib) : mergeContrib(wall, contrib);
        const gen = (row ? row.generation : base.generation) + 1;
        const contributors = (row ? row.contributor_count || 0 : base.contributors) + (seenToday ? 0 : 1);
        const payload = { generation: gen, cell_data: encodeWall(wall), contributor_count: contributors, updated_at: new Date().toISOString() };
        let ok;
        if(row){
          const { data: upd, error } = await supabase.from('mother_display').update(payload)
            .eq('theme', wallKey).eq('generation', row.generation).select('generation');
          if(error) throw error; ok = upd && upd.length === 1;
        }else{
          const { error } = await supabase.from('mother_display').insert({ theme: wallKey, ...payload });
          ok = !error; // unique(theme): a concurrent first insert makes us retry as an update
        }
        if(ok){ result = { generation: gen, contributors, ff: m.ff, wallCells: wall.cells.size }; break; }
      }
      if(!result.generation) return json({ error: 'Busy, try again' }, 503, { 'Retry-After': '2' });
    }else{
      const { data: wr } = await supabase.from('mother_display').select('generation').eq('theme', wallKey).maybeSingle();
      result.generation = wr ? wr.generation : 0;
    }

    let depth = 0;
    if(parentId){
      const { data: p } = await supabase.from('canvas_states').select('depth').eq('short_id', parentId).maybeSingle();
      if(p) depth = Math.min(100000, (p.depth || 0) + 1);
    }
    let id = null;
    for(let k = 0; k < 5 && !id; k++){
      const cand = shortId();
      const { error } = await supabase.from('canvas_states').insert({
        short_id: cand, theme, generation: result.generation, parent_id: parentId, depth,
        cell_data: '', stab_map: body.patch, contributor_id: kind + ':' + tags.ipTag + ':' + tags.sesTag,
        affinity_score: result.ff,
      });
      if(!error) id = cand; else if(!/duplicate|unique/i.test(error.message || '')) throw error;
    }
    if(!id) throw new Error('could not allocate id');

    // Storage cap: Evolve auto-saves live on in the wall, so their rows are pruned after 7 days.
    if(!bcell && Math.random() < 0.05){   // the bcell test theme never prunes anyone else's rows
      context.waitUntil?.(supabase.from('canvas_states').delete()
        .like('contributor_id', 'e:%').lt('created_at', new Date(Date.now() - 7 * 864e5).toISOString()).then(() => {}, () => {}));
    }

    const out = { ok: true, generation: result.generation, contributors: result.contributors || undefined, depth };
    if(kind === 's'){ out.shareId = id; out.shareUrl = 'https://germinal.studio/app.html?c=' + id; }
    return json(out);
  }catch(err){
    console.error('canvas-save failed', err && err.message);
    return json({ error: 'Save failed', detail: previewDetail(request, err) }, 500);
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
