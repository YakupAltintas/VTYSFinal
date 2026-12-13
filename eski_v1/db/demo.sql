-- =====================================================================
-- Restoran Rezervasyon Sistemi: CANLI DEMO
-- Çalıştırma:  psql -U postgres -d restoran -f db/demo.sql
-- Tekrar çalıştırılabilir: demo gününün (2027-01-15) rezervasyonları başta silinir.
-- ADIM 3'TEKİ HATA BEKLENEN DAVRANIŞTIR (çakışma engellendi).
-- =====================================================================
\encoding UTF8
\pset pager off
\pset border 2
\pset null '-'

\echo '>>> Hazırlık: önceki demo kayıtları temizleniyor'
DELETE FROM notification_log WHERE reservation_id IN (SELECT id FROM reservations WHERE starts_at::date = '2027-01-15');
DELETE FROM reservations WHERE starts_at::date = '2027-01-15';

\echo ''
\echo '=== ŞEMA: reservations tablosu ve kısıtları (EXCLUDE dahil) ==='
\d reservations

\echo ''
\echo '=== ADIM 1: Örnek veri (kullanıcı, kategori, ürün) + listeleme ==='
INSERT INTO users(name,email,password_hash) VALUES
  ('Ayşe Demir','ayse@ornek.com','demo-hash'),
  ('Mehmet Kaya','mehmet@ornek.com','demo-hash')
ON CONFLICT (email) DO NOTHING;

INSERT INTO menu_categories(name,sort_order) VALUES ('Başlangıçlar',1),('Ana Yemekler',2),('Tatlılar',3)
ON CONFLICT (name) DO NOTHING;

INSERT INTO menu_items(category_id,name,description,price)
SELECT c.id, v.name, v.descr, v.price
FROM (VALUES
  ('Başlangıçlar','Mercimek Çorbası','Limon ve kıtır ekmekle',90),
  ('Ana Yemekler','Izgara Köfte','Piyaz ve közlenmiş biberle',320),
  ('Ana Yemekler','Tavuk Şiş','Bulgur pilavıyla',280),
  ('Tatlılar','Fırın Sütlaç','Ev yapımı',110)
) AS v(cat,name,descr,price)
JOIN menu_categories c ON c.name = v.cat
WHERE NOT EXISTS (SELECT 1 FROM menu_items i WHERE i.name = v.name);

SELECT id, label AS masa, capacity AS kapasite FROM tables ORDER BY id;
SELECT c.name AS kategori, i.name AS urun, i.price AS fiyat
FROM menu_items i JOIN menu_categories c ON c.id = i.category_id ORDER BY c.sort_order, i.id;

\echo ''
\echo '=== ADIM 2: M3 masası, 15.01.2027 19:00-21:00 (BAŞARILI olmalı) ==='
INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests,special_note)
SELECT u.id, t.id, '2027-01-15 19:00', '2027-01-15 21:00', 4, 'Doğum günü - pasta getirilecek'
FROM users u, tables t WHERE u.email='ayse@ornek.com' AND t.label='M3'
RETURNING id, starts_at, ends_at, guests, special_note;

\echo ''
\echo '=== ADIM 3: AYNI masa M3, 20:00-22:00 (HATA vermeli: no_overlap) ==='
INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests)
SELECT u.id, t.id, '2027-01-15 20:00', '2027-01-15 22:00', 2
FROM users u, tables t WHERE u.email='mehmet@ornek.com' AND t.label='M3';

\echo ''
\echo '=== ADIM 4: FARKLI masa M4, aynı saat 20:00-22:00 (BAŞARILI olmalı) ==='
INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests)
SELECT u.id, t.id, '2027-01-15 20:00', '2027-01-15 22:00', 3
FROM users u, tables t WHERE u.email='mehmet@ornek.com' AND t.label='M4'
RETURNING id, table_id, starts_at, ends_at;

\echo ''
\echo '=== ADIM 5: M3, 21:00-23:00, ilkinin hemen ardından (BAŞARILI: [) aralık, sınır çakışma sayılmaz) ==='
INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests)
SELECT u.id, t.id, '2027-01-15 21:00', '2027-01-15 23:00', 2
FROM users u, tables t WHERE u.email='ayse@ornek.com' AND t.label='M3'
RETURNING id, starts_at, ends_at;

\echo ''
\echo '=== ADIM 6: 21:00 rezervasyonunu İPTAL et, aynı slotu başka müşteri alsın (BAŞARILI) ==='
UPDATE reservations SET status='cancelled'
WHERE table_id=(SELECT id FROM tables WHERE label='M3') AND starts_at='2027-01-15 21:00' AND status='confirmed'
RETURNING id, status;

INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests)
SELECT u.id, t.id, '2027-01-15 21:00', '2027-01-15 23:00', 2
FROM users u, tables t WHERE u.email='mehmet@ornek.com' AND t.label='M3'
RETURNING id, starts_at, status;

\echo ''
\echo '=== ADIM 7: Müsait masa sorgusu: 15.01.2027 20:00, 4 kişi (M3 ve M4 listede OLMAMALI) ==='
SELECT t.label AS masa, t.capacity AS kapasite
FROM tables t
WHERE t.capacity >= 4
  AND NOT EXISTS (
    SELECT 1 FROM reservations r
    WHERE r.table_id = t.id AND r.status = 'confirmed'
      AND tsrange(r.starts_at, r.ends_at) && tsrange('2027-01-15 20:00', '2027-01-15 22:00'))
ORDER BY t.capacity, t.id;

\echo ''
\echo '=== ADIM 8: Çalışma saatleri ve saat dışı kontrolü (02:00 ve 22:00 -> false) ==='
SELECT day_of_week AS gun, open_time AS acilis, close_time AS kapanis, is_closed AS kapali
FROM restaurant_hours ORDER BY day_of_week;

SELECT v.saat AS istenen_baslangic,
       ('2027-01-15'::date + v.saat >= '2027-01-15'::date + h.open_time
        AND '2027-01-15'::date + v.saat + interval '2 hours' <= '2027-01-15'::date + h.close_time
        AND NOT h.is_closed) AS saat_icinde_mi
FROM (VALUES ('02:00'::time), ('19:00'::time), ('22:00'::time)) AS v(saat)
JOIN restaurant_hours h ON h.day_of_week = EXTRACT(dow FROM '2027-01-15'::date);

\echo ''
\echo '=== ADIM 9: Günlük yoğunluk raporu (15.01.2027, saat bazlı) ==='
SELECT to_char(starts_at,'HH24:00') AS saat, COUNT(*) AS rezervasyon, SUM(guests) AS kisi
FROM reservations
WHERE status='confirmed' AND starts_at >= '2027-01-15' AND starts_at < '2027-01-16'
GROUP BY 1 ORDER BY 1;

\echo ''
\echo '=== ADIM 10: Ayşe Demir''in rezervasyon geçmişi ==='
SELECT r.id, t.label AS masa, r.starts_at AS baslangic, r.guests AS kisi, r.status AS durum, r.special_note AS not_
FROM reservations r JOIN tables t ON t.id=r.table_id JOIN users u ON u.id=r.user_id
WHERE u.email='ayse@ornek.com' ORDER BY r.starts_at DESC;

\echo ''
\echo '=== DEMO BİTTİ ==='
