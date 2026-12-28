/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { seed } from '../src/domain/seed';
import {
  activatePlan, ApiError, createPlan, duplicatePlan, openVoting, previewActivation, savePlan, validateDraft, deleteClub, deleteCycle, deleteUser, deleteAccountData, deleteMemberDetails, loadAccountDeletion, finalizeRanking, loadLeaderReview, loadShared, loadUsers, loadView, previewClubDeletion, saveBallot, saveEvent,
  saveHistory, saveMemberships, saveSchedule, saveSettings, saveUser, previewKitLabelDeletion, setApiAuthentication, setApiLibraryService, setApiDeviceSession,
} from '../src/state/api';

const demo = seed();
const payload = {
  people: demo.people,
  memberships: demo.memberships,
  membershipRevisions: demo.clubs.map((club) => ({ clubId: club.id, revision: club.membershipRevision })),
  cycles: demo.cycles,
  ballots: demo.ballots,
  assignments: demo.assignments,
  library: demo.library,
  events: demo.events,
  history: [{ clubId: 'c1', titles: ['t4'] }],
  titles: demo.titles.map((title) => ({ ...title, revision: 1 })),
  kits: demo.kits.map((kit) => ({ ...kit, revision: 1 })),
  kitLabels: demo.kitLabels,
  clubs: demo.clubs.map(({ leaderId: _leaderId, history: _history, membershipRevision: _membershipRevision, ...club }) => club),
  links: [],
};

test('authenticated requests attach tokens only over secure API connections', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  let calls = 0;
  let invalidated = '';
  setApiAuthentication(async () => 'firebase-token', (token) => { invalidated = token; });
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer firebase-token');
    return new Response(JSON.stringify({ error: 'Session expired.' }), { status: 401 });
  };
  try {
    process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
    await assert.rejects(loadUsers(), /Session expired/);
    assert.equal(invalidated, 'firebase-token');
    process.env.EXPO_PUBLIC_API_URL = 'http://remote.example';
    await assert.rejects(loadUsers(), /HTTPS/);
    assert.equal(calls, 1);
  } finally {
    setApiAuthentication(null, null);
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('a member session is sent when no account is signed in, and ends when the server refuses it', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const sent: (string | null)[] = [];
  let status = 200;
  let ended = '';
  globalThis.fetch = async (_input, init) => {
    sent.push(new Headers(init?.headers).get('Authorization'));
    return new Response(JSON.stringify(status === 200 ? demo.people : { error: 'Join again.' }), { status });
  };
  try {
    setApiDeviceSession({ kind: 'Member', token: 'member-token', onEnded: (message) => { ended = message; } });
    await loadUsers();
    setApiAuthentication(async () => 'firebase-token', null);
    await loadUsers();
    assert.deepEqual(sent, ['Member member-token', 'Bearer firebase-token']);
    status = 401;
    await assert.rejects(loadUsers(), /Join again/);
    assert.equal(ended, '');
    setApiAuthentication(null, null);
    await assert.rejects(loadUsers(), /Join again/);
    assert.equal(ended, 'Join again.');
    setApiDeviceSession({ kind: 'Guest', token: 'guest-token', onEnded: () => undefined });
    status = 200;
    await loadUsers();
    assert.equal(sent.at(-1), 'Guest guest-token');
  } finally {
    setApiAuthentication(null, null);
    setApiDeviceSession(null);
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('a pending request retains the library selected when it started', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  let release: (token: string) => void = () => {};
  setApiAuthentication(() => new Promise((resolve) => { release = resolve; }), null);
  setApiLibraryService('first');
  globalThis.fetch = async (_input, init) => {
    assert.equal(new Headers(init?.headers).get('X-Library-Service-Id'), 'first');
    return new Response(JSON.stringify(demo.people), { status: 200 });
  };
  try {
    const pending = loadUsers();
    setApiLibraryService('second');
    release('firebase-token');
    await pending;
  } finally {
    setApiLibraryService('');
    setApiAuthentication(null, null);
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('bootstrap and scoped loaders request only the chosen resources and validate their identities', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    const result = path === '/api/users' ? demo.people :
      path.endsWith('/review') ? [demo.ballots[0]] : { ...payload, people: [demo.people.find((person) => person.id === 'p3')] };
    return new Response(JSON.stringify(result), { status: 200 });
  };
  try {
    assert.equal((await loadUsers()).length, demo.people.length);
    assert.equal((await loadView('p3', 'home')).people[0].id, 'p3');
    const ballot = demo.ballots[0];
    assert.deepEqual(await loadLeaderReview('p3', ballot.clubId, ballot.cycleId), [ballot]);
    assert.deepEqual(paths, ['/api/users', '/api/users/p3/views/home',
      `/api/users/p3/clubs/${ballot.clubId}/cycles/${ballot.cycleId}/review`]);
    await assert.rejects(loadView('p4', 'home'), /invalid user/);
    await assert.rejects(loadLeaderReview('p3', 'other', ballot.cycleId), /invalid leader review/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('shared loader validates shared users, memberships, cycles and catalog response shapes', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const paths: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    paths.push(url.pathname);
    return new Response(JSON.stringify(payload), { status: 200 });
  };
  try {
    const result = await loadShared();
    assert.equal(result.people.length, 6);
    assert.equal(result.memberships.length, 4);
    assert.equal(result.cycles[0].slots.length, 4);
    assert.equal(result.clubs[0].revision, 1);
    assert.deepEqual(paths, ['/api/shared']);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('shared loader rejects a snapshot missing catalog records', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const { titles: _titles, ...incomplete } = payload;
  globalThis.fetch = async () => new Response(JSON.stringify(incomplete), { status: 200 });
  try {
    await assert.rejects(loadShared(), /invalid data for \/api\/shared/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('title labels and deletion previews reject malformed server data', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const label = { id: 'g', category: 'genre' as const, name: 'Mystery', revision: 1 };
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({ ...payload,
      titles: [{ ...payload.titles[0], labelIds: 'invalid' }] }), { status: 200 });
    await assert.rejects(loadShared(), /invalid data/);
    globalThis.fetch = async () => new Response(JSON.stringify({ label, kitCount: 0, token: 'a'.repeat(64) }), { status: 200 });
    await assert.rejects(previewKitLabelDeletion(label), /invalid label deletion preview/);
    globalThis.fetch = async () => new Response(JSON.stringify({ label, kitCount: 0, titleCount: 1, token: 'a'.repeat(64) }), { status: 200 });
    assert.equal((await previewKitLabelDeletion(label)).titleCount, 1);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('club deletion previews and confirms the current revision and token', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const calls: { path: string; method: string | undefined; body: Record<string, unknown>; revision: string | null }[] = [];
  const preview = { token: 'a'.repeat(64), club: { id: 'club 1', name: 'Club', revision: 3 },
    counts: { memberships: 1, kitLinks: 0, history: 0, ballots: 1, ballotMarks: 2, finalizedGroups: 0,
      finalizedRankings: 0, slots: 1, assignments: 1, lockedAssignments: 1 },
    cycles: [{ id: 'cycle', name: 'Cycle', active: true, slots: 1, assignments: 1, remainingSlots: 0 }],
    affectedKits: [{ id: 'kit', barcode: 'KIT-1', status: 'out' }] };
  globalThis.fetch = async (input, init) => {
    calls.push({ path: new URL(String(input)).pathname, method: init?.method,
      body: JSON.parse(String(init?.body)) as Record<string, unknown>, revision: new Headers(init?.headers).get('If-Match') });
    return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify(preview), { status: 200 });
  };
  try {
    const result = await previewClubDeletion('club 1', 3);
    assert.deepEqual(result, preview);
    await deleteClub('club 1', 3, result.token);
    assert.deepEqual(calls, [
      { path: '/api/clubs/club%201/deletion-preview', method: 'POST', body: { revision: 3 }, revision: null },
      { path: '/api/clubs/club%201', method: 'DELETE', body: { token: preview.token, acknowledge: true }, revision: '3' },
    ]);
    globalThis.fetch = async () => new Response(JSON.stringify({ ...preview, counts: {} }), { status: 200 });
    await assert.rejects(previewClubDeletion('club 1', 3), /invalid club deletion preview/);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Details changed.' }), { status: 409 });
    await assert.rejects(deleteClub('club 1', 3, result.token), /Details changed/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('ballot and schedule writes target cycle-scoped endpoints and carry revisions', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (input, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const path = new URL(String(input)).pathname;
    requests.push({ path, body });
    const response = path.endsWith('/ballots/p3')
      ? { cycleId: 'cycle1', clubId: 'c1', personId: 'p3', marks: { t1: 'selected' }, ranking: ['t1'], revision: 2 }
      : { revision: 3 };
    return new Response(JSON.stringify(response), { status: 200 });
  };
  try {
    const ballot = { cycleId: 'cycle1', clubId: 'c1', personId: 'p3', marks: { t1: 'selected' as const }, ranking: ['t1'], revision: 1 };
    const saved = await saveBallot(ballot);
    assert.equal(saved.revision, 2);
    await saveSchedule('cycle1', [], 2, false);
    assert.equal(requests[0].path, '/api/cycles/cycle1/clubs/c1/ballots/p3');
    assert.equal(requests[0].body.revision, 1);
    assert.equal(requests[1].path, '/api/cycles/cycle1/schedule');
    assert.equal(requests[1].body.revision, 2);
    assert.equal(requests[1].body.publish, false);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('stale server responses expose actionable API conflict errors', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Revision conflict; refresh and retry.' }), { status: 409 });
  try {
    await assert.rejects(loadShared(), /Revision conflict/);
    const error = new ApiError('Revision conflict', 409);
    assert.equal(error.status, 409);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('checking a draft sends its revision and validates the warnings', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  globalThis.fetch = async () => new Response(JSON.stringify({ token: 'token', warnings: [{ slotId: 's1', issue: { kind: 'kitUnavailable', kitId: 'k1' } }] }), { status: 200 });
  try {
    assert.equal((await validateDraft('cycle1', 2)).warnings[0].slotId, 's1');
    globalThis.fetch = async () => new Response(JSON.stringify({ token: 'token', warnings: [{ slotId: 1 }] }), { status: 200 });
    await assert.rejects(validateDraft('cycle1', 2), /invalid schedule validation/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('voting, duplicating and activating a plan send its revision and validate the answer', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  const preview = { planId: 'cycle1', planRevision: 4, hasDraft: false, meetings: 2, unassigned: 0, upcomingMeetings: 2, firstMeeting: '2027-01-10',
    replaces: null, kitsOut: [], warnings: [], token: 'a'.repeat(64) };
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    requests.push({ path, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(path.endsWith('/preview') ? preview : { ...demo.cycles[0], revision: 5 }), { status: 200 });
  };
  try {
    assert.equal((await openVoting('cycle1', 4, '2027-01-31', true)).revision, 5);
    assert.deepEqual([requests[0].body.revision, requests[0].body.deadline, requests[0].body.replace], [4, '2027-01-31', true]);
    await duplicatePlan('cycle1', 4, { mode: 'same', name: 'Copy' });
    assert.deepEqual([requests[1].body.revision, requests[1].body.mode, requests[1].body.name], [4, 'same', 'Copy']);
    await activatePlan(await previewActivation('cycle1', 4));
    assert.equal(requests[2].path, '/api/cycles/cycle1/activate/preview');
    assert.deepEqual(requests[3], { path: '/api/cycles/cycle1/activate', body: { revision: 4, token: preview.token, acknowledge: true } });
    globalThis.fetch = async () => new Response(JSON.stringify({ revision: 5 }), { status: 200 });
    await assert.rejects(openVoting('cycle1', 4, '2027-01-31', false), /invalid/);
    await assert.rejects(previewActivation('cycle1', 4), /invalid activation preview/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('shared user, membership, cycle, settings, history and circulation APIs use revisions and scoped routes', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const requests: { method: string; path: string; body: Record<string, unknown> | null; revision: string | null }[] = [];
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
    requests.push({ method: init?.method ?? 'GET', path, body, revision: new Headers(init?.headers).get('If-Match') });
    const response = path === '/api/users/p3' && init?.method === 'PUT'
      ? { id: 'p3', name: 'Casey', role: 'member', revision: 2 }
      : path === '/api/cycles/cycle1' && init?.method === 'PUT'
        ? { ...demo.cycles[0], revision: 2 }
        : path === '/api/cycles' && init?.method === 'POST'
          ? { ...demo.cycles[0], id: 'new-cycle', name: 'New', active: false, votingOpen: false, wasActive: false, slots: [], revision: 2 }
        : path.endsWith('/events')
          ? { revision: 2, status: 'out' } : { revision: 2 };
    return new Response(JSON.stringify(response), { status: 200 });
  };
  try {
    const person = await saveUser({ id: 'p3', name: 'Casey', role: 'member', revision: 1 });
    assert.equal(person.revision, 2);
    await saveMemberships('c1', [{ personId: 'p3', clubId: 'c1', leader: true }], 1);
    const createdCycle = await createPlan({ id: 'new-cycle', name: 'New', startsOn: '2026-04-01', endsOn: '2026-12-31', slots: [] });
    await savePlan({ ...demo.cycles[0], revision: 1 });
    await finalizeRanking('cycle1', 'c1', ['t1'], 2);
    await saveSchedule('cycle1', [], 3, true);
    await saveSettings({ ...demo.library, revision: 1 });
    await saveHistory('c1', ['t4'], 2);
    const event = { id: 'evt', kitId: 'k1', action: 'inspected' as const, at: '2026-01-01T00:00:00.000Z', notes: '', returnedCopies: 9, missingComponents: ['copy-1'] };
    await saveEvent('k1', event, 1, false);
    await deleteCycle('cycle1', 4);
    await deleteUser('p3', 2);
    const membership = requests.find((request) => request.path.endsWith('/memberships'));
    assert.equal(membership?.body?.revision, 1);
    assert.deepEqual(membership?.body?.members, [{ personId: 'p3', leader: true }]);
    const createCycle = requests.find((request) => request.path === '/api/cycles' && request.method === 'POST');
    assert.equal(createdCycle.id, 'new-cycle');
    assert.deepEqual(Object.keys(createCycle?.body ?? {}).sort(), ['endsOn', 'id', 'name', 'slots', 'startsOn']);
    const history = requests.find((request) => request.path.endsWith('/history'));
    assert.equal(history?.body?.revision, 2);
    const circulation = requests.find((request) => request.path.endsWith('/events'));
    assert.equal(circulation?.body?.complete, false);
    assert.equal('kitId' in (circulation?.body ?? {}), false);
    assert.equal(requests.find((request) => request.path === '/api/cycles/cycle1')?.body?.revision, 1);
    assert.equal(requests.find((request) => request.path === '/api/users/p3')?.revision, null);
    assert.equal(requests.find((request) => request.path === '/api/users/p3' && request.method === 'DELETE')?.revision, '2');
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});

test('account deletion checks the preview and names the libraries that go', async () => {
  const oldUrl = process.env.EXPO_PUBLIC_API_URL;
  const oldFetch = globalThis.fetch;
  process.env.EXPO_PUBLIC_API_URL = 'https://demo.example';
  const sent: unknown[] = [];
  let answer: unknown = { libraries: [{ id: 'one', name: 'One', demo: false, outcome: 'delete' }] };
  globalThis.fetch = async (input, init) => {
    sent.push([init?.method, new URL(String(input)).pathname, init?.body ? JSON.parse(String(init.body)) : null]);
    return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(JSON.stringify(answer));
  };
  try {
    assert.deepEqual((await loadAccountDeletion()).map((item) => item.outcome), ['delete']);
    for (answer of [[], {}, { libraries: [{ id: 'one', name: 'One', demo: false, outcome: 'keep' }] }, { libraries: [{ id: 'one', name: 'One', outcome: 'leave' }] }]) {
      await assert.rejects(loadAccountDeletion(), /invalid account deletion/);
    }
    sent.length = 0;
    await deleteAccountData(['one']);
    await deleteMemberDetails();
    assert.deepEqual(sent, [['DELETE', '/api/account', { acknowledge: true, deleteLibraries: ['one'] }], ['DELETE', '/api/member-session/person', null]]);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = oldUrl;
  }
});
