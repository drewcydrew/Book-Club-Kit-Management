# Book club kit prototype

This Expo prototype uses a separate Express API and PostgreSQL for shared users, club memberships, clubs, titles, kits, preferences, plans and schedules. A club–kit link is an undated association, **not** a pickup; one kit can be linked to multiple clubs. Refresh the relevant screen to see changes made elsewhere.

**Who can see what:** each library is private. Staff sign in with an account that has been linked to the library, and members join with their club’s code. The only thing open to everyone is a private [demo library](#demo-library). Everything else is refused. See [Access](#access) for how this works and where its limits are.

Users can belong to multiple clubs and have separate preferences for each club. Leaders are assigned per club. Reading history, lending settings, kit status and circulation events are shared within the selected library service because schedules depend on them. **Account settings**, the person icon at the top right of any page, shows who is signed in and switches between an account’s libraries. Members join and leave clubs on Home and see only their own clubs in Preferences. Clubs, Catalog & kits, Circulation and Admin are hidden from members. Previous locally created users, preferences, plans and schedules are not imported.

## Access

There are two ways in, and Home offers both.

**Staff use an account.** Anyone can create one, but a new account can open nothing. It is linked to a library by creating one or by using a staff invite. An account sees only the libraries it is linked to; any other library behaves as if it doesn't exist. Everyone linked to a library is an administrator of it, so they can edit everything, invite and remove people, and delete the library.

- **Staff invites** come from **Admin → People with access**. Each works once, within 7 days, and is shown only when it is created.
- **Removing someone** there ends their access immediately and cancels invites they haven't used. The last person can't be removed. Someone who was removed may still know a club's code, so reset those if it matters.

**Members use their club's code.** Every club has one code, with a link of the form `/join?code=XXXXX-XXXXX`. Members open it, then pick their name if staff already added them, or type it. They don't need an account. The device stays signed in as that member, in that library only, until they sign out or the code is reset. Members join further clubs in the same library with those clubs' codes.

- Find a club's code on **Clubs** (open the club), or with **Share with members** in Schedule.
- **Reset code** replaces it. The old code and link stop working, and everyone who joined with it has to join again. Their votes are kept, as long as they pick the same name.

**Deleting an account.** Both are in **Account settings**, and can't be undone. `/delete-account` explains them publicly, for Google Play.

- **Staff** choose **Delete account**, review what goes, and enter their password. It deletes their sign-in, their name in every library, their demo, and any library only they can open. Libraries with other staff are kept. To keep a library, invite a colleague first.
- **Members** choose **Delete my details**, which deletes their name, memberships and votes in that library. Rankings a leader has finalised are kept.
- The API deletes the data (`server/src/routes/account.js`), then the app deletes the Firebase sign-in, so account deletion must be allowed in Firebase under Authentication → Settings → User actions. If only that last step fails, the account is left empty and trying again finishes it.

**Reporting and blocking.** App stores require both, because club members can see each other's names.

- **Report a concern** is in Account settings and on the page where members pick their name. It starts an email to the contact address in `src/components/privacy/content.ts`, and promises a response within 2 business days, so someone has to watch that inbox.
- **Remove and block**, under **Members and staff** on Admin, deletes a member with their votes and signs them out. It also resets the codes of their clubs, so everyone else in those clubs has to join again with the new code. Their votes are kept. A blocked person who gets a new code from someone can still join under another name, because members have no account. **Delete** still refuses anyone who has voted.

**Limits to know about:**

- A club code is shared by the whole club, so anyone who has it can pick any member's name, including the leader's. They then see that person's other clubs in the same library, and can change or delete that person's votes and details.
- Codes are guessable only in theory (10 random characters, with attempts limited per address), but a leaked one works until it is reset.
- Email addresses are sent a confirmation link, but confirming isn't required.

The rules live in `server/src/auth.js` and `server/src/access.js`. Links made by earlier versions, which named a library and a member, no longer open anything; Home asks the visitor to get a new one.

## Library services

Each library service has its own catalogue, members, clubs, ballots, schedules, circulation and lending settings.

**Create a library** on Home, or in **Account settings**, offers a step-by-step wizard or a [spreadsheet](#create-a-library-from-a-spreadsheet). The wizard's steps are:

1. **Your library:** its name and branches. This is the only step that is required. **More options** has the loan length and the days between loans.
2. **Books:** choose from a palette of popular titles (`src/domain/starter-titles.ts`), search by title, or type one in. Each becomes a kit, with the number of copies you enter and a generated placeholder barcode. Correct barcodes, and add more books at any time, in Catalog & kits.
3. **Clubs:** name, size, branch and meeting day. **More options** has how often it meets, pickup, skipped months and a delivery address.
4. **Dates and voting:** the plan's months, and whether voting opens now and until when. The plan gets a meeting for each month a club meets in.
5. **Review**, then create it.

The last page shows each club's code, ready to send. An unfinished setup is kept on the device. If the connection drops while the library is being created, trying again finds it rather than making a second one. An account can create up to 5 libraries. Searching by title needs `ISBNDB_API_KEY`.

Anyone with access to a library can preview and permanently delete it on Admin by typing its exact name. This destroys its catalogue, clubs, members, votes, schedules and circulation history, including active loan information. Accounts are kept. Recovery requires a backup.

### Create a library from a spreadsheet

**Use a spreadsheet** downloads a template as an Excel workbook or a CSV. It is filled in with the demo library's branches, books and clubs, and with dates that suit the day it was downloaded. Edit it, then upload it. If anything is wrong, every problem is listed with its row and nothing changes. Otherwise it opens the wizard's Review step, where everything can still be changed before the library is created.

| Sheet | Columns (**needed**) |
|---|---|
| Library | Settings: **Library name**, Loan length (days), Days between loans |
| Branches | **Branch** |
| Books | **Title**, **Author**, ISBN, **Copies**, Branch, Pages, Genres |
| Clubs | **Club**, **Members**, Branch, **First meeting occurrence**, **First meeting weekday**, Repeats, Pickup offset (days), Skipped months, Delivery address |
| Dates and voting | Settings: Plan name, First month, Last month, Open voting now, Voting deadline |

- The template explains what each column accepts. The club rules use the same wording as **Export definitions** in Clubs.
- A CSV has every part in one file, each under its name in square brackets, such as `[Clubs]`.
- Books and Clubs can be empty, and clearing both months leaves the plan for later. Columns can be in any order; ones it doesn't recognise are left out, and Review says so.
- A new library can start with 100 branches, 100 books and 50 clubs. Files can be up to 2 MB.
- Members aren't included. They add themselves with their club's code.

The columns are defined in `src/domain/setup-template.ts`, and the limits in `src/domain/library-setup.ts` and `server/src/routes/library-services.js`. Deploy the API before the app: an older API ignores the club rules, branches and lending times in a setup. Choosing a file on iOS and Android uses `expo-document-picker`, which needs a new build of the app.

### Demo library

Anyone can choose **Explore a demo library** on the welcome page and try the app with no account. They need an account to create a library, accept a staff invite or share a club's code. Accounts can open a demo too, from Home or **Account settings**.

- It is an ordinary library that only that person can open, so every page works and no change reaches anyone else. Each account, and each device without one, has at most one.
- A demo opened without an account is kept for 7 days from when it was started or last restarted. The device holds its only key. Signing in, joining a club or **Leave the demo** ends it on that device, and changes don't move to the account. Expired demos are deleted as new ones are opened.
- Without an account, an address can open 30 demos and look up 100 books an hour, and up to 500 demos are kept at once (`server/src/routes/demo-library.js` and `server/src/app.js`).
- The clubs, people, votes and loans are made up (`server/src/demo-library.js`). The books come from the starter titles, with synopses from ISBNdb trimmed of review quotes (`server/data/demo-titles.json`). Nothing is copied from another library.
- Dates are worked out from the day it is made: a plan already under way with one kit clash to fix and one overdue kit, and a next plan with votes in and nothing scheduled. Home lists things to try.
- **Viewing as**, in the bar at the top of every page, switches between the staff side and any member's. Pages, votes and a leader's review work as they do for a real member, and staff pages show the changes on switching back. It only works in a demo, whose owner can already manage everyone in it, so it needs no codes or extra permissions.
- **Start the demo again** on Home replaces it with a fresh copy. An account can also delete its demo on Admin.
- Demos don't count towards the 5 libraries an account can create, and can't have colleagues invited to them. Club codes work in an account's demo, to try joining as a member.

It needs migration `032_demo_libraries.sql`. Run `npm run migrate` from `server` **before** deploying an API with this feature.

### Upgrade an existing deployment to private libraries

Before migration `031_library_access.sql`, every Firebase account could manage every library, and members needed no credential. After it, **nobody can open an existing library until their account is linked**, so do this in one sitting:

1. Keep sign-up turned off in Firebase (Authentication → Settings → User actions) until the last step.
2. Back up the database, then stop the API.
3. From `server`, run `npm run migrate`.
4. Link the existing accounts. Both commands only list what they would do until you add `--apply`. Check the list: a Firebase project can hold accounts made by other apps.

   ```powershell
   npm run grant-library-access -- --all-firebase-users --service hume --exclude someone@example.com
   npm run grant-library-access -- --email you@example.com --all-services
   ```

5. Deploy the API and the web app together. Older versions of the app can't use the new API.
6. Sign in with an account that should only see one library and check that it does. Then turn on sign-up in Firebase.
7. Send each club its new code. Members must join again and should pick their existing name, which keeps their votes.

`--all-services` leaves out demo libraries. The commands need `DATABASE_URL` for the migration role and the API's Firebase settings. Links are added, never removed; remove people on Admin.

### Database notes

Migration `018_library_services.sql` preserves the existing shared records and Firebase identities in a service named Hume. Before upgrading, stop all API instances and other writers, verify the target database, take a restorable backup and rehearse the migration on an isolated copy. No migration runs at server startup.

Guided setup requires migration `019_library_service_setup.sql`, applied separately with the migration role using `npm run migrate` from `server`. Back up and verify the database first. Before enabling deletion, deploy the transaction-local service isolation and deletion-lock changes to **all** API instances; stop older instances and pause external writers that do not follow the same lock protocol. Scoped multi-query reads serialize with other operations on the same service to keep views consistent while deletion is possible. Circulation history is append-only: since migration `032_demo_libraries.sql`, the database allows it to be deleted only by a transaction that names the library being deleted from, so the API role doesn't need to own `circulation_events`. Test the upgrade and deletion on an isolated copy before production use.

The API database role must not be a PostgreSQL superuser or have `BYPASSRLS`; the API rejects requests if it can bypass row-level security. Use an appropriately privileged non-superuser role that can read and write the application tables. Check the API connection's role with `SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user;`. Apply migrations with an appropriately privileged migration role. Configure database access privately and do not share connection strings.

For transaction-pooled connections, API database operations set the library-service context locally inside each transaction; maintenance commands require their own appropriately privileged connection. If migration metadata is unexpected, stop writers, preserve a restorable backup and investigate before running migrations or schema repair.

The legacy seed, import, enrichment, kit creation, reconciliation and schema-repair commands do **not** yet support library-service databases and explicitly refuse to run after migration 018. Do not run older copies of those scripts against a migrated database. Create new service data through the app.

## Configure Firebase sign-in

Use a Firebase project with Email/Password authentication enabled and register a Firebase web app for its public configuration. To let new people sign up, allow account creation under Authentication → Settings → User actions. An account on its own opens nothing (see [Access](#access)), including accounts created through other apps in the same project. The app creates accounts and sends password-reset and confirmation emails; people delete their own accounts in **Account settings**. Deleting one in Firebase instead leaves its data behind, including its libraries, so only do that to disable access in a hurry.

Set `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID` and `EXPO_PUBLIC_FIREBASE_APP_ID` to the corresponding web app configuration values in the Expo environment. These values and `EXPO_PUBLIC_API_URL` are embedded in the app and are not secrets. Never put private credentials, passwords or service-account keys in these variables, the repository or chat.

For the API, you can copy `FIREBASE_PUBLIC_CONFIG_JSON` and `FIREBASE_SERVICE_ACCOUNT_JSON` from the existing project into the Render API service's environment. The public JSON must be an object containing `projectId`; other Firebase web configuration fields are ignored by the API. The service-account JSON must contain `project_id`, `client_email` and `private_key` (or their camelCase equivalents). Its account needs permission to look up Firebase Auth users for revocation and disabled-account checks, such as Firebase Authentication Viewer. Treat the entire service-account JSON as a secret: never put it in the Expo app, source control or chat, and rotate exposed keys.

The API derives its Firebase project ID from either JSON value or the existing `FIREBASE_PROJECT_ID` setting; all IDs supplied must match. If service-account JSON is absent, the API continues to use [Application Default Credentials](https://firebase.google.com/docs/admin/setup#initialize_the_sdk_in_non-google_environments), such as a protected server-side `GOOGLE_APPLICATION_CREDENTIALS` file. Invalid supplied JSON fails closed rather than falling back. `SESSION_SECRET` is not used or required: accounts use Firebase ID tokens, and member sessions are random tokens stored only as hashes. The Expo app still needs its separate public variables above, matching the API's project. The API rejects protected requests when verification is unavailable. Use an HTTPS API endpoint for deployed apps; signed-in HTTP requests, including members’, are allowed only to loopback addresses for local development. Physical devices therefore need a reachable HTTPS endpoint.

Back up and verify the target database before running migrations, including `017_firebase_identities.sql`. The first time an account opens a library, it gets an administrator in that library, named after the account. Those people can’t be edited or deleted under **Members and staff** on Admin. Sessions persist across restarts; signing out clears the app's selected identity and in-memory views. Deploy the protected API and updated app together.

## Set up the backend

Use Node 22 and a PostgreSQL database intended for this prototype. Set `DATABASE_URL` in the server process environment; keep it private and follow your database provider's TLS and certificate requirements. Do not put credentials in the Expo app, source control or chat. Node does not automatically load `.env` files, so the `server` scripts load the repository-root `.env` with `--env-file-if-exists` when it exists. Shell or Render variables still work and take effect when no `.env` file is present.

Cover thumbnails are optional. Set `ISBNDB_API_KEY` in the server process environment to let the server look up covers from ISBNdb. The title editor previews a cover as you type an ISBN, and the chosen cover URL is saved on the title only when you save it; titles without a saved cover fall back to a lookup by ISBN. Without the key, no lookup is attempted and titles show a grey placeholder. The key is never sent to the Expo app or returned in responses. Run `npm run migrate` in `server/` to apply `004_title_cover_url.sql`.

In PowerShell, from the repository root:

```powershell
cd server
npm ci
$env:DATABASE_URL = '<your-postgresql-connection-url>'
$env:ALLOWED_ORIGINS = 'http://localhost:8081'
npm run migrate
npm start
```

The historical seed and import workflows described below apply **only before migration 018**. They are blocked for library-service databases.

Migrations and the fictional demo seed are explicit commands; neither runs at startup. To import the title list in `server/data/titles-import.tsv` (title, author, ISBN-13), run `npm run import-titles -- --dry-run` to preview and then `npm run import-titles`. Titles whose ISBN already exists are skipped, so it is safe to rerun. Imported titles start with 0 pages, which can be edited in the catalogue. To create one kit per title that has no kit yet (10 copies each, at the first configured branch, barcode equal to the title name), run `npm run create-kits -- --dry-run` to preview and then `npm run create-kits`. If any title name clashes with an existing kit barcode, nothing is written and the clashing names are listed. To load the demo 2027 schedule in `server/data/demo-schedule.tsv` (club_id, ISBN-13, meeting date), run `npm run import-demo-schedule -- --dry-run` and then `npm run import-demo-schedule`. This creates one sample member per club, a `demo-cycle-2027` cycle with a 2026-12-15 voting deadline, meeting slots, and one ballot per club ranked by meeting order. It requires the clubs and titles to exist already, and it runs once; later runs report that it was already imported. Back up the target database and verify the connection before upgrading an existing deployment. The seed creates the initial demo admin and is repeatable without overwriting edits. Conflicting existing IDs or barcodes cause the affected seed step to fail transactionally. Use an appropriately scoped database account.

### Repair an outdated database safely

The following repair procedure applies only before migration 018; the repair tool blocks library-service databases.

If a database branch or restore may have lost schema changes, do **not** run `npm run migrate` blindly. Migration 007 can remove duplicate monthly meetings and their assignments, and migration 009 normally drops the old kit-label table. First stop app writes, take a verified restorable backup, and verify that the server's `DATABASE_URL` and PostgreSQL search path select the intended database and schema. Do not share the URL.

From `server`, run the read-only preflight:

```powershell
npm run repair-schema -- --check
```

The report names the database and schema, checks the migration ledger and required tables, columns, constraints, indexes and trigger against the current schema, and reports label counts without printing rows. It accepts a fully current schema or the complete pre-009 schema through 008. A `blocked` result makes no changes: inspect the reported discrepancies and restore missing data or resolve the schema with an administrator. The tool intentionally does not repair missing older migrations, ambiguous or partial title-label migrations, unknown numbered migrations, changed schema definitions or lost data. Differences between PostgreSQL versions or custom schema definitions may also require investigation. A recorded migration does not prove its data survived.

Only if the report says `repairable` and its counts make sense, keep writes stopped and run:

```powershell
npm run repair-schema -- --apply
```

The command repeats its checks, locks the relevant tables, copies the distinct kit-label union to titles, updates affected revisions and records migration 009 in one transaction. It retains `kit_label_assignments` as a historical snapshot, but removes its kit and label foreign keys so subsequent deletions are not blocked or cascaded into the snapshot. It is not kept in sync and can contain stale references; never replay it over current title tags. No other records are deleted. The command rolls back on failure, and repeating it on a current schema is a no-op. It does not run seed or imports.

Afterward, rerun `--check`, verify the expected title labels and normal Catalog and Preferences operations, and only then resume writes. A successful schema check cannot prove lost data was recovered; use the backup to investigate missing records. The migration ledger can also be inspected without changing it:

```sql
SELECT current_database(), current_schema();
SELECT name, applied_at FROM schema_migrations ORDER BY name;
```

### Populate title descriptions from ISBNdb

This legacy command is unavailable after migration 018.

Back up the intended database first, verify `DATABASE_URL`, and set `ISBNDB_API_KEY` privately in the server environment or root `.env`. Run from `server`:

```powershell
npm run enrich-titles -- --dry-run
npm run enrich-titles
```

The dry run performs real ISBNdb lookups and prints proposed old and new values but does not write to the database. Review its output before running the second command. Both passes consume ISBNdb requests and may incur account limits or costs; check your account's allowance. Requests are sequential with a 1,100 ms delay between lookups. If your account needs more spacing, use for example `npm run enrich-titles -- --dry-run --interval-ms=2000` and include the same interval on the write run. The delay must be 1,000–3,600,000 ms and does not guarantee compliance with every plan's limits.

Every valid ISBN is checked, including titles with existing descriptions. A nonempty ISBNdb synopsis replaces the existing description. It is stored as formatted text: `<p>` paragraphs with `<b>` bold, other HTML removed, entities decoded and then escaped, and the result truncated to 4000 characters without breaking tags. If none is returned, the existing description is kept. Catalog synopses accept `<p>` and `<b>` and are sanitised on save; the rendered view shows paragraphs and bold text, while PDF exports use plain text. Other supported metadata (name, author, pages, source genres, cover, publisher, publication date, binding and language) fills empty fields only. Page count zero means unknown. Notes, format flags, ISBNs, kits and controlled title labels are not changed. Equivalent ISBN-10 and ISBN-13 values share one lookup per run. Missing or invalid ISBNs and ISBNdb 404s are reported and skipped. The output contains catalog data, so store it appropriately.

The command stops with a nonzero exit code on a service error such as a timeout, invalid response, authentication failure or rate limit. Successful earlier updates remain committed. Concurrently edited or removed titles are skipped and reported as conflicts, also producing a nonzero exit code. Resolve the cause and rerun; unchanged values do not create extra revisions. Each run requests ISBNdb data again, so a later result can replace a description again. A dry run is a point-in-time preview, not a guarantee of later responses or unchanged catalog records.

To clean synopses already stored with HTML markup, run from `server`:

```powershell
npm run clean-synopses -- --dry-run
npm run clean-synopses
```

This targets only synopses containing HTML tags or entities other than the formatted `<p>`, `<b>` and escaped text, across all library services, and works after migration `018_library_services` (where `enrich-titles` is blocked). Titles with an ISBN are looked up in ISBNdb and the formatted ISBNdb synopsis is used. Titles without a usable ISBN or ISBNdb synopsis are formatted locally from the stored text. Already-formatted synopses are left alone, so reruns are safe. Each change is saved with a revision check, and a title edited during the run is reported as a conflict and needs a rerun. The command uses the same ISBNdb request spacing and `--interval-ms` option as `enrich-titles`, and it exits nonzero if a lookup fails or any conflicts occur. Output lists title IDs and counts only.

To refresh the synopsis of every title from ISBNdb, including titles already formatted, run from `server`:

```powershell
npm run refresh-synopses -- --dry-run
npm run refresh-synopses
```

Each title with an ISBN is looked up and its ISBNdb synopsis replaces the stored value when it differs. Titles without an ISBN, titles not found in ISBNdb, and titles with no synopsis returned keep their stored text. The command uses the same revision checks, request spacing, `--interval-ms` option and exit codes as `clean-synopses`. Output lists title IDs and counts only.

### Import 2027 demo preferences

This legacy command is unavailable after migration 018.

The separate preferences import uses `server/data/demo-preferences-2027.csv`, which contains the supplied club names and preferences. Review whether this data is appropriate for the target environment before publishing it. Back up the database, verify `DATABASE_URL`, run migrations, and configure at least one branch in Admin lending settings. From `server`:

```powershell
npm run import-demo-preferences -- --dry-run
npm run import-demo-preferences
```

Review the preview's new clubs, titles and kits, selected ballot members, compressed rank gaps, history and availability warnings before importing. The command creates `demo-preferences-cycle-2027`, separate from `demo-cycle-2027`: 39 ballots, 773 ranked selections and an undated slot for each CSV club in each month of 2027. It creates no schedule assignments. Missing clubs use Central, size 10 and pickup. Existing member leaders are preferred, then the member with the first ID; a demo member is created only when needed. Other memberships and clubs outside the CSV are left alone.

The importer matches existing titles by ISBN or unambiguous title and author, using the reviewed aliases in `server/src/import-demo-preferences.js` and `server/data/titles-import.tsv`. Check the preview and resolve ambiguous catalog or club matches before retrying. Missing selected titles are added with known metadata or empty ISBN and zero pages; an absent author is recorded as `Unknown author`. Numbered sets are treated as the same title, not a kit-specific preference. Each preferred title without a kit receives one available 10-copy demo kit at the first configured branch, with a `demo-2027-` barcode. Existing kits and reading history are not changed. The import is transactional and runs once; later runs do not overwrite edits. A conflicting cycle ID without the import marker stops the import.

After importing, refresh the app, sign in as an administrator, and select **Demo preferences 2027** on Preferences and Schedule. Individual ballots appear when choosing that member on Preferences. The cycle is collecting with a 2026-12-15 preference deadline; after that date voting is closed unless administrators adjust the deadline and any incompatible meeting dates on Cycles. On Schedule, use **Generate locally**, review warnings and unassigned slots, then save the draft. Undated slots use each club's meeting rule, which defaults to the first Monday. Previously read titles are excluded from priority views and scheduling even though their ballots remain; kit status, other schedules, turnaround buffers and limited kit supply can also leave slots unfilled. Adjust kits or slots manually as needed.

### Demo cycles (migrations 010 to 012)

`npm run migrate` also applies three data migrations that leave exactly two demo cycles: `demo-preferences-cycle-2027` ("Demo schedule 2027") and `demo-preferences-cycle-2028` ("Demo open for voting 2028").

`server/migrations/010_demo_preferences_2027_aligned.sql` creates `demo-preferences-cycle-2027-aligned` as a copy of `demo-preferences-cycle-2027` whose selections follow the baseline preference lists (39 clubs, 773 ranked selections; repeated titles keep their first position and ranks are compacted). Each club gets one ballot held by the member who holds the source ballot (otherwise the club leader, then the lowest member ID). It has only selected titles: no read/won't-read marks, finalized rankings or schedule assignments. `server/migrations/011_demo_preferences_2028.sql` then moves that cycle to 2028 as `demo-preferences-cycle-2028`, with every date one year later.

`server/migrations/012_demo_cycles_2027_2028.sql` swaps the years so the aligned preferences are the developed 2027 schedule. The cycle currently in `demo-preferences-cycle-2028` becomes `demo-preferences-cycle-2027` ("Demo schedule 2027"): dates move back one year (deadline 2026-12-15), and its status, ballots, slots and schedule assignments are kept. The older, edited `demo-preferences-cycle-2027` becomes `demo-preferences-cycle-2028` ("Demo open for voting 2028"): dates move forward one year (deadline 2027-12-15), its status is set to `collecting`, its ballots (including read/won't-read marks and finalized rankings) are kept, and its schedule assignments are discarded. Every other cycle is deleted, and a notice lists each one. Cycle IDs cannot be updated in place, so the migration stages both cycles, deletes all cycles and reinserts them under the swapped IDs; cycle revisions increase by one.

Each migration does nothing when its input cycles are missing or it has already been applied; 012 also needs both demo cycles to exist. For 010, clubs match by normalized name, and titles match by ISBN, then by name and author, then by the same author with a name that starts the other, to absorb ISBN, spelling and punctuation differences. 010 stops, rolling back the whole `migrate` run, if any club or title is missing or ambiguous. The only title it adds is *Inheritance* by Kath O'Connor, with one 10-copy demo kit at the first configured branch when one exists. Deleting cycles in 012 cannot be undone, so back up before running them on a shared database and preview in a transaction you roll back; each migration reports a notice with its counts.

### Reconcile 2027 demo preference rankings

This legacy command is unavailable after migration 018.

The standalone `server/scripts/reconcile-demo-preferences-2027.sql` corrects existing ballots in `demo-preferences-cycle-2027` using the 223 club/title/rank rows embedded in the script. It does not read an external CSV. It is not a schema migration and does not run with `npm run migrate`. It updates all existing ballot holders in each matched club; it does not create missing ballots or people. For those ballots it clears all read/won't-read marks, selects matched titles from the embedded data, and preserves other selected titles in their existing relative order. Required positions take priority; if too few selections exist to fill earlier positions, the script compacts gaps and reports the resulting positions.

The script tries normalized exact names and reviewed ISBN aliases, then fuzzy name matching. Fuzzy matching uses padded-trigram Dice similarity: club score must be at least 0.60; title name score at least 0.60, author score at least 0.35, and the weighted score (75% title, 25% author) at least 0.65. A missing source author or unknown database author receives an author score of 1. Review fuzzy matches and alternatives carefully. Weak or tied matches, and clubs with conflicting mappings, are skipped and reported. A club with no resolved titles is not changed. The input must have unique club/title and club/rank combinations and ranks from 1 through 500.

Before running, stop app writes, take a verified restorable backup, and verify the database, schema, and cycle. Install a compatible PostgreSQL `psql` client; the script supports `psql` 17.6 with PostgreSQL 18 without relying on CSV `COPY` termination. Set `DATABASE_URL` privately in the environment or repository-root `.env`, as for the server. From PowerShell:

```powershell
Set-Location 'C:\Book-Club-Kit-Management\server'
npm run reconcile-demo-preferences
```

Adjust the directory for your installation. The runner passes connection details to `psql` through its environment, not command-line arguments; unsupported URL parameters cause an explicit error. The process environment takes precedence over `.env`. The script prints the connected database, schema and user, then previews mappings, skipped rows, each changed ballot's before/after marks, rank gaps and finalized rankings to clear. The output contains member information; handle it accordingly. Review the full output before typing `APPLY` at the prompt. Any other response rolls back; an error also aborts the transaction. The cycle lock is held while you review, so do not leave the prompt open indefinitely. On a serialization failure, rerun and review a fresh preview.

Changed clubs lose their finalized rankings, matching the normal ballot-save workflow; preferences are recalculated from ballots. Schedule assignments and club reading history remain unchanged, so history may still exclude a selected title. A repeat run with unchanged data is a no-op, but running it again after later ballot edits will reconcile those edits again. Refresh the app and audit the results after applying.

### Reconcile club meeting rules

This legacy command is unavailable after migration 018.

The standalone `server/scripts/reconcile-club-meeting-rules.sql` embeds the 43 club rules from the supplied workbook; it does not read the spreadsheet at runtime and is not a migration. It matches normalized names or the listed best-guess aliases, with no automatic fuzzy matching. Review every alias: unmatched names, multiple candidates, multiple source names targeting one club and revision-overflow clubs are reported and skipped. It does not create clubs. The preview shows each candidate, old and proposed values, and any retained unknown weekday or occurrence. For six-weekly source rules (cadence 1.5), it maps to every 6 weeks (cadence 2) and retains the existing unknown parts.

Stop app writes, take a verified restorable backup, verify the target database and schema, and ensure migrations 013 and 014 have been applied. Install a compatible PostgreSQL `psql` client and set `DATABASE_URL` privately in the server environment or root `.env`. From `server`:

```powershell
npm run reconcile-club-meeting-rules
```

The runner passes connection details through the environment, not command-line arguments. The script prints the connected database, schema and user, locks the clubs table against writes, and displays a full preview. Type `APPLY` only after reviewing it; any other response rolls back. Do not leave the prompt open indefinitely. On a serialization failure, rerun and review a fresh preview. Changed clubs get a revision increment; unchanged clubs do not. Repeating the script is a no-op unless rules have since been edited, in which case it would overwrite those edits.

### Align Hume club rules

Use `server/scripts/align-hume-club-rules.sql` instead of the reconcile script for the Hume tenancy. It requires migrations 018 and 020, runs only against the `hume` library service, and sets both meeting and pickup occurrence and weekday for the 43 clubs in `book club meeting rules (1).xlsx`. Relative pickups such as "Mon Before" are approximated as the nth weekday of the week in the month before the meeting, since pickup is always in the previous month. Six-weekly clubs keep their existing meeting occurrence; the workbook gives none. Beauties & The Beast and Broadie Mermaids keep their existing relative pickups, because their meeting weekday is not in the workbook. "On Day" pickups are kept. Aliases are best guesses: review every alias in the preview before typing `APPLY`. Unmatched, ambiguous and multi-source matches are skipped. The script does not change meeting slots or schedule assignments, and changed clubs get a revision increment.

From `server` (same database and psql setup as above):

```powershell
npm run align-hume-club-rules
```

Type `APPLY` only after reviewing the preview; any other response rolls back.
All workbook rules start on 2027-01-01, but the app cannot store that effective date: updated rules apply to undated meetings in any cycle and to meetings rebuilt by full generation. The workbook's per-club pickup and return rules are printed for review, not applied; each club's pickup rule (pickup week and weekday) sets its pickup date in the month before the meeting, and return dates are seven days after the meeting. Pickups longer than the library loan length plus the turnaround buffer are flagged as warnings. Existing slots, dates and assignments are untouched by this script. Subsequent confirmed full generation replaces shown clubs' dates and assignments, including locked ones. Refresh the app and review the resulting schedules.

If the server connection is instead configured in a root `.env` file, Node 22 can load it explicitly:

```powershell
cd server
node --env-file=..\.env src\migrate.js
node --env-file=..\.env src\seed.js
```

### Copy the Hume library service for testing

`npm run copy-hume-library-service -- "Hume Development"` creates an independent library service with the given name from the `hume` service. It copies every scoped row for `hume` (titles, kits, clubs, people, memberships, cycles, meeting slots, ballots, schedule assignments, circulation history, Firebase sign-in links and so on), remapping IDs so the copy shares nothing with Hume. It doesn't copy who has access or any codes, so link your own account to the copy with `npm run grant-library-access`. Hume itself is only read. The copy runs in one transaction under the same write lock the API uses. Names are trimmed and must be unique (case-insensitive). The script refuses to run if any migration is pending, and needs a database role that bypasses row-level security (the migration role, not the API role).

```powershell
cd server
npm run copy-hume-library-service -- "Hume Development"
```

The script reads `DATABASE_URL` from `..\.env` through the npm script. To test it without touching real data, point `DATABASE_URL` at a throwaway database instead.

An already-set process environment variable takes precedence over the value in `.env`. Never expose the database connection string in client configuration or share it in chat.

`ALLOWED_ORIGINS` is a comma-separated list of exact browser origins, including scheme and port. Add the actual web deployment origin when needed. Requests without an Origin, such as native app requests, are supported. The API listens on `PORT` or 3000 locally; `GET /health` checks the HTTP process only, not database readiness.

To inspect the migrations and tables using a PostgreSQL SQL console:

```sql
SELECT name, applied_at FROM schema_migrations ORDER BY name;
SELECT tablename FROM pg_catalog.pg_tables
WHERE schemaname = current_schema()
ORDER BY tablename;

SELECT id, name, role FROM people ORDER BY name;
SELECT p.name AS person, c.name AS club, m.leader
FROM memberships m
JOIN people p ON p.id = m.person_id
JOIN clubs c ON c.id = m.club_id
ORDER BY c.name, p.name;
SELECT cycle_id, club_id, person_id, revision FROM ballots
ORDER BY cycle_id, club_id, person_id;
SELECT cycle_id, club_id, kit_id, meeting FROM schedule_assignments
ORDER BY cycle_id, meeting;
```

In `psql`, `\dt` lists tables and `\d table_name` describes one table. These are `psql` commands rather than SQL. The table-creation SQL is in [the workflow migration](server/migrations/002_shared_workflows.sql). Apply it through `npm run migrate` so it is recorded in the migration ledger; do not run it separately and then rerun the migration.

## Run the Expo app

From the repository root, configure the **public, non-secret** API base URL and start Expo:

```powershell
npm install
$env:EXPO_PUBLIC_API_URL = 'http://localhost:3000'
npm run web
```

For a physical device, use a reachable HTTPS server address, not `localhost`. Expo embeds `EXPO_PUBLIC_API_URL` in the client bundle, so never place secrets there. Restart or reload Expo after changing configuration.

Plans in Admin use native date pickers on Android and iOS, and browser date controls on web. Existing custom development builds must be rebuilt to include the date-picker native module; it is included in Expo Go.

Sign in, sign out, change library or use a code from Home or **Account settings**, opened with the person icon at the top right of any page. If the page has unsaved edits, the app asks before discarding them. A member stays signed in on the device until they sign out, an account signs in, their club’s code is reset, or they are removed. Once someone is signed in, Home opens with links to their main tasks. For members, Home first shows each club's next meeting and its book, with the pickup and return dates from the published schedule, any earlier book still to return, and the following pickup once the next meeting's book can be collected. The kit's circulation status marks a book as ready, picked up or returned. A return is shown as late only while the kit is out and within the buffer days after its due date, because after that another club may have the kit. Sign-in exposes the Admin tab and other staff workflows; a restored Firebase session signs the user back in automatically. Member pages load enrolled-club data and the catalogue needed for voting; leader review loads when opened. Administrator pages load the data their workflows require, including cross-cycle constraints for scheduling. Loaded page data is held in memory until an identity change and is refreshed with the refresh button beside the page title; shared data is not saved in device storage. Switching or clearing the selection discards that user's in-memory data, not shared database records. Pending saves must finish and unsaved edits may need confirmation before leaving a page.

### Share with members

Members see their schedule after joining with their club’s code, so sharing a schedule means sending that code. Use **Share with members** in a club’s `⋯` menu or in the page’s `⋯` menu on Schedule, or **Share** in the **Member** view, which lists the codes for each of that member’s clubs. The link is offered in a browser; the phone apps share the code. **View as a member** in a club’s menu shows that club’s schedule as a member sees it. Members see only the active plan.

The server’s `/api/club-schedules` endpoints now need a signed-in account. Nothing in the app uses them.

Members appear under **Members and staff** on Admin when they join. Staff can also add them first, from Clubs or Admin, so that they only have to pick their name. Refresh the relevant screens on a second device to see changes. Conflicting edits require a refresh before retrying.

Admins can preview and permanently delete a club on Clubs. This also removes its memberships, kit links, reading history, preferences, finalized rankings, meetings and assignments, including locked and published assignments; other clubs and the plans remain. Kits, kit statuses and circulation events are retained, and reserved or picked-up kits are highlighted for manual follow-up. The active plan can be left with no meetings. This development workflow is not a production-safe circulation or audit process.

Every working page has the same layout: the main content (table, grid or calendar) fills the page, one toolbar above it holds the view switch, search and filters, and details and forms open in a side panel (a sheet from the bottom on phones). Less common actions are in the **⋯** menu. Problems appear as a count, such as **Conflicts 21**, and open in the panel; only problems that block work stay on the page. Closing a panel with unsaved edits asks first.

Members vote in Preferences on the plan that is open for voting, up to its deadline. When no plan is open, the page says so. Staff can look at any plan there; **Progress** lists how many members of each club have voted and how many of its meetings have a kit. Members see their selected titles in ranked order and can move them with the arrows or drag handle. On wide desktop web screens the titles to choose from and the ranking appear side by side; on smaller screens **Add titles** and **Ranking** are tabs. **Won’t read** and **Already read** are tabs too, and **Filter** opens the genre and vibe filters. On desktop web, hover over a title or use keyboard focus to reveal its controls; touch devices show the controls without hovering. The details button shows the synopsis and title labels. Labels help find titles but do not reserve a kit. Immediate Undo restores a selected title at its previous rank, while restoring from either list returns it unselected. Already-read marks are individual choices, separate from club reading history; titles in the club's history are not offered.

Choices save automatically by default. Choose **Save when I’m ready** in the ⋯ menu to keep changes locally until **Save current draft** is pressed. Drafts are separate for each club and remain in memory only while Preferences is open; leaving or switching users prompts before discarding them, but forced termination can still lose them. Switching back to autosave offers Save all, Discard all or Cancel. If a save conflicts or its outcome is uncertain, the draft is retained and must be reconciled or discarded before retrying. If voting closes before a member saves, their unsaved choices can't be used and the page says so. Saving changes does not alter existing assignments, but clears the club's finalized ranking. Club leaders can open **Leader review** to finalize the club ranking after saving or discarding that club's draft.

Staff and admins can switch Preferences between **All clubs**, **One club** and **One member**. **All clubs** compares rankings in a grid whose headings stay in view; ranks are tinted 1–3, 4–6 and 7+. Select a club or title heading to sort by it, hide it or open its details; **Reset sorting** returns to the default order, and unranked entries always appear last. On native, choose a club to review its ranked titles, and expand a title to compare all shown clubs. **Clubs** chooses the clubs shown, and **Show hidden titles** brings hidden titles back. Each title shows how many visible clubs rank it, using finalized rankings where available and combined rankings otherwise. **One club** shows that club's ranking and who has voted. **One member** shows a member's ranking, Won’t read and Already read for a club, read-only. **Title demand** counts clubs with member selections, which can differ from ranked-club counts.

Staff and admins can export the current preference comparison as CSV or PDF from **Export** in the ⋯ menu. Both files include all clubs chosen in **Clubs**, exclude hidden titles, and follow the current grid order; the native review club determines title order but does not restrict the clubs exported. The grid has one row per title and one column per club, with rankings in the cells and blanks for unranked titles. It does not include individual member votes. The landscape A3 PDF uses multiple pages for large grids, repeating titles and club headings as needed. Missing covers use placeholders; shortened labels are reported after export, and CSV contains the full text. Web downloads the file; mobile opens the share sheet. Each export is a snapshot of the selected plan.

**Export HTML** creates a self-contained offline snapshot with the same shown clubs and visible titles. Open it in a browser to search and select clubs or titles, or toggle rank colours (1–3, 4–6 and 7+) and contested-title emphasis (at least two currently visible clubs rank a title). Reset restores the exported selection; the document never updates the app or retrieves later changes. If JavaScript is disabled, the full grid remains readable without interactive controls. Some mobile share-sheet previews disable scripts, so save the file and open it in a browser. Anyone receiving the file can view the entire exported snapshot, even if filters hide some entries.

### Plans

A **plan** holds the meetings, votes and kits for a set of months. Staff and admins manage plans at the top of Admin: create, duplicate, rename, change the months, archive and delete them. Plans can overlap, so you can keep several versions of the same year. Two settings decide what members see, and they are independent:

- **Active:** members see this plan in Schedule and in shared club links. At most one plan is active. **Activate** takes effect immediately and replaces the previous active plan, which is kept; activate it again to go back. Every meeting needs a kit first. The confirmation lists what changes for members, kits that are out now and any schedule warnings, and saved draft changes are included.
- **Open for voting:** members vote on this plan in Preferences until its deadline. At most one plan is open, so opening voting on another plan closes it on this one, after a confirmation. Votes are kept.

**Duplicate** works in two ways. **Same dates** copies everything: meetings, kits, votes and club rankings. **New dates** copies votes and rankings, works out new meetings from each club's rule, leaves kits unassigned, and marks the books each club has in the original plan as already read.

The active plan can't be archived, deleted or cleared; activate another plan first. Staff can delete a plan that has never been active. A plan that has been active must be archived first, and only admins can then delete it permanently.

Kit clashes are checked only within a plan. What is really on loan is recorded separately from plans, so switching plans does not change due dates in Circulation, and a kit that is out is still flagged in any plan that needs it before it is back.

In the database and API, plans are still called cycles (`cycles`, `cycle_id`, `/api/cycles`). The old `status` column is kept up to date for one release and is not used by the app.

### Schedule

For members, Schedule shows the active plan for their enrolled clubs. Meetings displays a calendar with past and unassigned meetings available too. Books groups assigned meetings by title; select a book or meeting to see its title details and labels alongside scheduled pickup/delivery and return dates. Dates do not confirm a pickup or return. For staff and admins, **Grid** is the default, with **Meetings**, **Kits** and **Member** views also available. **Clubs** filters the first three; the ⋯ beside a grid row can hide that club or show only it. **Member** shows exactly what a chosen member sees, and does not change the clubs shown. **Covers** and **Compact** change the grid's row height; Compact fits about three times as many clubs on screen. Kits groups assigned meetings by physical kit, while unassigned meetings appear in Grid and Meetings.

Staff and admins can generate A4 handouts for the selected plan and all clubs chosen in **Clubs**, independent of the schedule view or title highlighting. Choose one combined PDF or a ZIP containing a separate one-page PDF per club. Unassigned meetings and clubs without meetings are included. Each handout shows meeting dates, titles, covers and stored descriptions; missing covers use placeholders and descriptions may be shortened to fit. If all meetings cannot fit legibly, the export reports the affected clubs instead of omitting meetings. Draft changes are included and labeled on the handout; unapplied editor selections are not included. Web downloads the file and mobile opens the share sheet.

On Schedule, staff and admins choose **Grid**, **Meetings** or **Kits** above the schedule, then use **Export and handouts** in the ⋯ menu to save that view as CSV or PDF. Grid exports arrange title assignments by club and month, Meetings exports group meetings by club, and Kits exports group assigned meetings by physical kit. Grid and Meetings include unassigned meetings; Kits does not. Staff exports use the selected plan, the clubs chosen in **Clubs** and any draft changes (marked as such). When a title is highlighted in Grid, PDF exports the matching clubs as a single landscape page with other titles dimmed and the highlighted covers connected; CSV still includes all selected clubs. The PDF action is disabled when no selected clubs match, and warns if the grid must be scaled to very small text. Member exports include meetings, including unassigned ones, for selected enrolled clubs in the active plan. CSV includes schedule, title and kit details; PDF includes available title cover images. Missing, inaccessible or unsupported covers use placeholders and are reported after export. PDF export reports an error if its bundled font cannot display a character; CSV remains available. Web downloads a file; on mobile use the share sheet to save it. Exports are snapshots and do not update automatically. Demo roles are not access controls.

On desktop web, Schedule uses the available width and its Grid fits 12 months at a 1,280 CSS-pixel viewport at normal zoom. Additional months can be reached by scrolling horizontally. On native, staff and admins review one shown club at a time in a vertical monthly list. Choosing a club to review does not change the clubs shown, generation or export scope. A highlighted title limits the club picker to matching shown clubs and marks its matches; other months remain visible but dimmed. The highlighted PDF still shows all matching shown clubs with connecting lines.

Staff and admins can download, from **How this works** in Schedule's ⋯ menu, an illustrated guide to generating, reviewing, correcting, saving and publishing schedules, with screenshots from Demo preferences 2027. On mobile, choose a save destination from the system share sheet. Screenshots reflect the demo when captured, so current assignments may differ.

Staff can edit any plan, choosing it beside the page title. Changes save automatically to a working draft that other staff can see and continue. On the active plan, members see the changes only after **Publish changes**. Other plans have **Activate plan** instead, and **Save draft to plan** in the ⋯ menu. The status beside the plan name shows whether the plan is active, whether there is a draft and when it was saved. Select a meeting in Grid to see its details in the panel, then edit it to assign, clear, swap or move it and to lock or unlock its assignment. The title picker shows cover thumbnails and lists unused ranked titles first, then ranked titles already assigned to the club, followed by unranked titles. Expand a title to compare physical kits and their conflict previews; ranked titles without kits are shown as unavailable. Previews use a snapshot and are not a guarantee of availability. Closing the dialog asks before discarding an unapplied kit, date or swap selection. **Discard draft** in the ⋯ menu returns to the plan's saved schedule. A checkpoint is saved before each publish, save or activation; **History** in the ⋯ menu compares checkpoints and restores one into the draft.

**Conflicts** groups clashes by title and lists each one once. Select one to find and outline its meetings in the grid, or expand it for the full explanation. Its Changes tab lists what the draft changes against the plan's saved schedule.

Each club's fairness score averages the priority weight of its assigned titles over all its meeting slots. First priority scores 100%, the last of N priorities scores 1/N, and unranked, unassigned or repeated titles score zero. The finalized ranking is used when present; otherwise the combined member ranking is used. Clubs with no ranked priorities or no slots show N/A.

Staff grid cover badges show this same club priority; a dash means the assigned title is unranked. The red exclamation mark separately indicates an assignment needing review.

Clubs opens on a table. Switch from **List** to **Gallery** to see each club as a card with its leader, meeting rule, members, linked kits and the covers of books it has read. Clubs and Catalog & kits each remember the chosen view on the device.

On Clubs, staff choose a cadence of **Monthly** or **Every 6 weeks**, a meeting occurrence (for example 3rd Thursday or Last Wednesday, counted literally from the 1st of the month), a pickup offset from −7 to +7 days relative to the previous meeting, and optional skipped months (for example January and December). Each title is picked up within 7 days before or after the previous meeting (offset 0 is the same day as the meeting). The first meeting of a plan has no previous meeting, so its pickup uses the meeting rule applied to the previous calendar month. **Every 6 weeks** starts at the club's first meeting in an active (non-skipped) month of the plan, by its occurrence and weekday rule, and then meets every 42 days until the plan ends. Skipped months are treated as if they do not exist: for example, a club that skips January starts on the first Thursday of February. If a 42-day step lands in a skipped month, the meeting moves to the rule date in the next active month and stepping continues from there. Return is always 7 days after the meeting. Saving the club does not change existing meetings. Full generation creates or replaces slots for all shown clubs, including clubs with no existing slots, using their current cadence and meeting rules. After confirmation it replaces their existing dates and assignments, including locks. Single-club generation creates missing slots and keeps existing dates and assignments except where a confirmed cadence change removes meetings. On the active plan, all of this stays in the draft until it is published.


Staff can also choose a meeting weekday and its first, second, third, fourth or last week of each month. The weekday falls in that Monday-to-Sunday week, so "3rd Monday" and "3rd Wednesday" share the same week. The default is the first Monday. A date that falls outside the month moves one week inward, keeping its weekday. Changing the rule alone does not move dated or staged meetings; full regeneration replaces them with current rule dates after confirmation. Replacement dates are retained even without an assignment. Loan windows and turnaround conflicts use the actual meeting dates.

To deploy cadence and meeting rules, stop old API instances and writers, back up and verify the intended database, and review all pending migrations before running `npm run migrate` from `server`. Migration 013 converts recognized cadence values and stops with a list of any unrecognized values; correct those values before retrying. Migration 014 defaults clubs to first Monday, and Migration 015 defaults their offset to 0; neither changes existing meetings. Migration 021 adds the previous-meeting pickup flag, defaulting to off, so existing pickups are unchanged. Migration 022 allows cadence value 2 (every 6 weeks) and does not change existing clubs. Migration 023 removes the restriction that previous-meeting pickup applies only to six-weekly clubs, so all cadences can use it; existing clubs are unchanged. Deploy the updated API and app together and refresh or update all clients before allowing schedule generation: older clients do not apply offsets and can otherwise generate the wrong pattern. Club updates that omit the offset are rejected. Do not run the demo seed against an existing database.

The clubs chosen in **Clubs** are also the clubs included in full generation. Hidden clubs keep their meetings and assignments. Every meeting must be assigned before a plan is activated or changes to the active plan are published. At least one club must be shown to generate. Title highlighting does not change the selection, and generating for one club, from the ⋯ beside its name, leaves other clubs' assignments alone.

Open **Generate** and choose **Prioritise clubs** (the default) or **Prioritise utilisation**; changing the selection does not regenerate. Both first try to fill meetings with preferred kits, then use bounded rearrangements without reducing coverage. Clubs mode improves the lowest club fairness scores first. Utilisation mode seeks fewer distinct physical kits in the plan, then favours priority-weighted popular titles among participating clubs, then fairness. It may trade a higher club choice for kit reuse, but does not remove inventory. Kits that are out now still constrain availability; other plans do not. Single-club generation retains existing assignments and can fall back to unread unranked titles; the mode affects ranked order rather than optimising the whole plan.

Both full-generation modes keep locked assignments unless **Start over** is confirmed. They respect kits that are out, reading history, kit availability and turnaround rules. Search-limit messages mean further improvements may be possible, not that the result is optimal or every remaining slot impossible; limited kits, preferences or meeting dates can still leave gaps. Generation runs in small batches so the app remains responsive, and the result goes into the draft. **Reconcile to rules**, in the same panel, only re-dates meetings to each club's current rule.

The illustrated PDF's schedule and generation guidance can be updated by editing `scripts/update-schedule-guide.py`, installing `pypdf==7.1.0` and `reportlab==5.1.0` in a Python environment, and running `python scripts/update-schedule-guide.py`. It updates pages 1, 2, 3, 4, 6 and 8, keeping the illustrations on pages 2, 3 and 6 and leaving the other pages alone.

Manual overrides can include already-read or repeated titles, overlapping loan windows and unavailable or picked-up kits. The server validates current data and shows the specific warnings before changes to the active plan are published or another plan is activated. Such schedules may be physically impossible; review warnings carefully. Record integrity and full assignment remain mandatory. If shared inputs change, preserve or inspect your local work, refresh, then discard it and start again; after a failed or uncertain save, refresh, discard local changes and inspect the shared schedule before starting again. Schedule changes require Firebase administrator sign-in.

Catalog & kits opens on a table of titles with their genres, vibes, kits and availability. Select a title to see its synopsis, facts and kits in the panel, where the up and down arrow keys move between titles on web. Switch from **List** to **Gallery** to browse the same titles by cover; all four arrow keys work there, and **Sort** replaces the column headings. Change its genres and vibes there with **Choose genres** and **Choose book-club vibes**; nothing is saved until **Save labels**. **Add title**, **Edit title** and the kit actions open a dialog. Canceling a changed form asks before discarding it. If a save's outcome is uncertain or conflicts with another edit, refresh and inspect the shared catalog before reopening the form.

Search titles, authors, ISBNs, kit or copy barcodes, and labels, filter by **Genres and vibes**, or use **Needs details** to find titles with no genre or vibe, no ISBN or no kits. Staff manage the shared genre and book-club vibe lists from **Manage genres and vibes** in the ⋯ menu. These lists are independent of ISBNdb's source genres. Deleting a label requires confirmation and removes it from affected titles, not the titles or kits themselves.

On Preferences, search title labels or filter by genres and vibes. A title matches when it has every selected label, even if it has no kits. Labels are for discovery: a ballot selects a title, not a specific kit, and a match does not guarantee availability.

Before deploying this feature, back up the intended database and stop old API instances and other writers. Run `npm run migrate` in `server` to apply `009_title_labels.sql`, then deploy and verify the updated API before deploying the app. The migration combines all kit labels for each title and preserves source genres. Do not seed an existing database. Restoring the backup would discard writes made since the backup; plan recovery accordingly.

Older clients continue to see the title's shared labels on each kit. Editing labels on an existing kit replaces the title's labels for all its kits; creating a kit adds submitted labels without erasing existing ones. Moving a kit while also changing its labels is rejected: move it first, then edit the labels. Older clients omitting labels preserve the title's labels. The updated app requires the updated API.

The last administrator cannot be deleted or demoted. Memberships and users referenced by saved ballots cannot be removed; clearing individual marks does not remove a ballot record.

Increasing the turnaround buffer is rejected if it would make existing assignments overlap. Existing assignments retain their original loan dates when the loan length changes.

## Promotional page and web deployment

Share **https://bookclubparadise.app/about** to introduce Book Club Paradise to library staff. It is an advertising page in the style of the sister product's site (https://collectionparadise.com.au): a hero, the reasons to use the app, feature sections with product screenshots, and **Try app** links that open the existing Home page at **https://bookclubparadise.app/**. It needs no sign-in or library selection, makes no API or Firebase requests, and renders outside the app's providers (see the `/about` check in `src/app/_layout.tsx`). Its sections and copy live in `src/components/about/`; the route itself is `src/app/about.tsx`.

The page loads DM Sans and Source Serif 4 (from `@expo-google-fonts`) only on `/about`.

**Try app** opens Home, where visitors create an account or enter a code. See [Access](#access).

### Regenerate the About page screenshots

The screenshots in `assets/about/` are real screens captured from the app running on a demonstration library. The **books are real**: 40 titles, with their real cover images, taken from the Hume catalogue and chosen because the most Hume clubs scheduled them. Everything else is **fictional**: the "Harbour Library" name, its clubs, members and ballots, and the barcodes and branches. No Hume club, member, ballot or schedule appears, and Hume is never written to. The capture browser can reach only a local stand-in server.

From the repository root, with Chrome or Edge installed, first take a catalogue snapshot (only needed to choose or refresh the books), then capture:

```powershell
node --import tsx scripts/about-screenshots/snapshot.ts
node --import tsx scripts/about-screenshots/capture.ts
```

**`snapshot.ts` can’t read the catalogue any more**, because those endpoints are no longer public; the saved `titles.json` still works. It made only unauthenticated `GET` requests to the public club-schedule endpoints named in `EXPO_PUBLIC_API_URL`, so it cannot change anything. It keeps a whitelist of catalogue fields (title, author, ISBN, pages, a single derived genre, publisher, publication date, large-print and audio flags, cover URL) and a count of how many clubs scheduled each title, and saves them to `scripts/about-screenshots/data/titles.json`. It saves no synopsis, club, member, ballot or schedule data. It only picks books whose cover loads as a JPEG at least 250 px wide with normal book proportions, and downloads the covers to `.expo/about-screenshots/covers` (git-ignored). **Cover images are never committed**; they appear only, at small size, inside the five screenshots.

`capture.ts` builds the web app against a local API, serves `scripts/about-screenshots/fixtures.ts` and the cached covers, signs in a fabricated administrator for the staff screens, and writes five WebP files. It fails if any cover is not cached, if the page contacts any external host, or if the app attempts a write. Add `--skip-build` to reuse the last build, `--only=<name>` for one image, `--quality=<n>` to change WebP quality (default 80), or `--discover` to write PNGs to `.expo/about-screenshots/discover` for review. Builds, browser profiles and recording frames go in `book-club-about-screenshots` in the system temp folder, because a running Expo server watches the project folder and slows down badly when many files there are deleted. `metro.config.js` also excludes `.expo/about-screenshots` from that watching. The fixtures use the app's own scheduling code, and `npm test` checks that every meeting is assigned with no flagged or over-length loan.

Check each image before committing it: it should show real titles and covers, and no Hume club, member or other private name. The covers are publisher images served by ISBNdb. Their terms were not verified when this was set up, so confirm that using them in a public screenshot is allowed before you rely on it. The page footer credits authors and publishers.

The About page's videos, and `club-calendar.webp`, which is the share video's poster, still show the interface from before the toolbar and side-panel layout. The `--record` modes below, and the manual highlight steps, look for controls from that interface and must be updated before recording again.

### Re-record the schedule highlight video

The "Turn preferences into a draft schedule" row plays a short, silent, looping video of the schedule's **Highlight title** feature: a flagged loan is opened to show its turnaround warning, then its title is highlighted and a line traces it through five clubs. It uses the same fictional Harbour Library and real catalogue covers as the screenshots, plus a staged turnaround clash on one title (`buildHighlightShowcase()` in `fixtures.ts`; `npm test` checks the clash is real and that the default fixtures stay clean). It never touches Hume data.

1. Serve the showcase (builds the app, serves read-only fixtures and covers on `127.0.0.1:8098`, prints a `SHOWCASE` line naming the title, clubs and flagged meetings, and keeps running):

   ```powershell
   node --import tsx scripts/about-screenshots/capture.ts --serve --scenario=highlight
   ```

2. Open `http://127.0.0.1:8098/schedule` in a 1280 x 800 browser with a fabricated administrator session (the one `capture.ts` uses: a local-storage `firebase:authUser:fixture-api-key:book-club` entry and `selected-library-service=harbour`), block every non-local host, and record with Playwright's `page.screencast` (about 15 seconds, 25 fps). Open the flagged cover on the published cycle, choose **Highlight title**, then scroll back to the starting position so the last frame matches the first and the loop is seamless. The current video adds an overlay cursor, click ripples and three captions.
3. Encode with `ffmpeg` (for example the `ffmpeg-static` npm package installed in a temporary folder, not in this project), with no audio:

   ```powershell
   ffmpeg -i raw.webm -an -r 25 -c:v libvpx-vp9 -crf 36 -b:v 0 -pix_fmt yuv420p public/media/schedule-highlight.webm
   ffmpeg -i raw.webm -an -r 25 -c:v libx264 -crf 26 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart public/media/schedule-highlight.mp4
   ```

4. Replace `assets/about/schedule-highlight-poster.webp` with a still of the highlighted state (it is shown while the video loads, when reduced motion is on, and if the video cannot play).
5. Bump `?v=` in the `scheduleVideo` URLs in `src/components/about/content.ts` so browsers fetch the new files.

The videos live in `public/media/` (not `public/about/`, which would clash with the `/about` route), so the static site serves them with range requests. The player (`src/components/about/loop-video.web.tsx`) is muted, starts when scrolled into view, pauses when scrolled away, never autoplays when the visitor prefers reduced motion, and has a Pause/Play button.

### Re-record the club-schedule share video

The "Give members and clubs a clear view" row plays a short, silent, looping video of the club schedule: the staff **Copy link** share card, the overview calendars with covers, then the **Export compact PDF** click. The export is really run, and the script checks that the download is a PDF named `<club>-compact-overview-<date>.pdf`. The PDF itself is not shown. It uses the fictional Harbour Library, club `c1` and real catalogue covers (`buildClubShareShowcase()` in `fixtures.ts`; `npm test` checks that the cycle is published, has no flagged loans, and that the club's schedule spans 12 months). It never touches Hume data.

1. Install `ffmpeg-static` in a folder outside this project (it is not a project dependency), and point `FFMPEG` at its binary:

   ```powershell
   $env:FFMPEG = "<path>\node_modules\ffmpeg-static\ffmpeg.exe"
   node --import tsx scripts/about-screenshots/capture.ts --record=share
   ```

   The script builds the app, starts the fixture API on a local port, drives headless Chrome over the DevTools protocol with real mouse input, records the screencast, and writes `public/media/club-share.webm` and `club-share.mp4` (same encoding as the highlight video). Add `--skip-build` to reuse the last build. It fails if any external host is contacted, the app attempts a write, or the PDF is missing or invalid. Captions and the cursor are drawn on top of the page by the script.
2. Bump `?v=` in the `shareVideo` URLs in `src/components/about/content.ts` so browsers fetch the new files.
3. The poster is `assets/about/club-calendar.webp`, which the `clubShareVideo` entry points to. The page this video shows has since been replaced by share links on Schedule, so the script's share steps must be rewritten before it is recorded again. Re-generate it with `--only=club-calendar` if the look changes.

In the test environment the fixture covers are local, so the PDF reports "12 titles have no usable cover" and uses placeholders. This appears in the recording only as that message. Real covers are unaffected.

### Re-record the preference demo video

The "See demand across all your clubs" row plays a short, silent, looping video in two parts: a member ranks titles on the **Preferences** page (adds a cover, then moves one earlier), then a staff administrator sorts the preference grid by one club's ranking. It uses the fictional Harbour Library, member `m1-2` in club `c1` and real catalogue covers (`buildPreferenceDemoShowcase()` in `fixtures.ts`; `npm test` checks the member has a draft ballot with at least one title left to rank). It never touches Hume data.

1. Install `ffmpeg-static` in a folder outside this project, as for the share video, and point `FFMPEG` at its binary. Then run:

   ```powershell
   node --import tsx scripts/about-screenshots/capture.ts --record=preferences
   ```

   The script builds the app, starts the fixture API on a local port, drives headless Chrome over the DevTools protocol with real mouse input, records the screencast, and writes `public/media/preference-demo.webm` and `preference-demo.mp4` (same encoding as the other videos). Add `--skip-build` to reuse the last build. Ballot saves are accepted only in this run and only update the in-memory fixture; every other write is refused. It fails if any external host is contacted or the app attempts any other write.
2. Bump `?v=` in the `preferenceVideo` URLs in `src/components/about/content.ts` so browsers fetch the new files.
3. The poster is `assets/about/preference-demo-poster.webp`, a frame from the admin grid sort. Replace it if the look changes.

### Re-record the promotional video

The About page header now plays the edited marketing video instead (see "Edit the marketing video in DaVinci Resolve" below). The older promo described here is still recorded by `--record=promo`, but the page no longer uses it.

This promo is a silent, captioned video of about 118 seconds. It walks through Gather, Compare, Schedule and Share, with title and chapter cards, larger captions and quick product stops. Each chapter card fades in and out, and page changes happen under a dark veil, so the video has no raw page loads or sliding cards. Gather scrolls the preferences page, opens a title's details, then reorders a ranked title with its arrow buttons. Compare scrolls the sort table so its header and several rows are visible, pans across to the right-hand club columns and back, then sorts the titles by one club's ranking. Schedule highlights three titles in turn, then opens the Kits view and expands a kit's calendar. Share shows the compact PDF. It uses the same fictional Harbour Library data and real covers as the other videos, and never touches Hume data.

1. Point `FFMPEG` at the `ffmpeg-static` binary, as above, then run:

   ```powershell
   node --import tsx scripts/about-screenshots/capture.ts --record=promo --skip-build
   ```

   This writes `public/media/promo.webm` and `promo.mp4`. It runs the real flows, so it takes several minutes. It applies the same network and write checks as the other recordings. The Share chapter shows the compact PDF downloaded from the app, rasterised with `pdfjs-dist` and `@napi-rs/canvas`. `@napi-rs/canvas` is pinned to 0.1.x because 1.x cannot render pdf.js pages in Node. Covers are served from the local cache under an allow-listed host, so the PDF shows real covers without any external request.
2. Bump `?v=` in the `promoVideo` URLs in `src/components/about/content.ts`.
3. The poster is `assets/about/promo-poster.webp`, the title card. Re-extract it from the first second of the video if the title card changes.

Deploy the frontend through the existing Render static site and custom domain. Preserve its existing public Expo environment variables and build steps; the web export command is `npx expo export -p web`, with `dist` as the publish directory. A clean dependency installation uses `npm ci` from the repository root.

The app uses Expo Router's single-page web output. In Render, keep a **Rewrite** rule from `/*` to `/index.html`, after any more-specific rules, so shared routes and reloads work without changing the browser URL. Do not use a redirect to Home. No backend changes or database migrations are required for this page. Because the output is a single page, link previews on social networks and chat apps show the app's generic title rather than this page's. After deployment, verify `/about` directly in a fresh browser, reload it, and check that every **Try app** link opens the normal Home flow. The URL is ready to share only once that deployment is verified.

### Edit the marketing video in DaVinci Resolve

The marketing video plays in the About page header. It is a 1080p edit kept in `PromotionalVideo\` at the repository root. That folder's README is the quick reference for everyday tasks. Only its `README.md` and `timeline.json` are tracked in git; the clips and images are regenerated, and Resolve renders go in `PromotionalVideo\renders\`.

To record it, set `FFMPEG` as above (or put ffmpeg on PATH), then run:

```powershell
node --import tsx scripts/about-screenshots/capture.ts --record=promo-marketing --replace
```

The Gather scene is recorded on a phone (390x844 at 3x), because members rank on their phones. The staff scenes are recorded at 1600x1000 CSS pixels and 1.2x density, so more of each page is in view and the footage is still a sharp 1920x1200. At each key moment the recorder focuses on part of the page: a pulsing ring (and, for small targets, a dimmed page) is baked into the footage, and a zoom is written to `timeline.json` for the edit. Moments are timed in seconds on screen, so each one stays long enough to read: each callout appears just before its action, and the result holds before the next step. All the pacing (the overall speed, the cursor and scroll speeds, card lengths and the hold after each moment) is in `promoPace` in `capture.ts`; raise `baseSpeed` for a shorter cut or lower it for a longer one, then record again.

Before recording, the script exports the compact PDF for six fixture clubs and renders their first pages. The run uses the same fixture data and network and write checks as the other recordings. The book descriptions come from `scripts/about-screenshots/synopses.ts`, written for the demonstration (a synopsis saved by `snapshot.ts --synopses` takes precedence), and the discussion notes are fictional prompts from `fixtures.ts`. The script refuses to replace an existing recording without `--replace`, and it replaces only what it writes, keeping `renders\` and the README:

- `source\`: one unzoomed clip per recorded scene. Titles, callouts and crossfades are not baked in, but the cursor, click ripples and focus rings are. The phone scene is a tall clip about 554x1200.
- The clips the timeline uses (`01-gather.mp4` and so on), rendered from `source\` with the zooms in `timeline.json`.
- `timeline.json`: the cut, all in frames at 25 fps.
  - `montage`: the opening cuts, each a moment (`file`, `in`, `frames`) taken from a clip, with an 8-frame cross dissolve between them. Set `montageFlash` to `true` for a 2-frame white flash between cuts instead.
  - `scenes`: each has an optional card (heading, text, length, a `badge` that is `logo` or a chapter icon, and an optional `button`), and either a clip or `stills`.
  - A clip has its file, length, the `in`/`out` frames of the recording inside the clip's handles, its `device` (`phone` or `desktop`) and `footage` size, its `zooms` (`in`/`out`, the point `x`/`y` in the clip's pixels, and `scale`), and its `callouts`, with text and `in`/`out` on the same clip-local count.
  - `stills` is the PDF flick: the page renders in `pdfs\`, frames per page, the hold on the last one, and its callout.
- Images the timeline uses, all full-frame: `background-gradient.png`, `window-frame.png` (the browser window around each desktop recording), `phone-frame.png`, `logo.png`, `badge-*.png` (the chapter badges), `flash.png`, `callouts\` (one pill per callout, sized and wrapped to its text) and `flick\` (the growing pile of PDFs).
- `book-club-paradise-promo.fcpxml`: the Resolve timeline built from those files.
- `review.mp4`: a quick review cut with the cards and zooms baked in but no callouts, frames or flick. It is not the final video.

Import the FCPXML into Resolve (File → Import → Timeline). It has six video tracks:

- V1: the gradient, for the whole length.
- V2: the logo or chapter badge on each card.
- V3: the storyline. The montage, title cards, recordings and the PDF flick, with a 22-frame cross dissolve between sections and a marker at each card. Each recording already has its window or phone baked in, so it dissolves as one picture.
- V4: the callout pills, and the button on the closing card. The text is inside each image.
- V5: unused. Callout text used to sit here as titles; it is now baked into the pill images, so it fades with them.
- V6: unused. A phone is baked into its recording.

The badges, callouts and button are attached to their card or clip, so they move with it, and they fade in and out with the dissolves either side of their item, using opacity keyframes the script writes. Card headings and body text are still editable titles on V3.

To change copy, timings, zooms, montage cuts or the flick without recording again, edit `timeline.json` and run `node --import tsx scripts/about-screenshots/build-timeline.ts`. That re-renders any clip whose zooms changed (it needs ffmpeg) and regenerates every image. Callout and button text is in the images, so edit it in `timeline.json` rather than in Resolve. Zooms are baked into the clips rather than keyframed in Resolve, since Resolve's FCPXML import is unreliable with keyframes. The FCPXML refers to media by absolute path, so run the same command after moving the folder. Transition length and section structure are in `scene-timeline.ts`; the zoom easing (a 20-frame smootherstep ramp) is in `marketing-post.ts`; the window and phone layouts, callout placement, font sizes and image styles are in `timeline-images.ts`. The titles use DM Sans; install it from `node_modules/@expo-google-fonts/dm-sans` if Resolve substitutes another font.

To publish an edit on the About page:

1. Render it from Resolve as 1080p H.264 into `PromotionalVideo\renders\`.
2. Run `node --import tsx scripts/about-screenshots/publish-promo.ts`. It takes the newest render, or a file you pass. It writes a muted 720p `public/media/promo-hero.mp4` and `.webm`, plus a poster from the opening title card at `assets/about/promo-hero-poster.webp`.
3. Bump `?v=` in the `promoVideo` URLs in `src/components/about/content.ts`.

Keep the full-size render out of `public/`, since everything there is deployed with the site.

### The demo-library promo

`PromotionalVideo-demo\` holds a second promo, recorded from the demo library that any visitor can open. It follows members voting, staff generating and fixing a schedule, and sharing it as links and PDF handouts. Its `README.md` covers opening it in Resolve, rebuilding and recording again. Recording runs the real app and API against a throwaway local database:

```powershell
node --import tsx scripts/about-screenshots/demo-story.ts --fresh
```

### App Review pack

`AppReview/` has the reply to Apple's questions, a checklist to finish before sending it, and a guide to filming the recording on an iPad. `scripts/about-screenshots/review-story.ts` records a rehearsal of it.

## Deploy the backend to Render

Connect the repository to a Node web service with:

- Root directory: `server`
- Build command: `npm ci`
- Start command: `npm start`
- Health check path: `/health`
- `NODE_VERSION=22.22.0`
- `DATABASE_URL` set privately in Render's environment settings
- `ISBNDB_API_KEY` set privately in Render's environment settings (optional, enables cover thumbnails)
- `TRUST_PROXY_HOPS`, only if the number of proxies in front of the API isn't 1. Wrong codes are counted per visitor address, which depends on it
- `ALLOWED_ORIGINS` set to the exact deployed web origin and any other permitted browser origins

Render supplies `PORT`. Run migrations deliberately against the intended database, then deploy the updated API and app together. The `/api/shared` endpoint requires a selected service, as do other service-dependent endpoints; older clients without service context cannot use them. The legacy seed is unavailable after migration 018. Render's root directory contains only `server`, so it does not depend on root Expo files.

## Checks

Run `npm test` in `server` for backend tests. PostgreSQL integration tests run only when both `TEST_DATABASE_URL` and `TEST_DATABASE_CONFIRM=isolated` are set for a dedicated test database; they create and remove their own uniquely named schema. Never point them at a database containing data you care about. The demo-preferences integration test also needs the root development dependencies installed to exercise app scheduling logic.

From the repository root, run `npm test`, `npx tsc --noEmit` and `npx expo lint` for the Expo app.
