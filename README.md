# Seblak Bohay — Website Pemesanan Makanan

Rebuild dari website pemesanan Seblak Bohay yang sebelumnya berupa **satu file `index.html` dengan penyimpanan `localStorage`** (sesuai *Jurnal-Seblak-Bohay.pdf*) menjadi aplikasi 3 lapis:

- **Frontend** — HTML + CSS + JavaScript tanpa framework, tampilan pelanggan dan panel admin.
- **Backend** — REST API Node.js + Express.
- **Database** — PostgreSQL.
- **Docker Compose** — cukup satu perintah untuk menjalankan/menghentikan semuanya.
- **Dataset** — folder `dataset/` berisi data menu, topping, contoh pesanan, dan skenario pengujian.
- **Pembayaran** — admin dapat mengatur nomor rekening dan mengunggah gambar QRIS; metode yang belum diatur otomatis tidak tersedia.

Tampilan pelanggan memakai dua varian: **desktop** mengikuti UI/UX versi jurnal (merah–kuning, beranda, katalog, keranjang, checkout, pelacakan, dashboard pengguna), sedangkan **mobile** dirombak mengikuti `design.jpeg` (header hamburger yang berfungsi untuk berpindah tampilan, kartu menu andalan, katalog 2 kolom, halaman detail produk, keranjang/checkout terpisah, navigasi bawah). Bagian yang kurang rapi pada UI/UX lama ikut diperbaiki (fokus input, pilihan level pedas berupa tombol, progress status pesanan, tabel admin responsif, dsb.).

---

## 1. Apa saja yang berubah dari versi jurnal?

| Aspek | Versi jurnal (lama) | Versi rebuild (sekarang) |
| --- | --- | --- |
| Struktur | 1 file `index.html` | `frontend/`, `backend/`, `database/`, `dataset/` |
| Penyimpanan | `localStorage` browser | PostgreSQL terpusat (harga dihitung ulang di server) |
| Login | Tidak ada / daftar lokal | **Hanya admin** (username + password, password di-hash bcrypt) |
| Pelanggan | Tanpa akun | Tanpa akun — langsung pesan |
| Alamat pengiriman | Input alamat | **Jam pengambilan pesanan + nomor meja** |
| Status pesanan | Tidak bisa diubah | Admin dapat mengubah status & status pembayaran |
| Pengelolaan | Tidak ada | **Panel admin**: dashboard, kelola pesanan, kasir, pembayaran (rekening & QRIS), ketersediaan menu |
| Kasir | Tidak ada | Buat pesanan langsung dari kasir, hitung kembalian, cetak struk |
| Validasi nomor telepon | Huruf dibuang otomatis lalu lolos | Huruf ditolak (klien & server) |
| Manipulasi harga | Harga dari `localStorage` dipercaya | Harga selalu dihitung ulang dari database |
| Dataset | Data menu ditulis di kode | File CSV di `dataset/` di-seed ke database |
| Menjalankan | Buka `index.html` | `docker compose up -d --build` |

Tiga temuan yang gagal pada pengujian jurnal (nomor telepon berhuruf, harga `localStorage` diubah jadi Rp1, status tidak bisa diperbarui) sudah diperbaiki di versi ini.

---

## 2. Arsitektur

```
                 Browser (pelanggan / admin)
                            |
                            v
                 +-----------------------+
                 |  frontend (nginx)     |  port host: 9137
                 |  HTML + CSS + JS      |
                 +-----------+-----------+
                             | /api/* (reverse proxy)
                             v
                 +-----------------------+
                 |  backend (Express)    |  port internal: 3000
                 |  REST API + JWT admin |
                 +-----------+-----------+
                             | SQL (pg)
                             v
                 +-----------------------+
                 |  database (Postgres)  |  volume: db_data
                 |  database/init.sql    |
                 +-----------------------+
                             ^
                             | dibaca saat start oleh backend/src/seed.js
                    folder ./dataset (dimount read-only)
```

- `frontend` di-serve oleh **nginx**, yang juga meneruskan request `/api/...` ke container `backend`.
- `backend` saat start membaca `dataset/menu.csv` dan `dataset/toppings.csv` lalu melakukan *upsert* ke PostgreSQL. Jika tabel `orders` kosong dan `SEED_DEMO_DATA=true`, 8 pesanan sintetis dari `dataset/sample_*` ikut dimasukkan.
- Backend juga memastikan tabel `payment_settings` tersedia (migrasi otomatis untuk volume lama) dan menormalkan label metode pembayaran lama `QRIS (simulasi)` / `Transfer bank (simulasi)` menjadi `QRIS` / `Transfer bank`.
- Data **tidak hilang** saat `docker compose down` karena tersimpan di volume Docker `db_data`. Gunakan `docker compose down -v` hanya jika ingin menghapus database dan memulai dari awal.
- File gambar menu ada di `frontend/images/` dan disajikan dengan path `/images/...`.

---

## 3. Struktur folder

```text
.
├── docker-compose.yml          # menjalankan db + backend + frontend
├── .env.example                # contoh konfigurasi opsional (copy ke .env)
├── README.md
├── Jurnal-Seblak-Bohay.pdf     # referensi jurnal
├── design.jpeg                 # referensi desain tampilan mobile
│
├── database/
│   └── init.sql                # skema tabel: admins, payment_settings, menu_items, toppings, orders, order_items, order_item_toppings
│
├── dataset/                    # DATASET (lihat bagian 6)
│   ├── menu.csv
│   ├── toppings.csv
│   ├── sample_orders.csv
│   ├── sample_order_items.csv
│   ├── test_scenarios.csv
│   └── README.md
│
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   ├── scripts/
│   │   └── create-admin.js     # tambah/ubah/hapus akun admin
│   └── src/
│       ├── server.js           # entry point Express
│       ├── config.js
│       ├── db.js               # koneksi pg + transaction
│       ├── auth.js             # JWT + middleware admin
│       ├── errors.js
│       ├── seed.js             # import dataset + migrasi + admin dari env
│       ├── orderService.js     # validasi, hitung harga, buat pesanan
│       ├── paymentSettings.js  # pengaturan rekening & gambar QRIS
│       ├── utils/csv.js
│       └── routes/
│           ├── public.js       # endpoint pelanggan
│           └── admin.js        # endpoint admin + auth
│
└── frontend/
    ├── Dockerfile
    ├── nginx.conf              # serve static + proxy /api ke backend
    ├── index.html              # halaman pelanggan
    ├── admin.html              # halaman panel admin
    ├── css/
    │   ├── base.css            # variabel warna, tombol, form, modal, toast, progress
    │   ├── style.css           # layout pelanggan
    │   └── admin.css           # layout panel admin
    ├── js/
    │   ├── common.js           # helper rupiah, fetch API, status, toast
    │   ├── app.js              # logika pelanggan
    │   └── admin.js            # logika panel admin
    └── images/                 # foto menu
```

---

## 4. Cara menjalankan (Docker Compose)

### Prasyarat

- Docker Desktop / Docker Engine yang sudah terpasang.
- Docker Compose v2 (`docker compose version`).

### Menjalankan pertama kali

```bash
docker compose up -d --build
```

Tunggu beberapa detik sampai ketiga container sehat. Port default proyek ini adalah **9137** (dipilih di rentang 9000–9999 agar jarang bentrok dengan aplikasi lain), lalu buka:

- **Website pelanggan:** <http://localhost:9137>
- **Panel admin:** <http://localhost:9137/admin.html> (atau <http://localhost:9137/admin>)

Cek status container:

```bash
docker compose ps
docker compose logs -f backend
```

> Build pertama mengunduh image `postgres:16-alpine`, `node:22-alpine`, dan `nginx:1.27-alpine` sehingga butuh koneksi internet. Setelah image tersedia, `docker compose up -d` berikutnya jauh lebih cepat.

### Menghentikan aplikasi

```bash
docker compose down
```

Perintah ini menghentikan dan menghapus container, **tetapi database tetap tersimpan** di volume `db_data`.

### Menghapus database dan mulai dari nol

```bash
docker compose down -v
docker compose up -d --build
```

`-v` menghapus volume database. Akibatnya semua pesanan, perubahan ketersediaan menu, dan **akun admin ikut terhapus**. Setelah itu Anda perlu membuat akun admin lagi (lihat bagian 5).

### Konfigurasi opsional (`.env`)

Tanpa `.env`, compose sudah memakai nilai default sehingga bisa langsung jalan. Jika ingin mengubah port/password/secret:

```bash
cp .env.example .env
```

Isi `.env` yang tersedia:

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `APP_PORT` | `9137` | Port website di host (rentang 9000–9999, default 9137 yang jarang dipakai; ubah bila bentrok) |
| `DB_NAME` | `seblak_bohay` | Nama database |
| `DB_USER` | `seblak` | User PostgreSQL |
| `DB_PASSWORD` | `seblak_secret` | Password PostgreSQL |
| `JWT_SECRET` | `seblak-bohay-dev-secret-change-me` | Secret tanda tangan token admin — ganti untuk pemakaian nyata |
| `SEED_DEMO_DATA` | `true` | `false` = jangan masukkan 8 pesanan contoh |
| `ADMIN_USERNAME` | kosong | Opsional: buat/perbarui admin otomatis saat backend start |
| `ADMIN_PASSWORD` | kosong | Password admin otomatis (minimal 6 karakter) |
| `ADMIN_NAME` | `Administrator` | Nama tampilan admin otomatis |

Setelah mengubah `.env`, terapkan dengan:

```bash
docker compose up -d
```

---

## 5. Cara menambahkan akun admin (username & password pilihan Anda)

**Tidak ada akun admin default.** Akun admin sengaja tidak ditanam di kode/database agar Anda sendiri yang menentukan username dan password. Password disimpan sebagai hash bcrypt, bukan teks biasa.

Pastikan container sudah berjalan (`docker compose up -d`), lalu jalankan dari root folder proyek:

```bash
docker compose exec backend npm run create-admin -- <username> <password> "<nama>"
```

Contoh:

```bash
docker compose exec backend npm run create-admin -- admin seblak2026 "Admin Seblak Bohay"
```

Aturan:

- Username: 3–30 karakter, boleh huruf, angka, titik, garis bawah, tanda hubung.
- Password: minimal 6 karakter.
- Nama: opsional (default `Administrator`).
- Jika username sudah ada, **password dan nama akan diperbarui** (bisa dipakai untuk mengganti password).
- Spasi pada nama dibungkus tanda kutip.

Contoh lain:

```bash
# Melihat daftar admin
docker compose exec backend npm run create-admin -- --list

# Menghapus admin
docker compose exec backend npm run create-admin -- --delete kasir1

# Mengganti password admin yang sudah ada
docker compose exec backend npm run create-admin -- admin passwordBaru123 "Admin Seblak Bohay"
```

Jika container sedang tidak berjalan, Anda bisa memakai:

```bash
docker compose run --rm backend npm run create-admin -- admin seblak2026 "Admin Seblak Bohay"
```

> Catatan: `docker compose run` membutuhkan database yang sudah siap. Jika baru pertama kali, jalankan `docker compose up -d` terlebih dahulu.

### Alternatif lewat `.env`

Jika tidak ingin mengetik perintah CLI, isi `.env`:

```env
ADMIN_USERNAME=admin
ADMIN_PASSWORD=seblak2026
ADMIN_NAME=Admin Seblak Bohay
```

Lalu jalankan:

```bash
docker compose up -d
```

Backend akan membuat/memperbarui admin tersebut saat start. Cara CLI tetap disarankan karena lebih eksplisit dan bisa dipakai kapan saja tanpa restart.

### Setelah akun dibuat

1. Buka <http://localhost:9137/admin.html>.
2. Masukkan username dan password yang baru dibuat.
3. Anda akan masuk ke dashboard admin. Token login berlaku 12 jam; klik **Logout** untuk keluar.

---

## 6. Dataset (penjelasan untuk tugas/dosen)

### Apa itu dataset di proyek ini?

Dataset adalah **kumpulan data terstruktur (CSV)** yang menjadi sumber data aplikasi dan bahan pengujian/laporan, dipisahkan dari kode program. Di proyek ini dataset ada di folder **`dataset/`** dan sudah dipakai langsung oleh aplikasi, bukan hanya file tempelan:

1. **Data master** — `menu.csv` dan `toppings.csv` dibaca backend saat start, lalu disimpan ke tabel `menu_items` dan `toppings`. Jadi harga/menu resmi berasal dari dataset dan dihitung ulang di server (pelanggan tidak bisa memanipulasi harga).
2. **Data contoh transaksi (sintetis)** — `sample_orders.csv` dan `sample_order_items.csv` di-seed menjadi 8 pesanan contoh (berbagai status, metode bayar, online/kasir) agar dashboard admin, filter pesanan, dan laporan penjualan langsung terlihat. Data ini fiktif dan bukan data pelanggan nyata; seeding hanya terjadi jika tabel `orders` masih kosong.
3. **Data skenario pengujian** — `test_scenarios.csv` berisi 28 skenario Black Box yang memperbaiki 3 temuan jurnal dan menambah skenario jam pengambilan, nomor meja, pembayaran, serta kasir.

### Daftar file dataset

| File | Isi | Dipakai aplikasi? |
| --- | --- | --- |
| `dataset/menu.csv` | 7 menu: `id, code, name, category, price, image, description, available, sort_order` | Ya, di-seed ke `menu_items` |
| `dataset/toppings.csv` | 6 topping: `id, name, price, available, sort_order` | Ya, di-seed ke `toppings` |
| `dataset/sample_orders.csv` | 8 header pesanan contoh | Ya, hanya jika `orders` kosong dan `SEED_DEMO_DATA=true` |
| `dataset/sample_order_items.csv` | Rincian item untuk pesanan contoh | Ya, bersama `sample_orders.csv` |
| `dataset/test_scenarios.csv` | 28 skenario pengujian Black Box | Dokumentasi pengujian |

Penjelasan kolom lebih rinci ada di `dataset/README.md`.

### Mengubah menu/harga melalui dataset

1. Edit `dataset/menu.csv` atau `dataset/toppings.csv`.
2. Simpan file.
3. Restart backend:

```bash
docker compose restart backend
```

Backend akan melakukan *upsert* data master terbaru. Data pesanan lama tetap menyimpan harga saat transaksi (tidak berubah). Kolom `available` pada CSV hanya dipakai saat menu pertama kali dibuat; setelah itu ketersediaan dapat diubah dari panel admin dan tidak tertimpa saat restart.

### Mengosongkan contoh pesanan

Jika tidak ingin 8 pesanan sintetis muncul, set `SEED_DEMO_DATA=false` di `.env`, hapus volume database (`docker compose down -v`), lalu jalankan lagi `docker compose up -d`.

---

## 7. Fitur pelanggan

Akses: <http://localhost:9137>

- Katalog 7 menu dari database + filter **Semua Menu / Minuman / Seblak**.
- Detail produk:
  - Level pedas **Tidak pedas – Level 5** (tombol pilihan).
  - Topping tambahan (Bakso, Sosis, Ceker ekstra, Telur, Dumpling, Jamur enoki) dengan harga otomatis.
  - Jumlah porsi 1–20 per penambahan; item dengan kombinasi sama digabung hingga maksimal 99 per baris keranjang.
  - Catatan hingga 180 karakter.
- Keranjang:
  - Tambah/kurangi/hapus item.
  - Item dengan menu + level pedas + topping + catatan sama digabung.
  - Keranjang tetap tersimpan di `localStorage` browser bila halaman dimuat ulang.
- Perhitungan biaya (dihitung di klien untuk tampilan dan **dihitung ulang di server** saat checkout):
  - `Total item = (harga menu + total harga topping) × jumlah`
  - `Subtotal = jumlah seluruh total item`
  - `Biaya kemasan = Rp1.000 per pesanan`
  - `Biaya layanan = round(2% × subtotal)`
  - `Total bayar = subtotal + kemasan + layanan`
- Checkout (semua wajib):
  - Nama pelanggan (2–70 karakter).
  - Nomor WhatsApp 9–15 digit; hanya angka, spasi, tanda hubung, awalan `+`. Huruf ditolak.
  - **Jam pengambilan** (format `HH:MM`).
  - **Nomor meja** 1–99.
  - Metode pembayaran mengikuti pengaturan admin: **Bayar di kasir (tunai)** selalu tersedia; **QRIS** hanya muncul jika admin sudah mengunggah gambar QRIS; **Transfer bank** hanya muncul jika admin sudah mengisi nomor rekening. Jika keduanya belum diatur, hanya bayar di kasir yang tersedia.
  - Saat memilih **Transfer bank**, checkout menampilkan nomor rekening (beserta nama bank & atas nama bila diisi). Saat memilih **QRIS**, checkout menampilkan gambar barcode QRIS yang diunggah admin. Pembayaran dikonfirmasi manual oleh kasir/admin.
- Setelah checkout:
  - Nomor pesanan format `SB-YYYYMMDD-XXXX` dibuat server (unik).
  - Keranjang dikosongkan, ringkasan pesanan langsung tampil.
- Pelacakan pesanan:
  - Cari nomor pesanan (tidak membedakan huruf besar/kecil).
  - Menampilkan progress 4 tahap: **Pesanan diterima → Sedang dimasak → Siap diambil → Selesai** (atau **Dibatalkan**), jam pengambilan, nomor meja, item, rincian biaya, status pembayaran. Nomor telepon disamarkan.
- Dashboard pengguna (tanpa akun):
  - Ringkasan jumlah transaksi & total belanja dari pesanan yang dibuat di perangkat ini.
  - Riwayat pesanan (nomor disimpan di `localStorage`; status diambil live dari server).
  - Menu favorit (maksimal 5 menu yang terakhir dipilih).
- Responsif untuk desktop dan HP.

---

## 8. Fitur panel admin

Akses: <http://localhost:9137/admin.html> — hanya untuk akun admin yang login.

### Dashboard
- Total pesanan, jumlah pesanan hari ini, pesanan aktif (diterima/dimasak/siap).
- Pendapatan lunas, total non-batal, dan total belum dibayar.
- Rincian jumlah per status.
- 5 menu terlaris (jumlah porsi & omzet).
- Tabel pesanan terbaru.

### Kelola Pesanan
- Pencarian berdasarkan nomor pesanan, nama pelanggan, nomor meja, atau nomor telepon.
- Filter status.
- Detail pesanan: data pelanggan, jam pengambilan, nomor meja, item beserta varian/topping/catatan, rincian biaya, status bayar, uang tunai & kembalian.
- Ubah status: **Pesanan diterima / Sedang dimasak / Siap diambil / Selesai / Dibatalkan**.
- Tandai pembayaran **Lunas / Belum Dibayar**.
- Cetak struk (membuka jendela cetak browser).

### Kasir
- Pilih menu dari grid (hanya menu yang tersedia), atur level pedas, topping, jumlah, dan catatan.
- Keranjang kasir dengan ubah jumlah/hapus/kosongkan.
- Isi data pelanggan: nama, WhatsApp, jam pengambilan, nomor meja, metode bayar.
- Jika memilih **Bayar di kasir (tunai)**, masukkan uang diterima dan **kembalian dihitung otomatis**.
- Pesanan kasir langsung tersimpan sebagai `source = cashier`, `payment_status = paid`, lalu muncul ringkasan + tombol cetak struk.
- Pilihan metode pembayaran kasir juga mengikuti pengaturan admin (hanya metode yang tersedia).
- Keranjang kasir tetap tersimpan sementara di `localStorage` browser admin.

### Pembayaran
- Tab **Pembayaran** untuk mengisi:
  - **Nomor rekening** (4–30 digit; boleh spasi, titik, atau tanda hubung), **nama bank** dan **atas nama rekening** (opsional).
  - **Foto / barcode QRIS** dengan mengunggah gambar PNG, JPG, atau WEBP maksimal 2 MB. Tersedia pratinjau gambar dan tombol **Hapus Gambar QRIS**.
- Panel menampilkan indikator ketersediaan tiap metode:
  - **Bayar di kasir (tunai)** selalu tersedia.
  - **QRIS** tersedia hanya jika gambar QRIS tersimpan.
  - **Transfer bank** tersedia hanya jika nomor rekening tersimpan.
- Jika nomor rekening dikosongkan atau gambar QRIS dihapus lalu disimpan, metode tersebut langsung hilang dari pilihan pembayaran pelanggan dan kasir. Server juga menolak `POST /api/orders` dengan metode yang belum tersedia.
- Gambar QRIS disimpan di database sebagai data URL (bukan file publik terpisah) dan hanya dikirim ke pelanggan saat QRIS aktif.

### Ketersediaan Menu
- Melihat seluruh menu beserta harga dan kode.
- Toggle **Tersedia / Nonaktif**. Menu nonaktif tidak tampil di katalog pelanggan dan ditolak server saat checkout.

---

## 9. Aturan validasi & keamanan

- Semua input divalidasi di frontend **dan** backend. Backend adalah sumber kebenaran.
- Harga menu/topping tidak pernah diambil dari body request pelanggan; backend mengambil harga dari tabel database.
- Nomor pesanan dicek unik; jika terjadi bentrok, server mencoba ulang.
- Password admin di-hash dengan `bcryptjs`; login menghasilkan JWT (berlaku 12 jam) yang dikirim lewat header `Authorization: Bearer <token>`.
- Endpoint `/api/admin/*` (selain login) dilindungi middleware admin; tanpa token akan mendapat HTTP `401`.
- Teks dinamis di-escape sebelum dirender ke HTML untuk mengurangi risiko XSS.
- Nomor telepon pelanggan disamarkan pada respons publik; nomor lengkap hanya terlihat di panel admin.
- Label metode pembayaran tidak lagi memakai tag simulasi: `Bayar di kasir (tunai)`, `QRIS`, `Transfer bank`.
- Pembayaran QRIS/transfer dilakukan manual (menampilkan gambar QRIS atau nomor rekening yang diatur admin) dan dikonfirmasi oleh kasir/admin; belum ada payment gateway atau notifikasi WhatsApp otomatis.
- Upload QRIS dibatasi tipe gambar PNG/JPG/WEBP, ukuran maksimal 2 MB, dan divalidasi juga di server (format data URL, ukuran, serta signature file).
- Untuk pemakaian nyata di luar demo/lokal: ganti `JWT_SECRET`, `DB_PASSWORD`, dan gunakan HTTPS di depan aplikasi.

---

## 10. Dokumentasi API

Base URL melalui nginx: `http://localhost:9137/api`.

### Publik

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `GET` | `/health` | Cek kesehatan backend + database |
| `GET` | `/menu` | Daftar menu & topping tersedia, aturan biaya, `payment_methods` yang aktif, dan `payment_info` (rekening/QRIS) |
| `POST` | `/orders` | Membuat pesanan pelanggan; body: `customer_name`, `customer_phone`, `pickup_time`, `table_number`, `payment_method`, `items[]` |
| `GET` | `/orders/:orderNumber` | Melacak pesanan (nomor telepon disamarkan) |

Contoh body `POST /orders`:

```json
{
  "customer_name": "Budi Santoso",
  "customer_phone": "081234567890",
  "pickup_time": "18:30",
  "table_number": "5",
  "payment_method": "QRIS",
  "items": [
    {
      "menu_id": "komplit",
      "quantity": 2,
      "spice_level": 4,
      "topping_ids": ["bakso", "telur"],
      "notes": "Kuah dipisah"
    }
  ]
}
```

### Admin (butuh `Authorization: Bearer <token>`)

| Method | Endpoint | Keterangan |
| --- | --- | --- |
| `POST` | `/admin/login` | Login admin; body `{ username, password }` → `{ token, admin }` |
| `GET` | `/admin/me` | Profil admin yang sedang login |
| `GET` | `/admin/payment-settings` | Pengaturan pembayaran + metode yang aktif |
| `PUT` | `/admin/payment-settings` | Simpan pengaturan pembayaran; body `{ bank_name?, bank_account_number?, bank_account_name?, qris_image? }` (`qris_image` data URL, `null` untuk menghapus, atau omit agar tidak berubah) |
| `GET` | `/admin/stats` | Statistik dashboard |
| `GET` | `/admin/orders` | Daftar pesanan; query opsional `status`, `search` |
| `GET` | `/admin/orders/:id` | Detail satu pesanan |
| `POST` | `/admin/orders` | Buat pesanan dari kasir (termasuk `payment_status`, `cash_received`) |
| `PATCH` | `/admin/orders/:id/status` | Ubah status pesanan; body `{ status }` |
| `PATCH` | `/admin/orders/:id/payment` | Ubah status pembayaran; body `{ payment_status, cash_received? }` |
| `GET` | `/admin/menu` | Semua menu & topping (termasuk nonaktif) |
| `PATCH` | `/admin/menu/:id` | Ubah ketersediaan menu; body `{ available: true/false }` |

Nilai `payment_method` yang valid: `Bayar di kasir (tunai)`, `QRIS`, `Transfer bank`.
Nilai status pesanan: `received`, `cooking`, `ready`, `completed`, `cancelled`.
Nilai status pembayaran: `unpaid`, `paid`.

`GET /api/menu` mengembalikan `payment_methods` yang sudah difilter sesuai pengaturan admin. Contoh respons pembayaran:

```json
{
  "payment_methods": ["Bayar di kasir (tunai)", "QRIS", "Transfer bank"],
  "payment_info": {
    "bank_name": "BCA",
    "bank_account_number": "1234567890",
    "bank_account_name": "Seblak Bohay",
    "qris_image": "data:image/png;base64,..."
  }
}
```

Jika nomor rekening kosong, `Transfer bank` tidak ada di `payment_methods` dan `bank_account_number`/`bank_name`/`bank_account_name` dikembalikan string kosong. Jika QRIS belum diunggah, `QRIS` tidak ada di `payment_methods` dan `qris_image` bernilai `null`.

---

## 11. Skema database singkat

File: `database/init.sql`.

- `admins` — akun admin (`username` unik, `password_hash`, `name`, `role`).
- `payment_settings` — satu baris pengaturan pembayaran (`id = 1`, `bank_name`, `bank_account_number`, `bank_account_name`, `qris_image` berupa data URL, `updated_at`).
- `menu_items` — menu (`id`, `code`, `name`, `category`, `price`, `image`, `description`, `available`, `sort_order`).
- `toppings` — topping (`id`, `name`, `price`, `available`, `sort_order`).
- `orders` — header pesanan (`order_number` unik, data pelanggan, `pickup_time`, `table_number`, metode & status pembayaran, status pesanan, subtotal, biaya kemasan, biaya layanan, total, `notes`, `source`, `cash_received`, `change_amount`, timestamp).
- `order_items` — snapshot item per pesanan (nama & harga saat transaksi disimpan, jadi riwayat lama tidak berubah walau harga menu diperbarui).
- `order_item_toppings` — snapshot topping per item pesanan.

---

## 12. Troubleshooting

**Port 9137 sudah dipakai**
Pilih port lain di rentang 9000–9999 yang belum terpakai (misal `APP_PORT=9138`), lalu `docker compose up -d`.

**Container tidak sehat / backend restart terus**
Lihat log:
```bash
docker compose logs backend
docker compose logs db
```
Biasanya karena volume database lama dibuat dengan kredensial berbeda. Reset dengan `docker compose down -v` lalu `docker compose up -d --build`.

**Gagal login admin / belum punya akun**
Buat akun dengan perintah di bagian 5:
```bash
docker compose exec backend npm run create-admin -- admin passwordAnda "Nama Admin"
```

**Ingin mengubah menu/harga**
Edit `dataset/menu.csv` atau `dataset/toppings.csv`, lalu `docker compose restart backend`.

**Ingin mengosongkan semua data**
```bash
docker compose down -v
docker compose up -d --build
```
Lalu buat ulang akun admin.

**Gambar menu tidak muncul**
Pastikan file ada di `frontend/images/` dan path di `dataset/menu.csv` berformat `/images/namafile.jpg`. Setelah build ulang frontend (`docker compose up -d --build`), gambar akan tersedia.

**Melihat log real-time**
```bash
docker compose logs -f
```

---

## 13. Catatan pengembangan lokal (opsional)

Jika ingin menjalankan tanpa Docker untuk mengembangkan:

1. Siapkan PostgreSQL dan jalankan `database/init.sql`.
2. Di `backend/`, buat `.env` atau set environment `DATABASE_URL`, `JWT_SECRET`, `DATASET_DIR=../dataset`, lalu `npm install` dan `npm start`.
3. Sajikan folder `frontend/` dengan web server statis yang mem-proxy `/api` ke `http://localhost:3000`, atau buka lewat nginx sesuai `frontend/nginx.conf`.

Namun cara yang disarankan tetap Docker Compose: `docker compose up -d --build` dan `docker compose down`.
