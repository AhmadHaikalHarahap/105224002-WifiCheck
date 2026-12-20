# AI Usage Log — Tugas 3 Kriptografi (`kripto-v0.3`)

Dokumen ini mencatat penggunaan bantuan AI secara jujur selama pengerjaan Tugas 3 mata kuliah Kriptografi pada repository **WiFi Check**.

---

## 1. Ringkasan Bagian yang Dibantu AI

| Tahap | Jenis Bantuan | Cakupan Pekerjaan |
|---|---|---|
| Tahap 1 — Audit Repository | Analisis | Memeriksa branch Git (`feature/kripto-v0.3`), tag `v0.3`, struktur folder, `lib/crypto.ts`, `lib/assessment-crypto.ts`, `prisma/schema.prisma`, `lib/rbac.ts`, dan test yang ada. |
| Tahap 2 — Bagian A (Ed25519) | Implementasi & Pengujian | Menyusun `lib/signature.ts`, migration SQL kolom metadata tanda tangan, `app/actions/signatureActions.ts`, `components/assessment/SignatureStatusCard.tsx`, integrasi invalidasi di `updateAssessmentAction`, `findingActions`, dan `PATCH /api/v1/assessments/[id]`, serta `tests/signature.test.ts`. |
| Security Review Tahap 2 | Analisis & Perbaikan | Menemukan regresi mock `prisma.$transaction` pada `tests/actions-crypto.test.ts`, risiko race condition (TOCTOU) di `signReportAction`, dan penyebutan nama env pada pesan UI; lalu memperbaiki ketiganya (`FOR UPDATE` + double-check digest + pembaruan mock test + pesan UI umum). |
| Tahap 3 — Bagian B (Key Management) | Implementasi & Pengujian | Menyusun `lib/key-manager.ts`, integrasi ke `lib/crypto.ts`, utilitas rotasi `scripts/rotate-keys.ts`, dan `tests/key-manager.test.ts`. |
| Tahap 4 — Dokumentasi | Dokumentasi | Memperbarui `.env.example` dan `README.md`, serta menyusun `docs/kripto/KEPUTUSAN.md`, `docs/kripto/bagian-a-digital-signature.md`, `docs/kripto/bagian-b-manajemen-kunci.md`, dan `docs/kripto/AI_LOG.md`. |

---

## 2. Verifikasi & Pengujian yang Benar-Benar Dijalankan

Seluruh hasil berikut berasal dari eksekusi aktual di workspace:

- `npx prisma generate`: berhasil menghasilkan Prisma Client dengan kolom signature baru.
- `npm test` (`vitest run`): **9 test files passed (9), 95 tests passed (95), 0 failed**.
  - `tests/signature.test.ts`: 11/11 lulus
  - `tests/key-manager.test.ts`: 8/8 lulus
  - `tests/crypto.test.ts`: 19/19 lulus
  - `tests/assessment-crypto.test.ts`: 16/16 lulus
  - `tests/actions-crypto.test.ts`: 6/6 lulus (setelah perbaikan mock `prisma.$transaction`)
  - `tests/api-v1.test.ts`: 16/16 lulus
  - `tests/rbac.test.ts`: 7/7 lulus
  - `tests/nvd-cve.test.ts`: 6/6 lulus
  - `tests/wifi-fingerprint.test.ts`: 6/6 lulus
- `npx tsc --noEmit`: lulus (exit code 0, 0 error).
- `npx eslint` pada file Bagian A: 0 error, 0 warning.
- `npx eslint` pada file Bagian B: 0 error, 0 warning (setelah menghapus konstanta `KEY_BYTES` yang tidak lagi digunakan di `lib/crypto.ts`).
- `npm run lint` global: melaporkan masalah **lama/pre-existing** di luar cakupan Tugas 3 (`.lab\seed-ani.cjs`: 3 error `require()`, `app\page.tsx:27`: 1 warning `role` tidak terpakai).

---

## 3. Catatan Verifikasi Mahasiswa

- Seluruh tahap dikerjakan secara bertahap dengan pemeriksaan dan persetujuan di antara tahap audit, implementasi Bagian A, security review, implementasi Bagian B, dan dokumentasi.
- Seluruh pengujian menggunakan data dan kunci sintetis; tidak ada secret asli, private key produksi, atau operasi rotasi database produksi yang dijalankan.
- Migration SQL `prisma/migrations/20261221014500_add_signature_metadata/migration.sql` belum diaplikasikan ke database live pada saat dokumentasi ini ditulis.
