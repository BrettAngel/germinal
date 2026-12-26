// lib/v39-engine.js — Germinal v39 Living B-Cell Canvas Engine
// Pure ES module (browser + Node). Zero LLM calls, zero post-processing,
// exact unmodified era palettes, single unified B-cell clock, nearest-neighbour pixels.

export const V39_THEMES = {
  coastal: {
    id: 'coastal',
    label: 'Coastal',
    wallKey: 'v39-coastal',
    multi: false,
    eras: [
      { name: 'Dawn Rose, Peach & Pale Sky', swatches: [[236, 178, 190], [244, 196, 158], [172, 214, 240], [242, 218, 214]] },
      { name: 'Sunlit Reef', swatches: [[32, 196, 192], [242, 102, 84], [244, 214, 62], [84, 222, 198]] },
      { name: 'Monsoon Slate & Twilight Indigo', swatches: [[102, 118, 136], [146, 152, 158], [68, 86, 154], [182, 188, 196]] },
      { name: 'Bioluminescent Twilight', swatches: [[54, 88, 152], [32, 136, 158], [46, 218, 232], [238, 168, 56]] },
      { name: 'Pale Sea Mist & Soft Sage', swatches: [[206, 224, 222], [238, 236, 230], [156, 188, 166], [224, 216, 198]] },
    ],
  },
  love: {
    id: 'love',
    label: 'Love',
    wallKey: 'v39-love',
    multi: false,
    eras: [
      { name: 'First Warmth', swatches: [[244, 174, 186], [248, 198, 156], [250, 226, 206], [238, 150, 164]] },
      { name: 'Heartfire', swatches: [[238, 104, 98], [218, 76, 108], [246, 192, 92], [244, 146, 124]] },
      { name: 'Deep Devotion', swatches: [[196, 102, 86], [164, 88, 126], [228, 158, 92], [222, 134, 138]] },
      { name: 'Evening Glow', swatches: [[182, 96, 156], [148, 108, 174], [242, 176, 86], [234, 144, 162]] },
      { name: 'Tenderness', swatches: [[244, 198, 208], [248, 236, 224], [238, 208, 172], [226, 172, 184]] },
    ],
  },
  seasons: {
    id: 'seasons',
    label: 'Four Seasons',
    wallKey: 'v39-seasons',
    multi: false,
    eras: [
      { name: 'Spring', swatches: [[132, 206, 128], [244, 182, 198], [164, 214, 242], [232, 234, 134]] },
      { name: 'Summer', swatches: [[56, 168, 96], [116, 198, 92], [244, 198, 52], [62, 196, 174]] },
      { name: 'Autumn', swatches: [[214, 78, 56], [234, 138, 46], [218, 176, 64], [166, 86, 62]] },
      { name: 'Winter', swatches: [[232, 238, 244], [148, 194, 226], [178, 188, 198], [76, 124, 118]] },
      { name: 'Thaw & New Buds', swatches: [[164, 208, 162], [240, 242, 232], [244, 224, 128], [192, 222, 204]] },
    ],
  },
  anything: {
    id: 'anything',
    label: 'Anything Goes',
    wallKey: 'v39-anything',
    multi: true,
    subThemes: ['coastal', 'love', 'seasons'],
    eras: [], // populated dynamically via v37PickThemeAt
  },
};

export const V39_THEME_ORDER = ['coastal', 'love', 'seasons', 'anything'];

export function isV39Theme(raw) {
  const k = String(raw || '').trim().toLowerCase();
  return k === 'coastal' || k === 'love' || k === 'seasons' || k === 'anything' ||
         k === 'v39-coastal' || k === 'v39-love' || k === 'v39-seasons' || k === 'v39-anything';
}

export function normalizeV39Theme(raw) {
  const k = String(raw || '').trim().toLowerCase().replace(/^v39-/, '');
  if (V39_THEMES[k]) return k;
  return 'coastal';
}

const V30_INKS = [
  [14, 16, 22],
  [18, 16, 16],
  [12, 18, 24],
  [20, 18, 15],
];

function makePrng(seed0) {
  let s = (seed0 >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (hp < 1) { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, mx > 0 ? d / mx : 0, mx];
}

export function hueDist(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

const packRgb = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);

function themeSatHues(themeId) {
  const t = V39_THEMES[themeId] || V39_THEMES.coastal;
  const eras = t.multi
    ? t.subThemes.flatMap(id => V39_THEMES[id].eras)
    : t.eras;
  const hs = [];
  for (const era of eras) {
    for (const sw of era.swatches) {
      const [h, s] = rgbToHsv(sw[0], sw[1], sw[2]);
      const ch = Math.max(sw[0], sw[1], sw[2]) - Math.min(sw[0], sw[1], sw[2]);
      if (s >= 0.45 && ch >= 85) hs.push(h);
    }
  }
  return hs;
}

const THEME_SAT_CACHE = {};
function getThemeSatHues(themeId) {
  if (!THEME_SAT_CACHE[themeId]) THEME_SAT_CACHE[themeId] = themeSatHues(themeId);
  return THEME_SAT_CACHE[themeId];
}

export function createV39Engine({
  theme = 'coastal',
  WC = 900,
  WR = 660,
  seed = null,
} = {}) {
  const themeId = normalizeV39Theme(theme);
  const themeDef = V39_THEMES[themeId];
  const WT = WC * WR;
  const scale = WC / 900;

  const baseSeed = seed != null ? seed : (
    themeId === 'coastal' ? 20261226 :
    themeId === 'love'    ? 20261227 :
    themeId === 'seasons' ? 20261228 : 20261229
  );
  const rnd = makePrng(baseSeed);
  const rogueRng = makePrng(Math.imul(baseSeed, 9973) + 37);
  const themeRng = makePrng(Math.imul(baseSeed, 7919) + 37);

  // Core B-cell typed arrays
  const bCol = new Uint32Array(WT);       // 0xRRGGBB
  const bState = new Uint8Array(WT);      // 0=random, 1=held/growing, 2=mature, 3=memory-locked
  const bHold = new Uint8Array(WT);
  const bWallH = new Uint8Array(WT);
  const bMem = new Float32Array(WT);
  const bBorn = new Int32Array(WT);       // v19 CLOCK=1: birth evolve of mature cell
  const bTend = new Int32Array(WT);       // last tended evolve
  const bInkLin = new Uint8Array(WT);     // 1..15 ink-black lineage id
  const bInkAge = new Uint16Array(WT);
  const bRogueLin = new Uint8Array(WT);   // 1..15 rogue colour pop lineage id
  const bRogueAge = new Uint16Array(WT);
  const bSeam = new Uint8Array(WT);       // shimmering collision seam TTL
  const bSeamCool = new Uint8Array(WT);   // seam cooldown
  const bScratchCol = new Uint32Array(WT);
  const bScratchLin = new Uint8Array(WT);
  const bScratchRogue = new Uint8Array(WT);

  // Curved chemotaxis flow field (v33 meandering 3-vortex curl)
  const flowX = new Float32Array(WT);
  const flowY = new Float32Array(WT);
  let flowGen = -999;

  // v39 configuration (exact proportions scaled cleanly to WT)
  const cfg = {
    flowOn: true,
    flowDrift: 0.08,
    flowAniso: 0.10,
    inkCap: Math.max(90, Math.round(WT * 0.00105)),      // ~624 px per lineage on 900x660
    inkWallCap: Math.max(220, Math.round(WT * 0.0040)),  // ~2376 px wall-wide (~0.40%)
    inkMaxAge: 135,
    inkPorousCeil: 3,
    inkMinSpace: Math.max(40, Math.round(260 * scale)),
    rogueCap: Math.max(180, Math.round(WT * 0.0021)),    // ~1247 px per rogue lineage on 900x660
    rogueBloomAge: 200,
    rogueMax: 4,
    rogueMinSpace: Math.max(35, Math.round(200 * scale)),
    rogueHueDiv: 60,
    themeContrastDeg: 36,
    exhaustAge: 210,
    graceAge: 150,
    rampAge: 60,
    edgeFrayP: 0.002,
    seamCap: Math.max(90, Math.round(WT * 0.0022)),
    seamHold: 56,
    seamCool: 190,
    chromaMinSrc: 70,
    chromaKeep: 0.90,
    inkMaxLum: 34,
    simDist: 45,
    farRandom: 0.10,
  };

  // Multi-theme centers for 'anything' (v37 organic cross-pollination)
  const themeCenters = [
    { id: 'coastal', cx: WC * 0.26, cy: WR * 0.32 },
    { id: 'love',    cx: WC * 0.74, cy: WR * 0.34 },
    { id: 'seasons', cx: WC * 0.50, cy: WR * 0.76 },
  ];

  // State counters & stats
  let evolveCount = 0;
  let eraIndex = 0;
  const inkCnt = new Int32Array(16);
  let inkTotal = 0;
  let nextInkId = 1;
  const rogueCnt = new Int32Array(16);
  let nextRogueId = 1;
  let seamActive = 0;

  const stats = {
    inkSpread: 0,
    inkPorousSkip: 0,
    inkPorousDrop: 0,
    inkCapped: 0,
    rogueFounded: 0,
    rogueKept: 0,
    rogueSpread: 0,
    exhaustLoosened: 0,
    senescentEdge: 0,
    seamSparks: 0,
    humanCommits: 0,
  };

  // Active autonomous artist pods (zero LLM, pure local B-cell seeding)
  const pods = [];
  const rogueFounders = []; // { x, y, hue, id, born }
  const inkFounders = [];   // { x, y, id, born }

  function randSubstrate() {
    const [r, g, b] = hsvToRgb(rnd() * 360, rnd(), rnd());
    return packRgb(r, g, b);
  }

  function isInkRgb(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return mx <= cfg.inkMaxLum && (mx - mn) <= 22;
  }

  function inkJit(v) {
    return Math.max(6, Math.min(30, Math.round(v + (rnd() * 4 - 2))));
  }

  function colChroma(col) {
    const r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255;
    return Math.max(r, g, b) - Math.min(r, g, b);
  }

  function colDist(c1, c2) {
    const dr = ((c1 >> 16) & 255) - ((c2 >> 16) & 255);
    const dg = ((c1 >> 8) & 255) - ((c2 >> 8) & 255);
    const db = (c1 & 255) - (c2 & 255);
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function inkNb8(ci) {
    const x = ci % WC, y = (ci / WC) | 0;
    let n = 0;
    const y0 = y > 0 ? y - 1 : 0, y1 = y < WR - 1 ? y + 1 : WR - 1;
    const x0 = x > 0 ? x - 1 : 0, x1 = x < WC - 1 ? x + 1 : WC - 1;
    for (let ny = y0; ny <= y1; ny++) {
      const row = ny * WC;
      for (let nx = x0; nx <= x1; nx++) {
        const j = row + nx;
        if (j !== ci && bInkLin[j] > 0) n++;
      }
    }
    return n;
  }

  function flowAngleAt(x, y, ev) {
    const nx = x / WC, ny = y / WR, t = ev / 900, P = 2 * Math.PI;
    const A1 = 1.0, A2 = 0.85, A3 = 0.7;
    const p1 = P * (1.7 * nx + 0.6 * ny) + 0.55 * t;
    const p2 = P * (1.9 * ny - 1.1 * nx) - 0.42 * t + 1.3;
    const p3 = P * (1.3 * nx + 2.2 * ny) + 0.31 * t + 2.1;
    const dpx = A1 * P * 1.7 * Math.cos(p1) - A2 * P * 1.1 * Math.cos(p2) - A3 * P * 1.3 * Math.sin(p3);
    const dpy = A1 * P * 0.6 * Math.cos(p1) + A2 * P * 1.9 * Math.cos(p2) - A3 * P * 2.2 * Math.sin(p3);
    const vx = dpy, vy = -dpx * (WR / WC);
    if (Math.abs(vx) + Math.abs(vy) < 1e-9) return 0.44;
    return Math.atan2(vy, vx);
  }

  function updateFlowField() {
    if (flowGen >= 0 && evolveCount - flowGen < 20) return;
    flowGen = evolveCount;
    for (let r = 0; r < WR; r++) {
      const row = r * WC;
      for (let c = 0; c < WC; c++) {
        const a = flowAngleAt(c, r, evolveCount);
        flowX[row + c] = Math.cos(a);
        flowY[row + c] = Math.sin(a);
      }
    }
  }

  function pickThemeAt(x, y) {
    if (!themeDef.multi) return themeId;
    if (themeRng() < 0.22) {
      return themeDef.subThemes[Math.floor(themeRng() * themeDef.subThemes.length)];
    }
    const sigma = 240 * scale;
    const s2 = sigma * sigma;
    let tot = 0;
    const w = themeCenters.map(c => {
      const dx = x - c.cx, dy = y - c.cy;
      const v = Math.exp(-(dx * dx + dy * dy) / (2 * s2)) + 0.04;
      tot += v;
      return v;
    });
    let u = themeRng() * tot;
    for (let i = 0; i < themeCenters.length; i++) {
      u -= w[i];
      if (u <= 0) return themeCenters[i].id;
    }
    return themeCenters[themeCenters.length - 1].id;
  }

  function pickEraSwatch(x, y, forceEra = null) {
    const tid = pickThemeAt(x, y);
    const eras = V39_THEMES[tid].eras;
    const eIdx = forceEra !== null ? (forceEra % eras.length) : (eraIndex % eras.length);
    const sw = eras[eIdx].swatches;
    const base = sw[Math.floor(rnd() * sw.length)];
    // Gentle organic pigment jitter (+/- 6) without leaving unmodified palette
    return [
      Math.max(0, Math.min(255, base[0] + Math.round((rnd() - 0.5) * 10))),
      Math.max(0, Math.min(255, base[1] + Math.round((rnd() - 0.5) * 10))),
      Math.max(0, Math.min(255, base[2] + Math.round((rnd() - 0.5) * 10))),
      tid,
    ];
  }

  function localNeighbourhoodHue(cx, cy) {
    const R = Math.max(12, Math.round(36 * scale));
    const bins = new Float32Array(12);
    const wsumR = new Float32Array(12), wsumG = new Float32Array(12), wsumB = new Float32Array(12);
    let n = 0, mat = 0;
    for (let k = 0; k < 120; k++) {
      const a = rogueRng() * Math.PI * 2;
      const rad = Math.sqrt(rogueRng()) * R;
      const x = Math.max(0, Math.min(WC - 1, Math.round(cx + Math.cos(a) * rad)));
      const y = Math.max(0, Math.min(WR - 1, Math.round(cy + Math.sin(a) * rad)));
      const i = y * WC + x;
      n++;
      if (bState[i] < 2) continue;
      mat++;
      const col = bCol[i];
      const r = (col >> 16) & 255, g = (col >> 8) & 255, b = col & 255;
      const ch = Math.max(r, g, b) - Math.min(r, g, b);
      if (ch < 35) continue;
      const [h] = rgbToHsv(r, g, b);
      const bin = Math.floor(h / 30) % 12;
      bins[bin] += ch;
      wsumR[bin] += r * ch; wsumG[bin] += g * ch; wsumB[bin] += b * ch;
    }
    let bestBin = -1, bestVal = 0;
    for (let b = 0; b < 12; b++) if (bins[b] > bestVal) { bestVal = bins[b]; bestBin = b; }
    if (bestBin < 0) return { domHue: null, est: n ? mat / n : 0 };
    const [dh] = rgbToHsv(wsumR[bestBin] / bestVal, wsumG[bestBin] / bestVal, wsumB[bestBin] / bestVal);
    return { domHue: dh, est: n ? mat / n : 0 };
  }

  function chooseRogueColour(x, y, localThemeId) {
    const nb = localNeighbourhoodHue(x, y);
    const hostSatHues = getThemeSatHues(localThemeId);
    const chromatic = nb.domHue !== null && nb.est >= 0.06;
    const prevHues = rogueFounders.map(f => f.hue);
    const tries = [];
    for (let pass = 0; pass < 3; pass++) {
      const conMin = pass === 0 ? 75 : (pass === 1 ? 60 : 40);
      const themeMin = pass === 0 ? cfg.themeContrastDeg : (pass === 1 ? Math.max(26, cfg.themeContrastDeg - 4) : Math.max(24, cfg.themeContrastDeg - 8));
      for (let k = 0; k < 260; k++) {
        const h = rogueRng() * 360;
        const sat = 0.74 + rogueRng() * 0.24;
        const val = 0.44 + rogueRng() * 0.51;
        const rgb = hsvToRgb(h, sat, val);
        const chroma = Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]);
        if (chroma < 95) continue;
        let contrast;
        if (chromatic) {
          const hd = hueDist(h, nb.domHue);
          if (hd < conMin) continue;
          contrast = hd / 180;
        } else {
          if (chroma < 120) continue;
          contrast = 0.55 + 0.45 * Math.min(1, chroma / 200);
        }
        let tDist = 180;
        for (const sh of hostSatHues) tDist = Math.min(tDist, hueDist(h, sh));
        if (hostSatHues.length && tDist < themeMin) continue;
        let nearPrev = 180;
        for (const ph of prevHues) nearPrev = Math.min(nearPrev, hueDist(h, ph));
        if (prevHues.length && nearPrev < cfg.rogueHueDiv) continue;
        const diversity = prevHues.length ? Math.min(1, nearPrev / 120) : 1;
        const rich = 0.5 * sat + 0.5 * Math.min(1, chroma / 190);
        const themeBonus = hostSatHues.length ? Math.min(1, tDist / 90) : 1;
        const score = 1.0 * contrast + 1.1 * diversity + 0.65 * themeBonus + 0.45 * rich + rogueRng() * 0.35;
        tries.push({ rgb, h, tDist, score });
      }
      if (tries.length >= 6) break;
    }
    if (!tries.length) return null;
    tries.sort((a, b) => b.score - a.score);
    return tries[Math.floor(rogueRng() * Math.min(4, tries.length))];
  }

  function keepChromaBlend(nr, ng, nb, sr, sg, sb, cr, cg, cb, k, srcInk, ci, srcRogue) {
    // 1. Porous ink-black lineage protection & ceiling
    const cellInk = bInkLin[ci];
    if (srcInk > 0 && isInkRgb(sr, sg, sb)) {
      if (inkCnt[srcInk] >= cfg.inkCap || inkTotal >= cfg.inkWallCap) {
        stats.inkCapped++;
        return [cr, cg, cb];
      }
      const nbInk = inkNb8(ci);
      if (nbInk >= cfg.inkPorousCeil || (nbInk === 2 && rnd() < 0.38)) {
        stats.inkPorousSkip++;
        return [cr, cg, cb];
      }
      if (bInkLin[ci] === 0) { inkCnt[srcInk]++; inkTotal++; }
      bInkLin[ci] = srcInk;
      bInkAge[ci] = 0;
      if (bRogueLin[ci] > 0) { bRogueLin[ci] = 0; bRogueAge[ci] = 0; }
      stats.inkSpread++;
      return [inkJit(sr), inkJit(sg), inkJit(sb)];
    }
    if (cellInk > 0 && isInkRgb(cr, cg, cb)) {
      const overCap = (inkCnt[cellInk] > cfg.inkCap * 1.05) || (inkTotal > cfg.inkWallCap * 1.05) || (bInkAge[ci] > cfg.inkMaxAge);
      const thresh = overCap ? 0.24 : 0.50;
      if (k >= thresh) {
        bInkLin[ci] = 0; bInkAge[ci] = 0;
        return [sr, sg, sb];
      }
      return [cr, cg, cb];
    }

    // 2. v39 Rogue colour pop early-bloom affinity retention
    const cellRogue = bRogueLin[ci];
    const sRogue = srcRogue || 0;
    if (cellRogue > 0 && sRogue !== cellRogue) {
      if (bRogueAge[ci] <= cfg.rogueBloomAge && rogueCnt[cellRogue] <= cfg.rogueCap * 1.15) {
        if (k < 0.64) { stats.rogueKept++; return [cr, cg, cb]; }
        bRogueLin[ci] = 0; bRogueAge[ci] = 0;
      } else {
        bRogueLin[ci] = 0; bRogueAge[ci] = 0;
      }
    }
    if (sRogue > 0 && rogueCnt[sRogue] < cfg.rogueCap) {
      const rk = Math.max(k, 0.72);
      nr = Math.round(cr + (sr - cr) * rk);
      ng = Math.round(cg + (sg - cg) * rk);
      nb = Math.round(cb + (sb - cb) * rk);
      if (bRogueLin[ci] === 0) rogueCnt[sRogue]++;
      bRogueLin[ci] = sRogue;
      bRogueAge[ci] = 0;
      stats.rogueSpread++;
    }

    // 3. v29 Chroma-preserving clonal expansion (never exceeds source chroma)
    nr = Math.max(0, Math.min(255, nr));
    ng = Math.max(0, Math.min(255, ng));
    nb = Math.max(0, Math.min(255, nb));
    const sch = Math.max(sr, sg, sb) - Math.min(sr, sg, sb);
    if (sch < cfg.chromaMinSrc) return [nr, ng, nb];
    const mx = Math.max(nr, ng, nb), mn = Math.min(nr, ng, nb), nch = mx - mn;
    const target = sch * cfg.chromaKeep;
    if (nch >= target || mx <= 0) return [nr, ng, nb];
    let h;
    if (nch >= 6) {
      if (mx === nr) h = 60 * (((ng - nb) / nch) % 6);
      else if (mx === ng) h = 60 * ((nb - nr) / nch + 2);
      else h = 60 * ((nr - ng) / nch + 4);
    } else {
      const smx = Math.max(sr, sg, sb);
      if (smx === sr) h = 60 * (((sg - sb) / sch) % 6);
      else if (smx === sg) h = 60 * ((sb - sr) / sch + 2);
      else h = 60 * ((sr - sg) / sch + 4);
    }
    h = ((h % 360) + 360) % 360;
    const sat = Math.min(1, target / mx);
    const c = mx * sat, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = mx - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [Math.round(r + m), Math.round(g + m), Math.round(b + m)];
  }

  function loosenCell(i) {
    bCol[i] = randSubstrate();
    bState[i] = 0;
    bHold[i] = 0;
    bWallH[i] = 0;
    bMem[i] = 0;
    bInkLin[i] = 0;
    bInkAge[i] = 0;
    bRogueLin[i] = 0;
    bRogueAge[i] = 0;
    bSeam[i] = 0;
  }

  function exposure4(i) {
    const x = i % WC, y = (i / WC) | 0;
    let e = 0;
    if (x > 0 && bState[i - 1] < 2) e++;
    if (x < WC - 1 && bState[i + 1] < 2) e++;
    if (y > 0 && bState[i - WC] < 2) e++;
    if (y < WR - 1 && bState[i + WC] < 2) e++;
    return e;
  }

  // Local B-cell seed injection (shared by both autonomous pods AND human gestures)
  function seedPatch(cx, cy, radius, rgb, opts = {}) {
    const { inkId = 0, rogueId = 0, hold = 3, wallH = 140, memBoost = 0, aniso = true } = opts;
    const fx = flowX[Math.max(0, Math.min(WR - 1, Math.round(cy))) * WC + Math.max(0, Math.min(WC - 1, Math.round(cx)))];
    const fy = flowY[Math.max(0, Math.min(WR - 1, Math.round(cy))) * WC + Math.max(0, Math.min(WC - 1, Math.round(cx)))];
    const ellPar = aniso ? 1.28 : 1.0;
    const ellPerp = aniso ? 0.88 : 1.0;
    const rMax = Math.ceil(radius * ellPar) + 1;
    const x0 = Math.max(0, Math.floor(cx - rMax)), x1 = Math.min(WC - 1, Math.ceil(cx + rMax));
    const y0 = Math.max(0, Math.floor(cy - rMax)), y1 = Math.min(WR - 1, Math.ceil(cy + rMax));
    const sr = rgb[0], sg = rgb[1], sb = rgb[2];

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const row = y * WC;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const along = dx * fx + dy * fy;
        const across = -dx * fy + dy * fx;
        const nd = Math.hypot(along / (radius * ellPar), across / (radius * ellPerp));
        if (nd > 1.0) continue;
        // Organic ragged boundary — never a hard geometric disk
        const edgeP = nd < 0.50 ? 0.86 : (1.0 - nd) * 1.30;
        if (rnd() > edgeP) continue;
        const i = row + x;
        if (inkId > 0) {
          if (inkCnt[inkId] >= cfg.inkCap || inkTotal >= cfg.inkWallCap) continue;
          if (inkNb8(i) >= cfg.inkPorousCeil) { stats.inkPorousSkip++; continue; }
          if (bInkLin[i] === 0) { inkCnt[inkId]++; inkTotal++; }
          bInkLin[i] = inkId; bInkAge[i] = 0;
          bCol[i] = packRgb(inkJit(sr), inkJit(sg), inkJit(sb));
          bState[i] = 2; bHold[i] = Math.max(bHold[i], hold);
          bWallH[i] = Math.max(bWallH[i], wallH);
          bBorn[i] = evolveCount; bTend[i] = evolveCount;
          continue;
        }
        const cur = bCol[i];
        const cr = (cur >> 16) & 255, cg = (cur >> 8) & 255, cb = cur & 255;
        const k = Math.min(0.95, 0.42 + (1 - nd) * 0.48);
        const [nr, ng, nb] = keepChromaBlend(
          Math.round(cr + (sr - cr) * k),
          Math.round(cg + (sg - cg) * k),
          Math.round(cb + (sb - cb) * k),
          sr, sg, sb, cr, cg, cb, k, 0, i, rogueId
        );
        bCol[i] = packRgb(nr, ng, nb);
        if (bState[i] < 2) { bBorn[i] = evolveCount; }
        bState[i] = Math.max(bState[i], nd < 0.75 ? 2 : 1);
        bHold[i] = Math.max(bHold[i], hold);
        bWallH[i] = Math.max(bWallH[i], wallH);
        bTend[i] = evolveCount;
        if (memBoost > 0) bMem[i] = Math.min(1, Math.max(bMem[i], memBoost));
      }
    }
  }

  function spawnPod(kind = 'medium', opts = {}) {
    const margin = Math.max(12, Math.round(38 * scale));
    const x = opts.x != null ? opts.x : (margin + rnd() * (WC - margin * 2));
    const y = opts.y != null ? opts.y : (margin + rnd() * (WR - margin * 2));
    const [r, g, b, localTid] = pickEraSwatch(x, y, opts.forceEra ?? null);
    let rgb = [r, g, b];
    let inkId = 0, rogueId = 0;
    let radius = kind === 'macro' ? (36 + rnd() * 24) * scale
               : kind === 'fine'  ? (8 + rnd() * 7) * scale
               : (18 + rnd() * 14) * scale;
    let ttl = kind === 'macro' ? 140 + Math.floor(rnd() * 90)
            : kind === 'fine'  ? 60 + Math.floor(rnd() * 50)
            : 95 + Math.floor(rnd() * 75);

    if (opts.forceRogue) {
      const tooClose = rogueFounders.some(f => Math.hypot(f.x - x, f.y - y) < cfg.rogueMinSpace);
      if (!tooClose && rogueFounders.length < cfg.rogueMax) {
        const chosen = chooseRogueColour(x, y, localTid);
        if (chosen) {
          rgb = chosen.rgb;
          rogueId = nextRogueId;
          nextRogueId = (nextRogueId % 15) + 1;
          radius = (14 + rnd() * 7) * scale;
          ttl = 110 + Math.floor(rnd() * 50);
          rogueFounders.push({ x, y, hue: chosen.h, id: rogueId, born: evolveCount });
          stats.rogueFounded++;
        }
      }
    } else if (opts.forceInk) {
      const tooClose = inkFounders.some(f => Math.hypot(f.x - x, f.y - y) < cfg.inkMinSpace);
      if (!tooClose && inkFounders.length < 3) {
        rgb = V30_INKS[Math.floor(rogueRng() * V30_INKS.length)].slice();
        inkId = nextInkId;
        nextInkId = (nextInkId % 15) + 1;
        radius = (10 + rnd() * 6) * scale;
        ttl = 85 + Math.floor(rnd() * 45);
        inkFounders.push({ x, y, id: inkId, born: evolveCount });
      }
    }

    const pod = {
      kind, x, y, rgb, inkId, rogueId, radius,
      born: evolveCount,
      end: evolveCount + ttl,
      stepDist: (kind === 'macro' ? 7.5 : 4.5) * scale,
      cadence: kind === 'macro' ? 2 : 3,
      nextTick: evolveCount,
      localTid,
    };
    pods.push(pod);
    // Initial founder tap
    seedPatch(pod.x, pod.y, pod.radius * 0.72, pod.rgb, {
      inkId: pod.inkId,
      rogueId: pod.rogueId,
      hold: 3,
      wallH: pod.rogueId ? 180 : 150,
      memBoost: pod.rogueId ? 0.55 : (kind === 'macro' ? 0.45 : 0.25),
    });
    return pod;
  }

  function stepPods() {
    // Advance era slowly (~every 180 evolves ≈ 6 min real time)
    if (evolveCount > 0 && evolveCount % 180 === 0) eraIndex = (eraIndex + 1) % 5;

    // Expire finished pods
    for (let i = pods.length - 1; i >= 0; i--) {
      if (evolveCount >= pods[i].end) pods.splice(i, 1);
    }
    // Prune ancient rogue/ink founder memory so new ones can bloom over long gallery runs
    for (let i = rogueFounders.length - 1; i >= 0; i--) {
      if (evolveCount - rogueFounders[i].born > 420) rogueFounders.splice(i, 1);
    }
    for (let i = inkFounders.length - 1; i >= 0; i--) {
      if (evolveCount - inkFounders[i].born > 360) inkFounders.splice(i, 1);
    }

    // Maintain healthy living population of autonomous pods
    const targetPods = 18;
    if (pods.length < targetPods && rnd() < 0.35) {
      const u = rnd();
      if (u < 0.14 && rogueFounders.length < cfg.rogueMax) {
        spawnPod('medium', { forceRogue: true });
      } else if (u < 0.22 && inkFounders.length < 3 && inkTotal < cfg.inkWallCap * 0.7) {
        spawnPod('medium', { forceInk: true });
      } else {
        const kind = u < 0.42 ? 'macro' : (u < 0.82 ? 'medium' : 'fine');
        spawnPod(kind);
      }
    }

    // Active pods drift gently along the curved chemotaxis flow field
    for (const p of pods) {
      if (evolveCount < p.nextTick) continue;
      p.nextTick = evolveCount + p.cadence;
      const idx = Math.max(0, Math.min(WR - 1, Math.round(p.y))) * WC + Math.max(0, Math.min(WC - 1, Math.round(p.x)));
      const fx = flowX[idx], fy = flowY[idx];
      const jitterA = (rnd() - 0.5) * 1.1;
      const ca = Math.cos(jitterA), sa = Math.sin(jitterA);
      const dx = (fx * ca - fy * sa) * p.stepDist;
      const dy = (fx * sa + fy * ca) * p.stepDist;
      p.x = Math.max(8, Math.min(WC - 9, p.x + dx));
      p.y = Math.max(8, Math.min(WR - 9, p.y + dy));
      seedPatch(p.x, p.y, p.radius * (0.48 + rnd() * 0.34), p.rgb, {
        inkId: p.inkId,
        rogueId: p.rogueId,
        hold: 3,
        wallH: p.rogueId ? 175 : 140,
        memBoost: p.rogueId ? 0.45 : 0.2,
      });
    }
  }

  // One unified B-cell clock tick (faithful v39 dynamics, fast typed arrays)
  function stepEvolve({ runPods = true } = {}) {
    evolveCount++;
    updateFlowField();

    if (runPods) stepPods();

    // 1. Tick ink/rogue/seam counters + porous internal ink dropout
    inkCnt.fill(0); inkTotal = 0;
    rogueCnt.fill(0);
    seamActive = 0;
    const inkDrops = [];
    for (let i = 0; i < WT; i++) {
      const lid = bInkLin[i];
      if (lid > 0) {
        const col = bCol[i];
        if (isInkRgb((col >> 16) & 255, (col >> 8) & 255, col & 255)) {
          const nbInk = inkNb8(i);
          if (nbInk >= 5 && rnd() < (nbInk >= 6 ? 0.26 : 0.14)) {
            inkDrops.push(i);
          } else {
            inkCnt[lid]++; inkTotal++;
            if (bInkAge[i] < 65535) bInkAge[i]++;
          }
        } else {
          bInkLin[i] = 0; bInkAge[i] = 0;
        }
      }
      const rid = bRogueLin[i];
      if (rid > 0) {
        if (bState[i] >= 1 && colChroma(bCol[i]) >= 38) {
          rogueCnt[rid]++;
          if (bRogueAge[i] < 65535) bRogueAge[i]++;
        } else {
          bRogueLin[i] = 0; bRogueAge[i] = 0;
        }
      }
      if (bSeam[i] > 0) {
        if (--bSeam[i] === 0) bSeamCool[i] = cfg.seamCool;
        else seamActive++;
      } else if (bSeamCool[i] > 0) {
        bSeamCool[i]--;
      }
    }
    for (const i of inkDrops) {
      loosenCell(i);
      stats.inkPorousDrop++;
    }

    // 2. Curved chemotactic clonal wash + collision seam sparks (frontier-driven for speed)
    bScratchCol.set(bCol);
    bScratchLin.set(bInkLin);
    bScratchRogue.set(bRogueLin);

    let matCount = 0;
    for (let i = 0; i < WT; i++) {
      if (bState[i] >= 2) matCount++;
    }
    const matFrac = matCount / WT;

    // Frontier wash: mature cells gently pull immediate neighbours along curved flow
    const dirOffsets = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (let y = 1; y < WR - 1; y++) {
      const row = y * WC;
      for (let x = 1; x < WC - 1; x++) {
        const i = row + x;
        const st = bState[i];
        if (st === 0) {
          // Far random substrate shimmers at FAR_RANDOM rate
          if (rnd() < cfg.farRandom) bCol[i] = randSubstrate();
          continue;
        }
        // Only frontier cells (with at least 1 non-mature or contrasting neighbour) expand
        if (st < 2) {
          // Growing cell matures if surrounded by similar mature neighbours
          if (bHold[i] > 0) bHold[i]--;
          if (bHold[i] === 0 && rnd() < 0.14) loosenCell(i);
          continue;
        }
        // Mature cell: gently expand into 1-2 flow-biased neighbours
        const fx = flowX[i], fy = flowY[i];
        const srcCol = bScratchCol[i];
        const sr = (srcCol >> 16) & 255, sg = (srcCol >> 8) & 255, sb = srcCol & 255;
        const sInk = bScratchLin[i];
        const sRogue = bScratchRogue[i];

        // Quick check: skip deep uniform interior except rare seam checks
        if (bState[i - 1] >= 2 && bState[i + 1] >= 2 && bState[i - WC] >= 2 && bState[i + WC] >= 2) {
          continue;
        }

        const kStart = Math.floor(rnd() * 8);
        for (let step = 0; step < 3; step++) {
          const [dx, dy] = dirOffsets[(kStart + step) & 7];
          const j = i + dy * WC + dx;
          const invS = (dx && dy) ? 0.70710678 : 1;
          const align = (dx * invS) * fx + (dy * invS) * fy;
          const flowBias = 0.085 * (1.0 + cfg.flowDrift * align * 4.0 + cfg.flowAniso * align * align);
          if (rnd() > flowBias) continue;

          const curCol = bCol[j];
          const cr = (curCol >> 16) & 255, cg = (curCol >> 8) & 255, cb = curCol & 255;

          // Harmonic collision seam at contrasting mature boundaries
          if (bState[j] >= 2 && colDist(curCol, srcCol) > cfg.simDist * 1.4) {
            if (bSeam[j] === 0 && bSeamCool[j] === 0 && seamActive < cfg.seamCap && rnd() < 0.06) {
              const t = 0.25 + rnd() * 0.18;
              const [mr, mg, mb] = keepChromaBlend(
                Math.round(sr + (cr - sr) * t),
                Math.round(sg + (cg - sg) * t),
                Math.round(sb + (cb - sb) * t),
                sr, sg, sb, cr, cg, cb, 0.6, 0, j, 0
              );
              bCol[j] = packRgb(mr, mg, mb);
              bSeam[j] = cfg.seamHold;
              seamActive++;
              stats.seamSparks++;
            }
            continue;
          }

          if (bState[j] === 0 && matFrac > 0.30 && !sRogue && !sInk) continue;

          const k = 0.58 + rnd() * 0.24;
          const [nr, ng, nb] = keepChromaBlend(
            Math.round(cr + (sr - cr) * k),
            Math.round(cg + (sg - cg) * k),
            Math.round(cb + (sb - cb) * k),
            sr, sg, sb, cr, cg, cb, k, sInk, j, sRogue
          );
          bCol[j] = packRgb(nr, ng, nb);
          if (bState[j] < 2) {
            bState[j] = 2;
            bBorn[j] = evolveCount;
            bHold[j] = 2;
            bWallH[j] = Math.max(bWallH[j], 96);
          }
          bTend[j] = evolveCount;
        }
      }
    }

    // 3. v39 Gentle long-term clonal exhaustion turnover + untended edge fray
    const exBase = matFrac >= 0.25 ? 0.0028 : 0.0014;
    const densityExtraP = matFrac > 0.34 ? Math.min(0.05, (matFrac - 0.34) * 0.22) : 0;

    for (let i = 0; i < WT; i++) {
      if (bState[i] < 2 || bSeam[i] > 0) continue;
      const age = evolveCount - bBorn[i];
      if (age <= cfg.graceAge && densityExtraP === 0) continue;

      const isYoungRogue = bRogueLin[i] > 0 && bRogueAge[i] <= 140;
      const e = exposure4(i);

      if (e === 0) {
        // Interior clonal exhaustion on old mega-clusters
        if (age > cfg.exhaustAge && !isYoungRogue && bInkLin[i] === 0) {
          const pEx = exBase * Math.min(3.5, (age - cfg.exhaustAge) / 130);
          if (rnd() < pEx) {
            loosenCell(i);
            stats.exhaustLoosened++;
          }
        }
        continue;
      }

      if (densityExtraP > 0 && bMem[i] < 0.4 && rnd() < densityExtraP * e) {
        loosenCell(i);
        continue;
      }

      if (age > cfg.graceAge) {
        let p = cfg.edgeFrayP * e * Math.min(4, 1 + (age - cfg.graceAge) / cfg.rampAge);
        if (isYoungRogue) p *= 0.35;
        else if (age > 250) p *= 1.35;
        if (bMem[i] >= 0.4) p *= 0.45;
        if (rnd() < p) {
          loosenCell(i);
          if (age > 250 && !isYoungRogue) stats.senescentEdge++;
        }
      }
    }
  }

  function reset() {
    evolveCount = 0;
    eraIndex = 0;
    flowGen = -999;
    pods.length = 0;
    rogueFounders.length = 0;
    inkFounders.length = 0;
    inkCnt.fill(0); inkTotal = 0; nextInkId = 1;
    rogueCnt.fill(0); nextRogueId = 1;
    seamActive = 0;
    bState.fill(0);
    bHold.fill(0);
    bWallH.fill(0);
    bMem.fill(0);
    bBorn.fill(0);
    bTend.fill(0);
    bInkLin.fill(0);
    bInkAge.fill(0);
    bRogueLin.fill(0);
    bRogueAge.fill(0);
    bSeam.fill(0);
    bSeamCool.fill(0);
    for (let i = 0; i < WT; i++) bCol[i] = randSubstrate();
    updateFlowField();
  }

  // Fast deterministic warm-up so a brand-new canvas opens lush and gallery-ready
  function warmUp(steps = 18) {
    reset();
    // Seed balanced constellation of macro, medium, and fine theme islands across the canvas
    const macroCount = 9;
    for (let m = 0; m < macroCount; m++) {
      const gx = WC * (0.12 + (m % 3) * 0.38 + (rnd() - 0.5) * 0.14);
      const gy = WR * (0.18 + Math.floor(m / 3) * 0.32 + (rnd() - 0.5) * 0.14);
      spawnPod('macro', { x: Math.max(24, Math.min(WC - 24, gx)), y: Math.max(24, Math.min(WR - 24, gy)), forceEra: m % 5 });
    }
    for (let k = 0; k < 12; k++) spawnPod('medium', { forceEra: (k + 1) % 5 });
    for (let k = 0; k < 6; k++) spawnPod('fine', { forceEra: (k + 2) % 5 });

    // Seed 3 contrasting rogue colour pops with 36-deg theme-contrast guard
    const rogueZones = [[0.22, 0.72], [0.78, 0.28], [0.52, 0.48]];
    for (const [rx, ry] of rogueZones) {
      spawnPod('medium', {
        x: WC * (rx + (rnd() - 0.5) * 0.12),
        y: WR * (ry + (rnd() - 0.5) * 0.12),
        forceRogue: true,
      });
    }
    // Seed 2 spaced porous charcoal ink-black accents (>= 260 px apart on 900x660)
    spawnPod('medium', { x: WC * (0.24 + rnd() * 0.12), y: WR * (0.28 + rnd() * 0.16), forceInk: true });
    spawnPod('medium', { x: WC * (0.68 + rnd() * 0.12), y: WR * (0.60 + rnd() * 0.16), forceInk: true });

    for (let s = 0; s < steps; s++) stepEvolve({ runPods: true });
  }

  // Apply a human tap or lasso directly into the live B-cell canvas (no jumps!)
  function applyHumanIndices(indices) {
    if (!indices || !indices.length) return 0;
    const isSmall = indices.length <= 16;
    const R = isSmall ? Math.max(6, Math.round(12 * scale)) : Math.max(4, Math.round(8 * scale));
    let sumR = 0, sumG = 0, sumB = 0, sumX = 0, sumY = 0;
    for (const idx of indices) {
      if (idx < 0 || idx >= WT) continue;
      const col = bCol[idx];
      sumR += (col >> 16) & 255;
      sumG += (col >> 8) & 255;
      sumB += col & 255;
      sumX += idx % WC;
      sumY += (idx / WC) | 0;
      bState[idx] = Math.max(bState[idx], 2);
      bHold[idx] = 3;
      bWallH[idx] = Math.max(bWallH[idx], 190);
      bMem[idx] = Math.min(1, Math.max(bMem[idx], 0.65));
      bBorn[idx] = evolveCount;
      bTend[idx] = evolveCount;
    }
    const n = indices.length;
    const avgRgb = [Math.round(sumR / n), Math.round(sumG / n), Math.round(sumB / n)];
    const cx = sumX / n, cy = sumY / n;
    seedPatch(cx, cy, R, avgRgb, { hold: 3, wallH: 185, memBoost: 0.55 });
    stats.humanCommits++;
    return n;
  }

  // Hydrate from a saved gw2 wall map (Map<idx, {q, h}>) onto fresh substrate
  function loadFromWallMap(wallCells, holdToLevelBcell) {
    reset();
    let loaded = 0;
    for (const [idx, c] of wallCells) {
      if (idx < 0 || idx >= WT) continue;
      const r = (((c.q >> 10) & 31) * 255 / 31) | 0;
      const g = (((c.q >> 5) & 31) * 255 / 31) | 0;
      const b = ((c.q & 31) * 255 / 31) | 0;
      bCol[idx] = packRgb(r, g, b);
      bState[idx] = holdToLevelBcell ? holdToLevelBcell(c.h) : 2;
      bHold[idx] = 2;
      bWallH[idx] = c.h;
      bBorn[idx] = evolveCount;
      bTend[idx] = evolveCount;
      loaded++;
    }
    // Spawn a few live autonomous pods so the loaded wall keeps breathing organically
    for (let k = 0; k < 6; k++) spawnPod(k < 2 ? 'macro' : 'medium');
    return loaded;
  }

  // Direct fast ImageData write (RGBA Uint8ClampedArray, length WT * 4)
  function renderToRgba(data) {
    for (let i = 0, p = 0; i < WT; i++, p += 4) {
      const col = bCol[i];
      data[p] = (col >> 16) & 255;
      data[p + 1] = (col >> 8) & 255;
      data[p + 2] = col & 255;
      data[p + 3] = 255;
    }
  }

  function getMetrics() {
    let mature = 0, inkPx = 0, inkOpenNb = 0, roguePx = 0;
    for (let i = 0; i < WT; i++) {
      if (bState[i] >= 2) mature++;
      if (bInkLin[i] > 0) {
        inkPx++;
        inkOpenNb += (8 - inkNb8(i)) / 8;
      }
      if (bRogueLin[i] > 0) roguePx++;
    }
    return {
      themeId,
      wallKey: themeDef.wallKey,
      evolveCount,
      livelyPct: +(mature * 100 / WT).toFixed(2),
      inkPx,
      inkPct: +(inkPx * 100 / WT).toFixed(3),
      inkPorosityPct: inkPx ? +((inkOpenNb / inkPx) * 100).toFixed(1) : 100,
      roguePx,
      rogueFounders: rogueFounders.length,
      rogueHues: rogueFounders.map(f => +f.hue.toFixed(1)),
      activePods: pods.length,
      stats: { ...stats },
    };
  }

  reset();

  return {
    WC, WR, WT,
    themeId,
    themeDef,
    cfg,
    bCol,
    bState,
    bHold,
    bWallH,
    bMem,
    bInkLin,
    bRogueLin,
    bSeam,
    get evolveCount() { return evolveCount; },
    reset,
    warmUp,
    stepEvolve,
    applyHumanIndices,
    loadFromWallMap,
    renderToRgba,
    getMetrics,
    getThemeSatHues: () => getThemeSatHues(themeId),
  };
}
