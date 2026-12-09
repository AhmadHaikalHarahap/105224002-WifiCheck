# Bukti Verifikasi Modul 9 — Bagian 1 (Layanan Eksternal Cuaca)

## 1. Uji `GET /api/v1/cuaca` (Kondisi Normal — 200 OK)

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

## 2. Uji `GET /api/v1/cuaca` (Layanan Tidak Terjangkau — 503 Service Unavailable)

Dengan `CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast` pada `.env.local`:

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

Log server:
```text
cuaca: gagal TypeError
 GET /api/v1/cuaca 503 in 354ms (next.js: 192ms, application-code: 162ms)
```

---

## 3. Uji Mutasi (`422` -> `400` pada `galatValidasi`)

```text
 × /api/v1/assessments > POST galat ('field wajib kosong') mengembalikan 422 Problem Details tanpa revalidateTag
   → expected 400 to be 422 // Object.is equality
 × /api/v1/assessments > POST galat ('nilai enum di luar pilihan') mengembalikan 422 Problem Details tanpa revalidateTag
   → expected 400 to be 422 // Object.is equality
 × /api/v1/assessments/[id] > PATCH mengembalikan 422 untuk payload tidak valid tanpa revalidateTag
   → expected 400 to be 422 // Object.is equality

Test Files  2 failed | 3 passed (5)
     Tests  3 failed | 21 passed (24)
```

## 4. Hasil Akhir `npm run test:run` (Setelah Mutasi Dikembalikan)

```text
 ✓ tests/api/assessments-id.test.ts (6 tests) 180ms
 ✓ tests/api/assessments.test.ts (6 tests) 169ms
 ✓ tests/wifi-fingerprint.test.ts (6 tests) 4ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 9ms
 ✓ tests/api/cuaca.test.ts (2 tests) 6ms

 Test Files  5 passed (5)
      Tests  24 passed (24)
```
