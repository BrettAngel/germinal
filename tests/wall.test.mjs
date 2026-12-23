import assert from 'node:assert/strict';
import test from 'node:test';
import * as W from '../lib/wall.js';
// codec round trip + rounding
assert.deepEqual(W.qToRgb(W.rgbToQ(255,255,255)), [255,255,255]);
assert.deepEqual(W.qToRgb(W.rgbToQ(0,0,0)), [0,0,0]);
const cells=[{i:0,l:1,q:W.rgbToQ(200,10,10)},{i:W.WT-1,l:3,q:32767},{i:12345,l:0,q:5}];
const d=W.decodeContrib(W.encodeContrib(cells));
assert.deepEqual(d.cells, cells); assert.equal(d.held, 2);
// rejects bad input
assert.equal(W.decodeContrib('gc1.!!!'), null);
assert.equal(W.decodeContrib('xx'), null);
assert.equal(W.decodeContrib(W.encodeContrib([{i:1,l:1,q:1},{i:1,l:1,q:1}])), null, 'duplicates');
assert.equal(W.decodeContrib('gc1.'+W.toB64(new Uint8Array([0x0F,0xFF,0xFF,0,0]))), null, 'index out of range');
// focus factor: tight > broad
assert.ok(W.focusFactor(200) > 0.95); assert.equal(W.focusFactor(W.TOLERANCE_CELLS*2), 0.15);
// merge, refresh, decay, wall round trip
const w=W.emptyWall(1000);
let s=W.mergeContrib(w,{cells:[{i:5,l:3,q:7}],held:1}); assert.equal(s.added,1);
const h0=w.cells.get(5).h; assert.ok(h0>=200);
W.mergeContrib(w,{cells:[{i:9,l:1,q:1}],held:1}); assert.equal(w.cells.get(5).h,h0-2,'each contribution ages the wall');
const broad={cells:[{i:6,l:1,q:9}],held:W.TOLERANCE_CELLS}; W.mergeContrib(w,broad);
assert.ok(w.cells.get(6).h < 15, 'generic selections start weak');
W.mergeContrib(w,{cells:[{i:6,l:1,q:11}],held:10}); assert.ok(w.cells.get(6).h>=70,'re-selecting refreshes'); assert.equal(w.cells.get(6).q,11);
W.mergeContrib(w,{cells:[{i:5,l:0,q:1}],held:0}); assert.equal(w.cells.get(5).q,7,'halo never overrides a hold');
const w2=W.decodeWall(W.encodeWall(w)); assert.equal(w2.t,1000); assert.deepEqual([...w2.cells.entries()],[...w.cells.entries()]);
W.decayWall(w2, 1000+60*100); assert.equal(w2.cells.get(5).h, w.cells.get(5).h-100);
W.decayWall(w2, 1000+60*400); assert.equal(w2.cells.size, 0, 'everything fades back to randomness');
// legacy seed
const u=new Uint16Array(W.WT); u[3]=0x8000|123; u[4]=55;
const lw=W.legacyToWall(W.toB64(new Uint8Array(u.buffer)), 1); assert.equal(lw.cells.size,1); assert.equal(lw.cells.get(3).q,123);
console.log('wall tests ok');

test('B-cell wall (gw2): colour-agnostic matured cells (l>=2); halved time-only fade; round-trips', () => {
  const q = W.rgbToQ(200, 40, 90), dark = W.rgbToQ(10, 12, 14);
  const c = W.matureOnly({ cells: [{ i: 1, l: 1, q }, { i: 2, l: 2, q }, { i: 3, l: 3, q }, { i: 4, l: 3, q: dark }, { i: 5, l: 0, q }], held: 4 });
  assert.deepEqual(c.cells.map(x => x.i), [2, 3, 4]);
  const w = W.emptyWallBcell(1000);
  W.mergeContribBcell(w, c);
  assert.equal(w.cells.get(2).h, W.BCELL.HOLD[2]); assert.equal(w.cells.get(3).h, W.BCELL.HOLD[3]); assert.equal(w.cells.get(4).h, W.BCELL.HOLD[3]);
  W.mergeContribBcell(w, { cells: [{ i: 2, l: 2, q }], held: 1 });       // same colour re-exposure reinforces
  assert.equal(w.cells.get(2).h, W.BCELL.HOLD[2] + W.BCELL.REINFORCE);
  const back = W.decodeWall(W.encodeWall(w));
  assert.equal(back.v, 2); assert.ok(W.encodeWall(w).startsWith('gw2.')); assert.equal(back.cells.size, 3);
  W.decayWall(back, 1000 + 60 * 4 * 10);                                // 40 h at 0.25/h = 10 units (halved waning)
  assert.equal(back.cells.get(3).h, W.BCELL.HOLD[3] - 10);
  assert.ok(W.encodeWall(W.emptyWall(0)).startsWith('gw1.'));           // gw1 untouched
});
