-- 002: check_reservation_rules() düzeltmesi (tekrar çalıştırılabilir)
-- 1) Masa aktifliği ve kapasite artık yalnızca yeni kayıtta veya masa / kişi sayısı / saat değiştiğinde
--    kontrol edilir. Önceden yalnızca durum değişikliği (iptal, tamamlandı, gelmedi) de engelleniyordu:
--    masa pasif yapılınca ya da kapasitesi düşürülünce rezervasyonlar iptal edilemez hale geliyordu.
-- 2) "Geçmiş zaman" kontrolü bağlantının saat dilimine bağlı değil: her zaman Türkiye saatiyle.
-- 3) Olmayan masa için anlaşılır hata.
CREATE OR REPLACE FUNCTION public.check_reservation_rules() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_capacity integer;
    v_active   boolean;
    v_hours    restaurant_hours%ROWTYPE;
BEGIN
    -- Yalnızca yeni kayıtta veya saat / masa / kişi sayısı değiştirildiğinde kontrol edilir;
    -- salt durum değişikliği (iptal, tamamlandı, gelmedi) her zaman yapılabilir.
    IF TG_OP = 'INSERT' OR NEW.start_at <> OLD.start_at OR NEW.end_at <> OLD.end_at
       OR NEW.table_id <> OLD.table_id OR NEW.party_size <> OLD.party_size THEN

        SELECT capacity, is_active INTO v_capacity, v_active
        FROM dining_tables WHERE id = NEW.table_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Masa bulunamadı' USING ERRCODE = 'check_violation';
        END IF;

        IF NOT v_active THEN
            RAISE EXCEPTION 'Masa aktif değil' USING ERRCODE = 'check_violation';
        END IF;

        IF NEW.party_size > v_capacity THEN
            RAISE EXCEPTION 'Kişi sayısı (%) masa kapasitesini (%) aşıyor', NEW.party_size, v_capacity
                USING ERRCODE = 'check_violation';
        END IF;

        IF NEW.start_at < (now() AT TIME ZONE 'Europe/Istanbul') THEN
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
$$;
