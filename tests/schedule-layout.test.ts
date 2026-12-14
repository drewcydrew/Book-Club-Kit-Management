import assert from 'node:assert/strict';
import test from 'node:test';
import { SCHEDULE_CLUB_WIDTH, scheduleCoverHeight, scheduleGridSizing, scheduleRowGap, scheduleRowHeight, scheduleStop } from '../src/components/schedule-layout';

test('desktop grid fits twelve complete cells after the club column', () => {
  for (const width of [1225, 1240, 1326, 1400]) {
    for (const density of ['covers', 'compact'] as const) {
      const { cellWidth, gap } = scheduleGridSizing(width, true, density);
      assert.ok(12 * (cellWidth + gap) <= width - SCHEDULE_CLUB_WIDTH);
    }
  }
});

test('grid sizing preserves mobile dimensions and bounds desktop covers', () => {
  assert.deepEqual(scheduleGridSizing(350, false), { cellWidth: 96, gap: 8 });
  assert.equal(scheduleGridSizing(900, true).cellWidth, 72);
  assert.equal(scheduleGridSizing(3000, true).cellWidth, 112);
  assert.equal(scheduleGridSizing(3000, true, 'compact').cellWidth, 190);
});

test('compact rows fit at least twice as many clubs as covers', () => {
  const step = (density: 'covers' | 'compact') => {
    const { cellWidth } = scheduleGridSizing(1240, true, density);
    return scheduleRowHeight(cellWidth, density) + scheduleRowGap(density);
  };
  assert.equal(step('compact'), 56);
  assert.ok(step('covers') >= 2 * step('compact'));
});

test('highlight stops fall inside their own cell in both densities', () => {
  for (const density of ['covers', 'compact'] as const) {
    const { cellWidth, gap } = scheduleGridSizing(1240, true, density);
    const rowHeight = scheduleRowHeight(cellWidth, density);
    const stop = scheduleStop(3, 5, cellWidth, gap, density);
    const left = 3 * (cellWidth + gap);
    const top = 5 * (rowHeight + scheduleRowGap(density));
    assert.ok(stop.x > left && stop.x < left + cellWidth);
    assert.ok(stop.y > top && stop.y < top + Math.max(rowHeight, scheduleCoverHeight(cellWidth, density)));
  }
});
