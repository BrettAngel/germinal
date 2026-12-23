// Cloudflare Pages Function — GET /api/history/<id>?theme=love
// id = <12-digit UTC minute>:<w|m|c>. Read-only. Snapshots never change, so they
// can be cached for a long time. id 'now' returns the live wall as it is right now.
import { createClient } from '@supabase/supabase-js';
import { validateTheme } from '../../../lib/validate.js';
import { corsHeaders, preflight, previewDetail } from '../../../lib/guard.js';
import { decodeWall, encodeWall } from '../../../lib/wall.js';
import { parseSnapId, currentWall } from '../../../lib/snapshots.js';

export async function onRequestGet(context){
  const { request, env, params } = context;
  let id = String(params.id || ''); try{ id = decodeURIComponent(id); }catch(e){}
  const isNow = id === 'now';
  const headers = corsHeaders(request, { 'Cache-Control': isNow ? 'public, max-age=30' : 'public, max-age=86400, immutable' });
  const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...headers, ...extra } });
  const t = validateTheme(new URL(request.url).searchParams.get('theme'));
  if(!t.ok) return json({ error: t.error }, 400, { 'Cache-Control': 'no-store' });
  const theme = t.value;
  const p = isNow ? null : parseSnapId(theme, id);
  if(!isNow && !p) return json({ error: 'Invalid snapshot id' }, 400, { 'Cache-Control': 'no-store' });
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return json({ error: 'Server not configured' }, 503);
  try{
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    if(isNow){
      const cur = await currentWall(supabase, theme);
      if(!cur) return json({ error: 'No live wall yet' }, 404);
      return json({ id: 'now', kind: 'n', at: new Date().toISOString(), generation: cur.generation, contributors: cur.contributors,
        cells: cur.wall.cells.size, wall: encodeWall(cur.wall) });
    }
    const { data: row, error } = await supabase.from('mother_display')
      .select('generation,cell_data,contributor_count,updated_at').eq('theme', p.key).maybeSingle();
    if(error) throw error;
    const w = row && decodeWall(row.cell_data);
    if(!w) return json({ error: 'Snapshot not found' }, 404, { 'Cache-Control': 'no-store' });
    // Stored as it was at that moment (already faded to then): returned unchanged.
    return json({ id, kind: p.kind, at: row.updated_at, generation: row.generation, contributors: row.contributor_count,
      cells: w.cells.size, wall: row.cell_data });
  }catch(err){
    console.error('history item failed', err && err.message);
    return json({ error: 'Snapshot unavailable', detail: previewDetail(request, err) }, 500, { 'Cache-Control': 'no-store' });
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
