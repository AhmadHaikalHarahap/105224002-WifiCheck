# Keputusan Arsitektur Kriptografi — WiFi Check (`kripto-v0.3`)

Dokumen ini menjelaskan latar belakang, perbandingan alternatif, dan alasan pemilihan mekanisme kriptografi pada Tugas 3 mata kuliah Kriptografi untuk aplikasi **WiFi Check — Understand Your Wi-Fi Security**.

---

## 1. Latar Belakang & Masalah Keamanan

Pada rilis `v0.3`, WiFi Check telah melindungi kerahasiaan data sensitif di database menggunakan enkripsi **AES-256-GCM** (8 kolom `*_enc` pada `Assessment` dan 2 kolom `*_enc` pada `Finding`) serta autentikasi berbasis **Better Auth** dan **RBAC** (`USER`, `ADMIN`, `AUDITOR`).

Namun masih terdapat dua kebutuhan keamanan utama:

1. **Integritas dan keaslian laporan**: Hasil pemeriksaan keamanan WiFi perlu dapat dibuktikan berasal dari sistem server WiFi Check yang sah dan tidak mengalami modifikasi diam-diam setelah diterbitkan.
2. **Siklus hidup kunci enkripsi (Key Management)**: Implementasi AES-256-GCM sebelumnya hanya membaca satu kunci statis dari `ENCRYPTION_KEY`, tanpa `keyId`, tanpa dukungan rotasi kunci tanpa kehilangan data lama, dan tanpa status pencabutan kunci (`revoked`).

---

## 2. Pemilihan Mekanisme Tanda Tangan Digital (Bagian A)

### Perbandingan Alternatif

| Kriteria | Ed25519 | RSA-PSS (2048/3072-bit) | ECDSA (P-256) |
|---|---|---|---|
| Dukungan bawaan `node:crypto` | Ya | Ya | Ya |
| Ukuran tanda tangan | 64 byte (ringkas) | 256–384 byte | ~64–72 byte |
| Kecepatan signing & verification | Sangat cepat | Relatif lambat (terutama signing) | Cepat |
| Risiko salah konfigurasi nonce/padding | Rendah (deterministik) | Sedang (parameter padding/salt) | Sedang–tinggi (nonce acak sensitif) |
| Kemudahan integrasi metadata DB | Sangat baik | Membutuhkan ruang lebih besar | Baik |

### Alasan Memilih Ed25519

1. **Deterministik dan tahan kesalahan nonce**: Berbeda dengan ECDSA yang rentan apabila RNG nonce bermasalah, Ed25519 bersifat deterministik.
2. **Ukuran tanda tangan ringkas (64 byte)**: Efisien untuk disimpan pada kolom `signature` bertipe `TEXT` dalam format Base64 bersama metadata `signatureAlgorithm`, `signatureKeyId`, dan `signedAt`.
3. **Standar industri dan didukung native oleh `node:crypto`**: Tidak memerlukan library pihak ketiga tambahan dan tidak membuat algoritma kriptografi sendiri.
4. **Kinerja tinggi**: Cocok untuk penandatanganan otomatis saat pembuatan laporan dan verifikasi ulang setiap kali halaman `/reports/[id]` dibuka.

---

## 3. Pendekatan Manajemen Kunci AES-256-GCM (Bagian B)

### Perbandingan Alternatif

| Pendekatan | Kelebihan | Kekurangan |
|---|---|---|
| **Single Static Key (`ENCRYPTION_KEY` saja)** | Konfigurasi sangat sederhana | Tidak mendukung rotasi mulus, tidak bisa mengidentifikasi versi kunci per data, sulit mencabut kunci bocor tanpa downtime |
| **Multi-Key Registry dengan `keyId` & Status (`active`, `decrypt_only`, `revoked`)** | Mendukung rotasi bertahap, kompatibel mundur dengan data lama, mencegah enkripsi baru dengan kunci lama/dicabut, tanpa perubahan schema DB | Konfigurasi JSON environment perlu validasi ketat agar tidak salah format |
| **External KMS / HSM Penuh** | Isolasi hardware sangat kuat, audit terpusat | Kompleksitas infrastruktur & biaya tinggi untuk skala aplikasi akademik |

### Alasan Memilih Multi-Key Registry Berbasis `keyId` & Status

1. **Tetap mempertahankan AES-256-GCM yang sudah teruji** (`nonce` 12 byte, `authTag` 16 byte, AAD berbasis record, dan kebijakan *fail-closed*).
2. **Pemisahan peran siklus hidup kunci**:
   - `active`: Hanya boleh ada **satu** kunci aktif untuk enkripsi baru (`encryptData()`).
   - `decrypt_only`: Diizinkan hanya untuk mendekripsi data lama selama masa transisi rotasi.
   - `revoked`: Ditolak untuk enkripsi maupun dekripsi sesuai kebijakan keamanan.
3. **Identifikasi versi per payload**: `EncryptedPayload` menambahkan field opsional `keyId?: string` sehingga setiap data terenkripsi menyimpan identitas kunci pembuatnya di kolom JSON yang sudah ada.
4. **Kompatibilitas penuh tanpa migrasi destruktif**: Payload lama tanpa `keyId` tetap didekripsi menggunakan `ENCRYPTION_KEY` yang otomatis didaftarkan sebagai `legacy-v1` dengan status `decrypt_only` saat `ENCRYPTION_KEYS` diaktifkan.

---

## 4. Strategi Rotasi Kunci

- Enkripsi baru langsung diarahkan ke kunci `active` terbaru (`ENCRYPTION_ACTIVE_KEY_ID`).
- Kunci lama diubah statusnya menjadi `decrypt_only` selama masih ada record yang bergantung padanya.
- Script `scripts/rotate-keys.ts` membaca record lama, mendekripsi menggunakan `keyId` asal, mengenkripsi ulang dengan kunci `active`, dan **memverifikasi kecocokan plaintext sebelum menyimpan**.
- Script bersifat idempoten: record yang sudah menggunakan `targetKeyId` dilewati.
- Kunci lama hanya boleh dicabut (`revoked`) atau dihapus setelah seluruh data terverifikasi berhasil dimigrasikan dan backup database tersedia.

---

## 5. Pertimbangan Keamanan, Risiko, dan Batasan

- **Kerahasiaan key material**: Baik `SIGNING_PRIVATE_KEY` maupun `ENCRYPTION_KEYS` hanya dimuat di sisi server (`import "server-only"`) melalui environment variable, tidak disimpan di database atau repository.
- **Race condition pada signing**: `signReportAction` menggunakan transaksi PostgreSQL dengan `SELECT ... FOR UPDATE` dan pengecekan ulang digest kanonis sebelum menulis tanda tangan.
- **Invalidasi tanda tangan**: Setiap perubahan `Assessment` atau `Finding` mengosongkan metadata tanda tangan (`null`) secara atomik agar laporan yang telah diubah tidak pernah tampil valid.
- **Batasan solusi saat ini**:
  - Kunci masih dikelola lewat environment variable (bukan external KMS/HSM).
  - Status `revoked` pada `key-manager.ts` memblokir dekripsi secara langsung, sehingga operator wajib memastikan seluruh data terkait telah dirotasi sebelum mengubah status kunci ke `revoked`.
  - Rotasi database produksi wajib didahului backup dan verifikasi manual.

---

## 6. Kesimpulan

Kombinasi **Ed25519** untuk digital signature laporan dan **multi-key registry berbasis `keyId` + status siklus hidup** untuk **AES-256-GCM** memenuhi tujuan integritas, keaslian, kerahasiaan, dan rotasi kunci secara aman dengan tetap mempertahankan kompatibilitas penuh terhadap fitur WiFi Check `v0.3`.
