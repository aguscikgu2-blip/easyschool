# Authentication, session, and offline stability — 0.1.3-dev

## Audit findings

1. The previous session store used `sessionStorage`, so a browser/PWA restart did not restore the valid session.
2. Session initialization cleared the session for timeout and network errors. Those failures do not prove expiry or revocation.
3. The UI timeout raced outside the Apps Script `fetch`; after 10 seconds the UI stopped waiting while the request could remain active.
4. Outbox selection was school-scoped only. A different identity in the same browser could therefore submit a previous identity's transactions.
5. Bootstrap and successful sync could overwrite local pending changes, and sync removed a whole batch without checking each transaction acknowledgement.
6. The real-mode login form was prefilled with mock credentials.

## Implemented controls

- Session persistence uses `localStorage`, migrates the previous key, and removes a session only for local expiry, explicit revoke, or an explicit authentication rejection. Network/timeout errors preserve it.
- Each Apps Script operation has its own abortable timeout. Login uses 30 seconds to accommodate PBKDF2 and cold start; bootstrap uses 20 seconds; sync uses 30 seconds.
- Login, session initialization, and sync use single-flight protection. The API never falls back from real mode to mock mode.
- Outbox operations are selected by both school and user. The outbox remains until every submitted transaction ID has a valid acknowledgement.
- Orphaned `SYNCING` records are recovered to `RETRY` when the app starts a new sync. Retry uses bounded exponential backoff with jitter; session expiry keeps the transaction retryable and requests reauthentication.
- Bootstrap and sync overlay unresolved local operations over server data. IndexedDB schema version 2 is additive and does not remove existing stores, sessions, or outbox records.
- The Service Worker caches only same-origin GET shell/assets, uses network-first navigation, excludes API-like URLs, and never handles POST authentication or transaction responses.

## PBKDF2 measurement

Apps Script retains the existing PBKDF2-HMAC-SHA256 algorithm and compatible password hashes. Run `benchmarkPasswordHash(12000, 3, '<synthetic password supplied at runtime>')` in the staging editor to record the runtime average. The password is not stored or logged. Do not lower `PASSWORD_ITERATIONS` to compensate for a slow runtime; adjust operational timeout only after recording the staging result.

## Verification

- `npm run typecheck` — passed.
- `npm test` — passed, 23 tests across 5 files; the original 13 tests remain green and 10 focused stability tests were added.
- `npm run build` — passed with production Apps Script configuration from the local environment.
- Apps Script `GET` health check — HTTP 200 during this run. No staging login or physical-device test was claimed because credentials/device access were not provided.
- `git diff --check` — passed; only line-ending normalization warnings were reported by Git.
