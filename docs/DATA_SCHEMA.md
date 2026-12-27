# Kontrak data EasySchool v1

Skema tahap 1 menggunakan satu Spreadsheet per sekolah. Dataset awal yang diperlukan:

| Dataset | Identitas | Field inti |
| --- | --- | --- |
| `MASTER_GURU` | `id` stabil | `name`, `employeeNumber`, `subjects[]`, `status`, `rev`, `updatedAt`, `updatedBy` |
| `MASTER_SISWA` | `id` stabil | disiapkan untuk roster dan presensi |
| `MASTER_KELAS` | `id` stabil | disiapkan untuk periode dan roster |
| `MASTER_MAPEL` | `id` stabil | disiapkan untuk jadwal dan jurnal |
| `PERIODE_AKADEMIK` | `id` stabil | tahun, semester, status aktif |

Setiap perubahan memiliki `transactionId`, `schoolId`, `userId`, `entityType`, `entityId`, `operation`, `baseRevision`, dan revision server. Spreadsheet ID tidak pernah berasal dari client; backend memetakan `schoolId` ke Script Property.

`MASTER_GURU` menjadi vertical slice. Perubahan skema selanjutnya harus menaikkan `schemaVersion` dan mempertahankan pembacaan data versi lama selama migrasi.
