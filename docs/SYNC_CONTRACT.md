# Kontrak local-first, Outbox, dan Apps Script staging

Record outbox wajib memiliki `transactionId`, `schoolId`, `userId`, `entityType`, `entityId`, `operation`, `payload`, `baseRevision`, `createdAt`, `retryCount`, dan `status`.

Status yang terlihat pengguna: `PENDING`, `SYNCING`, `SYNCED`, `RETRY`, `FAILED`, `CONFLICT`. Record hanya boleh dihapus setelah server mengembalikan acknowledgement valid. Retry memakai transaction ID yang sama sehingga backend dapat mengembalikan acknowledgement lama tanpa menulis duplikat.

Backend harus memproses idempotency secara durable: cek `IDEMPOTENCY_LOG` sebelum mutasi, validasi school/session/permission/base revision, tulis `TRANSACTION_INTENTS` berstatus `PREPARED`, tulis data dan revision dengan lock, verifikasi hasil, lalu tulis receipt dan ubah intent menjadi `COMMITTED`. Jika eksekusi terputus setelah data tersimpan tetapi sebelum receipt, retry dengan transaction ID sama membandingkan target yang tersimpan dan menyelesaikan receipt tanpa duplikat. Bila revision berubah, balas `CONFLICT`; client tidak boleh menimpa server diam-diam.

`navigator.onLine` hanya pemicu percobaan. Sync tetap menguji request nyata, memakai timeout, exponential backoff, satu mutex per tab dan mencoba kembali saat `online`, `visibilitychange`, serta saat aplikasi dibuka.
