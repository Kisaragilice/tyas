# Dataset Seblak Bohay

Folder ini berisi dataset yang dipakai oleh aplikasi dan bahan pendukung pengujian.

## 1. Data master (dipakai aplikasi)

- **`menu.csv`** — daftar tujuh menu Seblak Bohay (kode, nama, kategori, harga, gambar, deskripsi, ketersediaan, urutan).
- **`toppings.csv`** — daftar enam topping tambahan beserta harganya.

Saat container backend pertama kali berjalan, `backend/src/seed.js` membaca kedua CSV ini lalu melakukan *upsert* ke tabel `menu_items` dan `toppings`. Jadi mengubah harga/menu cukup dengan menyunting CSV lalu restart backend (data pesanan lama tidak berubah karena harga disimpan ulang per item pesanan).

## 2. Data contoh pesanan (sintetis, untuk demo admin)

- **`sample_orders.csv`** — delapan pesanan contoh dengan status, metode pembayaran, sumber (online/kasir), dan umur pesanan (`created_hours_ago`).
- **`sample_order_items.csv`** — rincian item untuk setiap pesanan contoh (`order_number`, `menu_id`, `quantity`, `spice_level`, `topping_ids` dipisahkan `|`, `notes`).

Data ini **bukan data pelanggan nyata**; dibuat untuk mengisi dashboard admin agar terlihat cara kerja statistik, filter status, dan laporan sederhana. Subtotal, biaya kemasan, biaya layanan 2%, total, uang tunai, dan kembalian dihitung otomatis saat seeding. Seeding contoh pesanan hanya dilakukan jika tabel `orders` masih kosong dan `SEED_DEMO_DATA` tidak diset `false`.

## 3. Skenario pengujian Black Box

- **`test_scenarios.csv`** — 22 skenario pengujian fungsional (termasuk perbaikan tiga temuan pada jurnal: validasi huruf pada nomor telepon, manipulasi harga di localStorage, dan pembaruan status pesanan, ditambah fitur jam pengambilan, nomor meja, serta kasir).

File ini dokumentasi pengujian; tidak dibaca oleh aplikasi.

## Kolom penting

| File | Kolom |
| --- | --- |
| `menu.csv` | `id, code, name, category, price, image, description, available, sort_order` |
| `toppings.csv` | `id, name, price, available, sort_order` |
| `sample_orders.csv` | `order_number, customer_name, customer_phone, pickup_time, table_number, payment_method, payment_status, status, source, created_hours_ago` |
| `sample_order_items.csv` | `order_number, menu_id, quantity, spice_level, topping_ids, notes` |

Nilai `payment_method` yang valid: `Bayar di kasir (tunai)`, `QRIS (simulasi)`, `Transfer bank (simulasi)`.
Nilai `status` yang valid: `received`, `cooking`, `ready`, `completed`, `cancelled`.
Nilai `payment_status` yang valid: `unpaid`, `paid`.
