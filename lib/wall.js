// lib/wall.js — the live wall's data model. One source of truth, shared by the
// Pages Functions (server), live.html and app.html (loaded with import()).
//
// Two compact formats replace the old full-canvas payload (1.6 MB per save):
//   Contribution  'gc1.' + base64, 5 bytes per cell: level(2 bits) + index(20 bits) + RGB555
//   Wall          'gw1.' + base64, 8-byte header (version, minute stamp) + 6 bytes per cell:
//                 index(24 bits) + RGB555 + hold(0..255)
// Only cells a visitor actually held (levels 1-3) and the engine's own halo around
// them (level 0) are sent; everything else on a canvas is random by definition.
//
// Wall rules (Brett's live-wall vision, Oct 2026): the wall is built ONLY from
// people's static canvases. No engine runs on it. Each held cell carries a hold
// that fades with real time and with each newer contribution; when it reaches 0 the cell goes back to randomness.
// Confident, focused selections start with a stronger hold; broad, generic ones
// start weak and re-randomise quickly; re-selecting a patch refreshes its hold.

export const WC = 900, WR = 660, WT = WC * WR;
export const TOLERANCE_CELLS = Math.round(0.08 * WT); // same 8% as app.html TOLERANCE_MAX
export const MAX_CONTRIB = 140000;   // cells per contribution
export const MAX_WALL = 420000;      // cells kept on the wall (weakest dropped first); was 160,000 (27% of the canvas),
                                     // raised so a fuller wall is possible (≈ 70%)
export const DECAY_PER_HOUR = 0.5;   // hold units lost per hour of real time (was 1)
export const DECAY_PER_SAVE = 0;     // per new contribution. Was 2: every save aged the whole wall, so a busy wall
                                     // erased itself and plateaued near 3% coverage. Now the wall fades with time only,
                                     // so patches live days to weeks and the wall fills in (wall-rules, Dec 2026).
export const LEVEL_BASE = [24, 70, 140, 210]; // halo, held, refined, deeply refined
export const REFRESH_BONUS = 16;

// ── RGB555 with round-to-nearest + bit replication (Oct 19 "option A" rounding) ──
export function q5(v){ return Math.min(31, Math.round(v * 31 / 255)); }
export function x5(q){ return (q << 3) | (q >> 2); }
export function rgbToQ(r, g, b){ return (q5(r) << 10) | (q5(g) << 5) | q5(b); }
export function qToRgb(q){ return [x5((q >> 10) & 31), x5((q >> 5) & 31), x5(q & 31)]; }

export function toB64(bytes){
  let s = '';
  for(let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(str){
  const bin = atob(str), b = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}
const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

// ── Contribution ──
export function encodeContrib(cells){
  const b = new Uint8Array(cells.length * 5);
  let o = 0;
  for(const c of cells){
    b[o] = ((c.l & 3) << 4) | ((c.i >>> 16) & 15); b[o + 1] = (c.i >>> 8) & 255; b[o + 2] = c.i & 255;
    b[o + 3] = (c.q >>> 8) & 127; b[o + 4] = c.q & 255; o += 5;
  }
  return 'gc1.' + toB64(b);
}
// Never trusts input: wrong prefix, size, index, level or duplicates → null.
export function decodeContrib(str){
  if(typeof str !== 'string' || !str.startsWith('gc1.')) return null;
  const body = str.slice(4);
  if(body.length > Math.ceil(MAX_CONTRIB * 5 / 3) * 4 + 4 || !B64_RE.test(body)) return null;
  let b; try{ b = fromB64(body); }catch(e){ return null; }
  if(b.length === 0 || b.length % 5 !== 0) return null;
  const n = b.length / 5; if(n > MAX_CONTRIB) return null;
  const cells = [], seen = new Set();
  for(let k = 0, o = 0; k < n; k++, o += 5){
    if(b[o] & 0xC0) return null;
    const l = (b[o] >> 4) & 3, i = ((b[o] & 15) << 16) | (b[o + 1] << 8) | b[o + 2];
    if(i >= WT || seen.has(i) || (b[o + 3] & 0x80)) return null;
    seen.add(i); cells.push({ i, l, q: (b[o + 3] << 8) | b[o + 4] });
  }
  return { cells, held: cells.reduce((n, c) => n + (c.l > 0 ? 1 : 0), 0) };
}

// ── Wall ──
export function emptyWall(nowMin){ return { t: nowMin, cells: new Map() }; }
export function encodeWall(w){
  const b = new Uint8Array(8 + w.cells.size * 6), dv = new DataView(b.buffer);
  b[0] = 1; dv.setUint32(4, w.t >>> 0);
  let o = 8;
  for(const [i, c] of w.cells){
    b[o] = i >>> 16; b[o + 1] = (i >>> 8) & 255; b[o + 2] = i & 255;
    b[o + 3] = (c.q >>> 8) & 127; b[o + 4] = c.q & 255; b[o + 5] = c.h; o += 6;
  }
  return 'gw1.' + toB64(b);
}
export function decodeWall(str){
  if(typeof str !== 'string' || !str.startsWith('gw1.')) return null;
  let b; try{ b = fromB64(str.slice(4)); }catch(e){ return null; }
  if(b.length < 8 || b[0] !== 1 || (b.length - 8) % 6 !== 0) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), cells = new Map();
  for(let o = 8; o < b.length; o += 6){
    const i = (b[o] << 16) | (b[o + 1] << 8) | b[o + 2], h = b[o + 5];
    if(i < WT && h > 0) cells.set(i, { q: ((b[o + 3] & 127) << 8) | b[o + 4], h });
  }
  return { t: dv.getUint32(4), cells };
}
// Real-time fade: DECAY_PER_HOUR units per hour. Cells at 0 go back to randomness.
export function decayWall(w, nowMin){
  const per = 60 / DECAY_PER_HOUR;
  const units = Math.floor((nowMin - w.t) / per);
  if(units <= 0) return 0;
  let removed = 0;
  for(const [i, c] of w.cells){
    c.h -= Math.min(c.h, units);
    if(c.h <= 0){ w.cells.delete(i); removed++; }
  }
  w.t += units * per;
  return removed;
}
// Focus: a tight selection (few held cells) keeps nearly the full hold; a broad
// one (≥ 8% of the canvas, the app's "autoreactive" line) keeps only 15%.
export function focusFactor(held){
  const f = Math.max(0, 1 - held / TOLERANCE_CELLS);
  return 0.15 + 0.85 * Math.pow(f, 1.5);
}
export function mergeContrib(w, contrib){
  for(const [i, c] of w.cells){ c.h -= Math.min(c.h, DECAY_PER_SAVE); if(c.h <= 0) w.cells.delete(i); }
  const ff = focusFactor(contrib.held);
  let added = 0, refreshed = 0;
  for(const c of contrib.cells){
    const hold = Math.max(4, Math.round(LEVEL_BASE[c.l] * ff));
    const e = w.cells.get(c.i);
    if(!e){ w.cells.set(c.i, { q: c.q, h: Math.min(255, hold) }); added++; continue; }
    if(c.l === 0 && e.h >= hold) continue;           // a halo never overrides a hold
    const h = Math.min(255, Math.max(e.h, hold) + (c.l > 0 ? REFRESH_BONUS : 0));
    if(hold >= e.h) e.q = c.q;                        // the stronger choice sets the colour
    e.h = h; refreshed++;
  }
  if(w.cells.size > MAX_WALL){
    const sorted = [...w.cells.entries()].sort((a, b) => a[1].h - b[1].h);
    for(let k = 0; k < sorted.length - MAX_WALL; k++) w.cells.delete(sorted[k][0]);
  }
  return { ff, added, refreshed };
}
// Old full-canvas rows (RGB555 + held bit, little-endian Uint16): their held cells seed the wall.
export function legacyToWall(b64, nowMin, hold = 90){
  const w = emptyWall(nowMin);
  let b; try{ b = fromB64(b64); }catch(e){ return w; }
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = Math.min(WT, b.length >> 1);
  for(let i = 0; i < n; i++){ const v = dv.getUint16(i * 2, true); if(v & 0x8000) w.cells.set(i, { q: v & 0x7FFF, h: hold }); }
  return w;
}
// Wall hold → engine stabilisation level for visitors who start from the wall.
export function holdToLevel(h){ return h >= 150 ? 3 : h >= 80 ? 2 : h >= 30 ? 1 : 0; }
export function nowMinutes(){ return Math.floor(Date.now() / 60000); }
