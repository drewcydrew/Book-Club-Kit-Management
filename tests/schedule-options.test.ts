/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { seed } from '../src/domain/seed';
import { bySeverity, compareScheduleTitles, difficultReason, difficultyScore, filterScheduleTitleGroups, kitTier, previewScheduleKit, scheduleTitleGroups, titleReason, titleTier } from '../src/domain/schedule-options';
import type { Assignment } from '../src/domain/model';

function fixture() {
  const data = seed();
  const cycle = data.cycles[0];
  cycle.startsOn = '2026-01-01'; cycle.endsOn = '2026-03-31'; cycle.deadline = '2025-12-01';
  cycle.slots = [
    { id: 's1', clubId: 'c1', month: '2026-01', meeting: '2026-01-10' },
    { id: 's2', clubId: 'c1', month: '2026-02', meeting: '2026-02-10' },
    { id: 's3', clubId: 'c2', month: '2026-01', meeting: '2026-01-25' },
  ];
  const current: Assignment = { id: 'a1', cycleId: cycle.id, slotId: 's1', clubId: 'c1', kitId: 'k1',
    ready: '2026-01-01', meeting: '2026-01-10', due: '2026-01-31', locked: false };
  const duplicate: Assignment = { ...current, id: 'a2', slotId: 's2', kitId: 'k3',
    ready: '2026-02-01', meeting: '2026-02-10', due: '2026-02-28' };
  const other: Assignment = { ...current, id: 'a3', cycleId: 'other', slotId: 'other-slot', clubId: 'c2', kitId: 'k2',
    ready: '2026-01-25', meeting: '2026-01-25', due: '2026-02-01' };
  data.cycles.push({ ...cycle, id: 'other', slots: [{ id: 'other-slot', clubId: 'c2', month: '2026-01', meeting: '2026-01-25' }] });
  data.assignments = [current, duplicate, other];
  return { data, cycle, slot: cycle.slots[0], current, duplicate, other };
}

test('title groups prioritize unused ranked titles, retain assigned priorities and show missing kits', () => {
  const { data, cycle, slot } = fixture();
  const noKit = { ...data.titles[0], id: 'no-kit', name: 'No kit title' };
  data.titles.push(noKit);
  cycle.finalized.c1 = ['t2', 't1', 'no-kit', 't4'];
  const groups = scheduleTitleGroups(data, cycle, slot, data.assignments);
  assert.deepEqual(groups.map((group) => group.titleId), ['t1', 'no-kit', 't4', 't2', 't3']);
  assert.equal(groups.find((group) => group.titleId === 't2')?.alreadyAssigned, true);
  assert.equal(groups.find((group) => group.titleId === 'no-kit')?.kits.length, 0);
  assert.deepEqual(groups.find((group) => group.titleId === 't1')?.kits.map((kit) => kit.id), ['k1', 'k2']);
  assert.deepEqual(filterScheduleTitleGroups(groups, 'KIT-102 WEST').map((group) => group.titleId), ['t1']);
  cycle.finalized.c1 = [];
  assert.ok(scheduleTitleGroups(data, cycle, slot, data.assignments).every((group) => group.rank === null));
  delete cycle.finalized.c1;
  assert.ok(scheduleTitleGroups(data, cycle, slot, data.assignments).some((group) => group.rank !== null));
});

test('kit previews replace the current slot and preserve its loan window when checking other clubs', () => {
  const { data, cycle, slot, current, other } = fixture();
  data.library = { ...data.library, bufferDays: 0 };
  Object.assign(other, { cycleId: cycle.id, slotId: 's3' });
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const preview = (kitId: string, meeting = current.meeting, stale = false) =>
    previewScheduleKit(data, cycle, slot, meeting, current, kits.get(kitId)!, [current, other], stale, kits, titles);
  assert.equal(preview('k1').state, 'warning');
  assert.match(preview('k1').messages.join(' '), /longer than the 28 days loan period/);
  assert.match(preview('k2').messages.join(' '), /before it is back/);
  assert.ok((preview('k2').gap ?? 0) < 0);
  assert.equal(preview('k1', 'bad-date').state, 'unknown');
  assert.equal(preview('k1', current.meeting, true).state, 'unknown');
  other.due = 'invalid';
  assert.equal(preview('k2').state, 'unknown');
  other.due = '2026-02-01';
  data.kits.find((kit) => kit.id === 'k1')!.status = 'unavailable';
  data.clubs.find((club) => club.id === 'c1')!.history.push('t1');
  const warnings = preview('k1').messages.join(' ');
  assert.match(warnings, /unavailable/);
  assert.match(warnings, /already read/);
  titles.delete('t1');
  assert.equal(preview('k1').state, 'unknown');
});

test('kit previews flag duplicate titles in the local proposal, even when other clubs are hidden', () => {
  const { data, cycle, slot, current, duplicate } = fixture();
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const preview = previewScheduleKit(data, cycle, slot, current.meeting, current, kits.get('k3')!,
    [current, duplicate], false, kits, titles);
  assert.match(preview.messages.join(' '), /already has "A Map of Small Things" in this schedule/);
  const hidden: Assignment = { ...current, id: 'hidden', slotId: 's3', clubId: 'c2', kitId: 'k2', meeting: '2026-01-25' };
  const conflict = previewScheduleKit(data, cycle, slot, current.meeting, current, kits.get('k2')!,
    [current, hidden], false, kits, titles);
  assert.match(conflict.messages.join(' '), /before it is back/);
  const missingKit = { ...duplicate, kitId: 'missing' };
  assert.equal(previewScheduleKit(data, cycle, slot, current.meeting, current, kits.get('k1')!,
    [current, missingKit], false, kits, titles).state, 'unknown');
});

test('changing a flexible meeting date recalculates its loan window', () => {
  const { data, cycle, slot, current, other } = fixture();
  slot.meeting = null;
  data.clubs[0].pickupOffsetDays = -7;
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const preview = previewScheduleKit(data, cycle, slot, '2026-01-05', current, kits.get('k2')!,
    [current, other], false, kits, titles);
  assert.match(preview.messages.join(' '), /loan from pickup to return is 42 days/);
});

test('kit previews accept a meeting added locally to a cycle the saved data does not yet contain', () => {
  const { data, cycle, current, other } = fixture();
  const local = { ...cycle, slots: [...cycle.slots, { id: 'new-slot', clubId: 'c1', month: '2026-03', meeting: '2026-03-10' }] };
  const slot = local.slots[3];
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const preview = previewScheduleKit(data, local, slot, '2026-03-10', undefined, kits.get('k2')!,
    [current, other], false, kits, titles);
  assert.notEqual(preview.state, 'unknown');
  assert.doesNotMatch(preview.messages.join(' '), /unavailable/);
});

test('kit previews use a same-cycle assignment moved locally, not its saved meeting', () => {
  const { data, cycle, slot, current, duplicate } = fixture();
  const local = { ...cycle, slots: cycle.slots.map((item) => item.id === 's2' ? { ...item, meeting: '2026-02-15' } : item) };
  const movedDuplicate = { ...duplicate, meeting: '2026-02-15' };
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const preview = previewScheduleKit(data, local, slot, current.meeting, current, kits.get('k3')!,
    [current, movedDuplicate], false, kits, titles);
  assert.match(preview.messages.join(' '), /already has "A Map of Small Things" in this schedule/);
});


test('title tiers: available when any kit is clear, difficult when all kits conflict, impossible otherwise', () => {
  const clear = { state: 'clear' as const, messages: [] };
  const warning = { state: 'warning' as const, messages: ['conflict'] };
  const unknown = { state: 'unknown' as const, messages: ['unavailable'] };
  assert.equal(kitTier(clear), 'available');
  assert.equal(kitTier(warning), 'difficult');
  assert.equal(kitTier(unknown), 'impossible');
  assert.equal(titleTier([warning, clear]), 'available');
  assert.equal(titleTier([warning, warning]), 'difficult');
  assert.equal(titleTier([warning, unknown]), 'difficult');
  assert.equal(titleTier([unknown]), 'impossible');
  assert.equal(titleTier([]), 'impossible');
});

test('difficult titles order from largest gap to overlaps, with unmeasured titles last', () => {
  const kit = (gap?: number) => ({ state: 'warning' as const, messages: [], gap });
  const titles: Record<string, ReturnType<typeof kit>[]> = { a: [kit(-4), kit(2)], b: [kit(-1)], c: [kit()], d: [kit(10)] };
  assert.equal(difficultyScore(titles.a), 2);
  assert.equal(difficultyScore(titles.c), null);
  const ordered = Object.keys(titles).sort((x, y) => bySeverity(difficultyScore(titles[x]), difficultyScore(titles[y])));
  assert.deepEqual(ordered, ['d', 'a', 'b', 'c']);
});

test('title picker order puts available titles first on every tab, then difficult, then not possible', () => {
  const item = (name: string, tier: 'available' | 'difficult' | 'impossible', rank: number | null, score: number | null = null) => ({ name, tier, rank, score });
  const items = [
    item('unranked difficult', 'difficult', null, 3),
    item('not possible', 'impossible', 1),
    item('unranked available', 'available', null),
    item('ranked difficult', 'difficult', 2, 5),
    item('ranked available', 'available', 1),
  ];
  assert.deepEqual([...items].sort(compareScheduleTitles).map((entry) => entry.name),
    ['ranked available', 'unranked available', 'ranked difficult', 'unranked difficult', 'not possible']);
});

test('title reasons are null only for available titles, so every difficult or impossible title explains itself', () => {
  const group = { titleId: 't', title: undefined, rank: null, alreadyAssigned: false, kits: [] };
  assert.equal(titleReason(group, 'available', [], null), null);
  assert.equal(titleReason(group, 'impossible', [], null), 'This title is missing from the library.');
  assert.match(titleReason(group, 'difficult', [{ state: 'warning', messages: [], gap: 4 }], 4) ?? '', /^Every kit has a conflict\./);
});

test('a skipped-month slot explains a long loan with its days, not a generic conflict', () => {
  const { data, cycle } = fixture();
  Object.assign(cycle, { startsOn: '2026-12-01', endsOn: '2027-02-28', deadline: '2026-11-01' });
  cycle.slots = [
    { id: 's0', clubId: 'c1', month: '2026-12', meeting: '2026-12-10' },
    { id: 'sj', clubId: 'c1', month: '2027-01', meeting: null },
    { id: 's2', clubId: 'c1', month: '2027-02', meeting: '2027-02-10' },
  ];
  data.assignments = [];
  const serverData = { ...data, cycles: data.cycles.map((item) => item.id === cycle.id
    ? { ...item, slots: item.slots.filter((slot) => slot.id !== 'sj') } : item) };
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const previews = data.kits.map((kit) => previewScheduleKit(serverData, cycle, cycle.slots[1], '2027-01-14', undefined, kit,
    data.assignments, false, kits, titles));
  assert.equal(difficultyScore(previews), null);
  assert.match(difficultReason(previews, null), /49 days/);
});
