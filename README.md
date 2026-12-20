# WiFi Check — Understand Your Wi-Fi Security

WiFi Check adalah aplikasi web untuk melakukan penilaian awal terhadap keamanan konfigurasi jaringan Wi-Fi rumah atau kost. Aplikasi ini menggunakan sistem penilaian berbasis aturan (*rule-based assessment*) untuk mengidentifikasi konfigurasi yang berpotensi berisiko dan memberikan rekomendasi perbaikan.

WiFi Check ditujukan untuk pengguna umum dan mahasiswa yang ingin memahami keamanan dasar jaringan Wi-Fi tanpa harus menggunakan perangkat audit profesional.

## Fitur Utama

- **Dashboard:** menampilkan gambaran hasil penilaian keamanan Wi-Fi.
- **New Assessment:** melakukan penilaian konfigurasi Wi-Fi.
- **Assessment History:** melihat dan mencari riwayat penilaian.
- **Assessment Report:** melihat hasil penilaian, tingkat risiko, temuan, dan rekomendasi.
- **CRUD Assessment:** menambahkan, melihat, memperbarui, dan menghapus data Assessment.
- **CRUD Finding:** menambahkan, melihat, memperbarui, dan menghapus temuan manual.
- **Validasi Data:** menggunakan Zod pada Server Action untuk memvalidasi input.
- **Database Persistence:** menyimpan data menggunakan PostgreSQL dan Prisma ORM.

## Teknologi

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS 4
- PostgreSQL
- Prisma ORM 7
- Zod
- Vitest

## Persyaratan Sistem

Pastikan perangkat sudah memiliki:

- Node.js dan npm.
- PostgreSQL.
- Git.

## Instalasi

Clone repository:

```bash
git clone https://github.com/AhmadHaikalHarahap/105224002-WifiCheck.git
```

Masuk ke direktori proyek:

```bash
cd 105224002-WifiCheck
```

Install dependency:

```bash
npm install
```

## Konfigurasi Database

Buat database PostgreSQL dengan nama:

```text
wificheck
```

Salin file contoh konfigurasi:

```powershell
Copy-Item .env.example .env
```

Buka file `.env` dan sesuaikan `DATABASE_URL` dengan konfigurasi PostgreSQL lokal:

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/wificheck?schema=public"
```

Ganti `YOUR_PASSWORD` dengan password PostgreSQL lokal. Jangan mengunggah file `.env` ke repository.

## Migrasi Database

Validasi schema Prisma:

```bash
npx prisma validate
```

Jalankan migration:

```bash
npx prisma migrate dev
```

Generate Prisma Client:

```bash
npx prisma generate
```

## Seed Data

Untuk memasukkan data contoh ke database:

```bash
npm run db:seed
```

Seed menyediakan dua data Assessment contoh beserta Finding yang terhubung. Data contoh menggunakan ID tetap sehingga proses seed dapat dijalankan kembali tanpa membuat duplikasi Assessment contoh.

## Menjalankan Aplikasi

Jalankan development server:

```bash
npm run dev
```

Buka aplikasi melalui:

```text
http://localhost:3000
```

## Perintah Pengembangan

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan development server |
| `npm run build` | Membuat production build |
| `npm run start` | Menjalankan production server |
| `npm run lint` | Memeriksa kualitas kode |
| `npm test` | Menjalankan pengujian Vitest |
| `npm run db:seed` | Memasukkan seed data |
| `npx prisma studio` | Membuka Prisma Studio |

## Struktur Database

WiFi Check menggunakan dua entitas utama:

### Assessment

Menyimpan informasi hasil penilaian konfigurasi Wi-Fi, seperti:

- SSID
- Security Protocol
- Password Protection
- WPS Status
- Firmware Status
- Risk Level
- Summary
- Recommendations
- Created At

### Finding

Menyimpan temuan keamanan yang berhubungan dengan Assessment, seperti:

- Title
- Description
- Severity
- Is Manual
- Assessment ID

Relasi database menggunakan hubungan one-to-many: satu Assessment dapat memiliki beberapa Finding. Jika Assessment dihapus, Finding yang terkait juga dihapus melalui konfigurasi cascade.

## Validasi dan Keamanan

- Validasi data dilakukan menggunakan Zod pada sisi server.
- SSID dibatasi maksimal 32 byte UTF-8.
- Catatan Assessment dibatasi maksimal 250 karakter.
- Judul Finding dibatasi maksimal 120 karakter.
- Deskripsi Finding dibatasi maksimal 2.000 karakter.
- Severity Finding hanya menerima nilai `low`, `medium`, dan `high`.
- Password Wi-Fi asli tidak diminta atau disimpan oleh aplikasi.
- File `.env` tidak boleh diunggah ke repository.

## Dokumentasi dan Bukti Pengujian

Dokumentasi praktikum Modul 6 tersedia di:

`docs/praktikum/modul-06.md`

Bukti implementasi dan pengujian tersedia di:

`docs/praktikum/screenshots/`

Dokumentasi mencakup implementasi database, CRUD Assessment, CRUD Finding, relasi antartabel, validasi input, dan hasil pengujian.

## Repository dan Rilis

Repository GitHub:

https://github.com/AhmadHaikalHarahap/105224002-WifiCheck

Tag rilis Milestone 1: `v0.1`

Tag rilis Milestone 2: `v0.2`

---

**WiFi Check — Understand Your Wi-Fi Security**


## Integrasi Layanan Eksternal (NVD CVE API)

WiFi Check terintegrasi dengan **National Vulnerability Database (NVD) CVE API v2.0** melalui modul server `lib/integrations/nvd-cve.ts` dan endpoint `GET /api/v1/integrations/nvd` (terproteksi session).

- Pengguna dapat memasukkan **vendor**, **model**, dan **versi firmware** router pada halaman detail laporan (`/reports/[id]`) untuk mencari referensi CVE publik.
- Jika layanan NVD tidak tersedia, timeout, atau terkena rate limit, pemeriksaan keamanan WiFi utama tetap berjalan normal.
- Tidak ditemukannya CVE pada NVD **tidak menjamin** perangkat sepenuhnya aman.
- Konfigurasi opsional `NVD_API_KEY` dapat ditambahkan di `.env` (lihat `.env.example`) untuk meningkatkan batas permintaan API.


## Pembaruan Milestone 3 (v0.3)

- **Autentikasi & Sesi**: Menggunakan **Better Auth** (`/api/auth/[...all]`, `/login`, `/register`) dengan session server-side.
- **RBAC & Kepemilikan Data (`lib/rbac.ts`)**:
  - `USER`: Membuat, membaca, mengubah, dan menghapus Assessment/Finding miliknya sendiri (`pemilikId`).
  - `ADMIN`: Mengakses dan mengelola seluruh data lintas pengguna serta mengubah role pengguna (`updateUserRoleAction`).
  - `AUDITOR`: Hanya memiliki akses baca untuk keperluan audit.
- **Enkripsi At-Rest (AES-256-GCM)**: Seluruh data sensitif pada `Assessment` (8 kolom `*_enc`) dan `Finding` (2 kolom `*_enc`) dienkripsi menggunakan `ENCRYPTION_KEY` (64 karakter hex) dan didekripsi pada Read Path.
- **REST API v1 & RFC 9457**: Terdokumentasi pada `docs/api/openapi.yaml` dengan respons error standar `application/problem+json`.
- **Pengujian Otomatis (`npm test`)**: **76/76 test Vitest lulus** (mencakup RBAC, kepemilikan, REST API v1 + RFC 9457, NVD CVE, AES-256-GCM, Server Actions, dan fingerprint WiFi).
- **Tag rilis Milestone 3**: `v0.3`

## Tugas 3 Kriptografi (`kripto-v0.3`)

- **Digital Signature Laporan (Ed25519)**: Laporan hasil pemeriksaan keamanan WiFi ditandatangani di server menggunakan modul `lib/signature.ts` (`node:crypto`) atas representasi kanonis deterministik yang mencakup seluruh atribut laporan dan `findings` terurut. Status tanda tangan (`valid`, `invalid`, `unsigned`, `key_not_found`) ditampilkan pada `/reports/[id]`, dan tanda tangan otomatis diinvalidasi ketika laporan atau temuan berubah.
- **Manajemen Kunci AES-256-GCM**: Modul `lib/key-manager.ts` menambahkan dukungan `keyId`, status kunci (`active`, `decrypt_only`, `revoked`), kompatibilitas mundur dengan `ENCRYPTION_KEY` (`legacy-v1`), serta utilitas rotasi idempoten di `scripts/rotate-keys.ts`.
- **Variabel Environment**: Lihat `.env.example` untuk placeholder `ENCRYPTION_KEY`, `ENCRYPTION_KEYS`, `ENCRYPTION_ACTIVE_KEY_ID`, `SIGNING_KEY_ID`, `SIGNING_PRIVATE_KEY`, `SIGNING_PUBLIC_KEY`, dan `SIGNING_PUBLIC_KEYS`. Jangan pernah memasukkan kunci asli ke repository.
- **Pengujian Otomatis (`npm test`)**: **9 file test, 95/95 test Vitest lulus** (termasuk `tests/signature.test.ts` dan `tests/key-manager.test.ts`).
- **Dokumentasi Tugas 3**:
  - `docs/kripto/KEPUTUSAN.md`
  - `docs/kripto/bagian-a-digital-signature.md`
  - `docs/kripto/bagian-b-manajemen-kunci.md`
  - `docs/kripto/AI_LOG.md`
