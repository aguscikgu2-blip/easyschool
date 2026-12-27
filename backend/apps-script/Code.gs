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
var API_VERSION = 1;
var TEACHER_HEADER = ['GURU_ID', 'NAMA', 'NIP_NIK', 'MAPEL', 'STATUS', 'REV', 'UPDATED_AT', 'UPDATED_BY'];
var META_HEADER = ['KEY', 'VALUE'];
var IDEMPOTENCY_HEADER = ['TRANSACTION_ID', 'FINGERPRINT', 'RESPONSE_JSON', 'CREATED_AT'];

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

function hash_(salt, password) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  return bytes.map(function(byte) { var value = byte < 0 ? byte + 256 : byte; return ('0' + value.toString(16)).slice(-2); }).join('');
}

function authUsers_() {
  var users = JSON.parse(property_('AUTH_USERS', '[]'));
  if (!Array.isArray(users)) throw new Error('AUTH_USERS tidak valid.');
  return users;
}

function sessionKey_(token) { return 'easyschool:session:' + token; }

function createSession_(user) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  var ttl = Number(property_('SESSION_TTL_SECONDS', '28800'));
  var safeUser = {id: user.id, schoolId: user.schoolId, email: user.email, name: user.name, roles: user.roles};
  CacheService.getScriptCache().put(sessionKey_(token), JSON.stringify(safeUser), Math.min(ttl, 21600));
  return {sessionId: Utilities.getUuid(), token: token, schoolId: user.schoolId, user: safeUser, expiresAt: Date.now() + ttl * 1000, authMode: 'apps-script'};
}

function requireAuth_(body, requiredRole) {
  if (!body || typeof body.sessionToken !== 'string' || !body.sessionToken || typeof body.schoolId !== 'string') throw new Error('Sesi tidak tersedia.');
  var raw = CacheService.getScriptCache().get(sessionKey_(body.sessionToken));
  if (!raw) throw new Error('SESSION_EXPIRED');
  var user = JSON.parse(raw);
  if (user.schoolId !== body.schoolId || (requiredRole && user.roles.indexOf(requiredRole) === -1)) throw new Error('FORBIDDEN');
  return user;
}

function userOutput_(user) { return {id: user.id, schoolId: user.schoolId, email: user.email, name: user.name, roles: user.roles}; }

function bootstrap_(body) {
  var user = requireAuth_(body);
  var spreadsheet = database_(body.schoolId);
  var teachers = readTeachers_(spreadsheet, body.schoolId);
  var revision = Number(meta_(spreadsheet, 'MASTER_GURU_REVISION', '1'));
  return {school: {id: body.schoolId, name: property_('SCHOOL_NAME_' + body.schoolId, body.schoolId), code: property_('SCHOOL_CODE_' + body.schoolId, body.schoolId.toUpperCase()), city: property_('SCHOOL_CITY_' + body.schoolId, ''), activePeriod: property_('ACTIVE_PERIOD_' + body.schoolId, '2026/2027 · Ganjil')}, summary: {teachers: teachers.length, students: 0, classes: 0, pendingTransactions: 0}, revisions: [{key: body.schoolId + ':MASTER_GURU', schoolId: body.schoolId, dataset: 'MASTER_GURU', revision: revision, checkedAt: new Date().toISOString()}], teachers: teachers};
}

function idempotency_(spreadsheet) { return sheet_(spreadsheet, 'IDEMPOTENCY_LOG', IDEMPOTENCY_HEADER); }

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

function submitOutbox_(body) {
  var user = requireAuth_(body, 'ADMIN');
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) throw new Error('Antrean tidak valid.');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('BUSY');
  try {
    var spreadsheet = database_(body.schoolId);
    var all = readTeachers_(spreadsheet, body.schoolId);
    var currentRevision = Number(meta_(spreadsheet, 'MASTER_GURU_REVISION', '1'));
    var newItems = [];
    var receipts = [];
    body.items.forEach(function(item) {
      if (!item || typeof item.transactionId !== 'string' || typeof item.fingerprint !== 'string') throw new Error('Transaksi tidak valid.');
      var old = existingReceipt_(spreadsheet, item.transactionId);
      if (old) {
        if (old.fingerprint !== item.fingerprint) throw new Error('IDEMPOTENCY_CONFLICT');
        receipts.push(Object.assign({}, old.response.acknowledgements[0], {alreadyApplied: true}));
      } else newItems.push(item);
    });
    if (!newItems.length) return {acknowledgements: receipts, teachers: all, serverRevision: currentRevision};
    newItems.forEach(function(item) { if (item.schoolId !== body.schoolId || item.userId !== user.id || item.baseRevision !== currentRevision || item.entityType !== 'TEACHER') throw new Error('CONFLICT'); });
    var working = all.map(function(teacher) { return Object.assign({}, teacher, {subjects: teacher.subjects.slice()}); });
    var acknowledgements = [];
    newItems.forEach(function(item) {
      var index = working.findIndex(function(teacher) { return teacher.id === item.entityId; });
      if (item.operation === 'CREATE') {
        if (index !== -1) throw new Error('VALIDATION');
        working.push(teacherRow_(item.payload, body.schoolId, 1));
        acknowledgements.push({transactionId: item.transactionId, serverRevision: currentRevision + newItems.length, alreadyApplied: false, teacher: working[working.length - 1]});
      } else if (item.operation === 'UPDATE') {
        if (index === -1) throw new Error('VALIDATION');
        working[index] = teacherRow_(item.payload, body.schoolId, working[index].rev + 1);
        acknowledgements.push({transactionId: item.transactionId, serverRevision: currentRevision + newItems.length, alreadyApplied: false, teacher: working[index]});
      } else if (item.operation === 'DELETE') {
        if (index === -1) throw new Error('VALIDATION');
        working.splice(index, 1);
        acknowledgements.push({transactionId: item.transactionId, serverRevision: currentRevision + newItems.length, alreadyApplied: false, teacher: null});
      } else throw new Error('VALIDATION');
    });
    var newRevision = currentRevision + newItems.length;
    writeTeachers_(spreadsheet, working);
    setMeta_(spreadsheet, 'MASTER_GURU_REVISION', newRevision);
    var result = {acknowledgements: acknowledgements, teachers: working, serverRevision: newRevision};
    newItems.forEach(function(item) { appendReceipt_(spreadsheet, item, result); });
    var verified = readTeachers_(spreadsheet, body.schoolId);
    if (verified.length !== working.length) throw new Error('VERIFY');
    return {acknowledgements: receipts.concat(acknowledgements), teachers: verified, serverRevision: newRevision};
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
      var user = authUsers_().find(function(candidate) { return candidate.active !== false && candidate.schoolId === body.schoolId && String(candidate.email).toLowerCase() === String(body.email).toLowerCase() && typeof body.password === 'string' && hash_(candidate.salt, body.password) === candidate.passwordHash; });
      return user ? success_(createSession_(user)) : failure_('AUTH_INVALID', 'Email, kata sandi, atau sekolah tidak sesuai.', false);
    }
    if (action === 'validateSession') return success_(userOutput_(requireAuth_(body)));
    if (action === 'bootstrap') return success_(bootstrap_(body));
    if (action === 'getTeachers') { requireAuth_(body); var ss = database_(body.schoolId); return success_({teachers: readTeachers_(ss, body.schoolId), revision: Number(meta_(ss, 'MASTER_GURU_REVISION', '1'))}); }
    if (action === 'submitOutbox') return success_(submitOutbox_(body));
    if (action === 'logout') { if (body.sessionToken) CacheService.getScriptCache().remove(sessionKey_(body.sessionToken)); return success_(null); }
    return failure_('INVALID_ACTION', 'Aksi API tidak dikenal.', false);
  } catch (err) {
    var message = String(err && err.message || 'Permintaan gagal.');
    if (message === 'SESSION_EXPIRED') return failure_('SESSION_EXPIRED', 'Sesi berakhir. Antrean lokal tetap dipertahankan.', false);
    if (message === 'FORBIDDEN') return failure_('FORBIDDEN', 'Pengguna tidak memiliki izin untuk aksi ini.', false);
    if (message === 'CONFLICT') return failure_('CONFLICT', 'Data server berubah. Tinjau data sebelum mengirim ulang.', false);
    if (message === 'BUSY') return failure_('BUSY', 'Server sedang sibuk. Coba lagi.', true);
    return failure_('ERROR', 'Permintaan tidak valid atau penyimpanan belum terkonfirmasi.', false);
  }
}
