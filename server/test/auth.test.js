const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const express = require('express');
const { authenticate, isPublicRoute, memberMayUse, requireAccount, requireMember } = require('../src/auth');
const { HttpError, errorHandler } = require('../src/http');

test('only entering an access code or opening a demo works without signing in', () => {
  for (const [method, path] of [['POST', '/access-codes/preview'], ['POST', '/member-sessions'], ['POST', '/demo-sessions']]) assert.equal(isPublicRoute(method, path), true, path);
  for (const [method, path] of [
    ['GET', '/library-services'], ['GET', '/users'], ['GET', '/users/p3/views/preferences'], ['GET', '/club-schedules/c1'], ['GET', '/covers'],
    ['PUT', '/cycles/c1/clubs/c2/ballots/p3'], ['GET', '/access-codes/preview'], ['POST', '/access-codes/redeem'], ['POST', '/member-sessions/x'],
    ['POST', '/demo-library'], ['DELETE', '/demo-session'], ['POST', '/library-services'],
  ]) assert.equal(isPublicRoute(method, path), false, `${method} ${path}`);
});

test('members reach only their own pages, votes and memberships', () => {
  for (const [method, path] of [
    ['GET', '/member-session'], ['DELETE', '/member-session'], ['POST', '/member-session/clubs'], ['GET', '/users'], ['GET', '/covers'],
    ['GET', '/users/p3/views/preferences'], ['GET', '/users/%703/views/home'], ['GET', '/users/p3/clubs/c1/cycles/y/review'],
    ['PUT', '/cycles/c1/clubs/c2/ballots/p3'], ['PUT', '/cycles/c1/clubs/c2/ranking'], ['DELETE', '/users/p3/clubs/c1'],
  ]) assert.equal(memberMayUse(method, path, 'p3'), true, `${method} ${path}`);
  for (const [method, path] of [
    ['GET', '/users/p4/views/preferences'], ['GET', '/users/p3/views/admin'], ['GET', '/users/%zz/views/home'], ['GET', '/users/p4/clubs/c1/cycles/y/review'],
    ['PUT', '/cycles/c1/clubs/c2/ballots/p4'], ['DELETE', '/users/p4/clubs/c1'], ['PUT', '/users/p3/clubs/c1'], ['DELETE', '/users/p3'],
    ['GET', '/library-services'], ['GET', '/session'], ['GET', '/shared'], ['GET', '/titles'], ['POST', '/titles'], ['GET', '/club-schedules'],
    ['POST', '/clubs/c1/access-code'], ['GET', '/library-access'], ['POST', '/access-codes/redeem'], ['PATCH', '/users'],
  ]) assert.equal(memberMayUse(method, path, 'p3'), false, `${method} ${path}`);
});

test('authentication rejects missing, malformed and rejected tokens and passes verified identity', async (t) => {
  const app = express();
  app.use('/api', authenticate(async (token) => {
    if (token !== 'valid') throw new HttpError(401, 'Invalid session.');
    return { uid: 'verified-uid' };
  }, async (token) => token === 'member-token' ? { personId: 'p3', serviceId: 's' } : null));
  app.get('/api/private', (req, res) => res.json(req.auth));
  app.get('/api/users', (req, res) => res.json({ member: req.member?.personId }));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/private`)).status, 401);
  assert.equal((await fetch(`${base}/api/private`, { headers: { Authorization: 'Basic valid' } })).status, 401);
  assert.equal((await fetch(`${base}/api/private`, { headers: { Authorization: 'Bearer expired' } })).status, 401);
  assert.deepEqual(await (await fetch(`${base}/api/private`, { headers: { Authorization: 'Bearer valid' } })).json(), { uid: 'verified-uid' });
  assert.equal((await fetch(`${base}/api/users`)).status, 401);
  assert.deepEqual(await (await fetch(`${base}/api/users`, { headers: { Authorization: 'Member member-token' } })).json(), { member: 'p3' });
  assert.equal((await fetch(`${base}/api/users`, { headers: { Authorization: 'Member ended' } })).status, 401);
  assert.equal((await fetch(`${base}/api/private`, { headers: { Authorization: 'Member member-token' } })).status, 403);
  assert.equal((await fetch(`${base}/api/users`, { headers: { Authorization: 'Bearer expired' } })).status, 401);
});

test('guests are told apart from accounts, and an ended demo only blocks what needs one', async (t) => {
  const app = express();
  app.use('/api', authenticate(async () => ({ uid: 'account' }), async () => null, async (token) => token === 'open' ? { uid: 'guest:1', guest: true } : null));
  app.get('/api/demo', (req, res) => res.json(req.auth));
  app.post('/api/shared', requireAccount, (_req, res) => res.json({}));
  app.post('/api/member-sessions', (_req, res) => res.json({}));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const call = (path, authorization, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { Authorization: authorization } });
  assert.deepEqual(await (await call('/demo', 'Guest open')).json(), { uid: 'guest:1', guest: true });
  assert.equal((await call('/demo', 'Guest ended')).status, 401);
  assert.equal((await call('/demo', 'Member open')).status, 401);
  assert.equal((await call('/shared', 'Guest open', 'POST')).status, 403);
  assert.equal((await call('/shared', 'Bearer open', 'POST')).status, 200);
  assert.equal((await call('/member-sessions', 'Guest ended', 'POST')).status, 200);
});

test('a session stops working once its person is no longer a member', async () => {
  const member = { query: async () => ({ rowCount: 1 }) };
  const nonMember = { query: async () => ({ rowCount: 0 }) };
  await requireMember('member', member);
  await assert.rejects(requireMember('admin', nonMember), (error) => error.status === 403);
});

test('Firebase verification fails closed without configuration and rejects malformed tokens', async (t) => {
  const previous = process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_PROJECT_ID;
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    if (previous === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = previous;
    await new Promise((resolve) => server.close(resolve));
  });
  const url = `http://127.0.0.1:${server.address().port}/api/session`;
  const options = { headers: { Authorization: 'Bearer not-a-token' } };
  assert.equal((await fetch(url, options)).status, 503);
  process.env.FIREBASE_PROJECT_ID = 'test-project';
  assert.equal((await fetch(url, options)).status, 401);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const wrongProject = `${encode({ alg: 'RS256', kid: 'test' })}.${encode({ aud: 'other-project', iss: 'https://securetoken.google.com/other-project', sub: 'user' })}.c2ln`;
  assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${wrongProject}` } })).status, 401);
});
