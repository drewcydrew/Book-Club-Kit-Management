import assert from 'node:assert/strict';
import test from 'node:test';
import { clubArchiveSummary } from '../src/domain/archive';
import { today } from '../src/domain/dates';
import { seed } from '../src/domain/seed';

test('club archive summary counts meetings per cycle, upcoming meetings and kits out on loan', () => {
  const data = seed();
  const now = today();
  const shift = (days: number) => new Date(Date.parse(`${now}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const cycle = { ...data.cycles[0], id: 'cy', name: 'Spring', slots: [
    { id: 'past', clubId: 'c1', month: shift(-10).slice(0, 7), meeting: shift(-10) },
    { id: 'soon', clubId: 'c1', month: shift(5).slice(0, 7), meeting: shift(5) },
    { id: 'other', clubId: 'c2', month: shift(5).slice(0, 7), meeting: shift(5) },
  ] };
  const assignment = (id: string, slotId: string, kitId: string, ready: string, meeting: string) =>
    ({ id, cycleId: 'cy', slotId, clubId: 'c1', kitId, ready, meeting, due: shift(30), locked: false });
  data.cycles = [cycle, { ...data.cycles[0], id: 'empty', slots: [] }];
  data.kits = data.kits.map((kit) => kit.id === 'k1' ? { ...kit, status: 'out', loan: { clubId: 'c1', ready: shift(-2), due: shift(30), assignmentId: 'a2' } } : kit);
  data.assignments = [assignment('a1', 'past', 'k2', shift(-30), shift(-10)), assignment('a2', 'soon', 'k1', shift(-2), shift(5))];
  const summary = clubArchiveSummary(data, 'c1');
  assert.deepEqual(summary.cycles.map((item) => [item.cycle.id, item.meetings, item.assignments.length]), [['cy', 2, 2]]);
  assert.equal(summary.upcoming, 1);
  assert.deepEqual(summary.kitsOut, [data.kits.find((kit) => kit.id === 'k1')?.barcode]);
  assert.deepEqual(clubArchiveSummary(data, 'nobody').cycles, []);
});
