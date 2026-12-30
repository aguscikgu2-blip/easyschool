# Authentication performance optimization — 0.1.4-dev candidate

## Why the hash path is being optimized

The staging benchmark reported 20.435 ms, 6.841 ms, and 13.638 ms values for the legacy implementation (as supplied by the staging test). The implementation performs thousands of Apps Script `Utilities.computeHmacSha256Signature()` calls. The login delay is therefore consistent with per-call Apps Script overhead, not with a change to the security parameters. The optimized candidate remains unmeasured on Apps Script until the manual candidate deployment procedure is completed.

The candidate uses `@noble/hashes@1.8.0` (MIT) in a reproducible bundle. It retains PBKDF2-HMAC-SHA256, UTF-8 byte handling, the legacy salt suffix `00 00 00 01`, the configured iteration clamp, a 32-byte derived key, and lowercase hexadecimal output. The old implementation remains in `Code.gs` as `legacyPasswordHash_` and is the default.

## Activation gate

The candidate is not considered active until Apps Script reports:

1. At least five benchmark samples for both implementations.
2. `hashesMatch: true` for all compatible parameters.
3. New implementation measurements recorded from Apps Script, not Node.js.
4. Existing staging accounts can login without password reset.
5. Bootstrap, session validation, RBAC, revoke/logout, and both school scopes pass.

The exact installation and rollback procedure is in `backend/apps-script/README.md`. No frontend deployment should be treated as the optimized-auth release until this gate passes.

## Independent verification

`tests/password-hash.test.ts` compares the canonical wrapper with Node `crypto.pbkdf2Sync` for ASCII, Unicode, long password, different salt, and multiple iteration values. It also evaluates the generated Apps Script bundle in a VM without imports or Node APIs.
