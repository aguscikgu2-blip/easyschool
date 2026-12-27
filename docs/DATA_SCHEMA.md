# Kontrak data EasySchool v1.1 (Phase 1B staging)

Skema tahap 1 menggunakan satu Spreadsheet per sekolah. Dataset awal yang diperlukan:

| Dataset | Identitas | Field inti |
| --- | --- | --- |
| `MASTER_GURU` | `id` stabil | `name`, `employeeNumber`, `subjects[]`, `status`, `rev`, `updatedAt`, `updatedBy` |
| `MASTER_SISWA` | `id` stabil | disiapkan untuk roster dan presensi |
| `MASTER_KELAS` | `id` stabil | disiapkan untuk periode dan roster |
| `MASTER_MAPEL` | `id` stabil | disiapkan untuk jadwal dan jurnal |
| `PERIODE_AKADEMIK` | `id` stabil | tahun, semester, status aktif |
| `SCHOOL_CONFIG` | `schoolId` | nama, kode, kota, periode aktif, schema version |
| `SYSTEM_META` | `KEY` | schema version dan revision dataset |
| `SESSION_STORE` | token hash + session ID | user, school, expiry, revocation; token plaintext tidak disimpan |
| `IDEMPOTENCY_LOG` | `transactionId` | fingerprint dan server acknowledgement |
| `TRANSACTION_INTENTS` | `transactionId` | request/target PREPARED atau COMMITTED untuk recovery eksekusi terputus |

Setiap perubahan memiliki `transactionId`, `schoolId`, `userId`, `entityType`, `entityId`, `operation`, `baseRevision`, dan revision server. Spreadsheet ID tidak pernah berasal dari client; backend memetakan `schoolId` ke Script Property.

`MASTER_GURU` menjadi vertical slice. Provisioning staging membuat tab yang diperlukan hanya jika belum ada dan mengisi data sintetis hanya pada tab kosong. Perubahan skema selanjutnya harus menaikkan `schemaVersion` dan mempertahankan pembacaan data versi lama selama migrasi.
