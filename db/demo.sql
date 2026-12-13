-- ============================================================================
--  Canlı SQL demosu (restoran_db) · sunumda .\demo.ps1 ile çalıştırılır
--  Her şey tek bir transaction içinde yapılır ve sonunda ROLLBACK edilir:
--  veritabanı demodan önceki haliyle kalır, demo istenildiği kadar tekrarlanabilir.
--  Kırmızı çıkan hatalar BEKLENEN davranıştır (kuralların veritabanında korunduğunu gösterir).
-- ============================================================================
\encoding UTF8
\pset pager off
\pset border 2
\set ON_ERROR_ROLLBACK on
\set QUIET on
BEGIN;
\set QUIET off

\echo
\echo '=== 1) Şema: 9 tablo ve rezervasyon tablosundaki kısıtlar ==='
SELECT table_name AS tablo,
       (SELECT count(*) FROM information_schema.columns c WHERE c.table_name = t.table_name) AS sutun
  FROM information_schema.tables t
 WHERE table_schema = 'public' ORDER BY 1;
SELECT conname AS kisit, pg_get_constraintdef(oid) AS tanim
  FROM pg_constraint WHERE conrelid = 'reservations'::regclass AND contype <> 'n' ORDER BY contype, conname;
SELECT tgname AS tetikleyici, pg_get_triggerdef(oid) AS tanim
  FROM pg_trigger WHERE tgrelid = 'reservations'::regclass AND NOT tgisinternal;

\echo
\echo '=== 2) Müsait masa araması (NOT EXISTS): 15.01.2027 Cuma 19:00-21:00, 4 kişi ==='
SELECT t.table_no AS masa, t.capacity AS kapasite, t.location AS konum
  FROM dining_tables t
 WHERE t.is_active AND t.capacity >= 4
   AND NOT EXISTS (SELECT 1 FROM reservations r
                    WHERE r.table_id = t.id AND r.status IN ('pending','confirmed')
                      AND tsrange(r.start_at, r.end_at) && tsrange('2027-01-15 19:00', '2027-01-15 21:00'))
 ORDER BY t.capacity, t.table_no;

\echo
\echo '=== 3) Ayşe Yılmaz, Masa 3 için 19:00-21:00 rezervasyonu yapar -> BAŞARILI ==='
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size, occasion_note)
VALUES (2, 3, '2027-01-15 19:00', '2027-01-15 21:00', 4, 'Doğum günü')
RETURNING id, table_id AS masa_id, start_at, end_at, status;

\echo
\echo '>>> 4) Mehmet Kaya AYNI MASAYA 20:00-22:00 ister -> no_double_booking (EXCLUDE) ENGELLER'
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (3, 3, '2027-01-15 20:00', '2027-01-15 22:00', 2);

\echo
\echo '=== 5) Bitişik saat (21:00-23:00) çakışma sayılmaz: aralıklar [başlangıç, bitiş) -> BAŞARILI ==='
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (3, 3, '2027-01-15 21:00', '2027-01-15 23:00', 2)
RETURNING id, start_at, end_at, status;

\echo
\echo '>>> 6) Tetikleyici kuralları (trg_reservation_rules -> check_reservation_rules())'
\echo '    a) 2 kişilik masaya 5 kişi:'
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (4, 1, '2027-01-15 13:00', '2027-01-15 15:00', 5);
\echo '    b) Pasif masa (Masa 8):'
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (4, 8, '2027-01-15 13:00', '2027-01-15 15:00', 2);
\echo '    c) Çalışma saati dışında (22:30-00:30):'
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (4, 4, '2027-01-15 22:30', '2027-01-16 00:30', 2);
\echo '    d) Geçmiş zaman:'
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size)
VALUES (4, 4, '2026-01-15 19:00', '2026-01-15 21:00', 2);

\echo
\echo '>>> 7) Saat değiştirme (UPDATE) de aynı kontrolden geçer: Ayşe saatini 20:00 olarak değiştirmek ister -> ENGELLENİR'
UPDATE reservations SET start_at = '2027-01-15 20:00', end_at = '2027-01-15 22:00'
 WHERE table_id = 3 AND start_at = '2027-01-15 19:00';

\echo
\echo '=== 8) Durum makinesi: Ayşe iptal eder (pending -> cancelled), Zeynep aynı saati alır -> BAŞARILI ==='
UPDATE reservations SET status = 'cancelled'
 WHERE table_id = 3 AND start_at = '2027-01-15 19:00' RETURNING id, status;
INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size, status)
VALUES (4, 3, '2027-01-15 19:00', '2027-01-15 21:00', 3, 'confirmed')
RETURNING id, user_id, start_at, status;

\echo
\echo '=== 9) 15.01.2027 masa durumu (JOIN) ==='
SELECT t.table_no AS masa, u.full_name AS musteri, to_char(r.start_at, 'HH24:MI') || '-' || to_char(r.end_at, 'HH24:MI') AS saat,
       r.party_size AS kisi, r.status AS durum, COALESCE(r.occasion_note, '') AS not_
  FROM reservations r JOIN users u ON u.id = r.user_id JOIN dining_tables t ON t.id = r.table_id
 WHERE r.start_at::date = '2027-01-15' ORDER BY t.table_no, r.start_at;

\echo
\echo '=== 10) Günlük yoğunluk raporu (JOIN + GROUP BY + aggregate) ==='
SELECT r.start_at::date AS gun, COUNT(*) AS rezervasyon_sayisi, SUM(r.party_size) AS toplam_kisi
  FROM reservations r JOIN dining_tables t ON t.id = r.table_id
 WHERE r.status IN ('confirmed','completed')
 GROUP BY r.start_at::date ORDER BY gun;

\echo
\echo '=== 11) N:N ilişki: ürünler ve alerjenleri (menu_item_allergens) ==='
SELECT c.name AS kategori, i.name AS urun, i.price AS fiyat, COALESCE(string_agg(a.name, ', ' ORDER BY a.name), '-') AS alerjenler
  FROM menu_items i JOIN menu_categories c ON c.id = i.category_id
  LEFT JOIN menu_item_allergens m ON m.menu_item_id = i.id LEFT JOIN allergens a ON a.id = m.allergen_id
 GROUP BY c.display_order, c.name, i.id ORDER BY c.display_order, i.name;

\set QUIET on
ROLLBACK;
\set QUIET off
\echo
\echo '=== Demo bitti: tüm değişiklikler geri alındı (ROLLBACK), veritabanı ilk halinde. ==='
