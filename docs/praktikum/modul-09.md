# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

Nama/NIM : [ISI: Nama Lengkap / NIM]
Repositori : https://github.com/AhmadHaikalHarahap/105224002-WifiCheck.git

---

## 1. Layanan Eksternal

- **Nama layanan**: Open-Meteo Weather Forecast API
- **URL dokumentasi**: https://open-meteo.com/en/docs
- **Data yang diambil**: Suhu udara terkini (`current=temperature_2m`) dan stempel waktu pengukuran (`current.time`) untuk koordinat default `lat = -6.23`, `lon = 106.78` dengan zona waktu `timezone=Asia/Jakarta`, dipetakan ke `{ suhuC: number; waktu: string }`.
- **Ketentuan pemakaian**: Open-Meteo gratis untuk penggunaan non-komersial tanpa API key, dengan batas wajar permintaan dan atribusi sumber (`Open-Meteo`).
- **Nama environment variable**:
  - `DATABASE_URL`
  - `CUACA_API_URL`
  - `CUACA_API_KEY` (opsional/komentar untuk layanan berkunci)
- **Isi `.env.example`**:

```env
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
```

- **Timeout, validasi, dan fallback (`lib/eksternal/cuaca.ts`)**:
  - **Timeout**: `AbortSignal.timeout(3000)` (batas waktu 3 detik).
  - **Validasi**: `z.object({ current: z.object({ time: z.string(), temperature_2m: z.number() }) }).safeParse(raw)`.
  - **Fallback**: Fungsi `ambilCuaca()` tidak pernah melempar galat; jika status HTTP non-OK, format respons berubah, atau terjadi galat jaringan/timeout, fungsi mencatat log dengan `console.error(...)` dan mengembalikan `null`. Pada Route Handler `GET /api/v1/cuaca`, nilai `null` menghasilkan respons `503 Service Unavailable` berformat `application/problem+json` melalui helper `problem()`, sedangkan respons berhasil dikirim dengan header `Cache-Control: no-store`.

- **Keluaran `curl` 200 OK**:

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Wed, 09 Dec 2026 09:51:29 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":28.2,"waktu":"2026-12-09T16:45"}
```

- **Keluaran `curl` 503 Service Unavailable** (saat `CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`):

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Wed, 09 Dec 2026 09:55:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat."}
```

---

## 2. Strategi Cache

- **Konfigurasi `next.config.ts`**:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

- **Tabel Data Bersama vs Per Pengguna / Dinamis**:

| Data / Komponen | Jenis | Direktif / Mekanisme | Profil `cacheLife` | Tag (`cacheTag`) | Fungsi Pembatalan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `daftarAssessmentPublik()` (`lib/layanan/assessment.ts`) | Data bersama (daftar `Assessment` pada `/history`) | `"use cache"` | `"hours"` | `"assessment"` | `revalidateTag("assessment", "max")` pada `POST`, `PATCH`, `DELETE` |
| `KartuCuaca` (`components/KartuCuaca.tsx`) | Data eksternal dinamis | Tanpa `"use cache"`, dibungkus `<Suspense>` | — | — | — (selalu diambil ulang per permintaan) |
| `GET /api/v1/cuaca` | Endpoint API eksternal | `Cache-Control: no-store` | — | — | — |

- **Hasil pengamatan empat waktu `"Data diambil pukul HH.MM.SS WIB"`**:
  1. Muat ulang awal (sebelum mutasi): `[ISI: waktu ke-1, mis. 17.05.10 WIB]`
  2. Muat ulang ke-2 / ke-3 (sebelum mutasi): `[ISI: waktu ke-2 (harus sama dengan ke-1)]`
  3. Muat ulang ke-1 setelah `PATCH`: `[ISI: waktu ke-3 (masih sama karena stale-while-revalidate)]`
  4. Muat ulang ke-2 setelah `PATCH`: `[ISI: waktu ke-4 (berubah ke waktu terbaru)]`

---

## 3. Kondisi Antarmuka

- **Kondisi Memuat (`app/history/loading.tsx`)**:
  `[ISI: sisipkan tangkapan layar atau tautan gambar kondisi memuat]`
- **Kondisi Sebagian (`KartuCuaca` gagal, daftar tetap tampil)**:
  `[ISI: sisipkan tangkapan layar atau tautan gambar kondisi sebagian (peringatan amber)]`
- **Kondisi Galat (`app/history/error.tsx`)**:
  `[ISI: sisipkan tangkapan layar atau tautan gambar kondisi galat dengan tombol "Coba lagi"]`

---

## 4. Pengujian API

- **Tabel Rencana & Hasil Uji (berdasarkan `docs/api/openapi.yaml`)**:

| Endpoint | Skenario | Status Harapan | Hasil |
| :--- | :--- | :--- | :--- |
| `GET /api/v1/assessments` | Ambil daftar (1 data sintetis) | `200 OK` | Lulus (`200`, `data` berisi 1 item, `meta` sesuai) |
| `GET /api/v1/assessments` | Parameter query tidak valid (`limit=0`) | `400 Bad Request` | Lulus (`400`, `application/problem+json`) |
| `POST /api/v1/assessments` | Payload valid | `201 Created` + `Location` | Lulus (`201`, `Location` sesuai pola, `revalidateTag` dipanggil) |
| `POST /api/v1/assessments` | Body JSON rusak | `400 Bad Request` | Lulus (`400`, `application/problem+json`, tanpa `revalidateTag`) |
| `POST /api/v1/assessments` | Field wajib kosong (`ssid: ""`) | `422 Unprocessable Content` | Lulus (`422`, `application/problem+json`, tanpa `revalidateTag`) |
| `POST /api/v1/assessments` | Enum di luar pilihan (`securityProtocol: "wpa99"`) | `422 Unprocessable Content` | Lulus (`422`, `application/problem+json`, tanpa `revalidateTag`) |
| `GET /api/v1/assessments/{id}` | UUID ditemukan | `200 OK` | Lulus (`200`, objek `Assessment` sesuai `id`) |
| `GET /api/v1/assessments/{id}` | UUID tidak ditemukan | `404 Not Found` | Lulus (`404`, `application/problem+json`) |
| `PATCH /api/v1/assessments/{id}` | Ubah sebagian field valid | `200 OK` | Lulus (`200`, data terbarui, `revalidateTag` dipanggil) |
| `PATCH /api/v1/assessments/{id}` | Payload kosong `{}` | `422 Unprocessable Content` | Lulus (`422`, `application/problem+json`, tanpa `revalidateTag`) |
| `DELETE /api/v1/assessments/{id}` | Hapus lalu `GET` ulang | `204 No Content`, lalu `404` | Lulus (`204`, `revalidateTag` dipanggil, `GET` berikutnya `404`) |
| `DELETE /api/v1/assessments/{id}` | Hapus UUID yang tidak ada | `404 Not Found` | Lulus (`404`, `application/problem+json`, tanpa `revalidateTag`) |
| `GET /api/v1/cuaca` | Layanan cuaca normal (mock) | `200 OK` + `no-store` | Lulus (`200`, `Cache-Control: no-store`) |
| `GET /api/v1/cuaca` | Layanan cuaca gagal (`null`) | `503 Service Unavailable` | Lulus (`503`, `application/problem+json`) |

- **Keluaran `npm run test:run`**:

```text
 ✓ tests/api/assessments-id.test.ts (6 tests) 171ms
 ✓ tests/api/assessments.test.ts (6 tests) 186ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 9ms
 ✓ tests/api/cuaca.test.ts (2 tests) 6ms
 ✓ tests/wifi-fingerprint.test.ts (6 tests) 4ms

 Test Files  5 passed (5)
      Tests  24 passed (24)
```

- **Keluaran `npx @redocly/cli lint docs/api/openapi.yaml`**:

```text
docs\api\openapi.yaml: validated in 43ms

Woohoo! Your API description is valid. 🎉
You have 1 warning.
```

*(Catatan: 1 peringatan berasal dari aturan `operation-4xx-response` pada `/cuaca` yang hanya mendefinisikan respons `200` dan `503`.)*

- **Tautan Koleksi Postman**: `[ISI: tautan koleksi Postman / ekspor JSON jika ada]`

- **Bukti Uji Mutasi (`422` → `400` pada `galatValidasi` di `lib/api/problem.ts`)**:
  - **Sebelum dikembalikan (saat mutasi aktif)**:
    ```text
     × /api/v1/assessments > POST galat ('field wajib kosong') mengembalikan 422 Problem Details tanpa revalidateTag
       → expected 400 to be 422 // Object.is equality
    Test Files  2 failed | 3 passed (5)
         Tests  3 failed | 21 passed (24)
    ```
  - **Sesudah dikembalikan ke `422`**:
    `Test Files 5 passed (5) | Tests 24 passed (24)`.

---

## 5. Keputusan Teknis

1. **Mengapa memilih profil `cacheLife("hours")`?**
   Data daftar `Assessment` pada `/history` bersifat bersama dan tidak berubah setiap detik, sehingga profil `"hours"` menjaga respons halaman tetap cepat dari cache sambil tetap menyegarkan data secara berkala apabila tidak ada mutasi.
2. **Mengapa memakai `revalidateTag("assessment", "max")` dan bukan `{ expire: 0 }` atau `updateTag`?**
   `revalidateTag("assessment", "max")` menerapkan semantik *stale-while-revalidate* yang aman dipanggil dari Route Handler (`POST`, `PATCH`, `DELETE`) tanpa memblokir respons mutasi dan tanpa membuang cache secara sinkron (`{ expire: 0 }`), sedangkan `updateTag` hanya diperuntukkan bagi Server Actions.
3. **Teknik tiruan (*mocking*) yang dipakai**:
   - `vi.mock("next/cache", ...)` untuk memantau pemanggilan `revalidateTag` tanpa memerlukan runtime cache Next.js penuh.
   - `vi.mock("server-only", () => ({}))` agar modul bertanda `server-only` dapat diuji di Vitest.
   - `vi.stubGlobal("fetch", vi.fn(...))` dan `vi.mock("@/lib/eksternal/cuaca", ...)` agar pengujian tidak pernah memanggil layanan eksternal asli dan tetap deterministik.

---

## 6. Kendala dan Penyelesaian

- `[ISI: kendala pribadi yang ditemui selama praktikum Modul 9 dan cara menyelesaikannya]`

---

## 7. Catatan Pemanfaatan AI

- **Alat**: Antigravity (Gemini)
- **Ringkasan perintah utama per bagian**:
  - *Persiapan*: Memeriksa struktur proyek, menyiapkan branch `praktikum/modul-09`, memasang `server-only` & Vitest, serta menyiapkan database uji `produk_test` dan `.env.test`.
  - *Bagian 1*: Membuat klien layanan cuaca `lib/eksternal/cuaca.ts`, endpoint `GET /api/v1/cuaca`, memperbarui OpenAPI, serta verifikasi `curl` 200 dan 503.
  - *Bagian 2*: Mengonfigurasi fungsi cache `daftarAssessmentPublik()` dengan `"use cache"`, memasang di `app/history/page.tsx`, dan menambahkan `revalidateTag("assessment", "max")` pada mutasi API.
  - *Bagian 3*: Membuat `KartuCuaca.tsx` dalam `<Suspense>`, `app/history/loading.tsx`, dan `app/history/error.tsx`.
  - *Bagian 4 & 5*: Menyusun `vitest.config.mts`, 18+ uji API & layanan cuaca pada `tests/`, menjalankan uji mutasi, serta menyusun Dokumen Teknis Modul 9.
- **Cara verifikasi**: Memeriksa langsung hasil keluaran `npm run test:run`, `npx tsc --noEmit`, `npm run lint`, `npx @redocly/cli lint docs/api/openapi.yaml`, serta pengujian manual melalui `curl` dan browser.
