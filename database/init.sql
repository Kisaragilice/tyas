-- Seblak Bohay - skema database PostgreSQL
-- File ini dijalankan otomatis oleh container PostgreSQL saat volume data masih kosong.

CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name          VARCHAR(100) NOT NULL DEFAULT 'Administrator',
  role          VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (role IN ('admin')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_settings (
  id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  bank_name           VARCHAR(80) NOT NULL DEFAULT '',
  bank_account_number VARCHAR(50) NOT NULL DEFAULT '',
  bank_account_name   VARCHAR(100) NOT NULL DEFAULT '',
  qris_image          TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO payment_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS menu_items (
  id          VARCHAR(40) PRIMARY KEY,
  code        VARCHAR(20) NOT NULL UNIQUE,
  name        VARCHAR(100) NOT NULL,
  category    VARCHAR(30) NOT NULL CHECK (category IN ('Minuman', 'Seblak')),
  price       INTEGER NOT NULL CHECK (price >= 0),
  image       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  available   BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS toppings (
  id         VARCHAR(40) PRIMARY KEY,
  name       VARCHAR(80) NOT NULL UNIQUE,
  price      INTEGER NOT NULL CHECK (price >= 0),
  available  BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id             SERIAL PRIMARY KEY,
  order_number   VARCHAR(30) NOT NULL UNIQUE,
  customer_name  VARCHAR(70) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  pickup_time    TIME NOT NULL,
  table_number   VARCHAR(10) NOT NULL,
  payment_method VARCHAR(40) NOT NULL,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
  status         VARCHAR(30) NOT NULL DEFAULT 'received'
                 CHECK (status IN ('received', 'cooking', 'ready', 'completed', 'cancelled')),
  subtotal       INTEGER NOT NULL CHECK (subtotal >= 0),
  packaging_fee  INTEGER NOT NULL DEFAULT 1000 CHECK (packaging_fee >= 0),
  service_fee    INTEGER NOT NULL CHECK (service_fee >= 0),
  total          INTEGER NOT NULL CHECK (total >= 0),
  notes          TEXT NOT NULL DEFAULT '',
  source         VARCHAR(20) NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'cashier')),
  cash_received  INTEGER CHECK (cash_received IS NULL OR cash_received >= 0),
  change_amount  INTEGER CHECK (change_amount IS NULL OR change_amount >= 0),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id          SERIAL PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id VARCHAR(40) REFERENCES menu_items(id) ON DELETE SET NULL,
  menu_name   VARCHAR(100) NOT NULL,
  unit_price  INTEGER NOT NULL CHECK (unit_price >= 0),
  quantity    INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  spice_level INTEGER NOT NULL DEFAULT 0 CHECK (spice_level BETWEEN 0 AND 5),
  notes       VARCHAR(180) NOT NULL DEFAULT '',
  line_total  INTEGER NOT NULL CHECK (line_total >= 0),
  image       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_item_toppings (
  id           SERIAL PRIMARY KEY,
  order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  topping_id   VARCHAR(40) REFERENCES toppings(id) ON DELETE SET NULL,
  topping_name VARCHAR(80) NOT NULL,
  price        INTEGER NOT NULL CHECK (price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders(order_number);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_item_toppings_item_id ON order_item_toppings(order_item_id);
