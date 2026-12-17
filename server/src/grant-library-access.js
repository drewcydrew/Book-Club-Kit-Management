const { getAuth } = require('firebase-admin/auth');
const { initializeApp } = require('firebase-admin/app');
const { grantAccess } = require('./access');
const { firebaseOptions } = require('./firebase-config');

const usage = `Links Firebase accounts to libraries. Nothing is written without --apply.
--all-services leaves out demo libraries, which belong to one account each.

  npm run grant-library-access -- --service hume --all-firebase-users [--exclude <email>]...
  npm run grant-library-access -- --all-services --email <email> [--email <email>]...
  npm run grant-library-access -- --service <id> --email <email> --apply`;

function parseArguments(args) {
  const options = { emails: [], exclude: [], allUsers: false, service: null, allServices: false, apply: false };
  for (let index = 0; index < args.length; index += 1) {
    const value = () => {
      const next = args[index += 1];
      if (!next || next.startsWith('--')) throw new Error(usage);
      return next;
    };
    switch (args[index]) {
      case '--email': options.emails.push(value().toLowerCase()); break;
      case '--exclude': options.exclude.push(value().toLowerCase()); break;
      case '--service': options.service = value(); break;
      case '--all-services': options.allServices = true; break;
      case '--all-firebase-users': options.allUsers = true; break;
      case '--apply': options.apply = true; break;
      default: throw new Error(usage);
    }
  }
  if ((options.service !== null) === options.allServices || (options.emails.length > 0) === options.allUsers ||
      (options.exclude.length > 0 && !options.allUsers)) throw new Error(usage);
  return options;
}

// users: every Firebase account, as { uid, email, createdAt, disabled }.
async function grantLibraryAccess(pool, users, options) {
  const emailOf = (user) => (user.email ?? '').toLowerCase();
  const wanted = options.allUsers ? options.exclude : options.emails;
  const unknown = wanted.filter((email) => !users.some((user) => emailOf(user) === email));
  if (unknown.length) throw new Error(`No Firebase account has the email: ${unknown.join(', ')}`);
  const chosen = users.filter((user) => options.allUsers ? !options.exclude.includes(emailOf(user)) : options.emails.includes(emailOf(user)));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const services = (await client.query(`SELECT id,name FROM library_services s
      WHERE CASE WHEN $1::text IS NULL THEN NOT EXISTS (SELECT 1 FROM demo_libraries d WHERE d.library_service_id=s.id) ELSE id=$1 END
      ORDER BY lower(name),id`, [options.service])).rows;
    if (!services.length) throw new Error('No matching library was found.');
    let added = 0;
    for (const service of services) {
      for (const user of chosen) {
        if (await grantAccess(client, { uid: user.uid, email: user.email ?? null, serviceId: service.id, grantedBy: 'script' })) added += 1;
      }
    }
    await client.query(options.apply ? 'COMMIT' : 'ROLLBACK');
    return { services, chosen, added };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function listFirebaseUsers() {
  const auth = getAuth(initializeApp(firebaseOptions(), 'grant-library-access'));
  const users = [];
  let page;
  do {
    page = await auth.listUsers(1000, page?.pageToken);
    users.push(...page.users.map((user) => ({ uid: user.uid, email: user.email, createdAt: user.metadata.creationTime, disabled: user.disabled })));
  } while (page.pageToken);
  return users;
}

module.exports = { grantLibraryAccess, parseArguments };

if (require.main === module) {
  (async () => {
    const options = parseArguments(process.argv.slice(2));
    const users = await listFirebaseUsers();
    const pool = require('./db').getPool();
    try {
      const { services, chosen, added } = await grantLibraryAccess(pool, users, options);
      console.log(`Libraries (${services.length}):`);
      for (const service of services) console.log(`  ${service.name} (${service.id})`);
      console.log(`Accounts (${chosen.length}):`);
      for (const user of chosen) console.log(`  ${user.email ?? 'no email'} · created ${user.createdAt}${user.disabled ? ' · disabled' : ''}`);
      console.log(options.apply ? `Added ${added} links.` : `Would add ${added} links. Check the accounts above, then run again with --apply.`);
    } finally {
      await pool.end();
    }
  })().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
