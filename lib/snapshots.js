// lib/snapshots.js — Time Machine: timestamped snapshots of the live wall.
//
// Storage (no new table, no schema change): rows in mother_display whose theme is
//   snap:<theme>:<12-digit UTC minute>:<k>
//     k = w  live wall snapshot          k = m  the older master canvas (mother_display <theme>)
//     k = c  an older saved canvas from canvas_states (a visitor's canvas, not the wall)
//   snapmeta:<theme>   one marker row: when the archive was backfilled
// generation = wall generation, contributor_count = contributors, updated_at = the moment shown.
// Only the Pages Functions (service key) read or write these rows; the lock-down is unchanged.
//
// Cadence: at most one wall snapshot per SNAP_EVERY_MIN, and only if the wall changed
// since the last one. Trigger: lazily, after a response, when /live or the Time Machine
// asks for the wall (both poll), so no cron or paid service is needed.
// Retention: full 15-min detail for 7 days, hourly to 90 days, daily after that.
import { decodeWall, encodeWall, decayWall, legacyToWall, nowMinutes, decodeContrib, mergeContrib, emptyWall } from './wall.js';

export const SNAP_EVERY_MIN = 15;
export const FULL_DAYS = 7, HOURLY_DAYS = 90;
export const MAX_LIST = 5000;

const pad = n => String(n).padStart(12, '0');
export const minuteOf = iso => Math.floor(new Date(iso).getTime() / 60000);
export const isoOfMinute = m => new Date(m * 60000).toISOString();
export function snapKey(theme, minute, kind){ return 'snap:' + theme + ':' + pad(minute) + ':' + kind; }
const KEY_RE = /^(\d{12}):([wmc])$/;
export function parseSnapId(theme, id){
  const m = typeof id === 'string' && KEY_RE.exec(id);
  return m ? { minute: Number(m[1]), kind: m[2], key: 'snap:' + theme + ':' + id } : null;
}
export const prefix = theme => 'snap:' + theme + ':%';
export const idOf = (theme, key) => key.slice(('snap:' + theme + ':').length);

// Compare two walls ignoring the minute stamp in the header.
function sameCells(a, b){
  if(!a || !b || a.cells.size !== b.cells.size) return false;
  for(const [i, c] of a.cells){ const d = b.cells.get(i); if(!d || d.q !== c.q || d.h !== c.h) return false; }
  return true;
}

// The wall as the live display shows it now: the rolling aggregate, else the older master canvas.
export async function currentWall(supabase, theme){
  const { data: rows, error } = await supabase.from('mother_display')
    .select('theme,generation,cell_data,contributor_count,updated_at').in('theme', ['wall:' + theme, theme]);
  if(error) throw error;
  const wr = (rows || []).find(r => r.theme === 'wall:' + theme);
  const w = wr && decodeWall(wr.cell_data);
  if(w){ decayWall(w, nowMinutes()); return { wall: w, generation: wr.generation, contributors: wr.contributor_count, source: 'wall' }; }
  const lg = (rows || []).find(r => r.theme === theme);
  if(lg && lg.cell_data && !lg.cell_data.startsWith('g'))
    return { wall: legacyToWall(lg.cell_data, nowMinutes()), generation: lg.generation, contributors: lg.contributor_count, source: 'legacy' };
  return null;
}

async function listRows(supabase, theme){
  const { data, error } = await supabase.from('mother_display')
    .select('theme,generation,contributor_count,updated_at').like('theme', prefix(theme)).limit(MAX_LIST * 2);
  if(error) throw error;
  return (data || []).map(r => ({ ...r, id: idOf(theme, r.theme) })).filter(r => KEY_RE.test(r.id))
    .sort((a, b) => a.id < b.id ? -1 : 1);
}

// Which wall snapshots ('w') to thin out. rows sorted ascending.
export function planRetention(rows, nowMin){
  const drop = [], keptHour = new Set(), keptDay = new Set();
  const ws = rows.filter(r => r.id.endsWith(':w'));
  // newest first, so the newest snapshot of each hour/day survives
  for(let k = ws.length - 1; k >= 0; k--){
    const m = Number(ws[k].id.slice(0, 12)), ageDays = (nowMin - m) / 1440;
    if(ageDays <= FULL_DAYS) continue;
    const bucket = ageDays <= HOURLY_DAYS ? keptHour : keptDay;
    const b = ageDays <= HOURLY_DAYS ? Math.floor(m / 60) : Math.floor(m / 1440);
    if(bucket.has(b)) drop.push(ws[k].theme); else bucket.add(b);
  }
  return drop;
}

// Take a wall snapshot if due. Safe to call often; never throws to the caller.
export async function maybeSnapshot(supabase, theme){
  try{
    const nowMin = nowMinutes();
    const rows = await listRows(supabase, theme);
    const last = [...rows].reverse().find(r => r.id.endsWith(':w'));
    if(last && nowMin - Number(last.id.slice(0, 12)) < SNAP_EVERY_MIN) return 'recent';
    const cur = await currentWall(supabase, theme);
    if(!cur) return 'empty';
    if(last){
      const { data: lr } = await supabase.from('mother_display').select('cell_data').eq('theme', last.theme).maybeSingle();
      const lw = lr && decodeWall(lr.cell_data);
      if(lw){ decayWall(lw, nowMin); if(sameCells(lw, cur.wall)) return 'unchanged'; }
    }
    const { error } = await supabase.from('mother_display').insert({
      theme: snapKey(theme, nowMin, 'w'), generation: cur.generation || 0, contributor_count: cur.contributors || 0,
      cell_data: encodeWall(cur.wall), updated_at: new Date().toISOString() });
    if(error && !/duplicate|unique/i.test(error.message || '')) throw error;
    // Thin older snapshots now and then.
    if(Math.random() < 0.1 || rows.length > 1500){
      const drop = planRetention(rows, nowMin);
      for(let k = 0; k < drop.length; k += 100)
        await supabase.from('mother_display').delete().in('theme', drop.slice(k, k + 100)).like('theme', prefix(theme));
    }
    return 'saved';
  }catch(e){ console.error('snapshot failed', e && e.message); return 'error'; }
}

// One-time backfill from what is already stored: the older master canvas and the
// older full-canvas saves in canvas_states. Runs once per theme (marker row).
export async function maybeBackfill(supabase, theme){
  try{
    const marker = 'snapmeta:' + theme;
    const { data: mk } = await supabase.from('mother_display').select('theme,generation').eq('theme', marker).maybeSingle();
    if(mk && mk.generation !== 0) return 'done';
    if(mk) await supabase.from('mother_display').delete().eq('theme', marker);
    const out = [];
    const { data: lg } = await supabase.from('mother_display').select('cell_data,generation,contributor_count,updated_at').eq('theme', theme).maybeSingle();
    if(lg && lg.cell_data && !lg.cell_data.startsWith('g')){
      const m = minuteOf(lg.updated_at);
      out.push({ theme: snapKey(theme, m, 'm'), generation: lg.generation || 0, contributor_count: lg.contributor_count || 0,
        cell_data: encodeWall(legacyToWall(lg.cell_data, m)), updated_at: lg.updated_at });
    }
    const { data: olds, error } = await supabase.from('canvas_states').select('short_id,generation,created_at,cell_data')
      .eq('theme', theme).order('created_at', { ascending: true }).limit(500);
    if(error) throw error;
    const used = new Set(out.map(o => o.theme));
    for(const c of olds || []){
      if(!c.cell_data || c.cell_data.startsWith('g')) continue;
      let m = minuteOf(c.created_at), key = snapKey(theme, m, 'c');
      while(used.has(key)){ m++; key = snapKey(theme, m, 'c'); }
      used.add(key);
      out.push({ theme: key, generation: c.generation || 0, contributor_count: 0,
        cell_data: encodeWall(legacyToWall(c.cell_data, m)), updated_at: c.created_at });
    }
    // Replay: after the new system started, every Evolve auto-save is kept for 7 days as a
    // compact patch. Replaying them in order rebuilds the wall as it stood after each save,
    // and a snapshot is kept at most every SNAP_EVERY_MIN along that replay.
    const { data: ev, error: eErr } = await supabase.from('canvas_states').select('generation,created_at,stab_map,contributor_id')
      .eq('theme', theme).like('contributor_id', 'e:%').order('created_at', { ascending: true }).limit(5000);
    if(eErr) throw eErr;
    const patches = (ev || []).filter(c => typeof c.stab_map === 'string' && c.stab_map.startsWith('gc1.'));
    if(patches.length){
      const w = emptyWall(minuteOf(patches[0].created_at));
      let lastSnap = -Infinity, pending = null;
      const flush = () => { if(pending){ out.push(pending); lastSnap = pending.m; pending = null; } };
      for(const c of patches){
        const m = minuteOf(c.created_at), contrib = decodeContrib(c.stab_map);
        if(!contrib) continue;
        if(m - lastSnap >= SNAP_EVERY_MIN) flush();
        decayWall(w, m);
        mergeContrib(w, contrib);
        const copy = { t: w.t, cells: new Map([...w.cells].map(([i, v]) => [i, { q: v.q, h: v.h }])) };
        pending = { m, theme: snapKey(theme, m, 'w'), generation: c.generation || 0, contributor_count: 0,
          cell_data: encodeWall(copy), updated_at: c.created_at };
      }
      flush();
      const used = new Set(out.filter(o => o.m === undefined).map(o => o.theme));
      for(const o of out){ if(o.m !== undefined){ let mm = o.m; while(used.has(o.theme)){ mm++; o.theme = snapKey(theme, mm, 'w'); } used.add(o.theme); delete o.m; } }
    }
    for(const row of out){
      const { error: e } = await supabase.from('mother_display').insert(row);
      if(e && !/duplicate|unique/i.test(e.message || '')) throw e;
    }
    await supabase.from('mother_display').insert({ theme: marker, generation: Math.max(1, out.length), cell_data: '{}', contributor_count: 0, updated_at: new Date().toISOString() });
    return 'backfilled ' + out.length;
  }catch(e){ console.error('backfill failed', e && e.message); return 'error: ' + String(e && (e.message || e.code) || e).slice(0, 200); }
}

export async function listSnapshots(supabase, theme){
  const rows = await listRows(supabase, theme);
  return rows.map(r => ({ id: r.id, at: r.updated_at, kind: r.id.slice(-1), generation: r.generation, contributors: r.contributor_count }));
}
