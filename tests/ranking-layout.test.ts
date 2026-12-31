import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeScrollStep, rankingGridTarget } from '../src/components/ranking-layout';

test('grid targets prefer the slot under the pointer and fall back to the nearest slot', () => {
  const rects = [
    { left: 0, top: 0, width: 100, height: 150 },
    { left: 110, top: 0, width: 100, height: 150 },
    { left: 0, top: 160, width: 100, height: 150 },
  ];
  assert.equal(rankingGridTarget(rects, 0, 150, 70), 1);
  assert.equal(rankingGridTarget(rects, 0, 40, 200), 2);
  assert.equal(rankingGridTarget(rects, 0, 105, 75), 0);
  assert.equal(rankingGridTarget(rects, 1, 60, 600), 2);
  assert.equal(rankingGridTarget([undefined, undefined], 1, 10, 10), 1);
});

test('in a single-column list, a drop above, between or below rows picks the nearest row', () => {
  const rows = [0, 1, 2, 3].map((index) => ({ left: 16, top: 200 + index * 92, width: 380, height: 84 }));
  const x = 206;
  assert.equal(rankingGridTarget(rows, 3, x, 120), 0);
  assert.equal(rankingGridTarget(rows, 0, x, 900), 3);
  assert.equal(rankingGridTarget(rows, 3, x, 230), 0);
  assert.equal(rankingGridTarget(rows, 0, x, 290), 1);
  assert.equal(rankingGridTarget(rows, 0, x, 382), 2);
});

test('dragging near the edge of a list scrolls it, faster closer to the edge', () => {
  assert.equal(edgeScrollStep(400, 100, 700), 0);
  assert.equal(edgeScrollStep(180, 100, 700), 0);
  assert.equal(edgeScrollStep(140, 100, 700), -6);
  assert.equal(edgeScrollStep(660, 100, 700), 6);
  assert.equal(edgeScrollStep(20, 100, 700), -12);
  assert.equal(edgeScrollStep(900, 100, 700), 12);
  assert.equal(edgeScrollStep(100, 100, 100), 0);
});
