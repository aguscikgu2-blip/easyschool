/**
 * EasySchool Apps Script API v1.
 *
 * Konfigurasi wajib di Script Properties (tidak disimpan di repository):
 * SCHOOL_DB_MAP = {"school-a":"spreadsheet-id-a","school-b":"spreadsheet-id-b"}
 * AUTH_USERS = [{"id":"...","schoolId":"school-a","email":"...","name":"...","roles":["ADMIN"],"active":true,"salt":"...","passwordHash":"..."}]
 * SESSION_TTL_SECONDS = 28800 (opsional)
 *
 * Semua operasi selain health memakai POST body. Web App Apps Script tidak perlu
 * menerima Spreadsheet ID dari client dan token tidak pernah diletakkan di URL.
 */
var API_VERSION = 2;
var TEACHER_HEADER = ['GURU_ID', 'NAMA', 'NIP_NIK', 'MAPEL', 'STATUS', 'REV', 'UPDATED_AT', 'UPDATED_BY'];
var STUDENT_HEADER = ['SISWA_ID', 'NAMA', 'NISN', 'KELAS_ID', 'STATUS'];
var CLASS_HEADER = ['KELAS_ID', 'NAMA', 'TINGKAT', 'STATUS'];
var SUBJECT_HEADER = ['MAPEL_ID', 'NAMA', 'STATUS'];
var PERIOD_HEADER = ['PERIODE_ID', 'TAHUN', 'SEMESTER', 'STATUS', 'VALID_FROM', 'VALID_UNTIL'];
var SCHOOL_CONFIG_HEADER = ['SCHOOL_ID', 'NAMA', 'KODE', 'KOTA', 'ACTIVE_PERIOD', 'SCHEMA_VERSION'];
var META_HEADER = ['KEY', 'VALUE'];
var IDEMPOTENCY_HEADER = ['TRANSACTION_ID', 'FINGERPRINT', 'RESPONSE_JSON', 'CREATED_AT'];
var SESSION_HEADER = ['TOKEN_HASH', 'SESSION_ID', 'USER_ID', 'SCHOOL_ID', 'EXPIRES_AT', 'REVOKED_AT', 'CREATED_AT'];
var INTENT_HEADER = ['TRANSACTION_ID', 'FINGERPRINT', 'REQUEST_JSON', 'BASE_REVISION', 'STATUS', 'TARGET_JSON', 'SERVER_REVISION', 'CREATED_AT'];

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function success_(data) { return json_({ok: true, apiVersion: API_VERSION, data: data}); }
function failure_(code, message, retryable) { return json_({ok: false, apiVersion: API_VERSION, error: {code: code, message: message, retryable: !!retryable}}); }

function property_(key, fallback) {
  return PropertiesService.getScriptProperties().getProperty(key) || fallback;
}

function mapSchools_() {
  var raw = property_('SCHOOL_DB_MAP', '{}');
  var map = JSON.parse(raw);
  if (!map || typeof map !== 'object') throw new Error('SCHOOL_DB_MAP tidak valid.');
  return map;
}

function database_(schoolId) {
  if (!/^[a-z0-9-]{2,80}$/.test(schoolId)) throw new Error('Identitas sekolah tidak valid.');
  var spreadsheetId = mapSchools_()[schoolId];
  if (typeof spreadsheetId !== 'string' || !spreadsheetId) throw new Error('Sekolah belum dipetakan pada backend.');
  return SpreadsheetApp.openById(spreadsheetId);
}

function sheet_(spreadsheet, name, header) {
  var sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, header.length).setValues([header]);
  var current = sheet.getRange(1, 1, 1, header.length).getDisplayValues()[0];
  if (JSON.stringify(current) !== JSON.stringify(header)) throw new Error('Header sheet ' + name + ' tidak sesuai schema.');
  return sheet;
}

function digestHex_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8);
  return bytes.map(function(byte) { var value = byte < 0 ? byte + 256 : byte; return ('0' + value.toString(16)).slice(-2); }).join('');
}

function safeEqual_(left, right) {
  left = String(left || ''); right = String(right || '');
  var length = Math.max(left.length, right.length); var difference = left.length ^ right.length;
  for (var i = 0; i < length; i++) difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  return difference === 0;
}

function meta_(spreadsheet, key, fallback) {
  var sheet = sheet_(spreadsheet, 'SYSTEM_META', META_HEADER);
  var values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues() : [];
  for (var i = 0; i < values.length; i++) if (values[i][0] === key) return values[i][1];
  sheet.appendRow([key, String(fallback)]);
  return String(fallback);
}

function setMeta_(spreadsheet, key, value) {
  var sheet = sheet_(spreadsheet, 'SYSTEM_META', META_HEADER);
  var values = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues() : [];
  for (var i = 0; i < values.length; i++) {
    if (values[i][0] === key) { sheet.getRange(i + 2, 2).setValue(String(value)); return; }
  }
  sheet.appendRow([key, String(value)]);
}

function teacherRow_(value, schoolId, existingRev) {
  if (!value || typeof value !== 'object') throw new Error('Payload guru kosong.');
  var id = String(value.id || '');
  var name = String(value.name || '').trim();
  var employeeNumber = String(value.employeeNumber || '').trim();
  var subjects = Array.isArray(value.subjects) ? value.subjects.map(function(subject) { return String(subject).trim(); }).filter(Boolean) : [];
  var status = String(value.status || '');
  if (!/^[A-Z0-9-]{2,30}$/.test(id)) throw new Error('ID guru tidak valid.');
  if (!name || name.length > 120 || /^[=+@-]/.test(name) || /[\x00-\x1f]/.test(name)) throw new Error('Nama guru tidak valid.');
  if (!employeeNumber || employeeNumber.length > 40 || /^[=+@-]/.test(employeeNumber)) throw new Error('NIP/NIK tidak valid.');
  if (!subjects.length || subjects.length > 10 || subjects.join(', ').length > 400) throw new Error('Mata pelajaran tidak valid.');
  if (['AKTIF', 'NONAKTIF'].indexOf(status) === -1) throw new Error('Status guru tidak valid.');
  return {id: id, schoolId: schoolId, name: name, employeeNumber: employeeNumber, subjects: subjects, status: status, rev: Number(existingRev || 1), updatedAt: new Date().toISOString()};
}

function readTeachers_(spreadsheet, schoolId) {
  var sheet = sheet_(spreadsheet, 'MASTER_GURU', TEACHER_HEADER);
  var count = sheet.getLastRow() - 1;
  if (count <= 0) return [];
  var values = sheet.getRange(2, 1, count, TEACHER_HEADER.length).getDisplayValues();
  return values.filter(function(row) { return row.some(Boolean); }).map(function(row) {
    return teacherRow_({id: row[0], name: row[1], employeeNumber: row[2], subjects: row[3].split(',').map(function(value) { return value.trim(); }), status: row[4]}, schoolId, row[5]);
  });
}

function countDataRows_(spreadsheet, name, header) {
  var sheet = sheet_(spreadsheet, name, header);
  if (sheet.getLastRow() <= 1) return 0;
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues().filter(function(row) { return String(row[0]).trim(); }).length;
}

function schoolProfile_(spreadsheet, schoolId) {
  var sheet = sheet_(spreadsheet, 'SCHOOL_CONFIG', SCHOOL_CONFIG_HEADER);
  if (sheet.getLastRow() > 1) {
    var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, SCHOOL_CONFIG_HEADER.length).getDisplayValues();
    for (var i = 0; i < values.length; i++) if (values[i][0] === schoolId) return {id: schoolId, name: values[i][1], code: values[i][2], city: values[i][3], activePeriod: values[i][4]};
  }
  return {id: schoolId, name: property_('SCHOOL_NAME_' + schoolId, schoolId), code: property_('SCHOOL_CODE_' + schoolId, schoolId.toUpperCase()), city: property_('SCHOOL_CITY_' + schoolId, ''), activePeriod: property_('ACTIVE_PERIOD_' + schoolId, '2026/2027 · Ganjil')};
}

function writeTeachers_(spreadsheet, teachers) {
  var sheet = sheet_(spreadsheet, 'MASTER_GURU', TEACHER_HEADER);
  var oldRows = Math.max(sheet.getLastRow() - 1, 0);
  var rows = teachers.map(function(teacher) { return [teacher.id, teacher.name, teacher.employeeNumber, teacher.subjects.join(', '), teacher.status, teacher.rev, teacher.updatedAt || new Date().toISOString(), teacher.updatedBy || '']; });
  var count = Math.max(oldRows, rows.length);
  if (count > 0) {
    while (rows.length < count) rows.push(['', '', '', '', '', '', '', '']);
    sheet.getRange(2, 1, count, TEACHER_HEADER.length).setValues(rows);
  }
}


function normalizePasswordIterations_(iterations) {
  return Math.max(10000, Math.min(Number(iterations || 12000), 50000));
}

// Kept unchanged as a rollback path and for verifying old deployments.
function legacyPasswordHash_(salt, password, iterations) {
  // PBKDF2-HMAC-SHA256
  var rounds = normalizePasswordIterations_(iterations);

  var saltBytes = Utilities.newBlob(String(salt)).getBytes();

  var passwordBytes = Utilities.newBlob(
    String(password)
  ).getBytes();

  saltBytes.push(0, 0, 0, 1);

  var u = Utilities.computeHmacSha256Signature(
    saltBytes,
    passwordBytes
  );

  var result = u.slice();

  for (var i = 1; i < rounds; i++) {

    u = Utilities.computeHmacSha256Signature(
      u,
      passwordBytes
    );

    for (var j = 0; j < result.length; j++) {
      result[j] = result[j] ^ u[j];
    }

  }

  return result.map(function(byte) {
    var value = byte & 255;
    return ('0' + value.toString(16)).slice(-2);
  }).join('');
}

function passwordHash_(salt, password, iterations) {
  var rounds = normalizePasswordIterations_(iterations);
  var implementation = String(property_('PASSWORD_HASH_IMPLEMENTATION', 'legacy')).toLowerCase();
  if (implementation === 'noble') {
    if (typeof EasySchoolPasswordHash === 'undefined' || !EasySchoolPasswordHash.derive) throw new Error('PASSWORD_HASH_BUNDLE_MISSING');
    return EasySchoolPasswordHash.derive(Utilities.newBlob(String(salt)).getBytes(), Utilities.newBlob(String(password)).getBytes(), rounds);
  }
  return legacyPasswordHash_(salt, password, rounds);
}

function hash_(salt, password) {
  return passwordHash_(salt, password, property_('PASSWORD_ITERATIONS', '12000'));
}

/**
 * Manual performance check. The password is supplied only at execution time,
 * is never logged or persisted, and is intentionally not a production login.
 */
function benchmarkStats_(samples) {
  var ordered = samples.slice().sort(function(a, b) { return a - b; });
  return {
    minMs: ordered[0],
    medianMs: ordered[Math.floor(ordered.length / 2)],
    averageMs: samples.reduce(function(total, value) { return total + value; }, 0) / samples.length,
    maxMs: ordered[ordered.length - 1]
  };
}

function benchmarkPasswordHash(iterations, samples, password) {
  var rounds = normalizePasswordIterations_(iterations || property_('PASSWORD_ITERATIONS', '12000'));
  var count = Math.max(5, Number(samples || 5));
  if (!password) throw new Error('Password benchmark harus diberikan saat eksekusi.');
  if (typeof EasySchoolPasswordHash === 'undefined' || !EasySchoolPasswordHash.derive) throw new Error('PASSWORD_HASH_BUNDLE_MISSING');
  var legacySamples = [];
  var nobleSamples = [];
  var legacyHash = '';
  var nobleHash = '';
  for (var i = 0; i < count; i++) {
    var salt = 'benchmark-salt';
    var started = new Date().getTime();
    legacyHash = legacyPasswordHash_(salt, String(password), rounds);
    legacySamples.push(new Date().getTime() - started);
    started = new Date().getTime();
    nobleHash = EasySchoolPasswordHash.derive(Utilities.newBlob(salt).getBytes(), Utilities.newBlob(String(password)).getBytes(), rounds);
    nobleSamples.push(new Date().getTime() - started);
  }
  var legacy = benchmarkStats_(legacySamples);
  var noble = benchmarkStats_(nobleSamples);
  return {
    iterations: rounds,
    samples: count,
    legacy: legacy,
    noble: noble,
    speedupFactor: legacy.averageMs / Math.max(noble.averageMs, 0.001),
    hashesMatch: legacyHash === nobleHash,
    library: EasySchoolPasswordHash.version || '@noble/hashes@1.8.0'
  };
}

function authUsers_() {
  var users = JSON.parse(property_('AUTH_USERS', '[]'));
  if (!Array.isArray(users)) throw new Error('AUTH_USERS tidak valid.');
  return users;
}

function createSession_(user) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var ttl = Number(property_('SESSION_TTL_SECONDS', '28800'));
  var safeUser = {id: user.id, schoolId: user.schoolId, email: user.email, name: user.name, roles: user.roles};
  var spreadsheet = database_(user.schoolId);
  var sessionId = Utilities.getUuid();
  sheet_(spreadsheet, 'SESSION_STORE', SESSION_HEADER).appendRow([digestHex_(token), sessionId, user.id, user.schoolId, new Date(Date.now() + ttl * 1000).toISOString(), '', new Date().toISOString()]);
  return {sessionId: sessionId, token: token, schoolId: user.schoolId, user: safeUser, expiresAt: Date.now() + ttl * 1000, authMode: 'apps-script'};
}

function configuredUser_(userId, schoolId) {
  return authUsers_().find(function(candidate) { return candidate.id === userId && candidate.schoolId === schoolId && candidate.active !== false; }) || null;
}

function requireAnyRole_(body, roles) {
  var user = requireAuth_(body);
  if (!roles.some(function(role) { return user.roles.indexOf(role) !== -1; })) throw new Error('FORBIDDEN');
  return user;
}

function requireAuth_(body, requiredRole) {
  if (!body || typeof body.sessionToken !== 'string' || !body.sessionToken || typeof body.schoolId !== 'string') throw new Error('Sesi tidak tersedia.');
  var spreadsheet = database_(body.schoolId);
  var sheet = spreadsheet.getSheetByName('SESSION_STORE');
  if (!sheet) throw new Error('SESSION_EXPIRED');
  if (sheet.getLastRow() <= 1) throw new Error('SESSION_EXPIRED');
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, SESSION_HEADER.length).getDisplayValues();
  var row = null;
  var tokenHash = digestHex_(body.sessionToken);
  for (var i = values.length - 1; i >= 0; i--) if (safeEqual_(values[i][0], tokenHash) && (!body.sessionId || values[i][1] === body.sessionId)) { row = {index: i + 2, values: values[i]}; break; }
  if (!row || row.values[5] || new Date(row.values[4]).getTime() <= Date.now()) throw new Error('SESSION_EXPIRED');
  var user = configuredUser_(row.values[2], body.schoolId);
  if (!user) throw new Error('FORBIDDEN');
  if (user.schoolId !== body.schoolId || (requiredRole && user.roles.indexOf(requiredRole) === -1)) throw new Error('FORBIDDEN');
  return {id: user.id, schoolId: user.schoolId, email: user.email, name: user.name, roles: user.roles, _spreadsheet: spreadsheet};
}

function revokeSession_(body) {
  if (!body || !body.sessionToken || !body.schoolId) return;
  var spreadsheet = database_(body.schoolId);
  var sheet = spreadsheet.getSheetByName('SESSION_STORE');
  if (!sheet) return;
  if (sheet.getLastRow() <= 1) return;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, SESSION_HEADER.length).getDisplayValues();
  var hash = digestHex_(body.sessionToken);
  for (var i = values.length - 1; i >= 0; i++) if (safeEqual_(values[i][0], hash) && (!body.sessionId || values[i][1] === body.sessionId)) { sheet.getRange(i + 2, 6).setValue(new Date().toISOString()); return; }
}

function loginRateKey_(schoolId, email) { return 'easyschool:login:' + String(schoolId).toLowerCase() + ':' + String(email).toLowerCase().slice(0, 120); }
function assertLoginAllowed_(schoolId, email) { if (Number(CacheService.getScriptCache().get(loginRateKey_(schoolId, email)) || '0') >= 5) throw new Error('RATE_LIMITED'); }
function recordLoginFailure_(schoolId, email) { var cache = CacheService.getScriptCache(); var key = loginRateKey_(schoolId, email); cache.put(key, String(Number(cache.get(key) || '0') + 1), 900); }
function clearLoginFailures_(schoolId, email) { CacheService.getScriptCache().remove(loginRateKey_(schoolId, email)); }

function userOutput_(user) { return {id: user.id, schoolId: user.schoolId, email: user.email, name: user.name, roles: user.roles}; }

function bootstrap_(body) {
  var user = requireAuth_(body);
  // requireAuth_ already opened and validated the school database. Reuse it
  // for bootstrap instead of opening the same Spreadsheet twice in one call.
  var spreadsheet = user._spreadsheet;
  var teachers = user.roles.indexOf('ADMIN') !== -1 || user.roles.indexOf('TENAGA_ADMIN') !== -1 ? readTeachers_(spreadsheet, body.schoolId) : [];
  var revision = Number(meta_(spreadsheet, 'MASTER_GURU_REVISION', '1'));
  var profile = schoolProfile_(spreadsheet, body.schoolId);
  return {school: profile, summary: {teachers: countDataRows_(spreadsheet, 'MASTER_GURU', TEACHER_HEADER), students: countDataRows_(spreadsheet, 'MASTER_SISWA', STUDENT_HEADER), classes: countDataRows_(spreadsheet, 'MASTER_KELAS', CLASS_HEADER), pendingTransactions: 0}, revisions: [{key: body.schoolId + ':MASTER_GURU', schoolId: body.schoolId, dataset: 'MASTER_GURU', revision: revision, checkedAt: new Date().toISOString()}], teachers: teachers};
}

function idempotency_(spreadsheet) { return sheet_(spreadsheet, 'IDEMPOTENCY_LOG', IDEMPOTENCY_HEADER); }
function intents_(spreadsheet) { return sheet_(spreadsheet, 'TRANSACTION_INTENTS', INTENT_HEADER); }

function sameTeachers_(left, right) {
  function normalize(teachers) { return teachers.map(function(teacher) { return {id: teacher.id, schoolId: teacher.schoolId, name: teacher.name, employeeNumber: teacher.employeeNumber, subjects: teacher.subjects.slice().sort(), status: teacher.status, rev: Number(teacher.rev)}; }).sort(function(a, b) { return a.id.localeCompare(b.id); }); }
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

function findIntent_(spreadsheet, transactionId) {
  var sheet = intents_(spreadsheet);
  if (sheet.getLastRow() <= 1) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, INTENT_HEADER.length).getDisplayValues();
  for (var i = 0; i < values.length; i++) if (values[i][0] === transactionId) return {row: i + 2, values: values[i]};
  return null;
}

function writeIntentRows_(spreadsheet, items, requestJson, baseRevision, target, serverRevision) {
  var sheet = intents_(spreadsheet);
  var targetJson = JSON.stringify(target);
  var now = new Date().toISOString();
  sheet.getRange(sheet.getLastRow() + 1, 1, items.length, INTENT_HEADER.length).setValues(items.map(function(item) { return [item.transactionId, item.fingerprint, requestJson, baseRevision, 'PREPARED', targetJson, serverRevision, now]; }));
}

function markIntentsCommitted_(spreadsheet, transactionIds) {
  transactionIds.forEach(function(transactionId) { var intent = findIntent_(spreadsheet, transactionId); if (intent) intents_(spreadsheet).getRange(intent.row, 5).setValue('COMMITTED'); });
}

function existingReceipt_(spreadsheet, transactionId) {
  var sheet = idempotency_(spreadsheet);
  if (sheet.getLastRow() <= 1) return null;
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues();
  for (var i = 0; i < values.length; i++) if (values[i][0] === transactionId) return {fingerprint: values[i][1], response: JSON.parse(values[i][2])};
  return null;
}

function appendReceipt_(spreadsheet, item, response) {
  var acknowledgement = response.acknowledgements.find(function(candidate) { return candidate.transactionId === item.transactionId; });
  idempotency_(spreadsheet).appendRow([item.transactionId, item.fingerprint, JSON.stringify({acknowledgements: [acknowledgement], teachers: response.teachers, serverRevision: response.serverRevision}), new Date().toISOString()]);
}

function applyTeacherItems_(base, items, schoolId, user, currentRevision) {
  items.forEach(function(item) { if (item.schoolId !== schoolId || item.userId !== user.id || item.baseRevision !== currentRevision || item.entityType !== 'TEACHER') throw new Error('CONFLICT'); });
  var working = base.map(function(teacher) { return Object.assign({}, teacher, {subjects: teacher.subjects.slice()}); });
  items.forEach(function(item) {
    var index = working.findIndex(function(teacher) { return teacher.id === item.entityId; });
    if (item.operation === 'CREATE') {
      if (index !== -1 || !item.payload) throw new Error('VALIDATION');
      working.push(teacherRow_(item.payload, schoolId, 1));
    } else if (item.operation === 'UPDATE') {
      if (index === -1 || !item.payload) throw new Error('VALIDATION');
      working[index] = teacherRow_(item.payload, schoolId, working[index].rev + 1);
    } else if (item.operation === 'DELETE') {
      if (index === -1) throw new Error('VALIDATION');
      working.splice(index, 1);
    } else throw new Error('VALIDATION');
  });
  return working;
}

function acknowledgementsFor_(items, teachers, serverRevision, alreadyApplied) {
  return items.map(function(item) { return {transactionId: item.transactionId, serverRevision: serverRevision, alreadyApplied: !!alreadyApplied, teacher: item.operation === 'DELETE' ? null : teachers.find(function(teacher) { return teacher.id === item.entityId; }) || null}; });
}

function completeTransaction_(spreadsheet, items, target, serverRevision, alreadyApplied) {
  var acknowledgements = acknowledgementsFor_(items, target, serverRevision, alreadyApplied);
  var result = {acknowledgements: acknowledgements, teachers: target, serverRevision: serverRevision};
  items.forEach(function(item) { appendReceipt_(spreadsheet, item, result); });
  markIntentsCommitted_(spreadsheet, items.map(function(item) { return item.transactionId; }));
  return result;
}

function submitOutbox_(body) {
  var user = requireAnyRole_(body, ['ADMIN', 'TENAGA_ADMIN']);
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw new Error('Antrean kosong atau melebihi batas 50 operasi.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('BUSY');
  try {
    // Authentication already opened the school database for this request.
    var spreadsheet = user._spreadsheet;
    var all = readTeachers_(spreadsheet, body.schoolId);
    var currentRevision = Number(meta_(spreadsheet, 'MASTER_GURU_REVISION', '1'));
    var receipts = [];
    var newItems = [];
    body.items.forEach(function(item) {
      if (!item || typeof item.transactionId !== 'string' || typeof item.fingerprint !== 'string') throw new Error('INVALID');
      var old = existingReceipt_(spreadsheet, item.transactionId);
      if (old) {
        if (old.fingerprint !== item.fingerprint) throw new Error('IDEMPOTENCY_CONFLICT');
        receipts.push(Object.assign({}, old.response.acknowledgements[0], {alreadyApplied: true}));
      } else newItems.push(item);
    });
    if (!newItems.length) return {acknowledgements: receipts, teachers: all, serverRevision: currentRevision};

    var prepared = findIntent_(spreadsheet, newItems[0].transactionId);
    if (prepared && prepared.values[4] === 'PREPARED') {
      if (prepared.values[1] !== newItems[0].fingerprint) throw new Error('IDEMPOTENCY_CONFLICT');
      var preparedTarget = JSON.parse(prepared.values[5]);
      var preparedRevision = Number(prepared.values[6]);
      var preparedRequest = JSON.parse(prepared.values[2]);
      var preparedItems = preparedRequest.items;
      if (!preparedItems || preparedItems.length !== newItems.length || !preparedItems.every(function(item, index) { return item.transactionId === newItems[index].transactionId && item.fingerprint === newItems[index].fingerprint; })) throw new Error('IDEMPOTENCY_CONFLICT');
      if (sameTeachers_(all, preparedTarget) && currentRevision === preparedRevision) return {acknowledgements: receipts.concat(completeTransaction_(spreadsheet, preparedItems, preparedTarget, preparedRevision, true).acknowledgements), teachers: all, serverRevision: currentRevision};
      if (currentRevision !== Number(prepared.values[3])) throw new Error('CONFLICT');
      writeTeachers_(spreadsheet, preparedTarget);
      setMeta_(spreadsheet, 'MASTER_GURU_REVISION', preparedRevision);
      all = readTeachers_(spreadsheet, body.schoolId);
      if (!sameTeachers_(all, preparedTarget)) throw new Error('VERIFY');
      var resumed = completeTransaction_(spreadsheet, preparedItems, preparedTarget, preparedRevision, false);
      return {acknowledgements: receipts.concat(resumed.acknowledgements), teachers: all, serverRevision: preparedRevision};
    }

    var target = applyTeacherItems_(all, newItems, body.schoolId, user, currentRevision);
    var serverRevision = currentRevision + newItems.length;
    var requestJson = JSON.stringify({schoolId: body.schoolId, userId: user.id, items: newItems});
    writeIntentRows_(spreadsheet, newItems, requestJson, currentRevision, target, serverRevision);
    writeTeachers_(spreadsheet, target);
    setMeta_(spreadsheet, 'MASTER_GURU_REVISION', serverRevision);
    var verified = readTeachers_(spreadsheet, body.schoolId);
    if (!sameTeachers_(verified, target)) throw new Error('VERIFY');
    var result = completeTransaction_(spreadsheet, newItems, target, serverRevision, false);
    return {acknowledgements: receipts.concat(result.acknowledgements), teachers: verified, serverRevision: serverRevision};
  } finally { lock.releaseLock(); }
}

function doGet() {
  return success_({status: 'ok', service: 'EasySchool Apps Script API', apiVersion: API_VERSION, serverTime: new Date().toISOString()});
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 500000) return failure_('INVALID', 'Permintaan tidak valid.', false);
    var body = JSON.parse(raw);
    var action = body.action;
    if (action === 'login') {
      assertLoginAllowed_(body.schoolId, body.email);
      var user = authUsers_().find(function(candidate) { return candidate.active !== false && candidate.schoolId === body.schoolId && String(candidate.email).toLowerCase() === String(body.email).toLowerCase() && typeof body.password === 'string' && safeEqual_(hash_(candidate.salt, body.password), candidate.passwordHash); });
      if (!user) { recordLoginFailure_(body.schoolId, body.email); return failure_('AUTH_INVALID', 'Email, kata sandi, atau sekolah tidak sesuai.', false); }
      clearLoginFailures_(body.schoolId, body.email);
      return success_(createSession_(user));
    }
    if (action === 'validateSession') return success_(userOutput_(requireAuth_(body)));
    if (action === 'bootstrap') return success_(bootstrap_(body));
    if (action === 'getTeachers') { var teacherUser = requireAnyRole_(body, ['ADMIN', 'TENAGA_ADMIN']); var ss = teacherUser._spreadsheet; return success_({teachers: readTeachers_(ss, body.schoolId), revision: Number(meta_(ss, 'MASTER_GURU_REVISION', '1'))}); }
    if (action === 'submitOutbox') return success_(submitOutbox_(body));
    if (action === 'logout') { try { revokeSession_(body); } catch (logoutError) { /* logout harus idempotent */ } return success_(null); }
    return failure_('INVALID_ACTION', 'Aksi API tidak dikenal.', false);
  } catch (err) {
    var message = String(err && err.message || 'Permintaan gagal.');
    if (message === 'SESSION_EXPIRED') return failure_('SESSION_EXPIRED', 'Sesi berakhir. Antrean lokal tetap dipertahankan.', false);
    if (message === 'FORBIDDEN') return failure_('FORBIDDEN', 'Pengguna tidak memiliki izin untuk aksi ini.', false);
    if (message === 'CONFLICT') return failure_('CONFLICT', 'Data server berubah. Tinjau data sebelum mengirim ulang.', false);
    if (message === 'BUSY') return failure_('BUSY', 'Server sedang sibuk. Coba lagi.', true);
    if (message === 'RATE_LIMITED') return failure_('RATE_LIMITED', 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.', true);
    return failure_('ERROR', 'Permintaan tidak valid atau penyimpanan belum terkonfirmasi.', false);
  }
}
