# EasySchool 0.1.2-dev

EasySchool adalah rebuild PWA administrasi sekolah dengan React, TypeScript, Vite, IndexedDB/Dexie, Google Apps Script dan Google Spreadsheet. Phase 1B berfokus pada kontrak real backend staging dan vertical slice Master Guru.

## Menjalankan

```powershell
npm install
npm run dev
```

Buka `http://localhost:5173/easyschool/`. Di Windows, gunakan `JALANKAN_EASYSCHOOL.bat`.

Saat `npm run dev`, mode default adalah `mock` dan seluruh data fixture bersifat sintetis. Build produksi default menunggu `VITE_API_MODE=apps-script` dan `VITE_APPS_SCRIPT_URL`; real API mode tidak beralih ke mock ketika server gagal. Login demo development:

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

Selesai: dua mode API eksplisit, Apps Script health/auth/session foundation, provisioning staging non-destruktif, school mapping server-side, durable session/revocation, rate limit login, revision metadata, recovery intent/idempotency backend, dan kontrak real API.

Belum selesai: deployment/credential Apps Script staging nyata, autentikasi production, seluruh fitur Piket/Jurnal, impor/migrasi data SAS, laporan dan deployment publik.

Referensi database utama: `docs/DATA_SCHEMA.md`. Kontrak sync: `docs/SYNC_CONTRACT.md`.
Panduan provisioning dan deploy Apps Script: `backend/apps-script/README.md`.
