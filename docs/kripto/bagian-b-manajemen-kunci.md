# Bagian B — Manajemen Kunci AES-256-GCM pada WiFi Check

Dokumentasi implementasi manajemen siklus hidup kunci enkripsi **AES-256-GCM** pada branch `feature/kripto-v0.3`.

---

## 1. Kondisi Sebelumnya & Kebutuhan

Pada `v0.2`/`v0.3`, WiFi Check telah mengenkripsi data sensitif menggunakan AES-256-GCM di `lib/crypto.ts`:
- **8 kolom `Assessment`**: `ssid_enc`, `securityProtocol_enc`, `passwordProtection_enc`, `wpsEnabled_enc`, `firmwareStatus_enc`, `notes_enc`, `summary_enc`, `recommendations_enc`.
- **2 kolom `Finding`**: `title_enc`, `description_enc`.
- Parameter kriptografi: kunci 32 byte (256 bit), nonce acak 12 byte, auth tag 16 byte, AAD wajib berbasis record.

Keterbatasan sebelumnya:
- Hanya mendukung satu kunci statis (`ENCRYPTION_KEY`).
- Payload belum menyertakan identitas versi kunci (`keyId`).
- Belum ada mekanisme status kunci (`active`, `decrypt_only`, `revoked`) maupun utilitas rotasi/re-enkripsi.

---

## 2. Pembangkitan Kunci AES-256

Modul `lib/key-manager.ts` (`import "server-only"`) menyediakan fungsi `generateEncryptionKey(keyId, status)` yang membangkitkan kunci 32 byte (256 bit) acak menggunakan CSPRNG bawaan Node.js (`randomBytes(32)`) dan mengembalikannya dalam format hex 64 karakter.

---

## 3. Penyimpanan & Konfigurasi Keyring

Kunci asli **tidak pernah** disimpan di database atau repository Git. Konfigurasi dibaca dari environment variable server:

| Variabel | Fungsi |
|---|---|
| `ENCRYPTION_KEYS` | Objek JSON keyring: `{ "<keyId>": { "key": "<64-hex>", "status": "active\|decrypt_only\|revoked" } }` |
| `ENCRYPTION_ACTIVE_KEY_ID` | Identitas versi kunci aktif yang digunakan untuk enkripsi baru (wajib berstatus `"active"`) |
| `ENCRYPTION_KEY` | Kunci format lama (64 hex). Tetap didukung untuk kompatibilitas mundur dan otomatis didaftarkan sebagai `"legacy-v1"` |

Aturan validasi pada `loadKeyring()`:
- Setiap `keyId` harus sesuai pola `[a-zA-Z0-9._-]+` maksimal 64 karakter.
- Setiap kunci harus tepat 64 karakter hex (32 byte).
- Hanya boleh ada **satu** kunci berstatus `active`.
- Pesan error dan `listRegisteredKeys()` tidak pernah menampilkan nilai kunci asli (`keyHex`).

---

## 4. Status Siklus Hidup Kunci

| Status | Enkripsi Baru (`encryptData`) | Dekripsi (`decryptData`) | Kegunaan |
|---|---|---|---|
| `active` | Diizinkan (hanya 1 kunci) | Diizinkan | Kunci utama untuk seluruh enkripsi baru |
| `decrypt_only` | **Ditolak** | Diizinkan | Kunci lama selama masa transisi rotasi |
| `revoked` | **Ditolak** | **Ditolak** | Kunci yang sudah dicabut/tidak dipercaya |

---

## 5. Key Versioning & Kompatibilitas Data Lama

Format `EncryptedPayload` di `lib/crypto.ts`:

```ts
export interface EncryptedPayload {
  ciphertext: string;
  nonce: string;      // 12 byte hex
  authTag: string;    // 16 byte hex
  version: number;    // 1
  keyId?: string;     // opsional untuk kompatibilitas payload lama
}
```

- Tidak diperlukan migrasi schema database baru karena kolom `*_enc` sudah bertipe `Json?`.
- `encryptData()` selalu menggunakan kunci aktif dari `getActiveEncryptionKey()` dan menyertakan `keyId`.
- `decryptData()` memilih kunci menggunakan `getDecryptionKey(encryptedPayload.keyId)`.
- Jika payload lama tidak memiliki `keyId`, sistem menggunakan `legacy-v1` (dari `ENCRYPTION_KEY`) yang didaftarkan sebagai `decrypt_only` ketika `ENCRYPTION_KEYS` juga aktif.
- Kebijakan *fail-closed* tetap dipertahankan: jika autentikasi AES-GCM gagal atau kunci ditolak, error dilempar tanpa fallback ke plaintext.

---

## 6. Alur Enkripsi, Dekripsi, dan Rotasi Kunci

```mermaid
flowchart TD
    A["encryptData(plaintext, aad)"] --> B["getActiveEncryptionKey()"]
    B --> C["Cek status == 'active'"]
    C --> D["AES-256-GCM + Nonce 12B + AAD"]
    D --> E["Output: ciphertext, nonce, authTag, version: 1, keyId"]

    F["decryptData(payload, aad)"] --> G{"payload.keyId ada?"}
    G -- Ya --> H["Lookup keyId di keyring"]
    G -- Tidak --> I["Lookup 'legacy-v1' (ENCRYPTION_KEY)"]
    H --> J{"status == 'revoked'?"}
    I --> J
    J -- Ya --> K["Tolak dengan Error"]
    J -- Tidak --> L["Dekripsi & Verifikasi Auth Tag AES-GCM"]
```

### Utilitas Rotasi (`scripts/rotate-keys.ts`)

`runKeyRotation()` memproses:
- **Assessment (8 kolom)**: `ssid_enc`, `securityProtocol_enc`, `passwordProtection_enc`, `wpsEnabled_enc`, `firmwareStatus_enc`, `notes_enc`, `summary_enc`, `recommendations_enc`.
- **Finding (2 kolom)**: `title_enc`, `description_enc`.

Langkah per kolom (`rotateEncryptedPayload()`):
1. Jika `payload.keyId === targetKeyId`, kolom dilewati (**idempoten**).
2. Dekripsi menggunakan `keyId` asal (atau `legacy-v1` bila belum memiliki `keyId`).
3. Enkripsi ulang menggunakan kunci aktif terbaru (`targetKeyId`).
4. Verifikasi ulang dekripsi hasil rotasi harus identik dengan plaintext asli sebelum menulis ke database.
5. Logging hanya mencetak ID record, jumlah statistik, dan pesan error umum (tanpa plaintext, ciphertext, atau material kunci).

> [!CAUTION]
> **Peringatan Produksi**: Jangan menjalankan `scripts/rotate-keys.ts` pada database produksi sebelum membuat backup database yang terverifikasi dan menguji proses pemulihan. Jangan mengubah status kunci lama menjadi `revoked` atau menghapusnya sebelum seluruh record yang bergantung padanya selesai dimigrasikan dan diverifikasi.

---

## 7. Skenario & Hasil Pengujian Aktual

Pengujian berada di `tests/key-manager.test.ts` menggunakan kunci sintetis (`npm test` / `vitest run`):

| No | Skenario | Hasil |
|---|---|---|
| 1 | `generateEncryptionKey()` membangkitkan kunci AES-256 acak 64 hex unik | **PASS** |
| 2 | Enkripsi dan dekripsi menggunakan kunci `active` berhasil dan menyertakan `keyId` | **PASS** |
| 3 | Payload lama tanpa `keyId` tetap dapat didekripsi menggunakan `ENCRYPTION_KEY` legacy saat keyring baru aktif | **PASS** |
| 4 & 5 | Rotasi kunci (`k-v1` → `k-v2`) berhasil, data lama tetap terbaca, idempoten, dan `runKeyRotation()` pada mock DB berhasil | **PASS** |
| 6 | Dekripsi dengan `keyId` tidak dikenal ditolak | **PASS** |
| 7 | Kunci berstatus `revoked` ditolak untuk enkripsi maupun dekripsi | **PASS** |
| 8 | Kunci berstatus `decrypt_only` ditolak sebagai kunci aktif untuk enkripsi baru | **PASS** |
| 9 | Konfigurasi lebih dari satu kunci `active` ditolak dan `listRegisteredKeys()` tidak mengekspos `keyHex` | **PASS** |

Total pengujian terkait enkripsi & manajemen kunci:
- `tests/key-manager.test.ts`: **8/8 lulus**
- `tests/crypto.test.ts`: **19/19 lulus**
- `tests/assessment-crypto.test.ts`: **16/16 lulus**
- Seluruh suite (`npm test`): **9 file, 95/95 lulus**

---

## 8. Kesimpulan

Sistem manajemen kunci AES-256-GCM pada WiFi Check telah mendukung pembangkitan kunci, identifikasi versi (`keyId`), pembatasan status siklus hidup (`active`, `decrypt_only`, `revoked`), rotasi kunci idempoten, dan kompatibilitas penuh dengan payload lama tanpa merusak data atau implementasi sebelumnya.
