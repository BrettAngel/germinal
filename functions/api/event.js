// Cloudflare Pages Function — POST /api/event  { e: 'visit'|'lasso'|'evolve'|'save'|'share'|'guide_done'|'guide_skip' }
// Light, first-party funnel counts. No cookies, no IP, no user agent, no ids:
// each event only increments a per-day counter (mother_display row
// 'funnel:YYYY-MM-DD', JSON in cell_data; never served by display-live).
import { createClient } from '@supabase/supabase-js';
import { corsHeaders, preflight, originAllowed } from '../../lib/guard.js';

export const EVENTS = ['visit', 'lasso', 'evolve', 'save', 'share', 'guide_done', 'guide_skip', 'idea'];
const DAILY_CAP = 200000;

export async function onRequestPost(context){
  const { request, env } = context;
  const headers = corsHeaders(request);
  const done = (status = 204) => new Response(null, { status, headers });
  if(!originAllowed(request.headers.get('Origin'))) return done(403);
  if(Number(request.headers.get('Content-Length') || 0) > 256) return done(413);
  let e;
  try{ e = JSON.parse(await request.text()).e; }catch(x){ return done(400); }
  if(!EVENTS.includes(e)) return done(400);
  if(!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return done(204);
  const work = (async () => {
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const key = 'funnel:' + new Date().toISOString().slice(0, 10);
    for(let attempt = 0; attempt < 4; attempt++){
      const { data: row } = await supabase.from('mother_display').select('generation,cell_data').eq('theme', key).maybeSingle();
      let counts = {}; try{ counts = row ? JSON.parse(row.cell_data) : {}; }catch(x){}
      if(row && row.generation >= DAILY_CAP) return;
      counts[e] = (counts[e] || 0) + 1;
      if(row){
        const { data: upd } = await supabase.from('mother_display').update({ cell_data: JSON.stringify(counts), generation: row.generation + 1, updated_at: new Date().toISOString() })
          .eq('theme', key).eq('generation', row.generation).select('generation');
        if(upd && upd.length === 1) return;
      }else{
        const { error } = await supabase.from('mother_display').insert({ theme: key, generation: 1, cell_data: JSON.stringify(counts), contributor_count: 0 });
        if(!error) return;
      }
    }
  })().catch(() => {});
  if(context.waitUntil) context.waitUntil(work); else await work;
  return done(204);
}
export const onRequestOptions = ({ request }) => preflight(request);
