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
    const later = (async () => { await maybeBackfill(supabase, theme); await maybeSnapshot(supabase, theme); })();
    if(context.waitUntil) context.waitUntil(later); else await later;
    return json({ theme, everyMinutes: SNAP_EVERY_MIN, count: snapshots.length, snapshots });
  }catch(err){
    console.error('history failed', err && err.message);
    return json({ error: 'History unavailable', detail: previewDetail(request, err) }, 500);
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
