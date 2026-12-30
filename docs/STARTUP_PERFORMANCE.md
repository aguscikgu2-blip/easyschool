# Startup performance and local-first rendering — 0.1.4-dev

## Confirmed root cause

The three bootstrap requests were caused by React state identity churn, not by `StrictMode` (`src/main.tsx` does not enable it):

1. `SchoolDataProvider` started bootstrap for the persisted session.
2. `AuthProvider.initialize()` loaded the same session again and called `setSession` with a new object.
3. Successful `validateSession` called `setSession` again with another object.
4. `SchoolDataProvider` depends on the session object, so both object changes retriggered its effect.

`AppShell` and `DashboardPage` had no independent bootstrap call. `SyncProvider` starts sync but does not call bootstrap.

## Changes

- Added `BootstrapRequester`, a single-flight coordinator keyed by `sessionId`, `schoolId`, and `user.id`.
- Avoided session state updates when the authenticated identity is unchanged.
- Set Auth startup loading to non-blocking. An unexpired persisted session renders the shell immediately; validation continues asynchronously.
- IndexedDB cache now turns off workspace loading before the network bootstrap completes. Server refresh remains asynchronous and still enforces expiry/revoke/RBAC through the existing API path.
- Added API, App Shell, and Dashboard performance events through `easyschool:metric`. Listen in DevTools with:

  ```js
  window.addEventListener('easyschool:metric', event => console.table(event.detail))
  ```

  API events report request duration by action; render events report `app-shell` and `dashboard` duration from the startup mark.
- Changed manifest `start_url`, `scope`, and icon paths to relative URLs so the manifest resolves under `/easyschool/` and other Vite base paths.

## Measurement status

User-provided baseline: session validation 2.23 s; bootstrap requests 2.76 s, 4.09 s, and 4.02 s; shell about 15 s; workspace about 5 s.

The candidate has automated request-deduplication and cache-first tests, and both Vite development and production preview served valid HTML and JSON manifests. A real browser trace with a persisted staging session is still required to claim the 1–2 s target or a measured post-change request count. The target is not claimed from unit tests or build time.
