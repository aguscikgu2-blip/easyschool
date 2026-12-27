# Apps Script backend EasySchool

1. Buat satu Google Spreadsheet dummy untuk setiap sekolah. Jangan gunakan Spreadsheet SAS produksi pada tahap ini.
2. Buka Extensions → Apps Script, salin `Code.gs`, lalu isi Script Properties berikut:

```text
SCHOOL_DB_MAP = {"school-a":"SPREADSHEET_ID_DUMMY_A","school-b":"SPREADSHEET_ID_DUMMY_B"}
SCHOOL_NAME_school-a = SMP Nusantara 01
SCHOOL_CODE_school-a = NUSA01
ACTIVE_PERIOD_school-a = 2026/2027 · Ganjil
AUTH_USERS = [{"id":"user-admin-a","schoolId":"school-a","email":"admin@sekolah.id","name":"Admin Sekolah","roles":["ADMIN"],"active":true,"salt":"SALT_RANDOM","passwordHash":"SHA256_HEX"}]
```

`AUTH_USERS` harus dibuat dari data sintetis/administratif yang dikelola operator. `passwordHash` adalah SHA-256 dari `salt + password`, dihitung di Apps Script atau tool lokal yang aman; jangan commit password, salt produksi, token, atau Spreadsheet ID asli.

3. Deploy → New deployment → Web app. Jalankan sebagai pemilik script dan atur akses sesuai kebijakan sekolah. Salin URL Web App ke `.env` lokal:

```text
VITE_API_MODE=apps-script
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/DEPLOYMENT_ID/exec
```

4. Uji `GET` URL untuk health check. Login, bootstrap, `getTeachers`, dan `submitOutbox` memakai `POST` JSON body. Token sesi tidak diletakkan pada query URL dan response opaque/no-cors tidak dianggap sebagai acknowledgement.

Backend membuat tab `MASTER_GURU`, `SYSTEM_META`, dan `IDEMPOTENCY_LOG` sesuai kebutuhan. Lock Apps Script, revision, verifikasi hasil tulis, school mapping server-side, role ADMIN, dan idempotency receipt berada di backend. Integrasi Apps Script nyata belum dijalankan dari repository ini karena belum ada deployment/credential yang aman.
