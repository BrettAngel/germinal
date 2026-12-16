// Cloudflare Pages Function — GET /api/display-live?theme=love
//
// Returns the live wall for a theme. Source order:
//   1. wall:<theme> in mother_display — the rolling aggregate (format 'gw1'),
//      faded to the current minute before it is returned
//   2. the legacy full-canvas mother_display row (format 'legacy')
//   3. 200 { empty:true } so the live display can show plain randomness
import { createClient } from '@supabase/supabase-js';
import { validateTheme } from '../../lib/validate.js';
import { decodeWall, encodeWall, decayWall, nowMinutes } from '../../lib/wall.js';
import { corsHeaders, preflight } from '../../lib/guard.js';
import { previewDetail } from '../../lib/guard.js';
import { maybeSnapshot, maybeBackfill } from '../../lib/snapshots.js';

export async function onRequestGet(context){
  const { request, env } = context;
  const headers = corsHeaders(request, { 'Cache-Control': 'public, max-age=20' });
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  const t = validateTheme(new URL(request.url).searchParams.get('theme'));
  if(!t.ok) return json({ empty: true, error: t.error }, 400);
  const theme = t.value;
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return json({ theme, empty: true, error: 'Server not configured' }, 503);
  try{
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    // Time Machine: the background display polls this, so it is the snapshot clock.
    context.waitUntil?.((async () => { await maybeBackfill(supabase, theme); await maybeSnapshot(supabase, theme); })());
    const { data: rows, error } = await supabase.from('mother_display')
      .select('theme,generation,cell_data,contributor_count,updated_at').in('theme', ['wall:' + theme, theme]);
    if(error) throw error;
    const wallRow = (rows || []).find(r => r.theme === 'wall:' + theme);
    const wall = wallRow && decodeWall(wallRow.cell_data);
    if(wall){
      decayWall(wall, nowMinutes());
      return json({ theme, format: 'gw1', wall: encodeWall(wall), cells: wall.cells.size,
        generation: wallRow.generation, contributorCount: wallRow.contributor_count, lastUpdated: wallRow.updated_at, source: 'wall' });
    }
    const legacy = (rows || []).find(r => r.theme === theme);
    if(legacy && legacy.cell_data){
      return json({ theme, format: 'legacy', cellData: legacy.cell_data, generation: legacy.generation,
        contributorCount: legacy.contributor_count, lastUpdated: legacy.updated_at, source: 'mother_display' });
    }
    return json({ theme, empty: true, generation: 0, cellData: null, contributorCount: 0 });
  }catch(err){
    console.error('display-live failed', err && err.message);
    return json({ theme, empty: true, error: 'Live wall unavailable', detail: previewDetail(request, err) }, 500);
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
