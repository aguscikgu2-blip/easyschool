/**
 * Manual staging provisioning. Run from the Apps Script editor as the owner.
 * It creates/uses only the two dummy databases and never targets SAS production.
 * All writes are additive: a populated sheet is left untouched.
 */

var DEMO_SCHOOLS = [
  {id: 'school-a', name: 'SMP Nusantara 01', code: 'NUSA01', city: 'Bengkalis', period: '2026/2027 · Ganjil'},
  {id: 'school-b', name: 'SMP Harapan 02', code: 'HARAP02', city: 'Dumai', period: '2026/2027 · Ganjil'}
];

function seedIfEmpty_(sheet, rows) {
  if (!rows.length || sheet.getLastRow() > 1) return;
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

function provisionSpreadsheet_(spreadsheet, school) {
  var schoolConfig = sheet_(spreadsheet, 'SCHOOL_CONFIG', SCHOOL_CONFIG_HEADER);
  seedIfEmpty_(schoolConfig, [[school.id, school.name, school.code, school.city, school.period, '1.1']]);

  var teachers = sheet_(spreadsheet, 'MASTER_GURU', TEACHER_HEADER);
  seedIfEmpty_(teachers, [
    ['GR001', 'Citra Lestari', '19870001', 'Bahasa Indonesia', 'AKTIF', 1, new Date().toISOString(), 'STAGING_SEED'],
    ['GR002', 'Dedi Kurniawan', '19870002', 'Matematika', 'AKTIF', 1, new Date().toISOString(), 'STAGING_SEED'],
    ['GR003', 'Erna Wati', '19870003', 'IPA', 'NONAKTIF', 1, new Date().toISOString(), 'STAGING_SEED']
  ]);
  seedIfEmpty_(sheet_(spreadsheet, 'MASTER_SISWA', STUDENT_HEADER), [
    ['SW001', 'Siswa Demo Satu', 'NISN-DEMO-001', 'VII-A', 'AKTIF'],
    ['SW002', 'Siswa Demo Dua', 'NISN-DEMO-002', 'VII-A', 'AKTIF'],
    ['SW003', 'Siswa Demo Tiga', 'NISN-DEMO-003', 'VII-B', 'AKTIF']
  ]);
  seedIfEmpty_(sheet_(spreadsheet, 'MASTER_KELAS', CLASS_HEADER), [
    ['VII-A', 'VII A', '7', 'AKTIF'],
    ['VII-B', 'VII B', '7', 'AKTIF']
  ]);
  seedIfEmpty_(sheet_(spreadsheet, 'MASTER_MAPEL', SUBJECT_HEADER), [
    ['BIN', 'Bahasa Indonesia', 'AKTIF'],
    ['MAT', 'Matematika', 'AKTIF'],
    ['IPA', 'IPA', 'AKTIF']
  ]);
  seedIfEmpty_(sheet_(spreadsheet, 'PERIODE_AKADEMIK', PERIOD_HEADER), [
    ['PERIODE-2026-GANJIL', '2026/2027', 'Ganjil', 'AKTIF', '2026-07-01', '2026-12-31']
  ]);
  sheet_(spreadsheet, 'SESSION_STORE', SESSION_HEADER);
  sheet_(spreadsheet, 'IDEMPOTENCY_LOG', IDEMPOTENCY_HEADER);
  sheet_(spreadsheet, 'TRANSACTION_INTENTS', INTENT_HEADER);
  meta_(spreadsheet, 'SCHEMA_VERSION', '1.1');
  meta_(spreadsheet, 'MASTER_GURU_REVISION', 1);
  meta_(spreadsheet, 'PROVISIONED_FOR', 'EasySchool staging');
  return spreadsheet.getId();
}

/** Run once manually. Re-running is safe and does not overwrite populated tabs. */
function provisionDemoDatabases() {
  var properties = PropertiesService.getScriptProperties();
  var map = mapSchools_();
  DEMO_SCHOOLS.forEach(function(school) {
    var spreadsheet;
    if (map[school.id]) spreadsheet = SpreadsheetApp.openById(map[school.id]);
    else {
      spreadsheet = SpreadsheetApp.create('EasySchool_DB_Demo' + (school.id === 'school-a' ? '01' : '02'));
      map[school.id] = spreadsheet.getId();
      properties.setProperty('SCHOOL_DB_MAP', JSON.stringify(map));
    }
    provisionSpreadsheet_(spreadsheet, school);
    properties.setProperty('SCHOOL_NAME_' + school.id, school.name);
    properties.setProperty('SCHOOL_CODE_' + school.id, school.code);
    properties.setProperty('SCHOOL_CITY_' + school.id, school.city);
    properties.setProperty('ACTIVE_PERIOD_' + school.id, school.period);
    properties.setProperty('SCHOOL_DB_MAP', JSON.stringify(map));
  });
  Logger.log(JSON.stringify(map));
  return map;
}

/**
 * Generates a staging user record without writing a password anywhere.
 * Run manually, copy only the returned JSON into AUTH_USERS, then clear the
 * execution output according to the operator's retention policy.
 */
function makeStagingUserRecord(userId, schoolId, email, name, roles, password) {
  if (!password || String(password).length < 10) throw new Error('Password staging minimal 10 karakter.');
  if (!Array.isArray(roles) || !roles.length) throw new Error('Role staging wajib diisi.');
  var salt = Utilities.getUuid();
  return {id: String(userId), schoolId: String(schoolId), email: String(email).toLowerCase(), name: String(name), roles: roles, active: true, salt: salt, passwordHash: hash_(salt, String(password))};
}
