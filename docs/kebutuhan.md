# Spesifikasi Kebutuhan Perangkat Lunak — WiFi Check

Dokumen ini merangkum kebutuhan fungsional (*Functional Requirements*) dan kebutuhan non-fungsional (*Non-Functional Requirements*) pada aplikasi **WiFi Check**.

## 1. Kebutuhan Fungsional (FR)

| ID | Nama Kebutuhan | Deskripsi | Prioritas |
|---|---|---|---|
| FR-01 | Evaluasi Keamanan Wi-Fi (Create Assessment) | Pengguna dan klien API dapat mengirimkan parameter konfigurasi jaringan Wi-Fi (`ssid`, `securityProtocol`, `passwordProtection`, `wpsEnabled`, `firmwareStatus`, `notes`) untuk dianalisis secara otomatis menggunakan *rule-based engine* dan disimpan ke basis data. | Tinggi |
| FR-02 | Riwayat dan Daftar Assessment (List Assessments) | Pengguna dan klien API dapat melihat daftar riwayat hasil pemeriksaan keamanan Wi-Fi dengan dukungan paginasi (`page`, `limit`) serta penyaringan berdasarkan `riskLevel` dan `securityProtocol`. | Tinggi |
| FR-03 | Detail Laporan Assessment (Get Assessment Detail) | Pengguna dan klien API dapat melihat detail satu hasil pemeriksaan keamanan Wi-Fi berdasarkan UUID beserta tingkat risiko, ringkasan, dan daftar rekomendasi perbaikan. | Tinggi |
| FR-04 | Pembaruan Konfigurasi Assessment (Update Assessment) | Pengguna dan klien API dapat memperbarui seluruh atau sebagian parameter konfigurasi jaringan Wi-Fi pada suatu Assessment serta menghitung ulang tingkat risiko dan temuan otomatis tanpa menghapus temuan manual. | Tinggi |
| FR-05 | Penghapusan Assessment (Delete Assessment) | Pengguna dan klien API dapat menghapus data Assessment dari basis data dengan perlindungan terhadap Assessment yang masih memiliki temuan manual (*manual findings*) pada REST API. | Sedang |
| FR-06 | Daftar Temuan Keamanan (List Assessment Findings) | Pengguna dan klien API dapat mengambil seluruh daftar temuan keamanan (`Finding`), baik temuan otomatis maupun temuan manual, yang berelasi dengan suatu Assessment. | Tinggi |
| FR-07 | Pengelolaan Temuan Manual (Manage Manual Findings) | Pengguna dapat menambahkan, memperbarui, dan menghapus temuan keamanan manual (`isManual = true`) pada laporan Assessment. | Sedang |
| FR-08 | Ringkasan Statistik Dashboard | Pengguna dapat melihat ringkasan statistik jumlah pemeriksaan dan distribusi tingkat risiko jaringan pada halaman utama. | Sedang |

## 2. Kebutuhan Non-Fungsional (NFR)

| ID | Kategori | Deskripsi |
|---|---|---|
| NFR-01 | Validasi Masukan Sisi Server | Seluruh masukan formulir maupun REST API wajib divalidasi di sisi server menggunakan Zod 4 sebelum diproses ke basis data (batas SSID maksimal 32 byte UTF-8, catatan maksimal 250 karakter, batas paginasi maksimal 50 item per halaman). |
| NFR-02 | Konsistensi Format Galat API | Seluruh respons galat pada REST API (`/api/v1/*`) wajib mengikuti standar **Problem Details for HTTP APIs (RFC 9457)** dengan `Content-Type: application/problem+json` tanpa membocorkan *stack trace* atau detail internal basis data. |
| NFR-03 | Kontrak dan Dokumentasi API | Seluruh endpoint REST API didokumentasikan menggunakan spesifikasi **OpenAPI 3.1.0** (`docs/api/openapi.yaml`) yang tervalidasi tanpa galat menggunakan Redocly CLI. |
| NFR-04 | Privasi Data Jaringan | Aplikasi hanya mengevaluasi metadata konfigurasi keamanan Wi-Fi dan tidak pernah meminta maupun menyimpan kata sandi Wi-Fi asli pengguna. |
