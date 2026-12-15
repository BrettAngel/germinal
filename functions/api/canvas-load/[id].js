// Cloudflare Pages Function — GET /api/canvas-load/:id
// New rows carry a compact patch ('gc1.…' in stab_map); old rows a full canvas.
import { createClient } from '@supabase/supabase-js';
import { validateShareId } from '../../../lib/validate.js';
import { corsHeaders, preflight } from '../../../lib/guard.js';

export async function onRequestGet(context){
  const { params, env, request } = context;
  const headers = corsHeaders(request);
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers });
  if(!params.id || !validateShareId(params.id).ok) return json({ error: 'Invalid share id' }, 400);
  try{
    const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const { data, error } = await supabase.from('canvas_states')
      .select('short_id,theme,generation,depth,cell_data,stab_map,parent_id,created_at,view_count').eq('short_id', params.id).maybeSingle();
    if(error || !data) return json({ error: 'Canvas not found' }, 404);
    context.waitUntil?.(supabase.from('canvas_states').update({ view_count: (data.view_count || 0) + 1 }).eq('short_id', params.id).then(() => {}, () => {}));
    const isPatch = typeof data.stab_map === 'string' && data.stab_map.startsWith('gc1.');
    return json({
      shareId: params.id, theme: data.theme, generation: data.generation, depth: data.depth,
      format: isPatch ? 'gc1' : 'legacy',
      patch: isPatch ? data.stab_map : undefined,
      cellData: isPatch ? undefined : data.cell_data,
      parentId: data.parent_id, createdAt: data.created_at,
    });
  }catch(err){
    return json({ error: 'Load failed' }, 500);
  }
}
export const onRequestOptions = ({ request }) => preflight(request);
