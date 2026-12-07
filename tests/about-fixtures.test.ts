/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { daysBetween } from '../src/domain/dates';
import { build, buildClubShareShowcase, buildHighlightShowcase, buildPreferenceDemoShowcase, clubSchedule, featuredKit, flaggedAssignments, snapshot } from '../scripts/about-screenshots/fixtures';

const built = build();

test('the About screenshots schedule every meeting with no flagged assignment', () => {
  const { shared, cycle } = built;
  assert.equal(shared.assignments.length, cycle.slots.length);
  assert.deepEqual(flaggedAssignments(shared), []);
  // Over-length loans are drawn as amber warnings in the kit calendar, which a marketing screenshot should not show.
  const allowed = shared.library.loanDays + shared.library.bufferDays;
  assert.deepEqual(shared.assignments.filter((assignment) => daysBetween(assignment.ready, assignment.due) > allowed), []);
  assert.deepEqual(built.problems.filter((problem) => !problem.includes('improvement was limited')), []);
  assert.ok(featuredKit(built).barcode.startsWith('HBR-'));
});

test('the real-book snapshot keeps only catalogue fields and a usable cover for every title', () => {
  const allowed = ['name', 'author', 'isbn', 'pages', 'genre', 'publisher', 'datePublished', 'largePrint', 'audio', 'coverUrl', 'popularity'];
  assert.equal(snapshot.length, 40);
  for (const item of snapshot) {
    assert.deepEqual(Object.keys(item).filter((key) => !allowed.includes(key)), [], item.name);
    assert.match(item.isbn, /^\d{10}(\d{3})?$/);
    assert.match(item.coverUrl, /^https:\/\/images\.isbndb\.com\//);
    assert.ok(item.name && item.author);
  }
  assert.equal(new Set(snapshot.map((item) => item.isbn)).size, snapshot.length);
});

test('the club share video shows a full-year overview for one club with no flagged assignment', () => {
  const { built: showcase, clubId } = buildClubShareShowcase();
  assert.equal(showcase.cycle.status, 'published');
  assert.deepEqual(flaggedAssignments(showcase.shared), []);
  const schedule = clubSchedule(showcase, clubId)!;
  assert.equal(new Set(schedule.assignments.map((assignment) => assignment.due.slice(0, 7))).size, 12);
});

test('the preference demo member has a draft ballot with at least one title left to rank', () => {
  const { built: showcase, memberId, clubId } = buildPreferenceDemoShowcase();
  assert.equal(showcase.cycle.status, 'drafted');
  const ballot = showcase.shared.ballots.find((item) => item.personId === memberId && item.clubId === clubId)!;
  assert.ok(ballot.ranking.length > 0);
  assert.ok(ballot.ranking.length < showcase.shared.titles.length);
});

test('the highlight video schedule has exactly one clash, on a title read by several clubs', () => {
  const { built: showcase, showcase: info } = buildHighlightShowcase();
  assert.equal(showcase.cycle.status, 'published');
  assert.equal(showcase.shared.assignments.length, showcase.cycle.slots.length);
  const flagged = flaggedAssignments(showcase.shared);
  assert.equal(flagged.length, 2);
  assert.deepEqual([...new Set(flagged.map((assignment) => assignment.kitId))].length, 1);
  assert.ok(info.clubCount >= 3 && info.clubCount <= 5);
  assert.equal(info.clubs.length, info.clubCount);
  assert.ok(info.clash.gapDays >= 0 && info.clash.gapDays <= showcase.shared.library.bufferDays);
  assert.notEqual(info.clash.returning, info.clash.collecting);
  // The default fixtures behind the five screenshots are unaffected.
  assert.deepEqual(flaggedAssignments(build().shared), []);
});
