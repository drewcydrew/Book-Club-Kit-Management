import assert from 'node:assert/strict';
import test from 'node:test';
import { changedSlotIds, describeChange, scheduleDiff } from '../src/domain/schedule-diff';

const slot = (id: string, month: string, meeting: string | null) => ({ id, clubId: 'c1', month, meeting });
const assignment = (slotId: string, kitId: string, extra: Partial<{ ready: string; due: string; locked: boolean }> = {}) =>
  ({ slotId, kitId, ready: '2027-01-01', due: '2027-02-01', locked: false, ...extra });

test('scheduleDiff lists meeting and assignment changes per meeting, matching the server', () => {
  const before = {
    slots: [slot('s1', '2027-01', '2027-01-20'), slot('s2', '2027-02', null), slot('s3', '2027-03', null)],
    assignments: [assignment('s1', 'k1'), assignment('s2', 'k2')],
  };
  const after = {
    slots: [slot('s1', '2027-01', '2027-01-20'), slot('s2', '2027-02', '2027-02-10'), slot('s4', '2027-04', null)],
    assignments: [assignment('s1', 'k3', { locked: true, due: '2027-02-05' }), assignment('s4', 'k1')],
  };
  const changes = scheduleDiff(before, after);
  assert.deepEqual(changes.map(({ slotId, change }) => `${slotId}:${change}`), [
    's1:kitChanged', 's1:loanDatesChanged', 's1:locked', 's2:meetingMoved', 's2:assignmentRemoved', 's3:meetingRemoved', 's4:meetingAdded', 's4:assignmentAdded',
  ]);
  assert.deepEqual([...changedSlotIds(changes)].sort(), ['s1', 's2', 's4']);
  assert.deepEqual(scheduleDiff(before, before), []);
  const name = (kitId: string) => `Kit ${kitId}`;
  assert.equal(describeChange(changes[0], name), 'Kit k1 replaced by Kit k3');
  assert.match(describeChange(changes[3], name), /^Meeting moved from 2027-02 to /);
  assert.equal(describeChange(changes[5], name), 'Meeting in 2027-03 removed');
  assert.equal(describeChange({ slotId: 'x', clubId: 'c1', month: '2027-01', change: 'assignmentRemoved', kitId: 'k9', locked: true }, name), 'Kit k9 unassigned (was locked)');
});

test('checkpoint reasons read as plain language', async () => {
  const { checkpointReason } = await import('../src/domain/checkpoint-reason');
  assert.equal(checkpointReason({ reason: 'before_publish', label: null }), 'Before publishing');
  assert.equal(checkpointReason({ reason: 'before_club_archive', label: 'Riverside Readers' }), 'Before Riverside Readers was archived');
  assert.equal(checkpointReason({ reason: 'manual', label: 'Term 2' }), 'Saved checkpoint: Term 2');
  assert.equal(checkpointReason({ reason: 'something_new', label: null }), 'something new');
});
