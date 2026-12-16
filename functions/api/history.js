// Cloudflare Pages Function — GET /api/history?theme=love
// Read-only list of Time Machine snapshots (newest last). Also the lazy trigger:
// after answering, it takes a wall snapshot if one is due (≥ 15 min, changed) and
// backfills the archive once. Nothing here writes on behalf of the caller.
import { createClient } from '@supabase/supabase-js';
import { validateTheme } from '../../lib/validate.js';
import { corsHeaders, preflight, previewDetail } from '../../lib/guard.js';
import { listSnapshots, maybeSnapshot, maybeBackfill, SNAP_EVERY_MIN } from '../../lib/snapshots.js';

export async function onRequestGet(context){
  const { request, env } = context;
  const headers = corsHeaders(request, { 'Cache-Control': 'public, max-age=60' });
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  const t = validateTheme(new URL(request.url).searchParams.get('theme'));
  if(!t.ok) return json({ error: t.error }, 400);
  const theme = t.value;
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return json({ error: 'Server not configured' }, 503);
  try{
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const snapshots = await listSnapshots(supabase, theme);
    // Preview deployments only: say whether the one-time backfill has run, and why not.
    let debug;
    if(previewDetail(request, '') !== undefined && new URL(request.url).searchParams.get('debug') === '1'){
      const bf = await maybeBackfill(supabase, theme);
      const { data: mk } = await supabase.from('mother_display').select('theme,generation').eq('theme', 'snapmeta:' + theme).maybeSingle();
      const { count: legacySaves } = await supabase.from('canvas_states').select('id', { count: 'exact', head: true }).neq('cell_data', '');
      const { data: lg } = await supabase.from('mother_display').select('theme,updated_at').eq('theme', theme).maybeSingle();
      const { data: cs } = await supabase.from('canvas_states').select('short_id,generation,created_at,contributor_id,stab_map,parent_id').order('created_at', { ascending: true }).limit(1000);
      const kinds = {}; for(const c of cs || []){ const k = String(c.contributor_id || '').slice(0, 2) + '|' + String(c.stab_map || '').slice(0, 4); kinds[k] = (kinds[k] || 0) + 1; }
      const { data: md } = await supabase.from('mother_display').select('theme,generation,updated_at');
      debug = { backfill: bf, marker: mk || null, legacySaves, legacyMaster: lg ? lg.updated_at : null, saves: (cs || []).length, kinds,
        first: cs && cs[0] && cs[0].created_at, last: cs && cs.length && cs[cs.length - 1].created_at, mother: (md || []).map(m => m.theme + ' g' + m.generation + ' ' + m.updated_at) };
    }
    const later = (async () => { await maybeBackfill(supabase, theme); await maybeSnapshot(supabase, theme); })();
    if(context.waitUntil) context.waitUntil(later); else await later;
    return json({ theme, everyMinutes: SNAP_EVERY_MIN, count: snapshots.length, snapshots, debug });
  }catch(err){
    console.error('history failed', err && err.message);
    return json({ error: 'History unavailable', detail: previewDetail(request, err) }, 500);
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
