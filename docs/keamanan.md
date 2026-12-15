# Dokumentasi Keamanan WiFi Check (v0.3)

Dokumen ini disusun berdasarkan audit langsung terhadap implementasi aktual pada proyek **WiFi Check** (`main` branch, Milestone v0.3). Setiap klaim kontrol keamanan merujuk pada berkas kode yang benar-benar ada.

---

## 1. Pemetaan OWASP Top 10:2025

| Kategori OWASP Top 10:2025 | Risiko yang Relevan dengan WiFi Check | Kontrol Mitigasi yang Diterapkan | Lokasi File / Bukti Implementasi | Status |
| :--- | :--- | :--- | :--- | :--- |
| **A01:2025 Broken Access Control** | Pengguna mengakses/mengubah/menghapus Assessment atau Finding milik pengguna lain (IDOR), atau `AUDITOR` melakukan mutasi data, atau `USER` mengubah role sendiri. | Pemeriksaan session, role (`USER`, `ADMIN`, `AUDITOR`), dan kepemilikan (`pemilikId`) di server pada seluruh API v1, Server Actions, dan halaman. Role saat register dikunci (`input: false`). | [lib/rbac.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/rbac.ts), [lib/auth.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/auth.ts), [app/api/v1/assessments/route.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/api/v1/assessments/route.ts), [app/api/v1/assessments/[id]/route.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/api/v1/assessments/%5Bid%5D/route.ts), [app/actions/roleActions.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/actions/roleActions.ts) | **Diterapkan** |
| **A02:2025 Security Misconfiguration** | Kebocoran kredensial/API key di repositori atau konfigurasi lingkungan yang tidak aman. | Penggunaan environment variables (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `NVD_API_KEY`) dan `.env.example` tanpa menyimpan secret di source code. | [.env.example](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/.env.example), [lib/integrations/nvd-cve.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/integrations/nvd-cve.ts) | **Sebagian** |
| **A03:2025 Software Supply Chain Failures** | Dependensi rentan pada paket npm. | Penguncian versi dependensi menggunakan `package-lock.json`. Belum ada automated dependency audit di pipeline CI. | [package.json](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/package.json), [package-lock.json](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/package-lock.json) | **Sebagian** |
| **A04:2025 Cryptographic Failures** | Penyimpanan password plaintext atau data sensitif tidak terenkripsi. | Password hashing otomatis melalui Better Auth (`emailAndPassword`), serta enkripsi kolom sensitif `Assessment` (8 kolom) dan `Finding` (2 kolom) menggunakan AES-256-GCM + AAD dengan sanitasi plaintext lama. | [lib/auth.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/auth.ts), [lib/crypto.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/crypto.ts), [lib/assessment-crypto.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/assessment-crypto.ts) | **Diterapkan** |
| **A05:2025 Injection** | SQL Injection atau input berbahaya pada form/API. | Seluruh query database menggunakan Prisma ORM (parameterized queries) dan seluruh input divalidasi dengan skema Zod. | [lib/prisma.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/prisma.ts), [lib/skema.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/skema.ts), [app/actions/findingActions.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/actions/findingActions.ts) | **Diterapkan** |
| **A06:2025 Insecure Design** | Escalation privilege saat registrasi atau manipulasi kepemilikan saat membuat data. | `pemilikId` diisi dari session server saat create; field `role` pada Better Auth diset `input: false` dengan default `USER`. | [lib/auth.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/auth.ts), [app/api/v1/assessments/route.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/api/v1/assessments/route.ts) | **Diterapkan** |
| **A07:2025 Authentication Failures** | Akses tanpa autentikasi atau session tidak berakhir saat logout. | Better Auth mengelola session server-side, halaman `/login` dan `/register`, serta `authClient.signOut()` untuk mengakhiri session. | [lib/auth.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/auth.ts), [app/login/page.tsx](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/login/page.tsx), [components/layout/AppSidebar.tsx](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/components/layout/AppSidebar.tsx) | **Diterapkan** |
| **A08:2025 Software and Data Integrity Failures** | Perubahan data tanpa validasi skema atau integritas relasi. | Validasi Zod sebelum mutasi dan foreign key `onDelete: Cascade` di Prisma schema. Belum ada audit trail/digital signature. | [prisma/schema.prisma](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/prisma/schema.prisma), [lib/skema.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/skema.ts) | **Sebagian** |
| **A09:2025 Security Logging and Monitoring Failures** | Aktivitas gagal login, akses `401`/`403`, atau perubahan role tidak tercatat di log terpusat. | Belum ada sistem audit logging atau monitoring keamanan terpusat. | — | **Belum diterapkan** |
| **A10:2025 Mishandling of Exceptional Conditions** | Kebocoran stack trace pada error API atau aplikasi crash saat NVD API timeout/rate-limit. | Respons error API distandardisasi menggunakan RFC 9457 (`problem()`), dan integrasi NVD menangani timeout, rate-limit, serta error tanpa mengganggu fitur utama. | [lib/api/problem.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/api/problem.ts), [lib/integrations/nvd-cve.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/integrations/nvd-cve.ts) | **Diterapkan** |

---

## 2. Kontrol Keamanan yang Diterapkan

* **Authentication & Session**: Menggunakan Better Auth ([lib/auth.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/auth.ts)) dengan `emailAndPassword` dan adapter PostgreSQL Prisma. Session diperiksa di sisi server melalui `ambilSesi(request)` dan `wajibSesiAction()`.
* **Authorization & RBAC**: Helper terpusat di [lib/rbac.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/rbac.ts) mengatur hak akses `USER`, `ADMIN`, dan `AUDITOR`. `AUDITOR` hanya memiliki akses baca; `ADMIN` memiliki akses lintas pengguna dan perubahan role (`updateUserRoleAction`).
* **Ownership Check**: `USER` hanya dapat melihat, mengubah, dan menghapus Assessment serta mengelola Finding dengan `pemilikId === user.id`.
* **Validasi Input**: Menggunakan Zod di [lib/skema.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/skema.ts), [app/actions/findingActions.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/actions/findingActions.ts), dan [app/actions/roleActions.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/app/actions/roleActions.ts).
* **Password Hashing & Enkripsi**: Password di-hash oleh Better Auth. Data sensitif pada `Assessment` dan `Finding` dienkripsi at-rest menggunakan **AES-256-GCM** dengan AAD (`lib/crypto.ts`, `lib/assessment-crypto.ts`), dan kolom plaintext lama telah disanitasi (`NULL`).
* **Penanganan Error API (RFC 9457)**: Seluruh error REST API v1 dikembalikan dengan `Content-Type: application/problem+json` dan struktur `{ type, title, status, detail }` melalui `problem()` di [lib/api/problem.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/api/problem.ts).
* **Keamanan Integrasi NVD**: Pemanggilan NVD CVE API dilakukan di sisi server ([lib/integrations/nvd-cve.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/lib/integrations/nvd-cve.ts)) melalui endpoint terproteksi session (`/api/v1/integrations/nvd`), dengan timeout `8000ms`, `NVD_API_KEY` opsional via `process.env`, dan fallback aman jika NVD tidak tersedia.

---

## 3. Pengujian Keamanan (Vitest)

Hasil eksekusi aktual `npm test` (`vitest run`): **7 file test, 76/76 test lulus**:
* [tests/rbac.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/rbac.test.ts) (**7 test**): Pengujian tanpa session (`401`), `USER` mengakses milik sendiri (`200`), `USER` mengakses/mengubah/menghapus milik pengguna lain (`403`), `AUDITOR` mencoba mengubah (`403`), dan `ADMIN` mengakses milik pengguna lain (`200`).
* [tests/api-v1.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/api-v1.test.ts) (**16 test**): Pengujian 7 endpoint REST API v1 mencakup skenario berhasil (`200`, `201`, `204`), autentikasi (`401`), otorisasi (`403`), validasi input (`400`, `422`), data tidak ditemukan (`404`), konflik (`409`), dekripsi respons, dan verifikasi format RFC 9457.
* [tests/nvd-cve.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/nvd-cve.test.ts) (**6 test**): Respons berhasil + CVE ditemukan, CVE tidak ditemukan, API gagal, timeout, rate limit, dan input tidak lengkap.
* [tests/crypto.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/crypto.test.ts) (**19 test**): Pengujian primitif AES-256-GCM, validasi kunci, integritas authTag, dan AAD.
* [tests/assessment-crypto.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/assessment-crypto.test.ts) (**16 test**): Pengujian enkripsi/dekripsi field `Assessment` & `Finding`.
* [tests/actions-crypto.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/actions-crypto.test.ts) (**6 test**): Pengujian Server Actions (Create/Update/Finding menyimpan ciphertext + plaintext `null`, RBAC, dan kompatibilitas data lama).
* [tests/wifi-fingerprint.test.ts](file:///d:/Dokumen%20Semester%205/Wifi%20Check/wificheck/tests/wifi-fingerprint.test.ts) (**6 test**): Pengujian logika fingerprint WiFi.

---

## 4. Limitasi dan Residual Risk

1. **Cakupan Data NVD**: NVD tidak selalu memiliki data CVE untuk semua perangkat router, terutama perangkat konsumen lama atau lokal.
2. **Interpretasi Hasil CVE**: Tidak ditemukannya CVE pada NVD **bukan jaminan** perangkat sepenuhnya aman.
3. **Ketergantungan Input Pengguna**: Pencarian CVE bergantung pada keakuratan vendor, model, dan versi firmware yang dimasukkan pengguna.
4. **Ketersediaan Layanan Eksternal**: Fitur pencarian CVE bergantung pada ketersediaan dan rate limit NVD API (meskipun pemeriksaan WiFi utama tetap berjalan normal jika NVD gagal).
5. **Kontrol yang Belum Diterapkan**: Security logging/monitoring terpusat (`A09:2025`), automated dependency audit di CI (`A03:2025`), serta security headers eksplisit (seperti CSP) belum diterapkan.
