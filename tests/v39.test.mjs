import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createV39Engine, V39_THEMES, V39_THEME_ORDER, hueDist } from '../lib/v39-engine.js';
import { validateTheme } from '../lib/validate.js';

test('all 4 v39 themes have distinct valid preview wall keys', () => {
  const keys = new Set();
  for (const id of V39_THEME_ORDER) {
    const def = V39_THEMES[id];
    assert.ok(def, 'theme defined: ' + id);
    assert.ok(def.wallKey.startsWith('v39-'), 'wallKey prefixed with v39-');
    assert.ok(!keys.has(def.wallKey), 'unique wallKey: ' + def.wallKey);
    keys.add(def.wallKey);
    const v = validateTheme(def.wallKey);
    assert.equal(v.ok, true, 'validateTheme accepts ' + def.wallKey);
  }
  assert.equal(keys.size, 4);
});

test('all 4 themes warm up with porous charcoal ink and contrasting rogue pops', () => {
  for (const id of V39_THEME_ORDER) {
    const eng = createV39Engine({ theme: id, WC: 300, WR: 220 });
    eng.warmUp(75);
    const m = eng.getMetrics();
    assert.ok(m.livelyPct >= 8 && m.livelyPct <= 45, id + ' livelyPct in range: ' + m.livelyPct);
    assert.ok(m.inkPx > 0, id + ' has porous ink marks');
    assert.ok(m.inkPorosityPct >= 60, id + ' ink porosity airy (>=60%): ' + m.inkPorosityPct);
    assert.ok(m.inkPct <= 1.0, id + ' ink share restrained: ' + m.inkPct);
    assert.ok(m.rogueFounders >= 2, id + ' has >= 2 rogue pops: ' + m.rogueFounders);
    assert.ok(m.roguePx > 0, id + ' has live rogue pixels');
    if (id !== 'anything') {
      const sat = eng.getThemeSatHues();
      for (const rh of m.rogueHues) {
        const minDiff = Math.min(...sat.map(sh => hueDist(rh, sh)));
        assert.ok(minDiff >= 24, id + ' rogue hue contrasts host palette (' + minDiff.toFixed(1) + ' deg)');
      }
    }
  }
});

test('v39 clonal exhaustion turnover loosens old mega-cluster interiors', () => {
  const eng = createV39Engine({ theme: 'love', WC: 180, WR: 132 });
  eng.warmUp(45);
  for (let k = 0; k < 230; k++) eng.stepEvolve({ runPods: true });
  const m = eng.getMetrics();
  assert.ok(m.stats.exhaustLoosened > 0, 'clonal exhaustion loosened old interiors: ' + m.stats.exhaustLoosened);
});

test('human tap/lasso injection commits cleanly without crashing or jumping canvas', () => {
  const eng = createV39Engine({ theme: 'coastal', WC: 300, WR: 220 });
  eng.warmUp(40);
  const before = eng.getMetrics().livelyPct;
  const tapIndices = [110 * 300 + 150, 110 * 300 + 151, 111 * 300 + 150];
  const n = eng.applyHumanIndices(tapIndices);
  assert.equal(n, 3);
  eng.stepEvolve({ runPods: true });
  const after = eng.getMetrics();
  assert.equal(after.stats.humanCommits, 1);
  assert.ok(Math.abs(after.livelyPct - before) < 15, 'smooth local evolution without full-canvas jump');
});

test('full 900x660 stepEvolve runs smoothly for real-time browser frame rates', () => {
  const eng = createV39Engine({ theme: 'coastal', WC: 900, WR: 660 });
  eng.warmUp(10);
  const t0 = performance.now();
  for (let k = 0; k < 3; k++) eng.stepEvolve({ runPods: true });
  const avgMs = (performance.now() - t0) / 3;
  assert.ok(avgMs < 150, '900x660 stepEvolve fast enough for real-time UI: ' + avgMs.toFixed(1) + 'ms');
});

test('app.html inline scripts parse cleanly and contain no hardcoded Supabase URLs', () => {
  const html = fs.readFileSync(new URL('../app.html', import.meta.url), 'utf8');
  assert.ok(html.includes('germinal-v39-live-preview-v2-true-bcell-immediate'), 'v39 v2 marker present');
  assert.ok(html.includes('v39Flashes'), 'immediate-effect selection flash present');
  assert.ok(html.includes('body.v39-live #evoBtn'), 'two-stage Evolve hidden in v39-live');
  assert.ok(html.includes('image-rendering:pixelated'), 'nearest-neighbour pixelated rendering enforced');
  assert.ok(html.includes("selectV39Theme('coastal')"), 'Coastal pill present');
  assert.ok(html.includes("selectV39Theme('love')"), 'Love pill present');
  assert.ok(html.includes("selectV39Theme('seasons')"), 'Four Seasons pill present');
  assert.ok(html.includes("selectV39Theme('anything')"), 'Anything Goes pill present');
  assert.ok(!/supabase\.co/i.test(html), 'no hardcoded Supabase URL in app.html');
  assert.ok(!/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9/i.test(html), 'no hardcoded JWT key in app.html');

  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .filter(m => !/src=/.test(m[0].slice(0, m[0].indexOf('>'))))
    .map(m => m[1]);
  assert.ok(scripts.length >= 1, 'inline scripts found');
  for (const s of scripts) {
    // Syntax check every inline script
    new Function(s);
  }
});
