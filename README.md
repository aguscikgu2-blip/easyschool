# EasySchool 0.1.4-dev

EasySchool adalah rebuild PWA administrasi sekolah dengan React, TypeScript, Vite, IndexedDB/Dexie, Google Apps Script dan Google Spreadsheet. Versi ini menyiapkan optimasi performa autentikasi server-side tanpa mengubah format hash akun staging.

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

## Cakupan yang dipertahankan dari 0.1.3-dev

- Sesi disimpan durable tanpa password plaintext dan dipertahankan saat timeout/network error; sesi hanya dihapus untuk expiry, revoke, atau penolakan autentikasi yang eksplisit.
- Outbox diproses per sekolah dan identitas pengguna, tetap tersimpan sampai seluruh transaction ID menerima acknowledgement backend.
- Bootstrap offline memakai cache IndexedDB dan overlay perubahan lokal yang belum tersinkron. Service Worker hanya menangani shell GET dan tidak menyimpan respons autentikasi/transaksi.
- Pengukuran PBKDF2 dilakukan di Apps Script dengan `benchmarkPasswordHash`; hasil pengukuran lingkungan staging harus dicatat operator sebelum menetapkan kebijakan timeout.

## Kandidat 0.1.4-dev

- `@noble/hashes@1.8.0` (MIT) dibundle menjadi `backend/apps-script/EasySchoolPasswordHash.bundle.js` untuk Apps Script V8.
- Implementasi lama tetap tersedia sebagai rollback dan masih menjadi default sampai benchmark Apps Script serta login staging berhasil.
- Validasi hash menggunakan Node `crypto.pbkdf2Sync` untuk password ASCII, Unicode, panjang, salt berbeda, dan beberapa iterasi.
- Jalankan `npm run build:apps-script-hasher` untuk menghasilkan ulang bundle secara reproducible.

Deployment Apps Script lama harus dipertahankan sampai prosedur pada `backend/apps-script/README.md` selesai. Kandidat ini tidak mengubah kontrak API frontend.

Analisis startup, request deduplication, metrik render, dan status pengukuran ada di `docs/STARTUP_PERFORMANCE.md`.

Referensi database utama: `docs/DATA_SCHEMA.md`. Kontrak sync: `docs/SYNC_CONTRACT.md`.
Panduan provisioning dan deploy Apps Script: `backend/apps-script/README.md`.
