const express = require('express');
const { errorHandler } = require('./http');
const { authenticate, provisionPerson, requireAccount } = require('./auth');
const { grantAccess, listLibraries, requireAccess } = require('./access');
const { getPool, withLibraryService, withTransaction } = require('./db');
const { HttpError, object, text } = require('./http');
const { rateLimit } = require('./rate-limit');
const accessCodes = require('./routes/access-codes');
const libraryServices = require('./routes/library-services');
const { randomUUID } = require('node:crypto');

function createApp(verifyToken) {
const app = express();
// How many proxies sit in front of the API (one on Render), so wrong codes are counted per visitor.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

app.use((request, response, next) => {
  const origin = request.get('Origin');
  if (!origin) return next();
  response.vary('Origin');
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return response.status(403).json({ error: 'Origin not allowed.' });
  response.set('Access-Control-Allow-Origin', origin);
  response.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  response.set('Access-Control-Allow-Headers', 'Content-Type, If-Match, Authorization, X-Library-Service-Id');
  if (request.method === 'OPTIONS') return response.status(204).end();
  return next();
});
app.post('/api/cycles', express.json({ limit: '2mb' }));
app.put('/api/cycles/:cycleId', express.json({ limit: '2mb' }));
app.post('/api/cycles/:cycleId/duplicate', express.json({ limit: '2mb' }));
app.put('/api/cycles/:cycleId/schedule', express.json({ limit: '2mb' }));
app.post('/api/cycles/:cycleId/schedule/validate', express.json({ limit: '2mb' }));
app.put('/api/cycles/:cycleId/draft', express.json({ limit: '2mb' }));
app.post('/api/library-services/setup', express.json({ limit: '1mb' }));
app.use(express.json({ limit: '64kb' }));

app.get('/health', (_request, response) => {
  response.status(200).json({ status: 'ok' });
});

app.use('/api', authenticate(verifyToken));
app.use('/api', async (_request, _response, next) => {
  const result = await getPool().query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user');
  if (!result.rowCount || result.rows[0].rolsuper || result.rows[0].rolbypassrls) {
    throw new HttpError(503, 'The API database role must not bypass row-level security.');
  }
  next();
});
app.use('/api', accessCodes.open);
// Book lookups use a paid service. Guests can get a new demo at any time, so they are counted by address.
const guestLookups = rateLimit({ max: 100, windowMs: 60 * 60 * 1000, message: 'You’ve looked up a lot of books. Create an account to carry on, or try again later.' });
app.use(['/api/covers', '/api/isbn-lookup', '/api/isbn-search'], (request, _response, next) => {
  if (request.auth?.guest) { guestLookups.check(request.ip); guestLookups.add(request.ip); }
  next();
});
app.use('/api', require('./routes/covers'));
// Book lookups don't depend on a library, and setup needs them before one exists.
const lookups = rateLimit({ max: 60, windowMs: 60 * 1000, message: 'Too many searches. Wait a minute and try again.' });
app.use(['/api/isbn-lookup', '/api/isbn-search'], (request, _response, next) => {
  lookups.check(request.auth.uid);
  lookups.add(request.auth.uid);
  next();
});
app.use('/api', require('./routes/isbn-lookup'));
app.use('/api', require('./routes/isbn-search'));
app.get('/api/library-services', async (request, response) => {
  response.json(await listLibraries(request.auth.uid));
});
app.post('/api/library-services', requireAccount, async (request, response) => {
  const body = object(request.body);
  const name = text(body.name, 'name', true, 200);
  const branch = text(body.branch, 'branch', true, 200);
  const serviceId = randomUUID();
  const service = await withLibraryService(serviceId, () =>
    withTransaction(async (client) => {
      await libraryServices.checkLibraryLimit(client, request.auth.uid);
      const created = await client.query('INSERT INTO library_services(id,name,created_by) VALUES($1,$2,$3) RETURNING id,name',
        [serviceId, name, request.auth.uid]);
      await client.query('INSERT INTO lending_settings(name,branches,loan_days,buffer_days) VALUES($1,$2,28,3)', [name, [branch]]);
      await grantAccess(client, { uid: request.auth.uid, email: request.auth.email ?? null, serviceId, grantedBy: 'creator' });
      return created.rows[0];
    }, { allowMissingService: true }));
  response.status(201).json(service);
});
app.use('/api', libraryServices.router);
app.use('/api', require('./routes/demo-library').router);
app.use('/api', require('./routes/account'));
// Everything after this runs inside one library: the one a member joined, or one the account can open.
app.use('/api', async (request, _response, next) => {
  const serviceId = request.member?.serviceId ?? request.get('X-Library-Service-Id');
  if (!serviceId || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,199}$/.test(serviceId)) {
    throw new HttpError(400, 'Select a library service.');
  }
  if (!request.member) await requireAccess(request.auth.uid, serviceId);
  request.serviceId = serviceId;
  withLibraryService(serviceId, next);
});
app.get('/api/session', async (request, response) => {
  response.json(await provisionPerson(request.auth));
});

app.use('/api/titles', require('./routes/titles').router);
app.use('/api/kits', require('./routes/kits'));
app.use('/api/kit-labels', require('./routes/kit-labels'));
app.use('/api/clubs', require('./routes/clubs'));
app.use('/api', require('./routes/club-kits'));
app.use('/api', accessCodes.scoped);
app.use('/api', require('./routes/users'));
app.use('/api', require('./routes/scoped'));
app.use('/api', require('./routes/cycles').router);
app.use('/api', require('./routes/archive'));
app.use('/api', require('./routes/ballots').router);
app.use('/api', require('./routes/schedules').router);
app.use('/api', require('./routes/checkpoints'));
app.use('/api', require('./routes/drafts').router);
app.use('/api', require('./routes/plans'));
app.use('/api', require('./routes/settings-history'));
app.use('/api', require('./routes/circulation'));
app.use('/api', require('./routes/shared'));
app.use(errorHandler);

return app;
}

const app = createApp();
app.createApp = createApp;
module.exports = app;
