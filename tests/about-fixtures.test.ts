/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { assignmentIssues } from '../src/domain/logic';
import { daysBetween } from '../src/domain/dates';
import type { Data } from '../src/domain/model';
import { build, featuredKit, snapshot } from '../scripts/about-screenshots/fixtures';

const built = build();

test('the About screenshots schedule every meeting with no flagged assignment', () => {
  const { shared, cycle } = built;
  assert.equal(shared.assignments.length, cycle.slots.length);
  const data: Data = {
    version: 1, library: shared.library, people: shared.people, memberships: shared.memberships, titles: shared.titles, kits: shared.kits,
    kitLabels: shared.kitLabels, clubs: shared.clubs.map((club) => ({ ...club, leaderId: '', history: [], membershipRevision: 1 })),
    cycles: shared.cycles, ballots: shared.ballots, assignments: shared.assignments, events: shared.events, selectedPersonId: 'admin',
  };
  const flagged = shared.assignments.filter((assignment) => assignmentIssues(data, assignment, shared.assignments.filter((other) => other.id !== assignment.id)).length > 0);
  assert.deepEqual(flagged, []);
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
