# Dokumen Teknis Modul 8 — RESTful API dengan Route Handlers

Nama/NIM   : Ahmad Haikal Harahap / 105224002
Repositori : https://github.com/AhmadHaikalHarahap/105224002-WifiCheck

---

## 1. Daftar Endpoint

Aplikasi **WiFi Check** menyediakan RESTful API berversi kontrak `/api/v1` untuk mengelola entitas utama **Assessment** (evaluasi konfigurasi keamanan jaringan Wi-Fi) dan entitas berelasi **Finding** (daftar temuan keamanan otomatis maupun manual dari Modul 6). Seluruh ID kebutuhan mengacu pada berkas [`docs/kebutuhan.md`](../kebutuhan.md).

| No | Metode | Path | Operasi (`operationId`) | Kebutuhan (`docs/kebutuhan.md`) | Sifat HTTP (RFC 9110) | Kode Status yang Mungkin |
|---:|---|---|---|---|---|---|
| 1 | `GET` | `/api/v1/assessments` | `listAssessments` | `FR-02`, `NFR-01`, `NFR-02` | Aman (*safe*) & Idempoten | `200`, `400`, `405` |
| 2 | `POST` | `/api/v1/assessments` | `createAssessment` | `FR-01`, `NFR-01`, `NFR-02` | Tidak aman & Tidak idempoten | `201`, `400`, `405`, `422` |
| 3 | `GET` | `/api/v1/assessments/{id}` | `getAssessment` | `FR-03`, `NFR-01`, `NFR-02` | Aman (*safe*) & Idempoten | `200`, `400`, `404`, `405` |
| 4 | `PATCH` | `/api/v1/assessments/{id}` | `updateAssessment` | `FR-04`, `NFR-01`, `NFR-02` | Tidak aman & Tidak dijamin idempoten | `200`, `400`, `404`, `405`, `422` |
| 5 | `DELETE` | `/api/v1/assessments/{id}` | `deleteAssessment` | `FR-05`, `NFR-01`, `NFR-02` | Tidak aman & Idempoten | `204`, `400`, `404`, `405`, `409` |
| 6 | `GET` | `/api/v1/assessments/{id}/findings` | `listAssessmentFindings` | `FR-06`, `NFR-01`, `NFR-02` | Aman (*safe*) & Idempoten | `200`, `400`, `404`, `405` |

> **Catatan perilaku bawaan Next.js 16:** Metode HTTP yang tidak diekspor pada suatu `route.ts` (misalnya `PUT /api/v1/assessments/{id}`) secara otomatis dijawab `405 Method Not Allowed`, sedangkan permintaan `OPTIONS` secara otomatis dijawab `204 No Content` lengkap dengan header `Allow` berisi daftar metode yang didukung.

---

## 2. Implementasi Route Handler dan Validasi

### 2.1 Struktur Folder `app/api/v1` dan Helper `lib/api/problem.ts`

Seluruh Route Handler ditempatkan di bawah ruang nama `/api/v1` agar terpisah dari rute antarmuka halaman (`page.tsx`) sekaligus mengunci versi kontrak v1:

```text
app/api/v1/
└── assessments/
    ├── route.ts                 # GET (daftar + paginasi + filter), POST (buat assessment)
    └── [id]/
        ├── route.ts             # GET (detail), PATCH (ubah sebagian), DELETE (hapus)
        └── findings/
            └── route.ts         # GET (daftar finding berelasi milik satu assessment)

lib/
├── skema.ts                     # Skema Zod 4 bersama (Server Actions & Route Handlers)
└── api/
    └── problem.ts               # Helper RFC 9457 Problem Details, JSON parser, & validator UUID
```

Berkas [`lib/api/problem.ts`](../../lib/api/problem.ts) menyediakan empat helper utama ditambah proyeksi kolom standar `assessmentSelect`:

```ts
import { z } from 'zod';
import type { Prisma } from '@/lib/generated/prisma/client';
import { skemaIdAssessment } from '@/lib/skema';

export const assessmentSelect = {
  id: true,
  ssid: true,
  securityProtocol: true,
  passwordProtection: true,
  wpsEnabled: true,
  firmwareStatus: true,
  notes: true,
  riskLevel: true,
  summary: true,
  recommendations: true,
  createdAt: true,
} satisfies Prisma.AssessmentSelect;

export function problem(
  status: number,
  title: string,
  extra: Record<string, unknown> = {},
) {
  return Response.json(
    { type: 'about:blank', title, status, ...extra },
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );
}

export function galatValidasi(error: z.ZodError) {
  const { formErrors, fieldErrors } = z.flattenError(error);
  return problem(422, 'Unprocessable Content', {
    detail: formErrors[0] ?? 'Data tidak lolos validasi.',
    errors: fieldErrors,
  });
}

export async function bacaJson(request: Request) {
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      const res = problem(400, 'Bad Request', {
        detail: 'Body permintaan harus berupa objek JSON yang valid.',
      });
      return { ok: false as const, res };
    }
    return { ok: true as const, data: parsed };
  } catch {
    const res = problem(400, 'Bad Request', {
      detail: 'Body harus JSON yang valid.',
    });
    return { ok: false as const, res };
  }
}

export async function bacaId(params: Promise<{ id: string }>) {
  const { id } = await params;
  const hasil = skemaIdAssessment.safeParse(id);
  return hasil.success ? hasil.data : null;
}
```

Pada Next.js 16, argumen kedua Route Handler menerima `{ params }` bertipe `Promise<{ id: string }>`, sehingga fungsi `bacaId()` selalu melakukan `await params` terlebih dahulu sebelum memvalidasi format UUID.

### 2.2 Skema Zod yang Dipakai (`lib/skema.ts`)

Aturan validasi domain didefinisikan satu kali di [`lib/skema.ts`](../../lib/skema.ts) menggunakan **Zod 4** agar konsisten antara Server Actions (Modul 5 & 6) dan Route Handlers (Modul 8):

1. **Validasi Body `POST` (`skemaAssessmentBaru` / `assessmentSchema`)**
   - `ssid`: string di-*trim*, minimal 1 karakter, maksimal 32 karakter serta maksimal **32 byte UTF-8** (sesuai batas standar IEEE 802.11 SSID).
   - `securityProtocol`: enum `['open', 'wep', 'wpa2', 'wpa3', 'unknown']`.
   - `passwordProtection`: enum `['enabled', 'disabled', 'unknown']`.
   - `wpsEnabled`: enum `['enabled', 'disabled', 'unknown']`.
   - `firmwareStatus`: enum `['up-to-date', 'outdated', 'unknown']`.
   - `notes`: string opsional di-*trim*, maksimal 250 karakter, nilai bawaan `""`.
2. **Validasi Body `PATCH` (`skemaAssessmentUbah`)**
   - Dibentuk dari `skemaAssessmentDasar.partial().refine((obj) => Object.keys(obj).length > 0, { error: 'Kirim minimal satu field yang diubah.' })`.
   - Menolak payload objek kosong `{}` dengan `422 Unprocessable Content`. Saat valid, handler menggabungkan perubahan dengan rekaman eksisting lalu menjalankan ulang `performAssessment()` agar `riskLevel`, `summary`, `recommendations`, dan temuan otomatis (`isManual: false`) diperbarui secara konsisten tanpa menghapus temuan manual (`isManual: true`).
3. **Validasi Parameter Path (`skemaIdAssessment`)**
   - `z.uuid({ error: 'Parameter id harus berupa UUID yang valid.' })` memastikan basis data PostgreSQL (kolom `@db.Uuid`) tidak pernah menerima string sembarang seperti `bukan-uuid` atau angka mentah yang dapat memicu galat *invalid input syntax for type uuid*.
4. **Validasi Parameter Kueri (`skemaKueriAssessment`)**
   - `page`: `z.coerce.number().int().min(1).default(1)`
   - `limit`: `z.coerce.number().int().min(1).max(50).default(10)`
   - `riskLevel`: `z.enum(['low', 'medium', 'high']).optional()`
   - `securityProtocol`: `z.enum(['open', 'wep', 'wpa2', 'wpa3', 'unknown']).optional()`

### 2.3 Aturan Pemetaan Hasil ke Kode Status HTTP

| Kode Status | Kondisi Pemicu pada Handler | Contoh Kasus pada WiFi Check |
|---|---|---|
| `200 OK` | Permintaan `GET` atau `PATCH` berhasil dan mengembalikan representasi JSON di body. | `GET /api/v1/assessments?page=1&limit=2`, `PATCH /api/v1/assessments/{id}` |
| `201 Created` | Permintaan `POST` berhasil membuat resource baru; menyertakan header `Location: /api/v1/assessments/{id}`. | `POST /api/v1/assessments` dengan konfigurasi Wi-Fi valid |
| `204 No Content` | Permintaan `DELETE` (atau `OPTIONS`) berhasil tanpa konten body. | `DELETE /api/v1/assessments/{id}` pada assessment tanpa temuan manual |
| `400 Bad Request` | Sintaks atau bentuk permintaan rusak di tingkat protokol/transport parameter: body bukan JSON valid, parameter path `{id}` bukan UUID, atau parameter kueri di luar batas sintaks/rentang (`limit=500`, `riskLevel=critical`). | `POST` dengan `{"ssid":`, `GET /assessments/bukan-uuid`, `GET /assessments?limit=500` |
| `404 Not Found` | Parameter `{id}` berformat UUID sah, tetapi rekaman `Assessment` tidak ditemukan di basis data (baik saat kueri awal maupun saat Prisma melempar `P2025`). | `GET /api/v1/assessments/99999999-9999-4999-8999-999999999999` |
| `405 Method Not Allowed` | Metode HTTP tidak didukung oleh segmen rute yang dituju (ditangani otomatis oleh Next.js Route Handler). | `PUT /api/v1/assessments/{id}` |
| `409 Conflict` | Operasi bertentangan dengan keadaan data berelasi saat ini di server. | `DELETE /api/v1/assessments/{id}` pada assessment yang masih memiliki temuan manual (`isManual = true`) |
| `422 Unprocessable Content` | Sintaks body merupakan objek JSON yang valid dan dapat di-*parse*, tetapi isinya melanggar aturan bisnis/semantik domain pada skema Zod. | `POST` dengan `ssid: ""` dan `securityProtocol: "wpa99"`, atau `PATCH` dengan body kosong `{}` |

---

## 3. Format Galat Problem Details

Seluruh respons galat mengikuti standar **RFC 9457 (*Problem Details for HTTP APIs*)** dengan header `Content-Type: application/problem+json` dan tanpa membocorkan *stack trace*, kueri SQL, maupun detail internal Prisma. Berikut empat contoh respons aktual dari server lokal:

### 3.1 Contoh Respons `400 Bad Request` (Parameter Kueri / Body / Path Rusak)

```http
HTTP/1.1 400 Bad Request
content-type: application/problem+json
date: Thu, 03 Dec 2026 13:45:25 GMT

{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "Parameter kueri tidak valid.",
  "errors": {
    "limit": [
      "Parameter limit maksimal 50."
    ]
  }
}
```

### 3.2 Contoh Respons `404 Not Found` (Resource Tidak Ditemukan)

```http
HTTP/1.1 404 Not Found
content-type: application/problem+json
date: Thu, 03 Dec 2026 13:45:27 GMT

{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Assessment 99999999-9999-4999-8999-999999999999 tidak ditemukan."
}
```

### 3.3 Contoh Respons `409 Conflict` (Masih Memiliki Data Relasi Manual)

```http
HTTP/1.1 409 Conflict
content-type: application/problem+json
date: Thu, 03 Dec 2026 13:45:27 GMT

{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Assessment 11111111-1111-4111-8111-111111111111 masih memiliki 1 temuan manual. Hapus temuan manual terlebih dahulu agar data audit tidak hilang."
}
```

### 3.4 Contoh Respons `422 Unprocessable Content` (Gagal Validasi Semantik Zod)

```http
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json
date: Thu, 03 Dec 2026 13:45:25 GMT

{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Data tidak lolos validasi.",
  "errors": {
    "ssid": [
      "Nama jaringan (SSID) wajib diisi."
    ],
    "securityProtocol": [
      "Protokol keamanan yang dipilih tidak valid."
    ]
  }
}
```

---

## 4. Spesifikasi OpenAPI

### 4.1 Tautan Berkas Spesifikasi

- Tautan relatif repositori: [`docs/api/openapi.yaml`](../api/openapi.yaml)
- Tautan GitHub (`main`): https://github.com/AhmadHaikalHarahap/105224002-WifiCheck/blob/main/docs/api/openapi.yaml
- Dokumentasi HTML statis (Redoc): [`docs/api/index.html`](../api/index.html)
- Konfigurasi linter Redocly: [`redocly.yaml`](../../redocly.yaml)

### 4.2 Keluaran `npx @redocly/cli lint`

Pemeriksaan dijalankan menggunakan `@redocly/cli` v2.87.0 dengan konfigurasi `extends: [recommended]` pada `redocly.yaml` (hanya menonaktifkan `no-server-example.com` karena server praktikum berjalan di `http://localhost:3000/api/v1`):

```text
$ npx @redocly/cli lint docs/api/openapi.yaml
validating docs\api\openapi.yaml...
docs\api\openapi.yaml: validated in 29ms

Woohoo! Your API description is valid. 🎉
```

Spesifikasi lolos penuh **tanpa galat (0 errors) dan tanpa peringatan (0 warnings)**, serta berhasil dibundel menjadi dokumentasi HTML (`docs/api/index.html`, 300 KiB) melalui `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`.

### 4.3 Selisih yang Ditemukan Antara Spesifikasi dan Kode Beserta Perbaikannya

Selama penyelarasan kontrak OpenAPI 3.1 dengan implementasi Route Handler dan skema Zod, ditemukan dan diperbaiki tiga selisih berikut:

1. **Batas `maxLength` pada `ssid` di Zod vs OpenAPI:** Pada kode awal Modul 5 (`lib/skema.ts`), `ssid` hanya memeriksa panjang byte UTF-8 melalui `.refine((val) => utf8ByteLength(val) <= 32)` tanpa `.max(32)`, sedangkan skema OpenAPI `AssessmentCreate.properties.ssid` menetapkan `minLength: 1` dan `maxLength: 32`. **Perbaikan:** Menambahkan `.max(32, 'Nama jaringan maksimal 32 karakter.')` berdampingan dengan pemeriksaan 32 byte UTF-8 di `lib/skema.ts` agar aturan panjang karakter dan byte selaras.
2. **Penanganan non-objek JSON pada `bacaJson()`:** `request.json()` di JavaScript menerima primitif JSON seperti `"teks"`, `123`, atau array `[]` sebagai JSON sah, sedangkan kontrak OpenAPI `requestBody` menetapkan `type: object`. Jika array `[]` diteruskan ke Zod `z.object()`, respons berubah menjadi `422` alih-alih `400`. **Perbaikan:** Memperketat `bacaJson()` di `lib/api/problem.ts` untuk menolak nilai `null`, primitif, dan `Array.isArray(parsed)` dengan `400 Bad Request` (`"Body permintaan harus berupa objek JSON yang valid."`).
3. **Kelengkapan field `required` pada skema respons `Assessment`:** Di basis data Prisma, kolom `notes` memiliki `@default("")` sehingga selalu dikembalikan sebagai `string` (tidak pernah `undefined`) pada respons `200`/`201`, sementara pada `AssessmentCreate` properti `notes` bersifat opsional. **Perbaikan:** Menambahkan `notes` ke daftar `required` pada komposisi `allOf` skema `Assessment` di `docs/api/openapi.yaml` agar skema respons mencerminkan struktur JSON aktual dari `assessmentSelect`.

---

## 5. Hasil Pengujian Manual

### 5.1 Tabel Kasus Uji Manual (18 Kasus Uji)

Pengujian dijalankan terhadap server lokal `http://localhost:3000/api/v1` dengan basis data PostgreSQL 18 yang telah diisi data contoh melalui `npx tsx prisma/seed.ts` (5 rekaman `Assessment` contoh, termasuk `11111111-1111-4111-8111-111111111111` yang memiliki temuan audit manual `isManual = true`). Koleksi pengujian terstruktur untuk klien grafis **Bruno** beserta asersi otomatis juga disimpan di [`docs/api/bruno/`](../api/bruno/).

| No | Permintaan | Skenario Uji | Status Harapan | Status Aktual | Hasil |
|---:|---|---|---:|---:|---|
| 1 | `GET /api/v1/assessments?page=1&limit=2` | Mengambil halaman 1 daftar assessment dengan batas 2 item | `200` | `200` | Lulus |
| 2 | `GET /api/v1/assessments?riskLevel=high&securityProtocol=wep` | Menyaring daftar assessment berdasarkan `riskLevel` dan `securityProtocol` | `200` | `200` | Lulus |
| 3 | `GET /api/v1/assessments?limit=500` | Menolak parameter `limit` yang melebihi batas maksimum server (50) | `400` | `400` | Lulus |
| 4 | `GET /api/v1/assessments?riskLevel=critical` | Menolak parameter filter kueri di luar enum `low \| medium \| high` | `400` | `400` | Lulus |
| 5 | `POST /api/v1/assessments` (body JSON valid) | Membuat assessment baru, menghitung risiko otomatis, dan mengembalikan header `Location` | `201` | `201` | Lulus |
| 6 | `POST /api/v1/assessments` (`{"ssid":`) | Menolak body dengan sintaks JSON terpotong/rusak | `400` | `400` | Lulus |
| 7 | `POST /api/v1/assessments` (`ssid: ""`, `securityProtocol: "wpa99"`) | Menolak JSON valid yang melanggar aturan domain Zod | `422` | `422` | Lulus |
| 8 | `GET /api/v1/assessments/11111111-1111-4111-8111-111111111111` | Mengambil detail satu assessment berdasarkan UUID valid | `200` | `200` | Lulus |
| 9 | `GET /api/v1/assessments/bukan-uuid` | Menolak parameter path `{id}` yang bukan UUID sebelum menyentuh Prisma | `400` | `400` | Lulus |
| 10 | `GET /api/v1/assessments/99999999-9999-4999-8999-999999999999` | Mengembalikan Problem Details saat UUID tidak ditemukan di basis data | `404` | `404` | Lulus |
| 11 | `PATCH /api/v1/assessments/{createdId}` (`{"wpsEnabled":"enabled",...}`) | Mengubah sebagian field dan menaikkan `riskLevel` otomatis (`low` -> `medium`) | `200` | `200` | Lulus |
| 12 | `PATCH /api/v1/assessments/{createdId}` (`{}`) | Menolak pembaruan parsial dengan objek JSON kosong tanpa satu pun field | `422` | `422` | Lulus |
| 13 | `DELETE /api/v1/assessments/11111111-1111-4111-8111-111111111111` | Menolak penghapusan assessment yang masih memiliki temuan manual (`isManual = true`) | `409` | `409` | Lulus |
| 14 | `DELETE /api/v1/assessments/{createdId}` | Menghapus assessment baru yang tidak memiliki temuan manual | `204` | `204` | Lulus |
| 15 | `DELETE /api/v1/assessments/{createdId}` (diulang kedua kali) | Membuktikan sifat idempoten `DELETE`: pengulangan menjawab `404`, state server tetap terhapus | `404` | `404` | Lulus |
| 16 | `GET /api/v1/assessments/11111111-1111-4111-8111-111111111111/findings` | Mengambil daftar resource bersarang `Finding` milik satu assessment | `200` | `200` | Lulus |
| 17 | `PUT /api/v1/assessments/11111111-1111-4111-8111-111111111111` | Menolak metode HTTP `PUT` yang tidak diekspor pada `route.ts` | `405` | `405` | Lulus |
| 18 | `OPTIONS /api/v1/assessments/11111111-1111-4111-8111-111111111111` | Memeriksa pembuatan otomatis header `Allow: DELETE, GET, HEAD, OPTIONS, PATCH` | `204` | `204` | Lulus |

### 5.2 Persentase Kasus Lulus

$$\text{Persentase Keberhasilan} = \frac{18}{18} \times 100\% = 100\% \quad (\text{Target minimal } \ge 90\% \text{ tercapai})$$

### 5.3 Bukti Keluaran `curl -i` dan Koleksi Bruno

Selain berkas koleksi Bruno dengan blok `assert` kode status di [`docs/api/bruno/`](../api/bruno/) (`01-list-assessments-200.bru` s.d. `09-list-findings-200.bru`), berikut cuplikan keluaran aktual `curl -i` dari sesi pengujian terminal:

```http
=== TC-01: GET /assessments?page=1&limit=2 (200) ===
HTTP/1.1 200 OK
content-type: application/json
Date: Thu, 03 Dec 2026 13:45:25 GMT

{"data":[{"id":"55555555-5555-4555-8555-555555555555","ssid":"Gudang Lama WEP","securityProtocol":"wep","passwordProtection":"enabled","wpsEnabled":"unknown","firmwareStatus":"outdated","notes":"Perangkat access point lawas di ruang arsip.","riskLevel":"high","summary":"This network configuration has significant security weaknesses that should be addressed immediately. The current settings leave the network vulnerable to common attacks.","recommendations":["Upgrade from WEP to WPA3 or WPA2 encryption.","Update your router firmware to the latest version available from the manufacturer."],"createdAt":"2026-12-03T13:38:45.467Z"},{"id":"44444444-4444-4444-8444-444444444444","ssid":"Cafe Publik Gratis","securityProtocol":"open","passwordProtection":"disabled","wpsEnabled":"disabled","firmwareStatus":"unknown","notes":"Hotspot publik kafe tanpa enkripsi.","riskLevel":"high","summary":"This network configuration has significant security weaknesses that should be addressed immediately. The current settings leave the network vulnerable to common attacks.","recommendations":["Enable WPA3 or WPA2 encryption on your router immediately.","Enable password protection with a strong, unique password."],"createdAt":"2026-12-03T13:38:45.464Z"}],"meta":{"page":1,"limit":2,"total":7,"totalPages":4}}

=== TC-03: GET /assessments?limit=500 (400) ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:25 GMT

{"type":"about:blank","title":"Bad Request","status":400,"detail":"Parameter kueri tidak valid.","errors":{"limit":["Parameter limit maksimal 50."]}}

=== TC-05: POST /assessments valid (201) ===
HTTP/1.1 201 Created
content-type: application/json
location: /api/v1/assessments/4b3ec35f-054f-4550-87e5-46a22f307c3c
Date: Thu, 03 Dec 2026 13:45:25 GMT

{"id":"4b3ec35f-054f-4550-87e5-46a22f307c3c","ssid":"Router-Gedung-Kuliah-Lt3","securityProtocol":"wpa2","passwordProtection":"enabled","wpsEnabled":"disabled","firmwareStatus":"up-to-date","notes":"Uji POST Modul 8","riskLevel":"low","summary":"This network configuration follows good security practices. The current settings provide a reasonable level of protection against common threats.","recommendations":["Consider upgrading to WPA3 if your router and devices support it."],"createdAt":"2026-12-03T13:45:25.754Z"}

=== TC-06: POST /assessments malformed JSON (400) ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:25 GMT

{"type":"about:blank","title":"Bad Request","status":400,"detail":"Body harus JSON yang valid."}

=== TC-07: POST /assessments invalid domain values (422) ===
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:25 GMT

{"type":"about:blank","title":"Unprocessable Content","status":422,"detail":"Data tidak lolos validasi.","errors":{"ssid":["Nama jaringan (SSID) wajib diisi."],"securityProtocol":["Protokol keamanan yang dipilih tidak valid."]}}

=== TC-09: GET /assessments/bukan-uuid (400) ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:27 GMT

{"type":"about:blank","title":"Bad Request","status":400,"detail":"Parameter id harus berupa UUID yang valid."}

=== TC-10: GET /assessments/{notFoundId} (404) ===
HTTP/1.1 404 Not Found
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:27 GMT

{"type":"about:blank","title":"Not Found","status":404,"detail":"Assessment 99999999-9999-4999-8999-999999999999 tidak ditemukan."}

=== TC-11: PATCH /assessments/{createdId} valid (200) ===
HTTP/1.1 200 OK
content-type: application/json
Date: Thu, 03 Dec 2026 13:45:27 GMT

{"id":"4b3ec35f-054f-4550-87e5-46a22f307c3c","ssid":"Router-Gedung-Kuliah-Lt3","securityProtocol":"wpa2","passwordProtection":"enabled","wpsEnabled":"enabled","firmwareStatus":"up-to-date","notes":"WPS dinyalakan saat uji PATCH","riskLevel":"medium","summary":"This network configuration has some security concerns that should be reviewed. While basic protection is in place, improvements are recommended to strengthen security.","recommendations":["Consider upgrading to WPA3 if your router and devices support it.","Disable WPS on your router to reduce the attack surface."],"createdAt":"2026-12-03T13:45:25.754Z"}

=== TC-12: PATCH /assessments/{createdId} empty body {} (422) ===
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:27 GMT

{"type":"about:blank","title":"Unprocessable Content","status":422,"detail":"Kirim minimal satu field yang diubah.","errors":{}}

=== TC-13: DELETE /assessments/{seedProtected} with manual findings (409) ===
HTTP/1.1 409 Conflict
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:27 GMT

{"type":"about:blank","title":"Conflict","status":409,"detail":"Assessment 11111111-1111-4111-8111-111111111111 masih memiliki 1 temuan manual. Hapus temuan manual terlebih dahulu agar data audit tidak hilang."}

=== TC-14: DELETE /assessments/{createdId} without manual findings (204) ===
HTTP/1.1 204 No Content
Date: Thu, 03 Dec 2026 13:45:27 GMT

=== TC-15: Repeat DELETE /assessments/{createdId} (404) ===
HTTP/1.1 404 Not Found
content-type: application/problem+json
Date: Thu, 03 Dec 2026 13:45:28 GMT

{"type":"about:blank","title":"Not Found","status":404,"detail":"Assessment 4b3ec35f-054f-4550-87e5-46a22f307c3c tidak ditemukan."}

=== TC-16: GET /assessments/{seedProtected}/findings (200) ===
HTTP/1.1 200 OK
content-type: application/json
Date: Thu, 03 Dec 2026 13:45:28 GMT

{"data":[{"id":"96907e1e-ef02-4b74-906f-1c247b47eeff","assessmentId":"11111111-1111-4111-8111-111111111111","title":"Router ditempatkan di ruang terbuka lorong lantai 1","description":"Temuan audit fisik manual: tombol reset fisik router dapat dijangkau penghuni maupun tamu.","severity":"medium","isManual":true},{"id":"90037184-ae60-480b-85c1-535c2b374438","assessmentId":"11111111-1111-4111-8111-111111111111","title":"WPS telah dinonaktifkan","description":"WPS tidak aktif sehingga mengurangi risiko serangan brute-force PIN.","severity":"low","isManual":false}]}

=== TC-17 & TC-18: PUT (405) dan OPTIONS (204 + Allow) ===
HTTP/1.1 405 Method Not Allowed

HTTP/1.1 204 No Content
allow: DELETE, GET, HEAD, OPTIONS, PATCH
```

---

## 6. Keputusan Teknis dan Kendala

### 6.1 Pemisahan `400 Bad Request` vs `422 Unprocessable Content`

Berdasarkan **RFC 9110 Bagian 15.5.1 (`400 Bad Request`)** dan **Bagian 15.5.21 (`422 Unprocessable Content`)** serta **RFC 9457 (*Problem Details for HTTP APIs*)**, API ini memisahkan kegagalan sintaks/pembingkaian permintaan dari kegagalan aturan semantik domain:

- **`400 Bad Request`** dipilih ketika server tidak dapat memetakan permintaan ke struktur parameter dasar kontrak HTTP, yaitu saat: (a) body permintaan tidak dapat di-*parse* sebagai objek JSON (`SyntaxError` pada `request.json()`), (b) parameter path `{id}` bukan format UUID yang sah (`bukan-uuid`), atau (c) parameter kueri URL melanggar batasan tipe/rentang kueri (`limit=500`).
- **`422 Unprocessable Content`** dipilih ketika klien telah mengirim objek JSON yang utuh dan sah secara sintaks (`Content-Type: application/json`), tetapi nilai properti di dalamnya melanggar aturan validasi domain pada Zod (`ssid` kosong atau melebihi 32 byte UTF-8, `securityProtocol` tidak dikenal, atau objek `PATCH` `{}` tidak menyertakan satu pun field perubahan). Pemisahan ini memudahkan klien front-end membedakan bug serialisasi HTTP (`400`) dari kesalahan isian pengguna yang dapat dipetakan per-field melalui anggota ekstensi `errors` (`422`).

### 6.2 Penanganan `409 Conflict` pada `DELETE` dan Kebijakan `onDelete: Cascade`

Pada skema Prisma Modul 6 (`prisma/schema.prisma`), relasi `Finding.assessment` didefinisikan dengan `onDelete: Cascade`. Namun di domain **WiFi Check**, tabel `Finding` memuat dua jenis rekaman yang berbeda sifatnya:

1. **Temuan otomatis (`isManual = false`):** Dihasilkan secara deterministik oleh mesin aturan `performAssessment()` setiap kali `Assessment` dibuat atau diperbarui. Rekaman ini merupakan data turunan (*derived data*) dari `Assessment`, sehingga aman dan memang semestinya ikut terhapus secara berantai (*cascade*) saat `Assessment` dihapus.
2. **Temuan manual (`isManual = true`):** Catatan audit lapangan yang ditulis secara eksplisit oleh pengguna/auditor (misalnya temuan fisik posisi tombol reset router). Menghapus `Assessment` secara langsung ketika masih terdapat `isManual = true` akan menghilangkan data audit manusia secara diam-diam.

Oleh sebab itu, mengacu pada **RFC 9110 Bagian 15.5.10 (`409 Conflict`)**, handler `DELETE /api/v1/assessments/{id}` menghitung jumlah `Finding` dengan `isManual: true` terlebih dahulu. Apabila jumlahnya lebih dari nol, server menolak penghapusan dengan `409 Conflict` berformat Problem Details agar klien menghapus atau meninjau temuan manual terlebih dahulu. Apabila hanya terdapat temuan otomatis (`isManual = false`), penghapusan diizinkan (`204 No Content`) dan `onDelete: Cascade` membersihkan temuan otomatis secara atomik.

### 6.3 Batas Maksimum Paginasi dan Konsistensi Transaksi

Parameter `limit` pada `GET /api/v1/assessments` diberi nilai bawaan `10` dan dibatasi ketat `1 <= limit <= 50` di sisi server melalui `skemaKueriAssessment`. Pembatasan ini memitigasi risiko **OWASP API4:2023 (*Unrestricted Resource Consumption*)**: tanpa batas atas di server, satu permintaan seperti `?limit=1000000` dapat memaksa Prisma dan PostgreSQL mengalokasikan memori besar serta memblokir koneksi basis data. Selain itu, eksekusi `prisma.assessment.findMany()` dan `prisma.assessment.count()` dibungkus dalam satu transaksi `prisma.$transaction([...])` sehingga nilai `meta.total` dan `meta.totalPages` dijamin konsisten terhadap potongan `data` yang dikembalikan.

### 6.4 Desain Struktur Path dan *Versioning*

Seluruh endpoint ditempatkan di bawah `/api/v1` menggunakan kata benda jamak (`/assessments` dan resource bersarang `/assessments/{id}/findings`) sesuai konvensi REST:

- Pemisahan di bawah `app/api/v1/` mencegah benturan segmen rute Next.js App Router antara `route.ts` dan `page.tsx` (misalnya halaman UI `/reports/[id]/page.tsx`).
- Prefiks versi kontrak `v1` memastikan penambahan field opsional di masa depan tetap kompatibel ke belakang, sementara perubahan yang merusak kontrak (*breaking changes*) kelak dapat diisolasi ke `/api/v2`.
- Resource bersarang `/assessments/{id}/findings` menegaskan hubungan kepemilikan hierarkis bahwa setiap `Finding` selalu berada dalam konteks satu `Assessment` induk.

### 6.5 Kendala Teknis dan Penyelesaiannya

1. **Perlakuan tanda kutip `curl` pada PowerShell di Windows:** Di PowerShell, pemanggilan `curl` atau pengiriman JSON satu baris sering mengalami perubahan tanda kutip ganda yang menyebabkan `bacaJson()` mengembalikan `400 Bad Request`. Kendala ini diselesaikan dengan menjalankan skrip pengujian menggunakan `curl.exe` melalui **Git Bash** sehingga payload JSON terkirim apa adanya.
2. **Isolasi cabang kerja terhadap perubahan pengembangan lain:** Saat menyusun modul ini, ruang kerja utama sedang memiliki perubahan aktif pada cabang fitur keamanan lain. Kendala diselesaikan dengan memanfaatkan `git worktree` terpisah dari `main` pada drive yang sama sehingga proses pembangkitan tipe `npx next typegen`, pemeriksaan `eslint`, dan pengujian server berjalan bersih tanpa mencampuri cabang fitur lain.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Keterangan |
|---|---|
| **Alat AI yang Digunakan** | Google Antigravity (asisten pengodean berbasis model Gemini) |
| **Perintah / Instruksi Utama** | Meminta bantuan perancangan dan penyelarasan Route Handlers RESTful API v1 untuk entitas `Assessment` dan `Finding`, helper Problem Details (RFC 9457), perluasan skema Zod 4 di `lib/skema.ts`, kontrak `docs/api/openapi.yaml` (OpenAPI 3.1.0), skrip kasus uji manual `curl -i` & koleksi Bruno, serta penyusunan Dokumen Teknis `docs/praktikum/modul-08.md`. |
| **Bagian yang Digunakan** | Struktur helper `lib/api/problem.ts` (`problem`, `galatValidasi`, `bacaJson`, `bacaId`), handler pada `app/api/v1/assessments/route.ts`, `app/api/v1/assessments/[id]/route.ts`, dan `app/api/v1/assessments/[id]/findings/route.ts`, definisi skema komponen pada `docs/api/openapi.yaml`, berkas koleksi `docs/api/bruno/*.bru`, serta kerangka dokumentasi teknis. |
| **Cara Memverifikasi** | 1. Menjalankan `npx next typegen` dan `npx tsc --noEmit` hingga selesai tanpa galat tipe TypeScript.<br>2. Menjalankan `npm run lint` (ESLint 9) hingga bersih tanpa galat maupun peringatan.<br>3. Memvalidasi kontrak OpenAPI dengan `npx @redocly/cli lint docs/api/openapi.yaml` hingga menampilkan `Woohoo! Your API description is valid.` serta memeriksa hasil render `docs/api/index.html`.<br>4. Menjalankan 18 skenario `curl.exe -i` langsung terhadap server lokal dan basis data PostgreSQL (mencakup status `200`, `201`, `204`, `400`, `404`, `405`, `409`, dan `422`) serta mencocokkan setiap header (`Content-Type`, `Location`, `Allow`) dan isi JSON secara langsung. |
