# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

Nama/NIM   : Ahmad Haikal Harahap / 105224002  
Repositori : https://github.com/AhmadHaikalHarahap/105224002-WifiCheck  
Pustaka    : better-auth 1.x (target implementasi; belum terpasang di `package.json`)

> **Catatan Status Implementasi:** Saat dokumen ini disusun pada branch `main`, implementasi Modul 10 (pemasangan `better-auth`, `lib/auth.ts`, `lib/otorisasi.ts`, `lib/dal.ts`, `proxy.ts`, serta uji Vitest/curl Modul 10) belum dikerjakan di repository. Bagian rancangan di bawah disusun sesuai arsitektur modul dan produk WifiCheck, sedangkan bagian bukti pengujian memuat kerangka keluaran yang perlu diisi setelah implementasi dan eksekusi uji dilakukan.

## 1. Rancangan Autentikasi

- **Metode masuk, strategi sesi, masa berlaku, dan atribut cookie sesi:**
  - Metode masuk menggunakan email dan kata sandi (`emailAndPassword` pada Better Auth).
  - Strategi sesi menggunakan *database-backed session* pada tabel `session` di PostgreSQL melalui adaptor Prisma 7 (`@prisma/adapter-pg`), sehingga sesi dapat dicabut langsung dengan menghapus barisnya di basis data.
  - Masa berlaku bawaan sesi adalah 7 hari.
  - Peramban hanya menerima token acak pada cookie `better-auth.session_token` dengan atribut `HttpOnly` dan `Secure` (di mode produksi), serta integrasi `nextCookies()` sebagai plugin terakhir di `lib/auth.ts` agar cookie sesi terpasang saat dipanggil dari Server Action.
- **Algoritma hash kata sandi dan batas panjang kata sandi:**
  - Better Auth menggunakan algoritma **scrypt** secara bawaan dengan *salt* unik per pengguna (sesuai rekomendasi OWASP Password Storage Cheat Sheet).
  - Batas panjang kata sandi bawaan: minimal 8 karakter (`minPasswordLength: 8`) dan maksimal 128 karakter (`maxPasswordLength: 128`).
  - Pesan galat saat masuk dibuat netral (`"Email atau kata sandi salah."`) agar penyerang tidak dapat menebak email yang terdaftar.
- **Cara akun ADMIN dibuat dan alasan `role` tidak dapat diisi dari input:**
  - Akun `ADMIN` tidak dibuat melalui formulir pendaftaran publik, melainkan melalui skrip server khusus (misalnya `prisma/jadikan-admin.ts`) yang memperbarui kolom `role` langsung di basis data.
  - Pada `lib/auth.ts`, `user.additionalFields.role` dikonfigurasi dengan `defaultValue: "PENGGUNA"` dan `input: false` sehingga API pendaftaran menolak atau mengabaikan field `role` dari body permintaan. Selain itu, skema Zod di Server Action membuang kunci yang tidak dikenal.

## 2. Matriks Akses

- **Tabel izin `resource:aksi` × tamu dan minimal dua peran** *(salin juga ke `docs/keamanan.md`)*:

| Aksi | Tamu | PENGGUNA | ADMIN |
| --- | --- | --- | --- |
| Melihat katalog / halaman publik | Ya | Ya | Ya |
| Membuat item / assessment (`item:buat`) | Tidak (401) | Ya | Ya |
| Menghapus item milik sendiri | Tidak (401) | Ya | Ya |
| Menghapus item milik pengguna lain (`item:kelola-semua`) | Tidak (401) | Tidak (404) | Ya |
| Melihat daftar pengguna (`pengguna:lihat`) | Tidak (401) | Tidak (403) | Ya |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Tidak (401) | Tidak (403) | Ya |

- **Aturan kepemilikan objek dan kode status setiap penolakan:**
  - Setiap entitas milik pengguna menyimpan kolom `pemilikId` yang berelasi ke `User.id`.
  - Fungsi `cakupanItem(p)` mengembalikan `{}` untuk `ADMIN` (izin `item:kelola-semua`) dan `{ pemilikId: p.id }` untuk `PENGGUNA`.
  - Kode status penolakan:
    - **401 Unauthorized**: pengguna belum masuk atau sesi tidak sah.
    - **403 Forbidden**: pengguna dikenali, tetapi perannya tidak memiliki izin untuk aksi tersebut (misalnya `PENGGUNA` mengakses `GET /api/v1/pengguna`).
    - **404 Not Found**: objek tidak ada atau berada di luar cakupan kepemilikan pengguna (agar keberadaan ID milik pengguna lain tidak terkonfirmasi).

## 3. Penegakan di Server

- **Daftar pintu masuk (halaman, Server Action, Route Handler) beserta pemeriksaan sesi, izin, dan kepemilikan:**
  - `lib/dal.ts`: menyediakan `ambilSesi()` (dibungkus `cache` React, membaca `auth.api.getSession({ headers: await headers() })`, memetakan peran selain `ADMIN` menjadi `PENGGUNA`) dan `sesiWajib()` (mengalihkan ke `/masuk` jika sesi tidak ada).
  - Halaman terproteksi (misalnya `app/dasbor/page.tsx`): memanggil `sesiWajib()` di dalam komponen `<Suspense>` dan mengambil data melalui layanan yang menyertakan `cakupanItem(p)`.
  - Server Action (misalnya `app/dasbor/actions.ts` — `buatItem`, `hapusItem`): memeriksa sesi (`ambilSesi()`), memeriksa izin (`boleh(p, ...)`), memvalidasi masukan dengan Zod tanpa `pemilikId` dari formulir, lalu menjalankan kueri dengan `cakupanItem(p)`.
  - Route Handler (misalnya `DELETE /api/v1/items/[id]` dan `GET /api/v1/pengguna`): memeriksa sesi (`401`), izin (`403`), validasi parameter (`400`), dan kepemilikan pada kueri (`404` bila `count === 0`).
- **Peran `proxy.ts` dan hasil uji cookie palsu:**
  - `proxy.ts` hanya melakukan pemeriksaan optimistik keberadaan cookie menggunakan `getSessionCookie(request)` untuk rute terproteksi (`/dasbor/:path*`, `/admin/:path*`) dan mengalihkan tamu ke `/masuk` tanpa kueri basis data.
  - Karena `getSessionCookie()` hanya memeriksa keberadaan cookie, cookie palsu (`better-auth.session_token=palsu`) akan lolos dari `proxy.ts`, tetapi tetap ditolak oleh `sesiWajib()` / `ambilSesi()` di DAL dan diarahkan kembali ke `/masuk` (atau `401` pada API).

## 4. Bukti Uji Akses Tidak Sah

- **Tabel skenario:**

| Peran | Permintaan | Status Diharapkan | Status Aktual |
| --- | --- | --- | --- |
| Tamu (tanpa sesi) | `DELETE /api/v1/items/{id}` | 401 | *Belum dijalankan (Modul 10 belum diimplementasikan)* |
| PENGGUNA lain (IDOR) | `DELETE /api/v1/items/{id}` milik A | 404 | *Belum dijalankan* |
| Pemilik (PENGGUNA A) | `DELETE /api/v1/items/{id}` milik A | 204 | *Belum dijalankan* |
| ADMIN | `DELETE /api/v1/items/{id}` milik A | 204 | *Belum dijalankan* |
| Tamu (tanpa sesi) | `GET /api/v1/pengguna` | 401 | *Belum dijalankan* |
| PENGGUNA A | `GET /api/v1/pengguna` | 403 | *Belum dijalankan* |
| ADMIN | `GET /api/v1/pengguna` | 200 | *Belum dijalankan* |
| Tamu (tanpa sesi) | Server Action `hapusItem` langsung | `"Silakan masuk terlebih dahulu."` (data tetap 1) | *Belum dijalankan* |
| PENGGUNA lain (IDOR) | Server Action `hapusItem` langsung | `"Item tidak ditemukan."` (data tetap 1) | *Belum dijalankan* |
| Pemilik (PENGGUNA A) | Server Action `hapusItem` langsung | `"Item dihapus."` (data menjadi 0) | *Belum dijalankan* |
| Uji injeksi peran | `POST /api/auth/sign-up/email` dengan `"role":"ADMIN"` | Ditolak atau tersimpan sebagai `PENGGUNA` | *Belum dijalankan* |

- **Keluaran `npx vitest run` (seluruh uji lulus):**
  - *Belum dijalankan untuk uji Modul 10 (`tests/api/akses-item.test.ts` dan `tests/aksi/hapus-item.test.ts` belum dibuat).*
- **Keluaran uji regresi saat filter kepemilikan dilepas sementara:**
  - *Belum dijalankan.*
- **Keluaran `curl` 401, 403, 200 dan hasil uji injeksi `role=ADMIN`:**
  - *Belum dijalankan.*

## 5. Keputusan Teknis

- **Pilihan Better Auth atau Auth.js v5 dan konsekuensinya bagi produk bersama:**
  - Memilih **Better Auth 1.x** karena Auth.js v5 (`next-auth@beta`) masih berstatus beta dan sejak September 2025 dikelola oleh tim Better Auth. Konsekuensinya bagi produk bersama adalah skema basis data (`User`, `Session`, `Account`, `Verification`) dikelola melalui generator Better Auth + Prisma 7 (`npx auth@latest generate`) dan seluruh tim harus menyepakati versi `better-auth` yang sama di `package.json` serta variabel lingkungan `BETTER_AUTH_SECRET` dan `BETTER_AUTH_URL`.
- **404 atau 403 untuk objek milik pengguna lain, dan alasannya:**
  - Memilih **404 Not Found** untuk akses ke objek milik pengguna lain (IDOR). Alasannya adalah agar respons tidak membocorkan informasi bahwa ID objek tersebut ada di basis data (mencegah enumerasi ID), berbeda dengan `403 Forbidden` yang mengonfirmasi bahwa sumber daya tersebut eksis tetapi ditolak.

## 6. Kendala dan Penyelesaian

- Dokumen teknis disusun sebelum implementasi kode Modul 10 selesai di repository, sehingga bagian bukti pengujian masih berupa kerangka yang akan diperbarui setelah implementasi `better-auth`, DAL, `proxy.ts`, dan pengujian Vitest/curl dijalankan.

## 7. Catatan Pemanfaatan AI

- **Alat:** Asisten AI (Antigravity).
- **Perintah utama:** Menyusun kerangka dan isi `docs/praktikum/modul-10.md` sesuai Bagian H Modul 10 serta melakukan commit dan push ke branch `main`.
- **Bagian yang digunakan:** Penyusunan struktur dokumen teknis, penulisan tabel matriks akses, ringkasan arsitektur autentikasi/otorisasi, dan tabel skenario uji.
- **Cara memverifikasi:** Memeriksa kesesuaian setiap subjudul terhadap kerangka Bagian H Modul 10, memastikan status implementasi dan pengujian ditulis jujur sesuai kondisi repository aktual (`git status`, `package.json`), serta memverifikasi berkas sudah ter-commit dan ter-push ke branch `main` di GitHub.
