# EasySchool 0.1.3-dev

EasySchool adalah rebuild PWA administrasi sekolah dengan React, TypeScript, Vite, IndexedDB/Dexie, Google Apps Script dan Google Spreadsheet. Versi ini menstabilkan autentikasi, sesi durable, dan local-first reconnection.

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

Mode API nyata menggunakan `VITE_API_MODE=apps-script` dan `VITE_APPS_SCRIPT_URL`. Semua operasi terautentikasi dikirim melalui `POST` body; token tidak ditempatkan pada URL. Konfigurasi pemetaan sekolah dan pengguna berada di Script Properties Apps Script, bukan repository. Real API tidak mengisi kredensial demo pada form login.

## Perintah verifikasi

```powershell
npm run typecheck
npm run build
npm test
```

## Cakupan 0.1.3-dev

- Sesi disimpan durable tanpa password plaintext dan dipertahankan saat timeout/network error; sesi hanya dihapus untuk expiry, revoke, atau penolakan autentikasi yang eksplisit.
- Outbox diproses per sekolah dan identitas pengguna, tetap tersimpan sampai seluruh transaction ID menerima acknowledgement backend.
- Bootstrap offline memakai cache IndexedDB dan overlay perubahan lokal yang belum tersinkron. Service Worker hanya menangani shell GET dan tidak menyimpan respons autentikasi/transaksi.
- Pengukuran PBKDF2 dilakukan di Apps Script dengan `benchmarkPasswordHash`; hasil pengukuran lingkungan staging harus dicatat operator sebelum menetapkan kebijakan timeout.

Referensi database utama: `docs/DATA_SCHEMA.md`. Kontrak sync: `docs/SYNC_CONTRACT.md`.
Panduan provisioning dan deploy Apps Script: `backend/apps-script/README.md`.
