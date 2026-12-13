# Restoran Rezervasyon ve Menü Yönetim Sistemi: Tam Proje ve Sunum Dokümanı

> Bu doküman başka bir sohbete taşınmak üzere hazırlanmıştır. Proje bağlamını, kararları, şemayı, API'yi, sunum planını ve demo senaryosunu eksiksiz içerir. Yeni sohbette ilk mesaj olarak yapıştırılabilir.

---

## 0. Durum özeti (önce bunu oku)

- **Ödev:** Üniversite veritabanı projesi, madde 20 "Restoran Rezervasyon ve Menü Yönetim Sistemi".
- **Teknoloji:** Frontend React (Vite), Backend Node.js (Express), Veritabanı PostgreSQL.
- **Yapılanlar:** Tam yığın proje iskeleti yazıldı (`restoran.zip`: `db/schema.sql`, `server/index.js`, `client/src/App.jsx` vb.), ER diyagramı (`er_diyagrami.mermaid`) ve demo betiği (`demo.sql`) hazırlandı.
- **Önemli uyarı:** Yazılan kod, bu sohbette bir PostgreSQL ortamında **çalıştırılıp test edilmedi**. Sunumdan önce kullanıcının kendi bilgisayarında denenmesi gerekir.
- **Sunum şartı (hocadan):** "Projenin kapsamını, ER diyagramını ve veritabanı şemasının **çalışan halini** göstermek." Yani odak SQL/şema; uygulama arayüzü ikincil.
- **Kullanıcının ortamı:** Windows, PowerShell (eski sürüm, `&&` desteklemiyor), PostgreSQL'in `psql` komutu PATH'te değildi (kurulu olmayabilir).
- **Kullanıcı şu an proje yazdırmak istemiyor**; sunum hazırlığı (ER diyagramı, demo, anlatım planı) istiyor.

---

## 1. Ödev tanımı (orijinal metin özeti)

**Kısa açıklama:** Tek bir restoran için masa rezervasyonu ve menü yönetiminin yapıldığı web uygulaması. Çok restoranlı sipariş/teslimat sistemlerinden farklı olarak **yemek siparişi veya kurye süreci yoktur**. Müşteriler uygun masa ve saat seçerek rezervasyon yapar, yönetici menüyü ve çalışma saatlerini düzenler. Aynı masa-saat çakışması transaction ile engellenir.

**Temel özellikler:**
1. Tek restoran için masa bazlı rezervasyon alma (sipariş/teslimat içermez)
2. Aynı masa ve saat için çakışan rezervasyonu transaction ve constraint ile engelleme
3. Müsait masa/saat arama ve rezervasyon onaylama
4. Yönetici panelinden menü kategorisi ve ürün ekleme/düzenleme
5. Çalışma saatleri dışında rezervasyon alınmasını engelleme
6. Rezervasyon iptal etme veya saatini değiştirme
7. Günlük/haftalık rezervasyon yoğunluğu raporu
8. Müşterinin geçmiş rezervasyonlarını görüntülemesi

**Şema ipucu:** ~6 tablo: `users`, `tables`, `reservations`, `menu_items`, `menu_categories`, `restaurant_hours`.

**İlişkiler:**
- User 1:N Reservation
- Table 1:N Reservation
- MenuCategory 1:N MenuItem

**Ekstra puan:** Simüle bildirim günlüğü (onay + hatırlatma) ve müşterinin özel gün notu (doğum günü vb.).

---

## 2. Proje kapsamı

### Kapsam içi
| Rol | Yapabildikleri |
|---|---|
| Ziyaretçi | Menüyü görme, müsait masa arama |
| Müşteri | Kayıt/giriş, masa arama, rezervasyon yapma (özel gün notuyla), rezervasyon iptali, saat değiştirme, geçmiş + gelecek rezervasyonları görme |
| Yönetici | Menü kategorisi/ürün ekleme, fiyat düzenleme, ürün gizleme/gösterme/silme, günlük çalışma saatlerini düzenleme (kapalı gün dahil), günlük/haftalık yoğunluk raporu, tüm rezervasyonları ve bildirim günlüğünü görme |

### Kapsam dışı (bilinçli)
- Yemek siparişi, sepet, ödeme, teslimat, kurye
- Çok restoranlı yapı (tek restoran)
- Gerçek SMS/e-posta gönderimi (bildirimler yalnızca veritabanına yazılan **simülasyon**)
- Rezervasyon süresinin kullanıcı tarafından seçilmesi (sabit 2 saat)
- Zaman dilimi dönüşümü (saatler yerel saat olarak saklanır)

### Tasarım varsayımları
- Her rezervasyon **2 saat** sürer (`DURATION_H = 2`, sunucu kodunda sabit). `ends_at` sütunu olduğu için ileride değişken süreye geçilebilir.
- Başlangıç + 2 saat, o günün kapanış saatini aşmamalıdır.
- Aralıklar yarı açık düşünülür: 19:00-21:00 ile 21:00-23:00 **çakışmaz** (PostgreSQL `tsrange` varsayılanı `[)`).

---

## 3. Veritabanı şeması

### 3.1 Tablolar ve amaçları
| Tablo | Amaç | Önemli kısıtlar |
|---|---|---|
| `users` | Müşteri ve yönetici hesapları | `email` UNIQUE, `role` CHECK (`customer`/`admin`) |
| `tables` | Fiziksel masalar | `label` UNIQUE, `capacity > 0` |
| `restaurant_hours` | Haftanın her günü için açılış/kapanış | PK `day_of_week` (0=Pazar … 6=Cumartesi), `is_closed` |
| `reservations` | Rezervasyonlar | FK'ler, `ends_at > starts_at`, `guests > 0`, `status` CHECK, **EXCLUDE** constraint |
| `menu_categories` | Menü kategorileri | `name` UNIQUE |
| `menu_items` | Menü ürünleri | FK `category_id` (ON DELETE CASCADE), `price >= 0`, `is_available` |
| `notification_log` | (Ekstra) Simüle bildirim günlüğü | FK `user_id`, `reservation_id` |

### 3.2 İlişkiler (kardinalite)
- `users` **1:N** `reservations` (`reservations.user_id`)
- `tables` **1:N** `reservations` (`reservations.table_id`)
- `menu_categories` **1:N** `menu_items` (`menu_items.category_id`)
- `users` 1:N `notification_log`, `reservations` 1:N `notification_log` (ekstra)
- `restaurant_hours` hiçbir tabloya bağlı değildir; bağımsız yapılandırma tablosudur.

### 3.3 Tam şema (`db/schema.sql`)

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN('customer','admin')));

CREATE TABLE IF NOT EXISTS tables(
  id SERIAL PRIMARY KEY, label TEXT UNIQUE NOT NULL,
  capacity INT NOT NULL CHECK(capacity>0));

CREATE TABLE IF NOT EXISTS restaurant_hours(
  day_of_week INT PRIMARY KEY CHECK(day_of_week BETWEEN 0 AND 6),
  open_time TIME NOT NULL, close_time TIME NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT false);

CREATE TABLE IF NOT EXISTS reservations(
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  table_id INT NOT NULL REFERENCES tables(id),
  starts_at TIMESTAMP NOT NULL,
  ends_at TIMESTAMP NOT NULL CHECK(ends_at>starts_at),
  guests INT NOT NULL CHECK(guests>0),
  special_note TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN('confirmed','cancelled')),
  created_at TIMESTAMP DEFAULT now(),
  CONSTRAINT no_overlap EXCLUDE USING gist
    (table_id WITH =, tsrange(starts_at,ends_at) WITH &&)
    WHERE (status='confirmed'));

CREATE TABLE IF NOT EXISTS menu_categories(
  id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, sort_order INT DEFAULT 0);

CREATE TABLE IF NOT EXISTS menu_items(
  id SERIAL PRIMARY KEY,
  category_id INT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT,
  price NUMERIC(8,2) NOT NULL CHECK(price>=0),
  is_available BOOLEAN DEFAULT true);

CREATE TABLE IF NOT EXISTS notification_log(
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id),
  reservation_id INT REFERENCES reservations(id),
  type TEXT NOT NULL, message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT now());

-- Başlangıç verisi
INSERT INTO restaurant_hours SELECT d,'12:00','23:00',false FROM generate_series(0,6) d ON CONFLICT DO NOTHING;
INSERT INTO tables(label,capacity) VALUES('M1',2),('M2',2),('M3',4),('M4',4),('M5',6),('M6',8) ON CONFLICT DO NOTHING;
```

### 3.4 Çakışma engelleme: neden ve nasıl çalışır
`EXCLUDE USING gist (table_id WITH =, tsrange(starts_at,ends_at) WITH &&) WHERE (status='confirmed')` şunu söyler: *"Aynı `table_id` için, zaman aralıkları kesişen iki **onaylı** satır var olamaz."*

- `btree_gist` eklentisi, `table_id` (tamsayı, eşitlik) alanının GiST indeksinde `tsrange` ile birlikte kullanılabilmesi için gerekir.
- `&&` operatörü "aralıklar kesişiyor mu" demektir.
- `WHERE (status='confirmed')` kısmi constraint'tir: iptal edilen rezervasyon masayı bloklamaz.
- İhlalde PostgreSQL hata kodu `23P01` (`exclusion_violation`) döner; uygulama bunu HTTP 409 "Bu masa seçilen saatte dolu" mesajına çevirir.

**Üç katmanlı koruma:**
1. **Uygulama ön kontrolü:** `/api/availability` yalnızca boş masaları listeler (kullanıcı deneyimi içindir, güvenlik sağlamaz).
2. **Transaction + `SELECT ... FOR UPDATE`:** Seçilen masa satırı kilitlenir; aynı masa için eşzamanlı iki istek sıraya girer.
3. **EXCLUDE constraint:** Son ve kesin garanti. Kod hatası olsa bile veritabanı çakışmayı reddeder.

*Neden sadece kod kontrolü yetmez?* İki istek aynı milisaniyede gelirse ikisi de "masa boş" görüp insert edebilir (race condition). Constraint bunu veritabanı seviyesinde imkânsız kılar.

---

## 4. ER diyagramı

Mermaid kaynağı (`er_diyagrami.mermaid`). https://mermaid.live adresine yapıştırıp PNG/SVG alınabilir.

```mermaid
erDiagram
    users ||--o{ reservations : "yapar (1:N)"
    tables ||--o{ reservations : "rezerve edilir (1:N)"
    menu_categories ||--o{ menu_items : "içerir (1:N)"
    users ||--o{ notification_log : "alır"
    reservations ||--o{ notification_log : "üretir"

    users {
        int id PK
        text name
        text email UK
        text password_hash
        text role "customer | admin"
    }
    tables {
        int id PK
        text label UK
        int capacity
    }
    reservations {
        int id PK
        int user_id FK
        int table_id FK
        timestamp starts_at
        timestamp ends_at
        int guests
        text special_note
        text status "confirmed | cancelled"
    }
    menu_categories {
        int id PK
        text name UK
        int sort_order
    }
    menu_items {
        int id PK
        int category_id FK
        text name
        text description
        numeric price
        boolean is_available
    }
    restaurant_hours {
        int day_of_week PK "0=Pazar"
        time open_time
        time close_time
        boolean is_closed
    }
    notification_log {
        int id PK
        int user_id FK
        int reservation_id FK
        text type
        text message
    }
```

**Diyagram çizerken dikkat:** PK/FK/UK işaretlerini koy; ilişkilerde kuş ayağı (crow's foot) gösterimi kullan; `restaurant_hours` bağımsız kutu olarak kalsın; ekstra tabloyu (`notification_log`) farklı renkle işaretle; `reservations` kutusuna "EXCLUDE: aynı masa + çakışan zaman yasak" notu düş.

---

## 5. Uygulama mimarisi

```
React (Vite, :5173) --/api proxy--> Express (:3001) --pg Pool--> PostgreSQL (:5432)
```

- **Kimlik doğrulama:** JWT (1 gün), şifreler `bcryptjs` ile hash'lenir. `auth` ve `admin` ara katmanları yetkiyi denetler.
- **İlk açılışta** `admin@restoran.com` / `admin123` yöneticisi otomatik oluşturulur (yoksa).
- **Ortam değişkenleri:** `DATABASE_URL` (varsayılan `postgres://postgres:postgres@localhost:5432/restoran`), `JWT_SECRET` (varsayılan `dev-secret`, canlıda mutlaka değiştirilmeli).

### Dosya yapısı
```
restoran/
  db/schema.sql
  server/package.json, index.js
  client/package.json, vite.config.js, index.html, src/main.jsx, src/App.jsx
  README.md
```

### API uç noktaları
| Metot | Yol | Yetki | Açıklama |
|---|---|---|---|
| POST | `/api/register` | herkes | Müşteri kaydı, token döner |
| POST | `/api/login` | herkes | Giriş, token döner |
| GET | `/api/availability?date&time&guests` | herkes | Müsait masalar (saat dışıysa 400) |
| POST | `/api/reservations` | müşteri | Rezervasyon oluştur (transaction) |
| GET | `/api/reservations/mine` | müşteri | Kendi rezervasyonları (geçmiş dahil) |
| PUT | `/api/reservations/:id` | müşteri | Saat/masa değiştir (eskisini iptal + yenisini oluştur, tek transaction) |
| DELETE | `/api/reservations/:id` | müşteri/admin | İptal (bildirim yazar) |
| GET | `/api/menu` | herkes | Kategorilere göre gruplanmış menü |
| POST | `/api/admin/categories` | admin | Kategori ekle |
| POST/PUT/DELETE | `/api/admin/items[/:id]` | admin | Ürün ekle/düzenle/sil |
| GET | `/api/hours` | herkes | Çalışma saatleri |
| PUT | `/api/admin/hours/:d` | admin | Günün saatlerini güncelle |
| GET | `/api/admin/report?range=daily\|weekly&date` | admin | Yoğunluk raporu |
| GET | `/api/admin/reservations` | admin | Son 100 rezervasyon |
| GET | `/api/admin/notifications` | admin | Bildirim günlüğü |

### Rezervasyon transaction akışı (`book` fonksiyonu)
1. `BEGIN`
2. Çalışma saatini doğrula (gün kapalı mı? başlangıç ≥ açılış ve başlangıç + 2 saat ≤ kapanış mı?) → değilse 400
3. `SELECT * FROM tables WHERE id=$1 FOR UPDATE` (masa satırı kilidi)
4. Kapasite kontrolü (`guests <= capacity`) → değilse 400
5. (Saat değiştirmeyse) eski rezervasyonu `cancelled` yap
6. `INSERT INTO reservations` (bitiş = başlangıç + 2 saat)
7. `notification_log`'a 2 kayıt: onay + hatırlatma (simüle)
8. `COMMIT`; hata olursa `ROLLBACK`, `23P01` ise 409 "Bu masa seçilen saatte dolu"

Saat değiştirmede yeni slot doluysa constraint hata verir, transaction geri alınır ve **eski rezervasyon korunur**.

### Rapor mantığı
- **Günlük:** seçilen gün için saat bazlı gruplama (`to_char(starts_at,'HH24:00')`), rezervasyon sayısı ve toplam kişi.
- **Haftalık:** seçilen tarihten itibaren 7 gün, gün bazlı gruplama.
- Yalnızca `status='confirmed'` sayılır. Arayüzde yatay çubuk grafikle gösterilir.

### Çalışma saati kontrolü neden uygulama katmanında?
Saatler yönetici tarafından değiştirilen **veri**dir; sabit bir CHECK constraint ile ifade edilemez. İstenirse bir trigger ile veritabanına da taşınabilir (olası geliştirme).

---

## 6. Sunum planı

### 6.1 Slayt akışı (8 slayt, ~8-10 dk)
| # | Slayt | İçerik |
|---|---|---|
| 1 | Başlık | Proje adı, ekip, teknolojiler |
| 2 | Problem ve kapsam | Tek restoran, masa rezervasyonu; sipariş/kurye **yok** (farkı vurgula) |
| 3 | Özellikler | Müşteri / yönetici iki sütun; ekstra özellikler işaretli |
| 4 | ER diyagramı | Tam ekran diyagram; altında 3 ilişkinin tek cümlelik açıklaması |
| 5 | Veritabanı şeması | Tablo listesi, PK/FK/CHECK/EXCLUDE kısıtları |
| 6 | Çakışma engelleme | Transaction + `FOR UPDATE` + `EXCLUDE` akış çizimi |
| 7 | **Canlı demo** | `demo.sql` çalıştırılır |
| 8 | Sonuç | Yapılanlar, olası geliştirmeler |

### 6.2 Görev dağılımı (3-4 kişi)
- Kişi 1: Kapsam ve özellikler (slayt 1-3)
- Kişi 2: ER diyagramı ve ilişkiler (slayt 4-5)
- Kişi 3: Çakışma mekanizması ve canlı demo (slayt 6-7)
- Kişi 4: Sonuç ve soru-cevap (slayt 8)

### 6.3 Konuşma notları (slayt başına)
1. **Başlık:** "Tek bir restoran için masa rezervasyonu ve menü yönetimi yapan bir web uygulaması geliştirdik."
2. **Kapsam:** "Yemek siparişi ve kurye süreci bilinçli olarak dışarıda. Odak: masanın doğru saatte, çakışmasız ayrılması."
3. **Özellikler:** Müşteri: ara, rezerve et, iptal/saat değiştir, geçmiş. Yönetici: menü, saatler, rapor. Ekstra: bildirim günlüğü, özel gün notu.
4. **ER:** "Üç ana ilişki var: kullanıcı-rezervasyon, masa-rezervasyon, kategori-ürün. Çalışma saatleri bağımsız bir yapılandırma tablosu."
5. **Şema:** "Veri bütünlüğü için PK/FK, CHECK ve UNIQUE kısıtları kullandık; en önemlisi `reservations` üzerindeki EXCLUDE."
6. **Çakışma:** Üç katman (ön kontrol, transaction kilidi, constraint) ve neden sadece kodun yetmediği (race condition).
7. **Demo:** Aşağıdaki senaryo.
8. **Sonuç:** Gereksinimler karşılandı; geliştirme: değişken süre, gerçek e-posta/SMS, çalışma saati trigger'ı, çoklu masa birleştirme.

---

## 7. Canlı demo senaryosu (`demo.sql`)

Çalıştırma: `psql -U postgres -d restoran -f demo.sql`. **Adım 3'te hata vermesi beklenen davranıştır**, bu sunumun en etkili anıdır.

| Adım | Ne yapar | Beklenen sonuç |
|---|---|---|
| 1 | Örnek kullanıcı, kategori, ürün ekler; masaları ve menüyü listeler | Tablolar dolu görünür |
| 2 | M3 masası, 24.10.2026 19:00-21:00 rezervasyon | Başarılı |
| 3 | Aynı masa, 20:00-22:00 | **HATA:** `no_overlap` (exclusion violation) |
| 4 | Farklı masa (M4), aynı saat | Başarılı |
| 5 | M3, 21:00-23:00 (hemen ardından) | Başarılı (sınır çakışma sayılmaz) |
| 6 | 21:00 rezervasyonunu iptal et, aynı slotu yeniden al | Başarılı (iptal masayı serbest bırakır) |
| 7 | Müsait masa sorgusu (24.10 20:00, 4 kişi) | Dolu masalar listede yok |
| 8 | Çalışma saatleri; saat dışı kontrol örneği | `saat_icinde_mi = false` (02:00) |
| 9 | Günlük yoğunluk raporu | Saat bazlı sayılar |
| 10 | Müşterinin geçmiş rezervasyonları | İptal + aktif kayıtlar |

**Demoyu tekrarlamadan önce temizlik:**
```sql
TRUNCATE reservations, notification_log RESTART IDENTITY CASCADE;
DELETE FROM menu_items; DELETE FROM menu_categories;
```
(Kullanıcı eklemeleri `ON CONFLICT DO NOTHING` olduğu için tekrar çalıştırılabilir; ürün eklemeleri çoğalabilir, o yüzden yukarıdaki silme önerilir.)

---

## 8. Kurulum (Windows PowerShell)

Kullanıcının karşılaştığı sorunlar: (1) eski PowerShell `&&` desteklemiyor, komutlar ayrı satırlarda verilmeli; (2) `psql` PATH'te değildi.

```powershell
# PostgreSQL kurulu mu?
Get-ChildItem "C:\Program Files\PostgreSQL" -ErrorAction SilentlyContinue
# Kurulu değilse: https://www.postgresql.org/download/windows/ adresinden kur,
# PowerShell'i kapatıp yeniden aç. Kuruluysa PATH'e ekle (sürümü kendine göre değiştir):
$env:Path += ";C:\Program Files\PostgreSQL\16\bin"

createdb -U postgres restoran
psql -U postgres -d restoran -f db/schema.sql

# API
cd server
npm i
$env:DATABASE_URL = "postgres://postgres:SIFRENIZ@localhost:5432/restoran"
npm start        # "API :3001" görülmeli

# Arayüz (ikinci PowerShell penceresi)
cd client
npm i
npm run dev      # http://localhost:5173
```

`psql` yine bulunamazsa **pgAdmin** ile `restoran` veritabanı oluşturup Query Tool'da `schema.sql` içeriği çalıştırılabilir.

---

## 9. Hocanın sorabileceği sorular ve cevaplar

- **Çakışmayı neden sadece kodla engellemediniz?** Eşzamanlı iki istek kod kontrolünü birlikte geçebilir (race condition). EXCLUDE constraint veritabanı seviyesinde kesin garanti verir; transaction ve `FOR UPDATE` ek güvenlik sağlar.
- **Neden `tsrange` ve `EXCLUDE`?** Zaman aralığı çakışmasını tek bir kuralla ifade eder. Normal UNIQUE yalnızca aynı başlangıç saatini yakalar, 19:00-21:00 ile 20:00-22:00'yi yakalayamaz.
- **`btree_gist` neden gerekli?** `table_id` eşitliğini (btree mantığı) aralık çakışmasıyla (gist mantığı) tek indekste birleştirmek için.
- **İptal edilen rezervasyon neden masayı bloklamıyor?** Constraint kısmi: `WHERE status='confirmed'`.
- **Saat dışı kontrol neden şemada değil?** Çalışma saatleri yönetici tarafından değiştirilen veri; kontrol uygulama katmanında. Trigger ile veritabanına taşınabilir.
- **Saat değiştirirken yeni slot doluysa ne olur?** Eski iptal + yeni insert tek transaction'da; hata olursa `ROLLBACK`, eski rezervasyon korunur.
- **Normalizasyon?** Tablolar 3NF'e uygun; menü kategorisi ayrı tabloda, tekrar eden veri yok, her alan birincil anahtara bağlı.
- **Şifreler nasıl saklanıyor?** bcrypt hash; düz metin tutulmaz.
- **Sabit 2 saatlik süre neden?** Basitlik; `ends_at` ayrı sütun olduğu için değişken süreye geçmek kolay.
- **Bildirimler gerçek mi?** Hayır, simüle: `notification_log` tablosuna yazılır. Gerçek entegrasyon için e-posta/SMS servisi eklenebilir.

---

## 10. Sunum öncesi kontrol listesi

- [ ] `schema.sql` temiz bir veritabanında hatasız çalışıyor
- [ ] `demo.sql` baştan sona denendi (adım 3'teki hata beklenen)
- [ ] Demo tekrar edilecekse veri temizleme komutları hazır
- [ ] ER diyagramı PNG olarak slayta eklendi
- [ ] Terminal yazı tipi büyütüldü, karanlık/aydınlık tema okunur
- [ ] Yedek: demo çıktısının ekran görüntüleri alındı
- [ ] Arayüz gösterilecekse API ve client önceden başlatıldı; yönetici girişi denendi
- [ ] Herkes kendi slaytlarını ve olası soruları çalıştı

---

## 11. Olası geliştirmeler (sonuç slaytı için)

- Değişken rezervasyon süresi
- Çalışma saati kontrolünün trigger ile veritabanına taşınması
- Gerçek e-posta/SMS bildirimi ve zamanlanmış hatırlatma (cron)
- Birden çok masayı birleştirme (büyük gruplar)
- Bekleme listesi
- Yönetici için rezervasyon takvimi görünümü

---

## 12. Yeni sohbette bu dokümanı nasıl kullanmalı

Yeni sohbete bu dosyayı yükleyip şunlardan birini isteyebilirsin:
- "Bu dokümana göre 8 slaytlık sunum hazırla."
- "ER diyagramını PNG/SVG olarak çiz."
- "Demo betiğini ve şemayı gözden geçir, hata var mı bak."
- "Konuşma metinlerini kişi başına böl ve prova soruları sor."
