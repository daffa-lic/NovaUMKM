# NovaUMKM

NovaUMKM membantu pemilik dan pegawai UMKM menilai kesehatan organisasi melalui 35 pertanyaan dalam enam faktor. Pemilik membuat usaha, mengundang pegawai, dan mengelola periode evaluasi. Dashboard menampilkan skor gabungan, profil faktor, riwayat, dan prioritas perbaikan.

[Demo akademis NovaUMKM](https://novaumkm.infinityfreeapp.com/) · [Panduan pengisian](Panduan_Pengisian_NovaUMKM.pdf)

Gunakan data usaha contoh pada demo. Email akun belum diverifikasi. Pegawai memerlukan undangan aktif yang cocok dengan email dan usaha tujuan.

## Teknologi dan struktur proyek

| Lokasi | Isi |
| --- | --- |
| `index.html`, `css/`, `js/`, `assets/` | Antarmuka HTML, CSS, JavaScript dan visualisasi Chart.js |
| `backend/` | API PHP, PDO MySQL, validasi, autentikasi JWT, undangan dan dashboard administrator |
| `backend/database.sql` | Skema MariaDB dan data referensi faktor serta pertanyaan |
| `workflows/` | Empat workflow n8n, SQL PostgreSQL untuk pencatatan pengiriman, dan helper penyiapan lokal |
| `automation/hermes-bridge.mjs` | Penghubung Node.js ke layanan Hermes untuk menyusun teks dan rekomendasi |
| `compose.yaml`, `docker/` | Konfigurasi Docker Compose untuk n8n 2.44.4 dan PostgreSQL 16.16 |
| `deployment/16.6-public-demo/` | Salinan aplikasi web untuk demo akademis di InfinityFree |

Versi lokal di root mendukung otomasi. Aplikasi web dapat digunakan tanpa Docker. Node.js dan Docker Desktop diperlukan untuk otomasi lokal. Node.js dan paket PDFKit juga dapat digunakan untuk membuat ulang panduan PDF melalui `pdfgen.js`.

## Instalasi lokal

1. Siapkan Apache dan MariaDB melalui XAMPP dengan PHP 8.2 atau lebih baru, ekstensi PDO MySQL dan cURL, serta dukungan `.htaccess`. Letakkan proyek di `C:\xampp\htdocs\NovaUMKM`.
2. Pada instalasi baru, buat database kosong `db_novaumkm_local` dengan karakter `utf8mb4`. Pilih database tersebut di phpMyAdmin lalu impor `backend/database.sql` untuk membuat tabel dan referensi evaluasi.
3. Salin `backend/php/config.local.php.example` menjadi `backend/php/config.local.php`. Isi host, port, nama database, akun database khusus aplikasi, kata sandi, dan kunci JWT acak. Gunakan nilai berbeda untuk tiap lingkungan. Simpan file ini secara privat.
4. Buka [NovaUMKM lokal](http://localhost/NovaUMKM/). Untuk penggunaan tanpa email, biarkan pengaturan notifikasi lokal kosong dan workflow dalam status draf.

## Database aplikasi

| Fungsi | Tabel |
| --- | --- |
| Akun, bisnis, dan keanggotaan | `users`, `umkms`, `invitation_codes`, `invitation_uses` |
| Definisi instrumen | `factor_definitions`, `question_definitions` |
| Respons dan validasi | `submissions`, `answers`, `validation_log` |
| Periode dan hasil | `evaluation_periods`, `evaluation_results`, `result_factor_scores` |

Enam faktor meliputi sumber daya, budaya, kepemimpinan, proses, inovasi, dan faktor eksternal. MariaDB menyimpan data aplikasi. PostgreSQL menyimpan data n8n serta riwayat dan status pengiriman di database terpisah `novaumkm_notifications`.

## Otomasi lokal dengan n8n

| Workflow | Pemicu dan fungsi |
| --- | --- |
| [Welcome Email](workflows/welcome-email.json) | Webhook setelah registrasi untuk menyusun sambutan pemilik atau pegawai |
| [Employee Invitation](workflows/employee-invitation.json) | Webhook undangan pegawai untuk menyiapkan email berisi kode bergabung |
| [Evaluation Result](workflows/evaluation-result.json) | Webhook hasil evaluasi untuk menyimpan riwayat, menyusun laporan, dan memeriksa penerima Owner |
| [Evaluation Reminder](workflows/evaluation-reminder.json) | Tanggal 1 setiap bulan pukul 08.00 WIB untuk memeriksa kandidat dan menyiapkan pengingat |

Keempat JSON diambil dari versi terpublikasi yang tersimpan di PostgreSQL n8n. Salinan menggunakan `active: false` dan menghilangkan referensi kredensial, ID webhook, metadata instance, serta data pin. Untuk membaca alur, impor file sebagai draf. Impor saja tidak mengirim email.

### Penyiapan pada instance baru

1. Gunakan lingkungan Docker terisolasi. Compose menggunakan nama volume tetap dan kebijakan `unless-stopped`. Periksa volume dan workflow yang sudah ada sebelum menjalankan `docker compose up -d`.
2. Salin `.env.example` menjadi `.env`. Isi dua kata sandi PostgreSQL dan kunci enkripsi n8n dengan nilai acak yang berbeda. Simpan kunci enkripsi secara privat agar kredensial tetap dapat dibuka.
3. Pada instance baru, buat akun Owner di [editor n8n lokal](http://localhost:5679/). Untuk penyiapan melalui CLI, jalankan `node workflows/setup-local.cjs` dari root. Helper menyiapkan database pencatatan, rahasia lokal dalam `.env.notifications`, dan draf. Untuk melihat alur saja, gunakan **Import from File** di editor sebagai jalur alternatif.
4. Untuk instalasi otomasi lengkap, setelah helper menyiapkan `notification-ledger.sql`, gunakan akun pemeliharaan pada database `novaumkm_notifications` untuk menyiapkan skema tambahan. Urutannya `invitation-delivery.sql`, `evaluation-history.sql`, `evaluation-report.sql`, `evaluation-delivery.sql`, lalu `reminder-delivery.sql`.
5. Tinjau binding setiap node sebelum penggunaan. PostgreSQL memakai host `postgres`, port `5432`, dan role terbatas `novaumkm_ledger`. Tiga webhook menggunakan Header Auth `X-NovaUMKM-Webhook-Token` dengan token berbeda per rute. Endpoint kandidat pengingat memakai Bearer khusus layanan. Gunakan kredensial terpisah untuk bridge Hermes dan verifikasi penerima Owner. Hubungkan Gmail OAuth2 hanya jika pengiriman memang diizinkan.
6. Untuk layanan teks lokal, siapkan Hermes API dan jalankan `node automation/hermes-bridge.mjs` dengan `API_SERVER_KEY` serta `NOVAUMKM_HERMES_BRIDGE_TOKEN` dari lingkungan privat. Bridge menggunakan port 8788. Periksa URL `host.docker.internal` pada node HTTP sesuai alamat XAMPP dan bridge.
7. Pertahankan draf nonaktif selama peninjauan. Jika menguji alur, gunakan salinan terisolasi, data fiktif, dan pengganti node Gmail yang hanya menyimulasikan keluaran. Konfigurasi pengiriman lokal disimpan terpisah di `.env.notifications.local`.

Untuk penyiapan manual, gunakan token Bearer berbeda pada node HTTP berikut. Helper CLI memasang binding awal yang perlu ditinjau per node.

| Node HTTP | Sumber token privat |
| --- | --- |
| Ambil kandidat backend | `NOVAUMKM_REMINDER_SERVICE_TOKEN` di `.env.notifications` |
| Verifikasi penerima Owner | `NOVAUMKM_EVALUATION_RESULT_RECIPIENT_TOKEN` di `.env.notifications.local` |
| Panggilan Hermes | `NOVAUMKM_HERMES_BRIDGE_TOKEN` di lingkungan bridge |

Pengaturan lokal untuk tiga webhook memakai awalan `NOVAUMKM_WELCOME_LOCAL`, `NOVAUMKM_EMPLOYEE_INVITATION`, dan `NOVAUMKM_EVALUATION_RESULT`. Masing-masing memiliki akhiran `_ENABLED` dan `_BASE_URL`. Gunakan nilai `0` selama peninjauan. Alamat dasar webhook produksi lokal adalah `http://127.0.0.1:5679/webhook`. Aplikasi menambahkan rute workflow secara otomatis.

## Varian demo STEP 16.6

Folder [deployment/16.6-public-demo](deployment/16.6-public-demo/) memuat salinan staging yang disanitasi. Variannya menggunakan registrasi Owner langsung, undangan Pegawai sekali pakai, pemeriksaan origin HTTPS, dan status `email_verified: false`. OTP dan notifikasi otomatis dinonaktifkan.

`backend/php/RegistrationRateLimit.php` pada varian demo membutuhkan tabel InnoDB `registration_email_rate` dengan baris pengunci `global`. Batasnya 30 percobaan per 24 jam, enam per jam per IP, tiga per jam per email, dan jeda 60 detik per email. Skema lokal 12 tabel belum mencakup tabel tambahan tersebut.

Folder demo memiliki template konfigurasi tersendiri. Konfigurasi hosting harus memakai kredensial privat dan `demo_origin` yang cocok dengan origin HTTPS aplikasi. Gunakan hanya isi folder varian saat menyiapkan web root demo. Folder `deployment/` dibatasi oleh Apache saat proyek lokal disajikan dari root.

## Keamanan dan lisensi

Simpan konfigurasi privat, database, data pengguna, log, backup, kredensial OAuth, token, dan kunci enkripsi di luar repository. Gunakan [catatan pihak ketiga](THIRD_PARTY_NOTICES.md) untuk informasi lisensi font dan pustaka Chart.js.
