# EasySchool 0.1.0-dev

EasySchool adalah rebuild PWA administrasi sekolah dengan React, TypeScript, Vite, IndexedDB/Dexie, Google Apps Script dan Google Spreadsheet. Tahap ini berfokus pada core system dan vertical slice Master Guru.

## Menjalankan

```powershell
npm install
npm run dev
```

Buka `http://localhost:5173/easyschool/`. Di Windows, gunakan `JALANKAN_EASYSCHOOL.bat`.

Saat `npm run dev`, mode default adalah `mock` dan seluruh data fixture bersifat sintetis. Build produksi default menunggu `VITE_API_MODE=apps-script` dan `VITE_APPS_SCRIPT_URL`; build produksi tidak mengaktifkan mock authentication secara diam-diam. Login demo development:

- Administrator: `admin@demo.local` / `admin123`
- Guru Piket: `piket@demo.local` / `piket123`
- Guru: `guru@demo.local` / `guru123`

Mode API nyata menggunakan `VITE_API_MODE=apps-script` dan `VITE_APPS_SCRIPT_URL`. Semua operasi terautentikasi dikirim melalui `POST` body; token tidak ditempatkan pada URL. Konfigurasi pemetaan sekolah dan pengguna berada di Script Properties Apps Script, bukan repository.

## Perintah verifikasi

```powershell
npm run typecheck
npm run build
npm test
```

## Cakupan tahap ini

Selesai: login development terisolasi, protected routes, RBAC, shell responsif, dashboard berbasis fixture/API, Master Guru CRUD local-first, IndexedDB versioning, persistent outbox, reconnect/retry/idempotency mock, revision metadata, PWA shell, Apps Script backend modular, GitHub Pages workflow dan test terfokus.

Belum selesai: autentikasi produksi dengan identitas sekolah nyata, integrasi Apps Script nyata, seluruh fitur Piket/Jurnal, impor/migrasi data SAS, laporan dan deployment publik.

Referensi database utama: `docs/DATA_SCHEMA.md`. Kontrak sync: `docs/SYNC_CONTRACT.md`.
