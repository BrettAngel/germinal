// lib/v39-engine.js — Germinal v39 Living B-Cell Canvas Engine (100% faithful B-cell physics)
// Pure ES module (browser + Node). Zero brush painting, zero LLM calls, zero post-processing,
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
    eras: [],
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
  const eras = t.multi ? t.subThemes.flatMap(id => V39_THEMES[id].eras) : t.eras;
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

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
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

  let _gSpare = null;
  function gauss() {
    if (_gSpare !== null) { const v = _gSpare; _gSpare = null; return v; }
    let u = 0, v = 0;
    while (!u) u = rnd();
    while (!v) v = rnd();
    const r = Math.sqrt(-2 * Math.log(u));
    _gSpare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  }
  const rr = (a, b) => a + (b - a) * rnd();
  const ri = (a, b) => Math.floor(rr(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Core B-cell typed arrays (identical semantics to engine_v39.mjs + app.html B-CELL RULES v3)
  const bCol = new Uint32Array(WT);       // 0xRRGGBB
  const bState = new Uint8Array(WT);      // 0=random, 1=held/source, 2=mature
  const bHold = new Uint8Array(WT);       // remaining hold gens for source/stable
  const bSrc = new Uint8Array(WT);        // 1 if active clonal source
  const bRad = new Float32Array(WT);      // influence radius of active source
  const bPow = new Float32Array(WT);      // influence strength
  const bWallH = new Uint8Array(WT);      // wall maturity height (0..255)
  const bMem = new Float32Array(WT);      // memory lock strength
  const bBorn = new Int32Array(WT);       // v19 CLOCK=1: evolve when cell became mature
  const bTend = new Int32Array(WT);       // last tended evolve
  const bInkLin = new Uint8Array(WT);     // 1..15 ink-black lineage id
  const bInkAge = new Uint16Array(WT);
  const bRogueLin = new Uint8Array(WT);   // 1..15 rogue colour pop lineage id
  const bRogueAge = new Uint16Array(WT);
  const bSeam = new Uint8Array(WT);       // shimmering collision seam TTL
  const bSeamCool = new Uint8Array(WT);

  // Per-evolve BFS wash buffers (reused — zero GC)
  const bNd = new Float32Array(WT);       // normalized distance from nearest source (0..1+)
  const bNear = new Uint32Array(WT);      // nearest source colour
  const bNearPow = new Float32Array(WT);  // nearest source power
  const bNearInk = new Uint8Array(WT);
  const bNearRogue = new Uint8Array(WT);
  const bSim = new Float32Array(WT);
  const bfsQ = new Int32Array(WT);
  const bfsTouched = new Int32Array(WT);  // tracks cells with bNd < 1 for O(active) cleanup

  // Curved chemotaxis flow field (v33 meandering 3-vortex curl)
  const flowX = new Float32Array(WT);
  const flowY = new Float32Array(WT);
  let flowGen = -999;

  // Exact v39 B-cell constants
  const BC = {
    R: 12,
    P1: 0.85,
    HOLD_SMALL: 3,
    HOLD_BIG: 2,
    SIM_D: 45,
    SIM_D2: 45 * 45,
    MATURE: 0.5,
    STABLE_HOLD: 2,
    STABLE_RAND: 0.0042,
    WALL_PROTECT: 110,
    FAR_RANDOM: 0.10,
  };

  const cfg = {
    flowOn: true,
    flowDrift: 0.08,
    flowAniso: 0.10,
    inkCap: Math.max(90, Math.round(WT * 0.00055)),     // ~624 px per lineage on 900x660
    inkWallCap: Math.max(180, Math.round(WT * 0.0018)),  // ~2376 px wall-wide (~0.40%)
    inkMaxAge: 135,
    inkPorousCeil: 3,
    inkMinSpace: Math.max(50, Math.round(260 * scale)),
    rogueCap: Math.max(220, Math.round(WT * 0.0021)),    // ~1247 px per rogue lineage on 900x660
    rogueBloomAge: 200,
    rogueMax: 4,
    rogueMinSpace: Math.max(45, Math.round(200 * scale)),
    rogueHueDiv: 60,
    themeContrastDeg: 36,
    exhaustAge: 210,
    graceAge: 150,
    rampAge: 60,
    edgeFrayP: 0.002,
    seamCap: Math.max(100, Math.round(WT * 0.0022)),
    seamHold: 56,
    seamCool: 190,
    chromaMinSrc: 70,
    chromaKeep: 0.90,
    inkMaxLum: 34,
  };

  const themeCenters = [
    { id: 'coastal', cx: WC * 0.26, cy: WR * 0.32 },
    { id: 'love',    cx: WC * 0.74, cy: WR * 0.34 },
    { id: 'seasons', cx: WC * 0.50, cy: WR * 0.76 },
  ];

  let evolveCount = 0;
  let eraIndex = 0;
  const inkCnt = new Int32Array(16);
  let inkTotal = 0;
  let nextInkId = 1;
  const rogueCnt = new Int32Array(16);
  let nextRogueId = 1;
  let seamActive = 0;

  // Track active sources in a compact list so BFS never scans all 594k cells
  let activeSources = [];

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

  // Autonomous v39 artist pods & friends (identical 1-pixel tapper model to sim_v39.mjs)
  const pods = [];
  const friends = [];
  const rogueFounders = [];
  const inkFounders = [];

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

  function colDist2(c1, c2) {
    const dr = ((c1 >> 16) & 255) - ((c2 >> 16) & 255);
    const dg = ((c1 >> 8) & 255) - ((c2 >> 8) & 255);
    const db = (c1 & 255) - (c2 & 255);
    return dr * dr + dg * dg + db * db;
  }

  function rgbDist(c, rgb) {
    const dr = ((c >> 16) & 255) - rgb[0];
    const dg = ((c >> 8) & 255) - rgb[1];
    const db = (c & 255) - rgb[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  function localSim(i) {
    const x = i % WC, y = (i / WC) | 0, c0 = bCol[i];
    let k = 0, n = 0;
    const y0 = y > 0 ? y - 1 : 0, y1 = y < WR - 1 ? y + 1 : WR - 1;
    const x0 = x > 0 ? x - 1 : 0, x1 = x < WC - 1 ? x + 1 : WC - 1;
    for (let ny = y0; ny <= y1; ny++) {
      const row = ny * WC;
      for (let nx = x0; nx <= x1; nx++) {
        const j = row + nx;
        if (j === i) continue;
        n++;
        if (colDist2(c0, bCol[j]) <= BC.SIM_D2) k++;
      }
    }
    return n ? k / n : 0;
  }

  function matNb8(i) {
    const x = i % WC, y = (i / WC) | 0;
    let k = 0;
    const y0 = y > 0 ? y - 1 : 0, y1 = y < WR - 1 ? y + 1 : WR - 1;
    const x0 = x > 0 ? x - 1 : 0, x1 = x < WC - 1 ? x + 1 : WC - 1;
    for (let ny = y0; ny <= y1; ny++) {
      const row = ny * WC;
      for (let nx = x0; nx <= x1; nx++) {
        const j = row + nx;
        if (j !== i && bState[j] >= 2) k++;
      }
    }
    return k;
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

  function exposure4(i) {
    const x = i % WC, y = (i / WC) | 0;
    let e = 0;
    if (x > 0 && bState[i - 1] < 2) e++;
    if (x < WC - 1 && bState[i + 1] < 2) e++;
    if (y > 0 && bState[i - WC] < 2) e++;
    if (y < WR - 1 && bState[i + WC] < 2) e++;
    return e;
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
    if (themeRng() < 0.22) return themeDef.subThemes[Math.floor(themeRng() * themeDef.subThemes.length)];
    const sigma = 240 * scale, s2 = sigma * sigma;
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
    return { rgb: base.slice(), tid };
  }

  function localNeighbourhoodHue(cx, cy) {
    const R = Math.max(14, Math.round(36 * scale));
    const bins = new Float32Array(12);
    const wsumR = new Float32Array(12), wsumG = new Float32Array(12), wsumB = new Float32Array(12);
    let n = 0, mat = 0;
    for (let k = 0; k < 120; k++) {
      const a = rogueRng() * Math.PI * 2;
      const rad = Math.sqrt(rogueRng()) * R;
      const x = clamp(Math.round(cx + Math.cos(a) * rad), 0, WC - 1);
      const y = clamp(Math.round(cy + Math.sin(a) * rad), 0, WR - 1);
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
      for (let k = 0; k < 240; k++) {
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
    // 1. Porous ink-black lineage protection & ceiling (v39)
    const cellInk = bInkLin[ci];
    if (srcInk > 0 && isInkRgb(sr, sg, sb)) {
      if (inkCnt[srcInk] >= cfg.inkCap || inkTotal >= cfg.inkWallCap) {
        stats.inkCapped++;
        return [cr, cg, cb];
      }
      const nbInk = inkNb8(ci);
      if (nbInk >= cfg.inkPorousCeil || (nbInk === 2 && rnd() < 0.42)) {
        stats.inkPorousSkip++;
        return [cr, cg, cb];
      }
      if (bInkLin[ci] === 0) { inkCnt[srcInk]++; inkTotal++; }
      bInkLin[ci] = srcInk; bInkAge[ci] = 0;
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

    // 2. Rogue colour pop early-bloom retention (v39)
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
      bRogueLin[ci] = sRogue; bRogueAge[ci] = 0;
      stats.rogueSpread++;
    }

    // 3. v29 Chroma-preserving clonal expansion
    nr = clamp(nr, 0, 255); ng = clamp(ng, 0, 255); nb = clamp(nb, 0, 255);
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
    bSrc[i] = 0;
    bWallH[i] = 0;
    bMem[i] = 0;
    bInkLin[i] = 0; bInkAge[i] = 0;
    bRogueLin[i] = 0; bRogueAge[i] = 0;
    bSeam[i] = 0;
  }

  // Exact B-cell 1-pixel tap (used by BOTH autonomous pod friends AND human taps)
  function tapCell(i, opts = {}) {
    if (i < 0 || i >= WT) return;
    const { rgb = null, inkId = 0, rogueId = 0, radius = BC.R, power = 1.0, hold = BC.HOLD_SMALL } = opts;
    if (rgb) {
      bCol[i] = packRgb(rgb[0], rgb[1], rgb[2]);
    }
    if (inkId > 0) {
      if (inkCnt[inkId] < cfg.inkCap && inkTotal < cfg.inkWallCap && inkNb8(i) < 5) {
        if (bInkLin[i] === 0) { inkCnt[inkId]++; inkTotal++; }
        bInkLin[i] = inkId; bInkAge[i] = 0;
      }
    }
    if (rogueId > 0) {
      if (rogueCnt[rogueId] < cfg.rogueCap) {
        if (bRogueLin[i] === 0) rogueCnt[rogueId]++;
        bRogueLin[i] = rogueId; bRogueAge[i] = 0;
      }
    }
    if (!bSrc[i]) {
      bSrc[i] = 1;
      activeSources.push(i);
    }
    bHold[i] = Math.max(bHold[i], hold);
    bRad[i] = Math.max(bRad[i], radius);
    bPow[i] = Math.max(bPow[i], power);
    if (bState[i] < 1) bState[i] = 1;
    bTend[i] = evolveCount;
  }

  function bestNear(cx, cy, R, targetRgb) {
    const x0 = Math.max(1, Math.round(cx) - R), x1 = Math.min(WC - 2, Math.round(cx) + R);
    const y0 = Math.max(1, Math.round(cy) - R), y1 = Math.min(WR - 2, Math.round(cy) + R);
    let best = -1, bestScore = -Infinity;
    // Sample up to 36 cells in the local disk (fast + faithful to sim_v39.mjs)
    for (let k = 0; k < 36; k++) {
      const x = ri(x0, x1), y = ri(y0, y1);
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy > R * R) continue;
      const i = y * WC + x;
      const mni = matNb8(i);
      const interiorPen = (bState[i] >= 2 && mni >= 6) ? 34 : 0;
      const gapBonus = (bState[i] < 2 && mni >= 2) ? 14 : 0;
      const sc = -rgbDist(bCol[i], targetRgb) * 0.65 - interiorPen + gapBonus - Math.hypot(dx, dy) * 2.5;
      if (sc > bestScore) { bestScore = sc; best = i; }
    }
    return best;
  }

  function spawnPod(kind = 'medium', opts = {}) {
    const margin = Math.max(16, Math.round(36 * scale));
    const ax0 = opts.x != null ? clamp(Math.round(opts.x), margin, WC - margin) : ri(margin, WC - margin);
    const ay0 = opts.y != null ? clamp(Math.round(opts.y), margin, WR - margin) : ri(margin, WR - margin);
    const sw0 = pickEraSwatch(ax0, ay0, opts.forceEra ?? null);
    let rgb = sw0.rgb;
    const localTid = sw0.tid;

    const rMul = kind === 'macro' ? rr(1.9, 2.8) : kind === 'fine' ? rr(0.5, 0.85) : rr(1.0, 1.65);
    const podRadiusMax = 29 * scale;
    const nFriends = opts.forceInk ? ri(2, 3) : (kind === 'macro' ? ri(8, 12) : kind === 'fine' ? ri(3, 5) : ri(5, 7));
    const dur = kind === 'macro' ? ri(420, 720) : kind === 'fine' ? ri(180, 320) : ri(300, 520);

    let inkId = 0, rogueId = 0;
    let accent = null;
    if (opts.forceRogue) {
      const tooClose = rogueFounders.some(f => Math.hypot(f.x - ax0, f.y - ay0) < cfg.rogueMinSpace);
      if (!tooClose && rogueFounders.length < cfg.rogueMax) {
        const chosen = chooseRogueColour(ax0, ay0, localTid);
        if (chosen) {
          rgb = chosen.rgb;
          rogueId = nextRogueId;
          nextRogueId = (nextRogueId % 15) + 1;
          accent = { kind: 'color', rgb, rogueId, hue: chosen.h };
          rogueFounders.push({ x: ax0, y: ay0, hue: chosen.h, id: rogueId, born: evolveCount });
          stats.rogueFounded++;
        }
      }
    } else if (opts.forceInk) {
      const tooClose = inkFounders.some(f => Math.hypot(f.x - ax0, f.y - ay0) < cfg.inkMinSpace);
      if (!tooClose && inkFounders.length < 3) {
        rgb = V30_INKS[Math.floor(rogueRng() * V30_INKS.length)].slice();
        inkId = nextInkId;
        nextInkId = (nextInkId % 15) + 1;
        accent = { kind: 'black', rgb, inkId };
        inkFounders.push({ x: ax0, y: ay0, id: inkId, born: evolveCount });
      }
    }

    // 2-3 anchors clustered organically like v33/v39 (NO long ribbons!)
    const nAnchors = ri(2, 3);
    const baseDrift = rr(0, Math.PI * 2);
    const anchors = [{ x: ax0, y: ay0, rgb: rgb.slice(), angle: rr(0, Math.PI * 2), drift: baseDrift }];
    for (let k = 1; k < nAnchors; k++) {
      const off = rr(0.35, 0.8) * podRadiusMax * rMul;
      let dir = baseDrift + rr(-0.9, 0.9);
      if (rnd() < 0.35) dir = lerpAngle(dir, flowAngleAt(ax0, ay0, evolveCount), 0.5);
      const ax = clamp(Math.round(ax0 + Math.cos(dir) * off + gauss() * 4), 12, WC - 12);
      const ay = clamp(Math.round(ay0 + Math.sin(dir) * off + gauss() * 4), 12, WR - 12);
      const swk = accent ? rgb.slice() : (rnd() < 0.7 ? rgb.slice() : pickEraSwatch(ax, ay, opts.forceEra ?? null).rgb);
      anchors.push({ x: ax, y: ay, rgb: swk, angle: rr(0, Math.PI * 2), drift: baseDrift });
    }

    const pod = {
      kind, localTid, accent,
      rMul: accent && accent.kind === 'black' ? Math.min(rMul, 1.18) : (accent && accent.kind === 'color' ? Math.max(rMul, 1.65) : rMul),
      R: podRadiusMax * rMul,
      pers: kind === 'macro' ? 0.85 : 1.0,
      start: evolveCount,
      end: evolveCount + (accent && accent.kind === 'black' ? Math.round(dur * 0.66) : dur),
      anchors,
    };
    pods.push(pod);

    for (let k = 0; k < nFriends; k++) {
      const anch = anchors[k % anchors.length];
      friends.push({
        pod, anch,
        x: clamp(anch.x + ri(-5, 5), 8, WC - 9),
        y: clamp(anch.y + ri(-5, 5), 8, WR - 9),
        next: evolveCount + ri(0, 2),
      });
    }
    return pod;
  }

  function stepFriends(fastWarm = false) {
    if (evolveCount > 0 && evolveCount % 220 === 0) eraIndex = (eraIndex + 1) % 5;

    for (let i = pods.length - 1; i >= 0; i--) {
      if (evolveCount >= pods[i].end) pods.splice(i, 1);
    }
    for (let i = friends.length - 1; i >= 0; i--) {
      if (evolveCount >= friends[i].pod.end) friends.splice(i, 1);
    }
    for (let i = rogueFounders.length - 1; i >= 0; i--) {
      if (evolveCount - rogueFounders[i].born > 600) rogueFounders.splice(i, 1);
    }
    for (let i = inkFounders.length - 1; i >= 0; i--) {
      if (evolveCount - inkFounders[i].born > 480) inkFounders.splice(i, 1);
    }

    // Spawn new pods gently over time so the living wall never stagnates
    if (pods.length < 18 && rnd() < 0.22) {
      const u = rnd();
      if (u < 0.14 && rogueFounders.length < cfg.rogueMax) spawnPod('medium', { forceRogue: true });
      else if (u < 0.22 && inkFounders.length < 3 && inkTotal < cfg.inkWallCap * 0.7) spawnPod('medium', { forceInk: true });
      else spawnPod(u < 0.44 ? 'macro' : (u < 0.84 ? 'medium' : 'fine'));
    }

    // Each active pod friend picks ONE single pixel near itself and calls tapCell()
    for (const f of friends) {
      if (!fastWarm && evolveCount < f.next) continue;
      f.next = evolveCount + ri(1, 3);
      const pod = f.pod;
      const anch = f.anch;
      const acc = pod.accent;
      const targetRgb = acc ? acc.rgb : anch.rgb;
      const bi = bestNear(f.x, f.y, 6, targetRgb);
      if (bi >= 0) {
        // Seed single pixel if far from target swatch (identical to v30Seed / founder affinity), then 1-pixel tap!
        const needSeed = acc ? (rgbDist(bCol[bi], targetRgb) > 36) : (rgbDist(bCol[bi], targetRgb) > 58 && rnd() < 0.65);
        tapCell(bi, {
          rgb: needSeed ? targetRgb : null,
          inkId: acc && acc.kind === 'black' ? acc.inkId : 0,
          rogueId: acc && acc.kind === 'color' ? acc.rogueId : 0,
          radius: BC.R,
          power: 1.0,
          hold: BC.HOLD_SMALL,
        });
      }
      // Organic random-walk drift inside elliptical home range (identical to sim_v39.mjs podTurn!)
      const fAng = flowAngleAt(f.x, f.y, evolveCount);
      const steer = (pod.kind === 'macro' ? 0.28 : (pod.kind === 'medium' ? 0.22 : 0.14)) * 0.42;
      anch.angle = lerpAngle(anch.angle, fAng, steer) + rr(-0.22, 0.22) * pod.pers;
      const step = rr(1.9, 3.8);
      let nx = Math.round(f.x + Math.cos(anch.angle) * step + gauss() * 1.3);
      let ny = Math.round(f.y + Math.sin(anch.angle) * step + gauss() * 1.3);
      const fx = Math.cos(fAng), fy = Math.sin(fAng);
      const rx = nx - anch.x, ry = ny - anch.y;
      const dPar = rx * fx + ry * fy;
      const dPerp = -rx * fy + ry * fx;
      const rPar = pod.R * 1.28;
      const rPerp = pod.R * 0.90;
      if ((dPar * dPar) / (rPar * rPar) + (dPerp * dPerp) / (rPerp * rPerp) > 1) {
        const nPar = dPar * 0.65, nPerp = dPerp * 0.55;
        nx = Math.round(anch.x + nPar * fx - nPerp * fy);
        ny = Math.round(anch.y + nPar * fy + nPerp * fx);
      }
      f.x = clamp(nx, 6, WC - 7);
      f.y = clamp(ny, 6, WR - 7);
    }
  }

  const DIRS8 = [
    [-1, 0, 1.0], [1, 0, 1.0], [0, -1, 1.0], [0, 1, 1.0],
    [-1, -1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [1, 1, 1.4142],
  ];

  // Exact v39 B-cell clonal expansion + local-convergence maturation + entropy/exhaustion
  function stepEvolve({ runPods = true, fastWarm = false } = {}) {
    evolveCount++;
    updateFlowField();
    if (runPods) stepFriends(fastWarm);

    // 1. Tick ink/rogue/seam counters + porous internal ink dropout
    inkCnt.fill(0); inkTotal = 0;
    rogueCnt.fill(0);
    seamActive = 0;
    const inkDrops = [];
    let matPre = 0;
    for (let i = 0; i < WT; i++) {
      if (bState[i] >= 2) matPre++;
      const lid = bInkLin[i];
      if (lid > 0) {
        const col = bCol[i];
        if (isInkRgb((col >> 16) & 255, (col >> 8) & 255, col & 255)) {
          const nbInk = inkNb8(i);
          if (nbInk >= 5 && rnd() < (nbInk >= 6 ? 0.28 : 0.14)) inkDrops.push(i);
          else { inkCnt[lid]++; inkTotal++; if (bInkAge[i] < 65535) bInkAge[i]++; }
        } else { bInkLin[i] = 0; bInkAge[i] = 0; }
      }
      const rid = bRogueLin[i];
      if (rid > 0) {
        if (bState[i] >= 1 && colChroma(bCol[i]) >= 38) {
          rogueCnt[rid]++; if (bRogueAge[i] < 65535) bRogueAge[i]++;
        } else { bRogueLin[i] = 0; bRogueAge[i] = 0; }
      }
      if (bSeam[i] > 0) {
        if (--bSeam[i] === 0) bSeamCool[i] = cfg.seamCool;
        else seamActive++;
      } else if (bSeamCool[i] > 0) bSeamCool[i]--;
    }
    for (const i of inkDrops) { loosenCell(i); stats.inkPorousDrop++; }

    // 2. Bounded BFS from active sources (radius R = 12, curved chemotaxis bias)
    let qHead = 0, qTail = 0, touchedCount = 0;
    const nextSources = [];
    for (let s = 0; s < activeSources.length; s++) {
      const i = activeSources[s];
      if (!bSrc[i]) continue;
      if (bHold[i] > 0) {
        bHold[i]--;
        nextSources.push(i);
      } else {
        bSrc[i] = 0;
        continue;
      }
      if (bNd[i] >= 1) {
        bfsTouched[touchedCount++] = i;
      }
      bNd[i] = 0;
      bNear[i] = bCol[i];
      bNearPow[i] = bPow[i];
      const lid = bInkLin[i];
      bNearInk[i] = (lid > 0 && inkCnt[lid] < cfg.inkCap && inkTotal < cfg.inkWallCap) ? lid : 0;
      const rid = bRogueLin[i];
      bNearRogue[i] = (rid > 0 && rogueCnt[rid] < cfg.rogueCap) ? rid : 0;
      bfsQ[qTail++] = i;
    }
    activeSources = nextSources;

    while (qHead < qTail) {
      const i = bfsQ[qHead++];
      const d0 = bNd[i];
      const x = i % WC, y = (i / WC) | 0;
      const fx = flowX[i], fy = flowY[i];
      const invR = 1 / (bRad[i] > 1 ? bRad[i] : BC.R);
      const srcCol = bNear[i];
      const srcPow = bNearPow[i];
      const sInk = bNearInk[i];
      const sRogue = bNearRogue[i];

      for (let d = 0; d < 8; d++) {
        const dx = DIRS8[d][0], dy = DIRS8[d][1], stepLen = DIRS8[d][2];
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= WC || ny < 0 || ny >= WR) continue;
        const j = ny * WC + nx;
        const invS = stepLen > 1 ? 0.70710678 : 1.0;
        const al = (dx * invS) * fx + (dy * invS) * fy;
        const fm = 1.07 + cfg.flowDrift * al + cfg.flowAniso * al * al;
        const nd = d0 + (stepLen * invR) / fm;
        if (nd < 1 && nd < bNd[j]) {
          if (bNd[j] >= 1) bfsTouched[touchedCount++] = j;
          bNd[j] = nd;
          bNear[j] = srcCol;
          bNearPow[j] = srcPow;
          bNearInk[j] = sInk;
          bNearRogue[j] = sRogue;
          bRad[j] = bRad[i] > 1 ? bRad[i] : BC.R;
          if (qTail < WT) bfsQ[qTail++] = j;
        }
      }
    }

    // 3. Probabilistic clonal wash on touched cells (bNd < 1) + local-convergence maturation!
    for (let t = 0; t < touchedCount; t++) {
      const i = bfsTouched[t];
      const d = bNd[i];
      if (bSrc[i]) {
        bState[i] = Math.max(bState[i], 1);
        continue;
      }
      if (bMem[i] >= 0.4 || bSeam[i] > 0) continue;
      if (bWallH[i] >= BC.WALL_PROTECT && colDist2(bCol[i], bNear[i]) > BC.SIM_D2) {
        // Harmonic collision seam at contrasting boundaries
        if (bSeam[i] === 0 && bSeamCool[i] === 0 && seamActive < cfg.seamCap && rnd() < 0.04) {
          const c1 = bCol[i], c2 = bNear[i];
          const r1 = (c1 >> 16) & 255, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
          const r2 = (c2 >> 16) & 255, g2 = (c2 >> 8) & 255, b2 = c2 & 255;
          const blend = 0.25 + rnd() * 0.18;
          const [mr, mg, mb] = keepChromaBlend(
            Math.round(r1 + (r2 - r1) * blend), Math.round(g1 + (g2 - g1) * blend), Math.round(b1 + (b2 - b1) * blend),
            r2, g2, b2, r1, g1, b1, 0.6, 0, i, 0
          );
          bCol[i] = packRgb(mr, mg, mb);
          bSeam[i] = cfg.seamHold;
          seamActive++;
          stats.seamSparks++;
        }
        continue;
      }
      const p = Math.min(0.98, bNearPow[i] * BC.P1 * (1 - d) * (1 - d));
      if (rnd() < p) {
        const v = bNear[i], cur = bCol[i];
        const r0 = (cur >> 16) & 255, g0 = (cur >> 8) & 255, b0 = cur & 255;
        const sr = (v >> 16) & 255, sg = (v >> 8) & 255, sb = v & 255;
        const r1 = sr + gauss() * 8, g1 = sg + gauss() * 8, b1 = sb + gauss() * 8;
        const k = 0.45 + 0.35 * (1 - d);
        const [nr, ng, nb] = keepChromaBlend(
          Math.round(r0 + (r1 - r0) * k),
          Math.round(g0 + (g1 - g0) * k),
          Math.round(b0 + (b1 - b0) * k),
          sr, sg, sb, r0, g0, b0, k, bNearInk[i], i, bNearRogue[i]
        );
        bCol[i] = packRgb(nr, ng, nb);
        if (localSim(i) >= BC.MATURE) {
          if (bState[i] < 2) bBorn[i] = evolveCount;
          bState[i] = 2;
          bHold[i] = Math.max(bHold[i], BC.STABLE_HOLD);
          bWallH[i] = Math.min(255, Math.max(bWallH[i], 55) + 6);
          bTend[i] = evolveCount;
        }
      }
    }

    // Reset touched bNd entries in O(touchedCount)
    for (let t = 0; t < touchedCount; t++) bNd[bfsTouched[t]] = 2.0;

    // 4. Global substrate shimmer + stability check + v39 clonal exhaustion & untended edge fray
    const matFrac = matPre / WT;
    const exBase = matFrac >= 0.25 ? 0.0028 : 0.0014;
    const densityExtraP = matFrac > 0.36 ? Math.min(0.05, (matFrac - 0.36) * 0.20) : 0;

    for (let i = 0; i < WT; i++) {
      const st = bState[i];
      if (st === 0) {
        if (rnd() < BC.FAR_RANDOM) bCol[i] = randSubstrate();
        continue;
      }
      if (st === 1 && !bSrc[i]) {
        bState[i] = localSim(i) >= BC.MATURE ? 2 : 0;
        if (bState[i] === 2) bBorn[i] = evolveCount;
        continue;
      }
      if (st >= 2) {
        // Local-convergence survival check (exact B-cell rule!)
        if (localSim(i) < BC.MATURE && bInkLin[i] === 0) {
          bState[i] = 0;
          bWallH[i] = 0;
          continue;
        }
        const randP = bWallH[i] >= BC.WALL_PROTECT ? BC.STABLE_RAND * 0.15 : BC.STABLE_RAND;
        if (rnd() < randP) { loosenCell(i); continue; }

        if (bSeam[i] > 0) continue;
        const age = evolveCount - bBorn[i];
        const isYoungRogue = bRogueLin[i] > 0 && bRogueAge[i] <= 140;
        const e = exposure4(i);

        if (e === 0) {
          if (age > cfg.exhaustAge && !isYoungRogue && bInkLin[i] === 0) {
            const pEx = exBase * Math.min(3.5, (age - cfg.exhaustAge) / 130);
            if (rnd() < pEx) { loosenCell(i); stats.exhaustLoosened++; }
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
  }

  function reset() {
    evolveCount = 0;
    eraIndex = 0;
    flowGen = -999;
    pods.length = 0;
    friends.length = 0;
    activeSources = [];
    rogueFounders.length = 0;
    inkFounders.length = 0;
    inkCnt.fill(0); inkTotal = 0; nextInkId = 1;
    rogueCnt.fill(0); nextRogueId = 1;
    seamActive = 0;
    bState.fill(0); bHold.fill(0); bSrc.fill(0); bRad.fill(BC.R); bPow.fill(1);
    bWallH.fill(0); bMem.fill(0); bBorn.fill(0); bTend.fill(0);
    bInkLin.fill(0); bInkAge.fill(0);
    bRogueLin.fill(0); bRogueAge.fill(0);
    bSeam.fill(0); bSeamCool.fill(0);
    bNd.fill(2.0);
    for (let i = 0; i < WT; i++) bCol[i] = randSubstrate();
    updateFlowField();
  }

  function initConstellation() {
    // Organic archipelago hubs (podRimProb ~ 0.84: medium/fine pods cluster around macro hubs)
    const hubs = [];
    for (let m = 0; m < 9; m++) {
      const gx = WC * (0.12 + (m % 3) * 0.38 + (rnd() - 0.5) * 0.16);
      const gy = WR * (0.18 + Math.floor(m / 3) * 0.32 + (rnd() - 0.5) * 0.16);
      const p = spawnPod('macro', { x: gx, y: gy, forceEra: m % 5 });
      hubs.push({ x: p.anchors[0].x, y: p.anchors[0].y });
    }
    for (let k = 0; k < 14; k++) {
      if (hubs.length && rnd() < 0.84) {
        const h = hubs[k % hubs.length];
        const ang = rr(0, Math.PI * 2), dist = rr(22, 72) * scale;
        spawnPod('medium', { x: h.x + Math.cos(ang) * dist, y: h.y + Math.sin(ang) * dist, forceEra: (k + 1) % 5 });
      } else {
        spawnPod('medium', { forceEra: (k + 1) % 5 });
      }
    }
    for (let k = 0; k < 6; k++) {
      const h = hubs[k % hubs.length];
      const ang = rr(0, Math.PI * 2), dist = rr(18, 60) * scale;
      spawnPod('fine', { x: h.x + Math.cos(ang) * dist, y: h.y + Math.sin(ang) * dist, forceEra: (k + 2) % 5 });
    }

    const rogueZones = [[0.24, 0.68], [0.76, 0.32], [0.56, 0.54]];
    for (const [rx, ry] of rogueZones) {
      spawnPod('medium', {
        x: WC * (rx + (rnd() - 0.5) * 0.10),
        y: WR * (ry + (rnd() - 0.5) * 0.10),
        forceRogue: true,
      });
    }
    spawnPod('medium', { x: WC * (0.28 + rnd() * 0.08), y: WR * (0.36 + rnd() * 0.12), forceInk: true });
    spawnPod('medium', { x: WC * (0.64 + rnd() * 0.10), y: WR * (0.56 + rnd() * 0.12), forceInk: true });
  }

  function warmUp(steps = 75) {
    reset();
    initConstellation();
    for (let s = 0; s < steps; s++) stepEvolve({ runPods: true, fastWarm: true });
  }

  // Human tap or lasso: immediately injects real B-cell clonal sources (same physics as pods!)
  function applyHumanIndices(indices) {
    if (!indices || !indices.length) return 0;
    const n = indices.length;
    const isSmall = n <= 40;
    const rad = isSmall ? BC.R : Math.max(4, Math.round(BC.R * Math.sqrt(40 / n)));
    const hold = isSmall ? BC.HOLD_SMALL : BC.HOLD_BIG;
    for (const idx of indices) {
      if (idx < 0 || idx >= WT) continue;
      tapCell(idx, { radius: rad, power: 1.0, hold });
      bMem[idx] = Math.min(1, Math.max(bMem[idx], 0.5));
    }
    stats.humanCommits++;
    return n;
  }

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
      bHold[idx] = BC.STABLE_HOLD;
      bWallH[idx] = c.h;
      bBorn[idx] = evolveCount;
      bTend[idx] = evolveCount;
      loaded++;
    }
    initConstellation();
    return loaded;
  }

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
    initConstellation,
    warmUp,
    stepEvolve,
    applyHumanIndices,
    loadFromWallMap,
    renderToRgba,
    getMetrics,
    getThemeSatHues: () => getThemeSatHues(themeId),
  };
}
