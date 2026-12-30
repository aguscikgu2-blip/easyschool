# Apps Script backend EasySchool staging

## Baseline and compatibility

The active deployment remains compatible with the legacy PBKDF2-HMAC-SHA256 hash format. The candidate adds an optional `@noble/hashes@1.8.0` bundle, but `PASSWORD_HASH_IMPLEMENTATION` defaults to `legacy`. Do not change that property on the active deployment until the candidate benchmark, hash comparison, and staging login have passed.

The compatible parameters are unchanged:

- UTF-8 salt and password bytes.
- PBKDF2-HMAC-SHA256.
- Salt block = UTF-8 salt followed by `00 00 00 01`.
- `PASSWORD_ITERATIONS`, default `12000`, clamped to 10000–50000 as before.
- Derived key length 32 bytes.
- Lowercase 64-character hexadecimal output.

`@noble/hashes@1.8.0` is MIT licensed and has no runtime dependencies. The bundle is generated reproducibly from `src/core/security/passwordHash.ts`; Apps Script receives only the generated plain JavaScript file and does not need Node.js, ESM imports, WebCrypto, or browser APIs.

## Prepare the candidate files

From `D:\EasySchool`:

```powershell
npm ci
npm run build:apps-script-hasher
```

Copy these files into the staging Apps Script project:

1. `backend/apps-script/Code.gs`
2. `backend/apps-script/Provisioning.gs`
3. `backend/apps-script/EasySchoolPasswordHash.bundle.js`

Keep `backend/apps-script/NOBLE_HASHES_LICENSE.txt` with the project source/archive. Do not copy `.env`, `AUTH_USERS`, passwords, tokens, or Spreadsheet IDs into the repository.

## Candidate installation and validation

1. Keep the current Web App deployment unchanged. In Apps Script, save the three candidate files and create a separate test deployment, or create a new version while retaining the current deployment version for rollback.
2. Leave `PASSWORD_HASH_IMPLEMENTATION` unset or set it to `legacy` first. Keep `PASSWORD_ITERATIONS` at its current value (normally `12000`); do not lower it.
3. Run this function with a synthetic password entered only in the editor:

   ```text
   benchmarkPasswordHash(12000, 5, '<synthetic-password-entered-at-runtime>')
   ```

   It returns legacy/new minimum, median, average, maximum, speedup factor, library version, and `hashesMatch`. The password is not logged or persisted. Require `hashesMatch: true` for every run.
4. Record at least five samples for the old and new implementation. The `<1 second` target is an objective, not a claim; accept it only from the Apps Script result, not from Node.js.
5. Set `PASSWORD_HASH_IMPLEMENTATION=noble` only on the candidate deployment after the comparison passes. Test login using each existing staging account, then test `validateSession`, bootstrap, RBAC denial, logout/revoke, and both school IDs. No password reset or account rewrite is required.
6. If staging login and bootstrap pass, the candidate can replace the active Web App deployment. The frontend contract is unchanged, so no frontend API migration is required.

## Rollback

Rollback is non-destructive:

1. Set `PASSWORD_HASH_IMPLEMENTATION=legacy` in Script Properties and save. Existing hashes and accounts remain untouched.
2. If the candidate bundle is missing or the candidate version is unhealthy, switch the Web App deployment back to the previously active Apps Script version/deployment.
3. Verify health, login, bootstrap, and session validation with an existing staging account.
4. Do not delete `AUTH_USERS`, `SESSION_STORE`, spreadsheets, IndexedDB, or Outbox records during rollback.

## Existing staging provisioning

1. Create one staging Apps Script project accessible only to the operator. Never use SAS production spreadsheets.
2. Run `provisionDemoDatabases()` once. It creates/uses only the two dummy databases and leaves populated tabs untouched.
3. Generate a user with `makeStagingUserRecord(...)` using a password supplied at runtime, then store only the returned record in Script Property `AUTH_USERS`.

Minimum properties include:

```text
SCHOOL_DB_MAP = {"school-a":"SPREADSHEET_ID_DUMMY_A","school-b":"SPREADSHEET_ID_DUMMY_B"}
AUTH_USERS = [{"id":"user-admin-a","schoolId":"school-a","email":"admin@sekolah.id","name":"Admin Sekolah","roles":["ADMIN"],"active":true,"salt":"SALT_RANDOM","passwordHash":"PBKDF2_HMAC_HEX"}]
PASSWORD_ITERATIONS = 12000
PASSWORD_HASH_IMPLEMENTATION = legacy
```

Deploy as a Web App running as the owner, configure access according to policy, and test over HTTPS. Login, bootstrap, `getTeachers`, and `submitOutbox` use POST JSON bodies; token values are never placed in URLs. Real API mode never falls back to mock mode.
