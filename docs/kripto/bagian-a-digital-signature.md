# Bagian A — Digital Signature Ed25519 pada Laporan WiFi Check

Dokumentasi implementasi kriptografi kunci publik (Digital Signature) menggunakan algoritma **Ed25519** pada branch `feature/kripto-v0.3`.

---

## 1. Tujuan Implementasi

Mekanisme tanda tangan digital diterapkan pada alur utama laporan hasil pemeriksaan keamanan WiFi (`/reports/[id]`) untuk:

- Menjamin **integritas** laporan sehingga perubahan sekecil apa pun pada data laporan atau temuan (`Finding`) dapat dideteksi.
- Membuktikan **keaslian** bahwa laporan ditandatangani oleh server WiFi Check yang memegang private key sah.
- Memungkinkan **verifikasi** laporan menggunakan public key yang sesuai dengan `keyId`.
- Menginvalidasi tanda tangan lama secara otomatis ketika isi laporan berubah.

---

## 2. Peran Kunci Publik dan Privat

| Kunci | Fungsi | Lokasi Penggunaan | Hak Akses | Environment Variable |
|---|---|---|---|---|
| Private Key (Ed25519, PKCS#8) | Menandatangani representasi kanonis laporan | Hanya server (`lib/signature.ts`, `server-only`) | Rahasia | `SIGNING_PRIVATE_KEY` |
| Public Key (Ed25519, SPKI) | Memverifikasi keaslian dan integritas tanda tangan berdasarkan `keyId` | Server saat verifikasi (dapat dibagikan secara publik) | Dapat dibagikan | `SIGNING_PUBLIC_KEY` / `SIGNING_PUBLIC_KEYS` |

Tidak ada private key yang disimpan di database, repository Git, maupun dikirim ke browser bundle.

---

## 3. Algoritma Ed25519 & `keyId`

- Implementasi berada pada `lib/signature.ts` menggunakan modul bawaan Node.js (`node:crypto`): `generateKeyPairSync`, `createPrivateKey`, `createPublicKey`, `sign`, `verify`, dan `createHash`.
- Algoritma yang disimpan pada metadata: `"ed25519"`.
- Tanda tangan disimpan dalam format Base64 (tepat 64 byte setelah di-decode).
- Identitas kunci aktif diambil dari `SIGNING_KEY_ID` (default: `"ed25519-v1"`).
- Saat verifikasi, `loadPublicKeyRegistry()` mencocokkan **tepat** `signatureKeyId` dari metadata tanda tangan dengan public key yang terdaftar di `SIGNING_PUBLIC_KEYS` (atau `SIGNING_PUBLIC_KEY` untuk `SIGNING_KEY_ID` aktif). Sistem tidak melakukan fallback ke public key lain jika `keyId` tidak ditemukan.

---

## 4. Canonicalisasi Laporan & Digest

Agar proses *signing* dan *verification* selalu memproses byte yang identik, `canonicalizeReport()` membangun JSON deterministik dengan urutan kunci objek tetap dan normalisasi string Unicode (`NFC`):

Field yang dicakup:
- `id`, `ssid`, `securityProtocol`, `passwordProtection`, `wpsEnabled`, `firmwareStatus`, `notes`
- `riskLevel`, `summary`, `recommendations`
- `createdAt` (dinormalisasi ke ISO 8601)
- `schemaVersion` (`1`)
- `findings` (setiap item berisi `title`, `description`, `severity`, `isManual`, dan diurutkan deterministik berdasarkan `(isManual, severity, title, description)` sehingga tidak bergantung pada urutan baris database)

Fungsi `computeReportDigest()` menghasilkan hash **SHA-256** (hex 64 karakter) dari string kanonis tersebut dan menampilkannya pada kartu status tanda tangan di halaman laporan.

---

## 5. Alur Data Signing dan Verification

```mermaid
flowchart LR
    A["Laporan Assessment Dibuat / Diperbarui"] --> B["Dekripsi / Siapkan Data Laporan"]
    B --> C["canonicalizeReport() (JSON deterministik)"]
    C --> D["signReport() dengan Ed25519 Private Key (server)"]
    D --> E["Simpan Metadata ke DB: signature, signatureAlgorithm, signatureKeyId, signedAt"]
    E --> F["Halaman /reports/[id] atau verifyReportAction()"]
    F --> G["canonicalizeReport() + computeReportDigest()"]
    G --> H["verifyReportSignature() pakai Public Key sesuai signatureKeyId"]
    H --> I["Tampilkan Status: valid / invalid / unsigned / key_not_found"]
```

### Struktur Penyimpanan Metadata (`prisma/schema.prisma`)

Pada model `Assessment` ditambahkan 4 kolom nullable melalui migrasi `prisma/migrations/20261221014500_add_signature_metadata/migration.sql`:

| Kolom | Tipe | Keterangan |
|---|---|---|
| `signature` | `TEXT NULL` | Nilai tanda tangan Ed25519 (Base64, 64 byte) |
| `signatureAlgorithm` | `VARCHAR(32) NULL` | Nama algoritma (`"ed25519"`) |
| `signatureKeyId` | `VARCHAR(64) NULL` | Identitas versi kunci penanda tangan |
| `signedAt` | `TIMESTAMP(3) NULL` | Waktu penandatanganan |

---

## 6. Status Verifikasi pada Aplikasi

Komponen UI `components/assessment/SignatureStatusCard.tsx` menampilkan 4 status yang dikembalikan oleh `verifyReportSignature()`:

| Status | Arti | Label UI |
|---|---|---|
| `valid` | Tanda tangan cocok dengan public key sesuai `keyId` dan payload kanonis | `Valid & Terverifikasi` |
| `invalid` | Algoritma tidak didukung, format rusak, isi laporan berubah, tanda tangan dimodifikasi, atau public key tidak cocok | `Tidak Valid` |
| `unsigned` | Laporan belum memiliki tanda tangan digital (termasuk laporan lama atau laporan yang baru diubah) | `Belum Ditandatangani` |
| `key_not_found` | Public key untuk `signatureKeyId` tidak terdaftar di server | `Public Key Tidak Ditemukan` |

Saat `SIGNING_PRIVATE_KEY` belum dikonfigurasi pada server, UI menampilkan pesan umum: *"Konfigurasi penandatanganan digital belum aktif di server."*

---

## 7. Mekanisme Invalidasi & Pencegahan Race Condition

- **Invalidasi otomatis saat mutasi**:
  - `updateAssessmentAction` mengosongkan keempat kolom signature dengan `INVALIDATED_SIGNATURE_DATA`.
  - `PATCH /api/v1/assessments/[id]` mengosongkan keempat kolom signature dengan `INVALIDATED_SIGNATURE_DATA`.
  - `createFindingAction`, `updateFindingAction`, dan `deleteFindingAction` membungkus operasi `Finding` dan invalidasi `Assessment` di dalam `prisma.$transaction`.
- **Pencegahan race condition (`signReportAction`)**:
  - Dijalankan dalam `prisma.$transaction` dengan row-level lock `SELECT "id" FROM "Assessment" WHERE "id" = $1::uuid FOR UPDATE`.
  - Setelah menghitung digest dan tanda tangan, server membaca ulang data laporan di dalam transaksi terkunci dan memastikan `latestDigest === digestBeforeSign` sebelum menulis metadata tanda tangan.

---

## 8. Kontrol Akses (RBAC)

- **`signReportAction`** (`app/actions/signatureActions.ts`): wajib login (`wajibSesiAction()`), validasi UUID, dan diperiksa dengan `bolehTandaTanganLaporan()` (hanya `ADMIN` atau pemilik `USER`; `AUDITOR` ditolak).
- **`verifyReportAction`** (`app/actions/signatureActions.ts`): wajib login, validasi UUID, dan diperiksa dengan `bolehBacaAssessment()` (`ADMIN`, `AUDITOR`, atau pemilik `USER`).

---

## 9. Skenario & Hasil Pengujian Aktual

Pengujian berada di `tests/signature.test.ts` menggunakan pasangan kunci dan data sintetis (dijalankan dengan `npm test` — `vitest run`):

| No | Skenario | Hasil |
|---|---|---|
| 1 | Menandatangani laporan valid menghasilkan metadata lengkap (`ed25519`, `keyId`, `signedAt`, signature 64 byte) | **PASS** |
| 2 | Memverifikasi tanda tangan valid menggunakan public key yang sesuai (`status: "valid"`) | **PASS** |
| 3 | Menolak tanda tangan ketika isi laporan diubah (`riskLevel`, `summary`) | **PASS** |
| 3b | Menolak tanda tangan ketika salah satu `finding` diubah (`severity`) | **PASS** |
| 4 | Menolak tanda tangan yang byte-nya dimodifikasi | **PASS** |
| 5 | Menolak tanda tangan ketika public key tidak sesuai | **PASS** |
| 6 | Mengembalikan `status: "unsigned"` untuk laporan tanpa tanda tangan | **PASS** |
| 7 | Mengembalikan `status: "key_not_found"` ketika public key untuk `keyId` tidak terdaftar | **PASS** |
| 8 | Representasi kanonis dan digest identik walau urutan `findings` dibalik | **PASS** |
| 9 | Verifikasi multi-key berdasarkan `keyId` dari env `SIGNING_PUBLIC_KEYS` | **PASS** |
| 10 | `INVALIDATED_SIGNATURE_DATA` mengosongkan seluruh kolom signature | **PASS** |

Total pada `tests/signature.test.ts`: **11/11 lulus**.

Selain itu, `tests/actions-crypto.test.ts` (6/6 lulus) memverifikasi bahwa `createFindingAction` menjalankan `prisma.$transaction` dan menginvalidasi kolom signature pada `Assessment`.

---

## 10. Kesimpulan

Integrasi digital signature Ed25519 telah berjalan langsung pada alur utama laporan WiFi Check, terlindungi RBAC, bebas kebocoran private key ke client, tahan terhadap race condition saat penandatanganan, dan seluruh 11 skenario pengujian lulus.
