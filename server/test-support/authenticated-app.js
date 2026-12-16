const { HttpError } = require('../src/http');

const app = require('../src/app').createApp(async (token) => {
  if (token !== 'test-token') throw new HttpError(401, 'Invalid test token.');
  return { uid: 'test-user' };
});

function fetchAuthenticated(url, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Bearer test-token');
  return globalThis.fetch(url, { ...options, headers });
}

// The test account needs access to a library before it can use it, like any other.
async function grantTestAccess(pool, serviceId = 'hume', uid = 'test-user') {
  await pool.query('INSERT INTO library_access(uid,library_service_id) VALUES($1,$2)', [uid, serviceId]);
}

module.exports = { app, fetchAuthenticated, grantTestAccess };
