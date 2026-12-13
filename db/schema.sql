CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN('customer','admin')));
CREATE TABLE IF NOT EXISTS tables(
  id SERIAL PRIMARY KEY, label TEXT UNIQUE NOT NULL, capacity INT NOT NULL CHECK(capacity>0));
CREATE TABLE IF NOT EXISTS restaurant_hours(
  day_of_week INT PRIMARY KEY CHECK(day_of_week BETWEEN 0 AND 6),
  open_time TIME NOT NULL, close_time TIME NOT NULL, is_closed BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS reservations(
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  table_id INT NOT NULL REFERENCES tables(id),
  starts_at TIMESTAMP NOT NULL, ends_at TIMESTAMP NOT NULL CHECK(ends_at>starts_at),
  guests INT NOT NULL CHECK(guests>0),
  special_note TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN('confirmed','cancelled')),
  created_at TIMESTAMP DEFAULT now(),
  CONSTRAINT no_overlap EXCLUDE USING gist
    (table_id WITH =, tsrange(starts_at,ends_at) WITH &&) WHERE (status='confirmed'));
CREATE TABLE IF NOT EXISTS menu_categories(
  id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, sort_order INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS menu_items(
  id SERIAL PRIMARY KEY, category_id INT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT, price NUMERIC(8,2) NOT NULL CHECK(price>=0),
  is_available BOOLEAN DEFAULT true);
CREATE TABLE IF NOT EXISTS notification_log(
  id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id), reservation_id INT REFERENCES reservations(id),
  type TEXT NOT NULL, message TEXT NOT NULL, created_at TIMESTAMP DEFAULT now());
INSERT INTO restaurant_hours SELECT d,'12:00','23:00',false FROM generate_series(0,6) d ON CONFLICT DO NOTHING;
INSERT INTO tables(label,capacity) VALUES('M1',2),('M2',2),('M3',4),('M4',4),('M5',6),('M6',8) ON CONFLICT DO NOTHING;
