-- 001: Türkçe karakter düzeltmesi
-- Alerjen adları ve check_reservation_rules() içindeki hata mesajları veritabanına
-- yanlış istemci kodlamasıyla yazıldığı için bozuk görünüyordu ("SÃ¼t" gibi).
-- Mantık değişmedi; yalnızca metinler düzeltildi.
-- Çalıştırma: psql -U postgres -h localhost -d restoran_db -f db/migrations/001_turkce_karakter_duzeltmesi.sql
\encoding UTF8
BEGIN;

UPDATE allergens AS a SET name = v.name
FROM (VALUES
  (1, 'Gluten'), (2, 'Kabuklu deniz ürünleri'), (3, 'Yumurta'), (4, 'Balık'),
  (5, 'Yer fıstığı'), (6, 'Soya'), (7, 'Süt'), (8, 'Sert kabuklu yemişler'),
  (9, 'Kereviz'), (10, 'Hardal'), (11, 'Susam'), (12, 'Sülfit'),
  (13, 'Acı bakla'), (14, 'Yumuşakçalar')
) AS v(id, name)
WHERE a.id = v.id;

CREATE OR REPLACE FUNCTION public.check_reservation_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_capacity integer;
    v_active   boolean;
    v_hours    restaurant_hours%ROWTYPE;
BEGIN
    SELECT capacity, is_active INTO v_capacity, v_active
    FROM dining_tables WHERE id = NEW.table_id;

    IF NOT v_active THEN
        RAISE EXCEPTION 'Masa aktif değil' USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.party_size > v_capacity THEN
        RAISE EXCEPTION 'Kişi sayısı (%) masa kapasitesini (%) aşıyor', NEW.party_size, v_capacity
            USING ERRCODE = 'check_violation';
    END IF;

    -- Zaman yalnızca yeni kayıtta veya saat/masa değiştirildiğinde kontrol edilir
    IF TG_OP = 'INSERT' OR NEW.start_at <> OLD.start_at OR NEW.end_at <> OLD.end_at
       OR NEW.table_id <> OLD.table_id THEN

        IF NEW.start_at < now() THEN
            RAISE EXCEPTION 'Geçmiş zamana rezervasyon yapılamaz' USING ERRCODE = 'check_violation';
        END IF;

        SELECT * INTO v_hours
        FROM restaurant_hours WHERE day_of_week = EXTRACT(DOW FROM NEW.start_at);

        IF NOT FOUND OR v_hours.is_closed
           OR NEW.start_at::date <> NEW.end_at::date
           OR NEW.start_at::time < v_hours.open_time
           OR NEW.end_at::time   > v_hours.close_time THEN
            RAISE EXCEPTION 'Rezervasyon çalışma saatleri dışında' USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

COMMIT;

SELECT string_agg(name, ', ' ORDER BY id) AS alerjenler FROM allergens;
