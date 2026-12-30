# Apps Script backend EasySchool staging

1. Buat satu Apps Script project staging yang hanya dapat diakses operator. Tambahkan kedua file `Code.gs` dan `Provisioning.gs`. Jangan gunakan Spreadsheet SAS produksi pada tahap ini.
2. Jalankan fungsi `provisionDemoDatabases()` satu kali dari editor Apps Script. Fungsi ini membuat `EasySchool_DB_Demo01` dan `EasySchool_DB_Demo02` bila belum dipetakan, membuat tab/schema dummy, mengisi data sintetis hanya pada tab kosong, serta menyimpan `SCHOOL_DB_MAP` di Script Properties. Menjalankannya ulang bersifat idempotent dan tidak menimpa tab berisi data.
3. Siapkan akun staging secara aman. Jalankan `makeStagingUserRecord(...)` secara manual dengan password yang tidak disimpan di source, lalu salin hasil record ke Script Property `AUTH_USERS`. Jangan menaruh password plaintext atau record kredensial di repository.

Script Properties minimum yang dihasilkan/ditambahkan:

```text
SCHOOL_DB_MAP = {"school-a":"SPREADSHEET_ID_DUMMY_A","school-b":"SPREADSHEET_ID_DUMMY_B"}
SCHOOL_NAME_school-a = SMP Nusantara 01
SCHOOL_CODE_school-a = NUSA01
ACTIVE_PERIOD_school-a = 2026/2027 · Ganjil
AUTH_USERS = [{"id":"user-admin-a","schoolId":"school-a","email":"admin@sekolah.id","name":"Admin Sekolah","roles":["ADMIN"],"active":true,"salt":"SALT_RANDOM","passwordHash":"PBKDF2_HMAC_HEX"}]
```

`AUTH_USERS` harus dibuat dari data sintetis/administratif yang dikelola operator. Backend memakai derivasi HMAC berulang dengan salt (`PASSWORD_ITERATIONS`, default 12000), bukan password plaintext. Jangan commit password, salt produksi, token, atau Spreadsheet ID asli.

Untuk mengukur biaya hashing pada runtime Apps Script sebelum mengubah timeout, jalankan `benchmarkPasswordHash(12000, 3, '<password-sintetis-saat-eksekusi>')` dari editor. Fungsi hanya mengembalikan total/rata-rata milidetik, tidak menyimpan atau mencetak password. Iterasi tidak boleh diturunkan untuk mengejar waktu login; frontend memberi login timeout 30 detik agar biaya PBKDF2 dan cold start tidak dipotong terlalu cepat.

4. Deploy → New deployment → Web app. Jalankan sebagai pemilik script dan atur akses sesuai kebijakan sekolah. Pengujian autentikasi nyata harus memakai HTTPS, bukan HTTP IP LAN. Salin URL Web App ke `.env` lokal:

```text
VITE_API_MODE=apps-script
VITE_APPS_SCRIPT_URL=https://script.google.com/macros/s/DEPLOYMENT_ID/exec
```

5. Uji `GET` URL untuk health check. Login, bootstrap, `getTeachers`, dan `submitOutbox` memakai `POST` JSON body. Client memakai `text/plain` untuk menghindari preflight, mengikuti redirect Web App, tidak menggunakan `no-cors`, dan menolak response opaque sebagai acknowledgement. Token sesi tidak diletakkan pada query URL.

Backend membuat tab `MASTER_GURU`, `MASTER_SISWA`, `MASTER_KELAS`, `MASTER_MAPEL`, `PERIODE_AKADEMIK`, `SCHOOL_CONFIG`, `SESSION_STORE`, `SYSTEM_META`, `IDEMPOTENCY_LOG`, dan `TRANSACTION_INTENTS`. Session disimpan sebagai token hash durable di Spreadsheet staging, memiliki expiration dan revocation. Lock Apps Script, revision, verifikasi hasil tulis, recovery intent ketika eksekusi terputus, school mapping server-side, role authorization, login rate limit, dan idempotency receipt berada di backend.

Integrasi Apps Script nyata belum dijalankan dari repository ini karena belum ada URL deployment/credential staging yang aman. Real API mode tidak fallback ke mock jika endpoint gagal.
