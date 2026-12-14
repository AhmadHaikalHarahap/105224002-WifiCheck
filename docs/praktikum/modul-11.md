# Dokumen Teknis Modul 11 — Laboratorium Keamanan Aplikasi Web

Nama/NIM   : Ahmad Haikal Harahap / 105224002  
Repositori : https://github.com/AhmadHaikalHarahap/105224002-WifiCheck

> **Catatan Status Implementasi:** Saat dokumen ini disusun pada branch `main`, praktikum laboratorium Modul 11 (eksperimen bukti sebelum/sesudah di `docs/bukti/`, `scripts/cek-header.mjs`, `lib/log-keamanan.ts`, konfigurasi `next.config.ts`, serta `docs/keamanan.md`) belum dijalankan di repository. Bagian rancangan dan batas etis di bawah disusun sesuai arsitektur modul, sedangkan bagian bukti pengujian memuat kerangka yang perlu diisi setelah eksperimen dan uji regresi dijalankan.

## 1. Pernyataan Batas Etis dan Lingkungan Uji

- **Target:** Pengujian keamanan hanya dilakukan terhadap produk sendiri (WifiCheck) yang berjalan secara lokal di `http://localhost:3000`. Tidak ada payload yang dikirimkan ke produk teman, situs kampus, situs yang di-deploy pihak lain, maupun layanan publik mana pun. Apabila ditemukan celah pada repositori lain saat membaca kode, pelaporan dilakukan secara pribadi kepada pemilik repositori atau asisten (*responsible disclosure*).
- **Versi Next.js dan Better Auth:** Next.js `16.4.0` (tercatat di `package.json`, memenuhi syarat minimal `16.3.8`), Better Auth `1.x` (target implementasi dari Modul 10; belum terpasang di `package.json`).
- **Akun sintetis yang dipakai:** Akun dan data rekaan dengan domain khusus pengujian `contoh.test` (misalnya `ani@contoh.test` dan `budi@contoh.test`), bukan email atau data pribadi nyata.

## 2. Matriks Akses dan Uji Akses Tidak Sah

- **Matriks akses minimal dua peran (diperbarui dari Modul 10):**

| Aksi | Tamu | PENGGUNA | ADMIN |
| --- | --- | --- | --- |
| Melihat katalog / halaman publik | Ya | Ya | Ya |
| Membuat item / assessment (`item:buat`) | Tidak (401) | Ya | Ya |
| Mengubah item milik sendiri (`PATCH /api/v1/items/[id]`) | Tidak (401) | Ya | Ya |
| Mengubah item milik pengguna lain (`PATCH /api/v1/items/[id]`) | Tidak (401) | Tidak (404) | Ya |
| Menghapus item milik pengguna lain (`item:kelola-semua`) | Tidak (401) | Tidak (404) | Ya |
| Melihat daftar pengguna (`pengguna:lihat`) | Tidak (401) | Tidak (403) | Ya |

- **Hasil uji `PATCH` Budi terhadap item Ani:**
  - *Sebelum perbaikan (`docs/bukti/a01-sebelum.txt`):* Belum dijalankan (diharapkan `HTTP/1.1 200 OK` saat kepemilikan belum diperiksa).
  - *Sesudah perbaikan (`docs/bukti/a01-sesudah.txt`):* Belum dijalankan (diharapkan `HTTP/1.1 404 Not Found` untuk Budi dan `200 OK` untuk Ani, menggunakan `prisma.item.updateMany` dengan filter `{ id: id.data, ...cakupan }` di mana `cakupan` berisi `{ pemilikId: p.id }` untuk non-`ADMIN`).
- **Keluaran `npx vitest run` untuk `item-idor.test.ts`:**
  - *Belum dijalankan (`tests/api/item-idor.test.ts` belum dibuat).*

## 3. Analisis dan Mitigasi Injection (A05)

- **SQL Injection:**
  - *Kode rentan (hanya untuk lab):* Penggunaan `prisma.$queryRawUnsafe` dengan interpolasi string langsung pada `cariItem(q)` (`WHERE tersedia = true AND judul ILIKE '%${q}%'`).
  - *Payload:* `%' OR 1=1 -- ` melalui `GET /api/v1/items?q=...`.
  - *Bukti sebelum (`docs/bukti/a05-sql-sebelum.txt`):* Belum dijalankan (diharapkan menampilkan item yang seharusnya tersembunyi/`tersedia = false`).
  - *Kode perbaikan:* Menggunakan query builder `prisma.item.findMany({ where: { tersedia: true, judul: { contains: q, mode: "insensitive" } } })` atau tagged template `prisma.$queryRaw` yang mengirim parameter sebagai *prepared statement*, disertai validasi panjang `q` dengan Zod.
  - *Bukti sesudah (`docs/bukti/a05-sql-sesudah.txt`):* Belum dijalankan (diharapkan mengembalikan larik kosong `[]`).
- **Stored XSS:**
  - *Tangkapan layar dialog (sebelum):* Belum dijalankan (skenario: mengisi deskripsi dengan `<img src=x onerror="alert('XSS ' + document.domain)">` saat menggunakan `dangerouslySetInnerHTML`).
  - *Tampilan teks setelah perbaikan (sesudah):* Belum dijalankan (perbaikan dengan merender `{item.deskripsi}` langsung di JSX menggunakan kelas Tailwind `whitespace-pre-line` tanpa `dangerouslySetInnerHTML`, serta memverifikasi `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe\|executeRawUnsafe"` menghasilkan keluaran kosong).

## 4. Konfigurasi dan Rantai Pasok (A02, A03)

- **Keluaran `cek-header.mjs` sebelum dan sesudah, isi CSP dan alasannya:**
  - *Sebelum (`docs/bukti/a02-sebelum.txt`):* Belum dijalankan.
  - *Sesudah (`docs/bukti/a02-sesudah.txt`):* Belum dijalankan.
  - *Konfigurasi yang dirancang pada `next.config.ts`:* Menyetel `poweredByHeader: false` untuk menghapus `X-Powered-By: Next.js`, serta menambahkan `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy: camera=(), microphone=(), geolocation=()`. CSP statis menggunakan `'unsafe-eval'` hanya saat `NODE_ENV === "development"` agar React dapat menampilkan informasi debug, dan membatasi `object-src 'none'` serta `frame-ancestors 'none'`.
- **Hasil pemeriksaan secrets, keluaran `npm audit` sebelum dan sesudah, triase temuan:**
  - *Pemeriksaan secrets:* Memastikan hanya `.env.example` yang terlacak Git (`git ls-files | grep -i "\.env"`), tidak ada `.env`/`.env.local` pada `git log`, tidak ada rahasia berawalan `NEXT_PUBLIC_`, dan `BETTER_AUTH_SECRET` dibuat acak dengan `openssl rand -base64 32`.
  - *Keluaran `npm audit --omit=dev --audit-level=high` (`docs/bukti/a03-sebelum.txt` & `a03-sesudah.txt`):* Belum dijalankan.

## 5. Autentikasi dan Log (A07, A09)

- **Kode status delapan percobaan login sebelum dan sesudah:**
  - *Sebelum (`docs/bukti/a07-sebelum.txt`):* Belum dijalankan (diharapkan 8 baris `401` karena `rateLimit` bawaan Better Auth tidak aktif di mode pengembangan).
  - *Sesudah (`docs/bukti/a07-sesudah.txt`):* Belum dijalankan (diharapkan 5 baris `401` diikuti 3 baris `429` dengan header `X-Retry-After` setelah `rateLimit.enabled: true` dan `customRules["/sign-in/email"]: { window: 60, max: 5 }` diaktifkan).
- **Contoh baris log `login_gagal` dan `akses_ditolak`, serta data yang sengaja tidak dicatat:**
  - *Bukti log (`docs/bukti/a09-sesudah.txt`):* Belum dijalankan.
  - *Format log:* Satu baris JSON per kejadian melalui `catatKejadian()` (`waktu` ISO 8601, `jenis`, `userId`/`email` tersamar melalui `samarkanEmail`, `itemId`, `rute`).
  - *Data yang sengaja tidak dicatat:* Kata sandi, isi cookie, token sesi, `BETTER_AUTH_SECRET`, dan alamat email lengkap.

## 6. Ringkasan Risiko

- Tautan ke tabel risiko: `docs/keamanan.md` *(belum dibuat di repository; akan memuat minimal lima kategori OWASP Top 10:2025: A01, A02, A03, A05, A07, dan A09 beserta bukti sebelum dan sesudah)*.
- **Risiko yang belum ditutup:**
  - `Strict-Transport-Security` (HSTS) belum dipasang karena aplikasi masih berjalan di `http://localhost:3000` dan baru ditambahkan saat deploy HTTPS.
  - CSP statis masih menggunakan `'unsafe-inline'` pada `script-src` sehingga belum memblokir inline event handler seketat CSP berbasis *nonce* di `proxy.ts`.
  - Penyimpanan *rate limit* bawaan Better Auth menggunakan memori sehingga hitungan percobaan hilang jika server dimulai ulang.

## 7. Catatan Pemanfaatan AI

- **Alat:** Asisten AI (Antigravity).
- **Perintah utama:** Menyusun kerangka dan isi `docs/praktikum/modul-11.md` sesuai Bagian H Modul 11 serta melakukan commit dan push ke branch `main`.
- **Bagian yang digunakan:** Penyusunan struktur dokumen teknis, pernyataan batas etis, ringkasan skenario mitigasi OWASP Top 10:2025 (A01, A02, A03, A05, A07, A09), dan daftar risiko yang belum ditutup.
- **Cara memverifikasi:** Memeriksa kesesuaian setiap subjudul terhadap kerangka Bagian H Modul 11, memastikan versi `next` (`16.4.0`) sesuai `package.json`, serta memastikan status bukti pengujian ditulis jujur sesuai kondisi repository aktual sebelum commit dan push ke branch `main`.
