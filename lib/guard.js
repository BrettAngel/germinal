// lib/guard.js — CORS allow-list, anonymous daily tags and rate limits for
// the Pages Functions. No IP address or session id is ever stored: both are
// hashed with a salt that rotates every UTC day (derived from the server-only
// service key), so tags cannot be linked across days or reversed.

const ALLOWED = [/^https:\/\/(www\.)?germinal\.studio$/, /^https:\/\/([a-z0-9-]+\.)?germinal\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
export function originAllowed(origin){ return !origin || ALLOWED.some(re => re.test(origin)); }
export function corsHeaders(request, extra = {}){
  const origin = request.headers.get('Origin');
  const h = { 'Content-Type': 'application/json', 'Vary': 'Origin', ...extra };
  if(origin && originAllowed(origin)){
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS';
  }
  return h;
}
export function preflight(request){
  const ok = originAllowed(request.headers.get('Origin'));
  return new Response(null, { status: ok ? 204 : 403, headers: corsHeaders(request) });
}

async function hmacHex(secret, msg, len){
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
  return [...sig.slice(0, Math.ceil(len / 2))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}
export const SESSION_RE = /^[a-z0-9]{8,32}$/;
// kind: 'e' (Evolve auto-save) or 's' (Share). Tag: kind:ipTag:sessionTag
export async function anonTags(request, env, session){
  const day = new Date().toISOString().slice(0, 10);
  const secret = (env.SUPABASE_SERVICE_KEY || 'dev') + '|germinal-tags|' + day;
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
  const ipTag = await hmacHex(secret, 'ip:' + ip, 12);
  const sesTag = await hmacHex(secret, 'ses:' + (SESSION_RE.test(session || '') ? session : 'none:' + ip), 8);
  return { ipTag, sesTag };
}

// Limits (per rolling window). A class behind one school IP is ~30 people, so the
// per-IP ceiling is generous; the per-session limit is what stops a single tab.
export const LIMITS = {
  sessionPer10Min: 24,   // Evolve auto-saves are throttled to 1 / 15 s client-side
  sharesPerHour: 12,
  ipPer10Min: 400,
  globalPerDay: 6000,
};
async function countRows(supabase, build){
  const q = build(supabase.from('canvas_states').select('id', { count: 'exact', head: true }));
  const { count, error } = await q;
  if(error) throw error;
  return count || 0;
}
// Returns null when allowed, else { error, retryAfter }.
export async function checkRateLimit(supabase, kind, tags){
  const now = Date.now(), iso = ms => new Date(now - ms).toISOString();
  const [ses, shares, ip, global] = await Promise.all([
    countRows(supabase, q => q.like('contributor_id', '_:' + tags.ipTag + ':' + tags.sesTag).gte('created_at', iso(10 * 60e3))),
    kind === 's' ? countRows(supabase, q => q.eq('contributor_id', 's:' + tags.ipTag + ':' + tags.sesTag).gte('created_at', iso(60 * 60e3))) : 0,
    countRows(supabase, q => q.like('contributor_id', '_:' + tags.ipTag + ':%').gte('created_at', iso(10 * 60e3))),
    countRows(supabase, q => q.gte('created_at', iso(24 * 60 * 60e3))),
  ]);
  if(ses >= LIMITS.sessionPer10Min) return { error: 'Too many saves from this tab. Try again in a few minutes.', retryAfter: 300 };
  if(shares >= LIMITS.sharesPerHour) return { error: 'Share limit reached. Try again later.', retryAfter: 1800 };
  if(ip >= LIMITS.ipPer10Min) return { error: 'Too many saves from this network. Try again in a few minutes.', retryAfter: 300 };
  if(global >= LIMITS.globalPerDay) return { error: 'The wall is full for today. Try again tomorrow.', retryAfter: 3600 };
  return null;
}

// Error details are returned only on *.pages.dev previews (never on germinal.studio).
export function previewDetail(request, err){
  try{ return new URL(request.url).hostname.endsWith('.pages.dev') ? String(err && (err.message || err.code || err)).slice(0, 300) : undefined; }catch(e){ return undefined; }
}
