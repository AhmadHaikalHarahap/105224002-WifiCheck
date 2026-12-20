# Audit & Perbaikan Production Build — WiFi Check (`kripto-v0.3`)

Dokumen ini mencatat investigasi, akar masalah (*root cause*), perbaikan minimal, dan hasil pengujian terhadap kegagalan `npm run build` setelah checkpoint `kripto-v0.3`.

---

## 1. Latar Belakang Masalah

Setelah seluruh implementasi Tugas 3 Kriptografi di-commit dan diberi tag `kripto-v0.3` (`969812c`), seluruh unit test (`95/95`), TypeScript (`tsc --noEmit`), dan ESLint file kriptografi lulus. Namun perintah `npm run build` sebelumnya gagal pada tahap prerender rute `/history` dengan pesan bahwa Next.js menemukan *uncached or runtime data* di luar boundary `<Suspense>`.

---

## 2. Kondisi Awal

- **Branch**: `feature/kripto-v0.3`
- **Commit HEAD**: `969812ceace35252d988f641686cde63ca5acfdd` (`969812c`)
- **Tag `kripto-v0.3`**: Menunjuk ke `969812ceace35252d988f641686cde63ca5acfdd` (tidak diubah)
- **Tag `v0.3`**: Menunjuk ke `66234263c209d41c0cd80bef5cca1d6b422f215f` (tidak diubah)
- **Status working tree**: Bersih sebelum investigasi.

---

## 3. Hasil Investigasi

1. **`next.config.ts`**: Mengaktifkan `cacheComponents: true` dan `partialPrefetching: true` (Next.js 16).
2. **Perbandingan rute dinamis**:
   - `app/reports/[id]/page.tsx` sudah membungkus komponen async pengambil data (`wajibSesiAction()` + query Prisma) di dalam `<Suspense fallback={...}>`.
   - `app/reports/[id]/edit/page.tsx` juga sudah membungkus komponen async di dalam `<Suspense fallback={...}>`.
   - `app/history/page.tsx` memanggil `await wajibSesiAction()` (yang menggunakan `headers()` dari `next/headers`) dan `await prisma.assessment.findMany()` langsung di komponen root `HistoryPage()` tanpa `<Suspense>`.
3. **`components/providers/AssessmentProvider.tsx`**: Hanya merupakan client context provider berbasis `useState(mockAssessments)` — tidak melakukan `fetch`, pembacaan cookie/header, atau akses browser API saat prerender. Stack trace Next.js menunjuk ke `AssessmentProvider` semata-mata karena ia merupakan ancestor boundary di `app/layout.tsx`.
4. **Environment lokal**: `BETTER_AUTH_SECRET` dan `BETTER_AUTH_URL` belum disetel pada `.env` / `.env.local` lokal, sehingga Better Auth mencetak warning/error saat fase *Collecting page data*. Tidak ada secret dummy yang ditambahkan ke repository maupun `.env`.

---

## 4. Root Cause

**Penyebab utama kegagalan build**: Halaman `app/history/page.tsx` mengakses runtime data (`headers()` melalui `wajibSesiAction()` dan query PostgreSQL) di luar `<Suspense>` ketika `cacheComponents: true` aktif pada Next.js 16.

---

## 5. File yang Diperbaiki

| File | Perubahan |
|---|---|
| `app/history/page.tsx` | Memisahkan pembacaan sesi dan query database ke dalam async child component `HistoryData` yang dibungkus `<Suspense fallback={...}>`, mengikuti pola `app/reports/[id]/page.tsx` dan `app/reports/[id]/edit/page.tsx`. |

Tidak ada file kriptografi, autentikasi, RBAC, atau konfigurasi `next.config.ts` yang diubah.

---

## 6. Hasil Pengujian Sebelum dan Sesudah

| Pengujian | Sebelum Perbaikan | Sesudah Perbaikan | Keterangan |
|---|---|---|---|
| `npm run build` | **FAIL (exit code 1)** | **PASS (exit code 0)** | 13/13 rute berhasil di-generate; `/history` kini `◐ (Partial Prerender)` |
| `npm test` | PASS (95/95) | **PASS (95/95)** | 9 test file, 0 gagal |
| `npx tsc --noEmit` | PASS | **PASS** | Exit code 0 |
| `npx eslint app/history/page.tsx` | — | **PASS** | 0 error, 0 warning |

Catatan: Pada lingkungan lokal tanpa `BETTER_AUTH_SECRET` dan `BETTER_AUTH_URL`, Better Auth tetap menampilkan pesan peringatan selama build; pengguna tetap wajib menyetel `BETTER_AUTH_SECRET` yang kuat pada environment runtime/produksi.

---

## 7. Dampak terhadap Keamanan

- Tidak ada middleware atau pemeriksaan sesi (`wajibSesiAction()`) yang dihapus atau dilemahkan.
- Pembatasan kepemilikan data (`filterKepemilikanAssessment(pengguna)`) dan dekripsi AES-256-GCM tetap berjalan identik.
- Implementasi Ed25519 Digital Signature, Key Management, Key Rotation, dan tag `kripto-v0.3` tidak tersentuh.

---

## 8. Kesimpulan

Perbaikan minimal `<Suspense>` pada `app/history/page.tsx` berhasil menyelesaikan kegagalan production build (`npm run build` exit code 0) tanpa mengubah perilaku keamanan maupun merusak hasil Tugas 3 Kriptografi.
