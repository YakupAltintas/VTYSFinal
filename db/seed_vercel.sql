--
-- PostgreSQL database dump
--

\restrict 0xCJGEOFWQFMdiLDuL2EmsFhlxzvjGxpKahhbV9DzcOqcgydYCyLbrqOCGAXH6i

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: check_reservation_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.check_reservation_rules() RETURNS trigger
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


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: allergens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.allergens (
    id integer NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: allergens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.allergens ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.allergens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: dining_tables; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dining_tables (
    id integer NOT NULL,
    table_no integer NOT NULL,
    capacity integer NOT NULL,
    location character varying(50),
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT dining_tables_capacity_check CHECK ((capacity > 0))
);


--
-- Name: dining_tables_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.dining_tables ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.dining_tables_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: menu_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_categories (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    display_order integer DEFAULT 0 NOT NULL
);


--
-- Name: menu_categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.menu_categories ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.menu_categories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: menu_item_allergens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_allergens (
    menu_item_id integer NOT NULL,
    allergen_id integer NOT NULL
);


--
-- Name: menu_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_items (
    id integer NOT NULL,
    category_id integer NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    price numeric(10,2) NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    CONSTRAINT menu_items_price_check CHECK ((price >= (0)::numeric))
);


--
-- Name: menu_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.menu_items ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.menu_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: notification_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification_logs (
    id integer NOT NULL,
    reservation_id integer NOT NULL,
    type character varying(30) NOT NULL,
    message text NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);


--
-- Name: notification_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.notification_logs ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.notification_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reservations (
    id integer NOT NULL,
    user_id integer NOT NULL,
    table_id integer NOT NULL,
    start_at timestamp without time zone NOT NULL,
    end_at timestamp without time zone NOT NULL,
    party_size integer NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    occasion_note character varying(255),
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT reservations_check CHECK ((end_at > start_at)),
    CONSTRAINT reservations_party_size_check CHECK ((party_size > 0)),
    CONSTRAINT reservations_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'confirmed'::character varying, 'completed'::character varying, 'cancelled'::character varying, 'no_show'::character varying])::text[])))
);


--
-- Name: reservations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.reservations ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.reservations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: restaurant_hours; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.restaurant_hours (
    id integer NOT NULL,
    day_of_week smallint NOT NULL,
    open_time time without time zone,
    close_time time without time zone,
    is_closed boolean DEFAULT false NOT NULL,
    CONSTRAINT restaurant_hours_check CHECK ((is_closed OR ((open_time IS NOT NULL) AND (close_time IS NOT NULL) AND (open_time < close_time)))),
    CONSTRAINT restaurant_hours_day_of_week_check CHECK (((day_of_week >= 0) AND (day_of_week <= 6)))
);


--
-- Name: restaurant_hours_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.restaurant_hours ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.restaurant_hours_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    full_name character varying(100) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    phone character varying(20),
    role character varying(20) DEFAULT 'customer'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT now() NOT NULL,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['customer'::character varying, 'admin'::character varying])::text[])))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.users ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Data for Name: allergens; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (1, 'Gluten');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (2, 'Kabuklu deniz ürünleri');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (3, 'Yumurta');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (4, 'Balık');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (5, 'Yer fıstığı');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (6, 'Soya');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (7, 'Süt');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (8, 'Sert kabuklu yemişler');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (9, 'Kereviz');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (10, 'Hardal');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (11, 'Susam');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (12, 'Sülfit');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (13, 'Acı bakla');
INSERT INTO public.allergens OVERRIDING SYSTEM VALUE VALUES (14, 'Yumuşakçalar');


--
-- Data for Name: dining_tables; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (1, 1, 2, 'cam kenarı', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (2, 2, 2, 'cam kenarı', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (3, 3, 4, 'salon', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (4, 4, 4, 'salon', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (5, 5, 6, 'salon', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (6, 6, 4, 'teras', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (7, 7, 8, 'teras', true);
INSERT INTO public.dining_tables OVERRIDING SYSTEM VALUE VALUES (8, 8, 2, 'bar önü', false);


--
-- Data for Name: menu_categories; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.menu_categories OVERRIDING SYSTEM VALUE VALUES (1, 'Başlangıçlar', 1);
INSERT INTO public.menu_categories OVERRIDING SYSTEM VALUE VALUES (2, 'Ana Yemekler', 2);
INSERT INTO public.menu_categories OVERRIDING SYSTEM VALUE VALUES (3, 'Salatalar', 3);
INSERT INTO public.menu_categories OVERRIDING SYSTEM VALUE VALUES (4, 'Tatlılar', 4);
INSERT INTO public.menu_categories OVERRIDING SYSTEM VALUE VALUES (5, 'İçecekler', 5);


--
-- Data for Name: menu_item_allergens; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.menu_item_allergens VALUES (11, 1);
INSERT INTO public.menu_item_allergens VALUES (9, 1);
INSERT INTO public.menu_item_allergens VALUES (7, 1);
INSERT INTO public.menu_item_allergens VALUES (4, 1);
INSERT INTO public.menu_item_allergens VALUES (3, 1);
INSERT INTO public.menu_item_allergens VALUES (1, 1);
INSERT INTO public.menu_item_allergens VALUES (9, 3);
INSERT INTO public.menu_item_allergens VALUES (7, 3);
INSERT INTO public.menu_item_allergens VALUES (4, 3);
INSERT INTO public.menu_item_allergens VALUES (1, 9);
INSERT INTO public.menu_item_allergens VALUES (9, 10);
INSERT INTO public.menu_item_allergens VALUES (2, 11);


--
-- Data for Name: menu_items; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (1, 1, 'Mercimek Çorbası', 'Limon ve kıtır ekmek ile', 120.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (2, 1, 'Humus', 'Nohut, tahin, zeytinyağı', 150.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (3, 1, 'Kalamar Tava', 'Tarator sos ile', 280.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (4, 2, 'Izgara Köfte', 'Pilav ve közlenmiş biber ile', 390.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (5, 2, 'Tavuk Şiş', 'Bulgur pilavı ve salata ile', 340.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (6, 2, 'Levrek Izgara', 'Roka ve limon ile', 520.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (7, 2, 'Mantı', 'Yoğurt ve tereyağlı sos ile', 310.00, false);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (8, 3, 'Çoban Salata', 'Domates, salatalık, biber, soğan', 140.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (9, 3, 'Sezar Salata', 'Tavuk, parmesan, kruton', 260.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (10, 4, 'Fırın Sütlaç', 'Geleneksel tarif', 130.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (11, 4, 'Baklava', 'Antep fıstıklı, 4 dilim', 220.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (12, 5, 'Ayran', NULL, 45.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (13, 5, 'Türk Kahvesi', NULL, 80.00, true);
INSERT INTO public.menu_items OVERRIDING SYSTEM VALUE VALUES (14, 5, 'Taze Portakal Suyu', NULL, 95.00, true);


--
-- Data for Name: notification_logs; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (1, 1, 'confirmed', 'Sayın Ayşe Yılmaz, 3 numaralı masa için 15.10.2026 19:00 rezervasyonunuz onaylandı.', '2026-10-12 14:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (2, 1, 'created', 'Sayın Ayşe Yılmaz, 3 numaralı masa için 15.10.2026 19:00 rezervasyonunuz alındı.', '2026-10-12 12:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (3, 2, 'confirmed', 'Sayın Mehmet Kaya, 1 numaralı masa için 15.10.2026 20:00 rezervasyonunuz onaylandı.', '2026-10-14 11:30:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (4, 2, 'created', 'Sayın Mehmet Kaya, 1 numaralı masa için 15.10.2026 20:00 rezervasyonunuz alındı.', '2026-10-14 09:30:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (5, 3, 'confirmed', 'Sayın Zeynep Demir, 5 numaralı masa için 16.10.2026 13:00 rezervasyonunuz onaylandı.', '2026-10-13 18:45:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (6, 3, 'created', 'Sayın Zeynep Demir, 5 numaralı masa için 16.10.2026 13:00 rezervasyonunuz alındı.', '2026-10-13 16:45:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (7, 4, 'no_show', 'Sayın Can Öztürk, 2 numaralı masa için 17.10.2026 19:30 rezervasyonuna gelinmedi.', '2026-10-17 11:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (8, 4, 'created', 'Sayın Can Öztürk, 2 numaralı masa için 17.10.2026 19:30 rezervasyonunuz alındı.', '2026-10-16 11:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (9, 5, 'cancelled', 'Sayın Ayşe Yılmaz, 6 numaralı masa için 18.10.2026 18:00 rezervasyonunuz iptal edildi.', '2026-10-18 14:20:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (10, 5, 'created', 'Sayın Ayşe Yılmaz, 6 numaralı masa için 18.10.2026 18:00 rezervasyonunuz alındı.', '2026-10-17 14:20:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (11, 6, 'confirmed', 'Sayın Mehmet Kaya, 7 numaralı masa için 19.10.2026 20:00 rezervasyonunuz onaylandı.', '2026-10-15 12:10:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (12, 6, 'created', 'Sayın Mehmet Kaya, 7 numaralı masa için 19.10.2026 20:00 rezervasyonunuz alındı.', '2026-10-15 10:10:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (13, 7, 'confirmed', 'Sayın Zeynep Demir, 4 numaralı masa için 20.10.2026 12:30 rezervasyonunuz onaylandı.', '2026-10-19 20:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (14, 7, 'created', 'Sayın Zeynep Demir, 4 numaralı masa için 20.10.2026 12:30 rezervasyonunuz alındı.', '2026-10-19 18:00:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (15, 8, 'confirmed', 'Sayın Can Öztürk, 3 numaralı masa için 21.10.2026 19:00 rezervasyonunuz onaylandı.', '2026-10-20 22:15:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (16, 8, 'created', 'Sayın Can Öztürk, 3 numaralı masa için 21.10.2026 19:00 rezervasyonunuz alındı.', '2026-10-20 20:15:00');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (17, 9, 'confirmed', 'Sayın Ayşe Yılmaz, 1 numaralı masa için 23.10.2026 19:00 rezervasyonunuz onaylandı.', '2026-10-22 12:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (18, 9, 'created', 'Sayın Ayşe Yılmaz, 1 numaralı masa için 23.10.2026 19:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (19, 10, 'created', 'Sayın Mehmet Kaya, 3 numaralı masa için 23.10.2026 19:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (20, 11, 'confirmed', 'Sayın Zeynep Demir, 5 numaralı masa için 23.10.2026 20:00 rezervasyonunuz onaylandı.', '2026-10-22 12:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (21, 11, 'created', 'Sayın Zeynep Demir, 5 numaralı masa için 23.10.2026 20:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (22, 12, 'cancelled', 'Sayın Can Öztürk, 1 numaralı masa için 23.10.2026 19:30 rezervasyonunuz iptal edildi.', '2026-10-23 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (23, 12, 'created', 'Sayın Can Öztürk, 1 numaralı masa için 23.10.2026 19:30 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (24, 13, 'created', 'Sayın Can Öztürk, 6 numaralı masa için 24.10.2026 13:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (25, 14, 'confirmed', 'Sayın Ayşe Yılmaz, 7 numaralı masa için 25.10.2026 20:00 rezervasyonunuz onaylandı.', '2026-10-22 12:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (26, 14, 'created', 'Sayın Ayşe Yılmaz, 7 numaralı masa için 25.10.2026 20:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');
INSERT INTO public.notification_logs OVERRIDING SYSTEM VALUE VALUES (27, 15, 'created', 'Sayın Mehmet Kaya, 2 numaralı masa için 27.10.2026 12:00 rezervasyonunuz alındı.', '2026-10-22 10:50:12.021344');


--
-- Data for Name: reservations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (1, 2, 3, '2026-10-15 19:00:00', '2026-10-15 21:00:00', 4, 'completed', 'Doğum günü', '2026-10-12 12:00:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (2, 3, 1, '2026-10-15 20:00:00', '2026-10-15 22:00:00', 2, 'completed', NULL, '2026-10-14 09:30:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (3, 4, 5, '2026-10-16 13:00:00', '2026-10-16 15:00:00', 5, 'completed', 'İş yemeği', '2026-10-13 16:45:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (4, 5, 2, '2026-10-17 19:30:00', '2026-10-17 21:00:00', 2, 'no_show', NULL, '2026-10-16 11:00:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (5, 2, 6, '2026-10-18 18:00:00', '2026-10-18 20:00:00', 3, 'cancelled', NULL, '2026-10-17 14:20:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (6, 3, 7, '2026-10-19 20:00:00', '2026-10-19 22:30:00', 8, 'completed', 'Yıldönümü', '2026-10-15 10:10:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (7, 4, 4, '2026-10-20 12:30:00', '2026-10-20 14:00:00', 4, 'completed', NULL, '2026-10-19 18:00:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (8, 5, 3, '2026-10-21 19:00:00', '2026-10-21 21:00:00', 3, 'completed', NULL, '2026-10-20 20:15:00');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (9, 2, 1, '2026-10-23 19:00:00', '2026-10-23 21:00:00', 2, 'confirmed', 'Evlilik teklifi', '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (10, 3, 3, '2026-10-23 19:00:00', '2026-10-23 21:00:00', 4, 'pending', NULL, '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (11, 4, 5, '2026-10-23 20:00:00', '2026-10-23 22:00:00', 6, 'confirmed', 'Doğum günü', '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (12, 5, 1, '2026-10-23 19:30:00', '2026-10-23 20:30:00', 2, 'cancelled', NULL, '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (13, 5, 6, '2026-10-24 13:00:00', '2026-10-24 14:30:00', 3, 'pending', NULL, '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (14, 2, 7, '2026-10-25 20:00:00', '2026-10-25 23:00:00', 7, 'confirmed', 'Mezuniyet kutlaması', '2026-10-22 10:50:12.021344');
INSERT INTO public.reservations OVERRIDING SYSTEM VALUE VALUES (15, 3, 2, '2026-10-27 12:00:00', '2026-10-27 13:30:00', 1, 'pending', NULL, '2026-10-22 10:50:12.021344');


--
-- Data for Name: restaurant_hours; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (1, 0, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (3, 2, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (4, 3, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (5, 4, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (6, 5, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (7, 6, '11:00:00', '23:00:00', false);
INSERT INTO public.restaurant_hours OVERRIDING SYSTEM VALUE VALUES (2, 1, '11:00:00', '23:00:00', false);


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.users OVERRIDING SYSTEM VALUE VALUES (3, 'Mehmet Kaya', 'mehmet@test.com', '$2a$10$sDH6I1YzA9Xfmqs.qjF41u7ecAM09CdoEFtUP.IXtGofTjPCAIqOS', '05552223344', 'customer', '2026-10-22 10:50:12.021344');
INSERT INTO public.users OVERRIDING SYSTEM VALUE VALUES (4, 'Zeynep Demir', 'zeynep@test.com', '$2a$10$jqZpQj7Yv/1RdDrj7a6j/ulbkHHae72Z7qWYjcy6OnHmXTlkjxjxK', '05553334455', 'customer', '2026-10-22 10:50:12.021344');
INSERT INTO public.users OVERRIDING SYSTEM VALUE VALUES (5, 'Can Öztürk', 'can@test.com', '$2a$10$xMNXYgVSmnI66WwKoPyrveZKm82xel35RYt8iZQJwdsvQjxt0S9Py', NULL, 'customer', '2026-10-22 10:50:12.021344');
INSERT INTO public.users OVERRIDING SYSTEM VALUE VALUES (1, 'Admin Kullanıcı', 'admin@restoran.test', '$2a$10$L7dglX4t0bSOkCqGINhdEeUNlku9ql6TzOcOZ7r3riALNRihHrUmy', '05550000000', 'admin', '2026-10-22 10:50:12.021344');
INSERT INTO public.users OVERRIDING SYSTEM VALUE VALUES (2, 'Ayşe Yılmaz', 'ayse@test.com', '$2a$10$WZXg6/zNcQlIkEcMkEEzce.QHHZlO3k8LdPDcOmWDtxnsftqRaBJe', '05551112233', 'customer', '2026-10-22 10:50:12.021344');


--
-- Name: allergens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.allergens_id_seq', 14, true);


--
-- Name: dining_tables_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.dining_tables_id_seq', 14, true);


--
-- Name: menu_categories_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.menu_categories_id_seq', 8, true);


--
-- Name: menu_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.menu_items_id_seq', 17, true);


--
-- Name: notification_logs_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.notification_logs_id_seq', 41, true);


--
-- Name: reservations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.reservations_id_seq', 67, true);


--
-- Name: restaurant_hours_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.restaurant_hours_id_seq', 13, true);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.users_id_seq', 10, true);


--
-- Name: allergens allergens_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allergens
    ADD CONSTRAINT allergens_name_key UNIQUE (name);


--
-- Name: allergens allergens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allergens
    ADD CONSTRAINT allergens_pkey PRIMARY KEY (id);


--
-- Name: dining_tables dining_tables_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_tables
    ADD CONSTRAINT dining_tables_pkey PRIMARY KEY (id);


--
-- Name: dining_tables dining_tables_table_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_tables
    ADD CONSTRAINT dining_tables_table_no_key UNIQUE (table_no);


--
-- Name: menu_categories menu_categories_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_categories
    ADD CONSTRAINT menu_categories_name_key UNIQUE (name);


--
-- Name: menu_categories menu_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_categories
    ADD CONSTRAINT menu_categories_pkey PRIMARY KEY (id);


--
-- Name: menu_item_allergens menu_item_allergens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_allergens
    ADD CONSTRAINT menu_item_allergens_pkey PRIMARY KEY (menu_item_id, allergen_id);


--
-- Name: menu_items menu_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_items
    ADD CONSTRAINT menu_items_pkey PRIMARY KEY (id);


--
-- Name: reservations no_double_booking; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT no_double_booking EXCLUDE USING gist (table_id WITH =, tsrange(start_at, end_at) WITH &&) WHERE (((status)::text = ANY ((ARRAY['pending'::character varying, 'confirmed'::character varying])::text[])));


--
-- Name: notification_logs notification_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_logs
    ADD CONSTRAINT notification_logs_pkey PRIMARY KEY (id);


--
-- Name: reservations reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (id);


--
-- Name: restaurant_hours restaurant_hours_day_of_week_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restaurant_hours
    ADD CONSTRAINT restaurant_hours_day_of_week_key UNIQUE (day_of_week);


--
-- Name: restaurant_hours restaurant_hours_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.restaurant_hours
    ADD CONSTRAINT restaurant_hours_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: idx_menu_items_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_items_category ON public.menu_items USING btree (category_id);


--
-- Name: idx_notification_logs_reservation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notification_logs_reservation ON public.notification_logs USING btree (reservation_id);


--
-- Name: idx_reservations_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_start ON public.reservations USING btree (start_at);


--
-- Name: idx_reservations_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reservations_user ON public.reservations USING btree (user_id);


--
-- Name: reservations trg_reservation_rules; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_reservation_rules BEFORE INSERT OR UPDATE ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.check_reservation_rules();


--
-- Name: menu_item_allergens menu_item_allergens_allergen_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_allergens
    ADD CONSTRAINT menu_item_allergens_allergen_id_fkey FOREIGN KEY (allergen_id) REFERENCES public.allergens(id) ON DELETE CASCADE;


--
-- Name: menu_item_allergens menu_item_allergens_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_allergens
    ADD CONSTRAINT menu_item_allergens_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_items(id) ON DELETE CASCADE;


--
-- Name: menu_items menu_items_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_items
    ADD CONSTRAINT menu_items_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.menu_categories(id) ON DELETE RESTRICT;


--
-- Name: notification_logs notification_logs_reservation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification_logs
    ADD CONSTRAINT notification_logs_reservation_id_fkey FOREIGN KEY (reservation_id) REFERENCES public.reservations(id) ON DELETE CASCADE;


--
-- Name: reservations reservations_table_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_table_id_fkey FOREIGN KEY (table_id) REFERENCES public.dining_tables(id) ON DELETE RESTRICT;


--
-- Name: reservations reservations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 0xCJGEOFWQFMdiLDuL2EmsFhlxzvjGxpKahhbV9DzcOqcgydYCyLbrqOCGAXH6i

