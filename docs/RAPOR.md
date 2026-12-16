# Proje Raporu: Restoran Rezervasyon ve Menü Yönetim Sistemi ("Lezzet Durağı")

**Ders:** Web Veritabanı Uygulamaları · Dr. Öğr. Üyesi Züleyha Yiner
**Grup üyeleri:** Yakup Altintaş (230304104), Muhammed Eren Özdemir (210304114). Proje birlikte geliştirildi; commit'ler Yakup Altintaş'ın GitHub hesabından atıldı.
**Canlı sürüm:** https://vtysfinal.vercel.app · **Kaynak kod:** https://github.com/YakupAltintas/VTYSFinal

Müşteriler müsait masa arayıp rezervasyon yapar, rezervasyonunu iptal eder veya saatini değiştirir, menüyü alerjenlere göre süzer. Yönetici rezervasyonları onaylar, masaları, menüyü ve çalışma saatlerini yönetir, yoğunluk raporlarını görür. Teknolojiler: React (Vite), Node.js (Express), PostgreSQL 18.

---

## 1. Veritabanı tabloları

Veritabanı: `restoran_db` (PostgreSQL 18), 9 tablo. Tam şema `db/schema.sql`, örnek verilerle yedek `db/restoran_db.sql`, ER diyagramı `docs/er_diyagrami.png`.

| Tablo | Amaç | Önemli kısıtlar |
|---|---|---|
| `users` | Müşteri ve yönetici hesapları | `email` UNIQUE, `role` CHECK (`customer`/`admin`), şifre yalnızca `password_hash` (bcrypt) olarak |
| `dining_tables` | Masalar | `table_no` UNIQUE, `capacity > 0`, `is_active` |
| `reservations` | Rezervasyonlar | FK `user_id`, `table_id`; `end_at > start_at`; `party_size > 0`; `status` CHECK; **`no_double_booking` EXCLUDE** |
| `restaurant_hours` | Haftanın her günü açılış/kapanış | `day_of_week` 0-6 UNIQUE; kapalı değilse `open_time < close_time` |
| `menu_categories` | Menü kategorileri | `name` UNIQUE, `display_order` |
| `menu_items` | Ürünler | FK `category_id` (RESTRICT), `price >= 0`, `is_available` |
| `allergens` | Alerjen listesi (14) | `name` UNIQUE |
| `menu_item_allergens` | Ürün–alerjen **N:N** bağlantı tablosu | birleşik PK (`menu_item_id`, `allergen_id`), iki yönde CASCADE |
| `notification_logs` | Simüle SMS/e-posta bildirimleri | FK `reservation_id` (CASCADE), `type` |

İlişkiler: `users 1–N reservations`, `dining_tables 1–N reservations`, `reservations 1–N notification_logs`, `menu_categories 1–N menu_items`, `menu_items N–N allergens`.

**İş kuralları veritabanında garanti edilir:**

- **Çift rezervasyon engeli:** `EXCLUDE USING gist (table_id WITH =, tsrange(start_at, end_at) WITH &&) WHERE status IN ('pending','confirmed')`. Aynı masada zaman aralığı çakışan iki aktif rezervasyon, aynı anda gelen isteklerde bile oluşamaz (testte 10 eşzamanlı istekten yalnızca 1'i kabul edildi).
- **`trg_reservation_rules` tetikleyicisi** (`check_reservation_rules()`): yeni kayıtta veya saat/masa/kişi sayısı değiştiğinde masa aktif mi, kişi sayısı kapasiteyi aşıyor mu, saat çalışma saatleri içinde mi, geçmiş zaman mı (Türkiye saatiyle) kontrol eder. Salt durum değişikliği (iptal, tamamlandı) her zaman yapılabilir.
- **Durum makinesi:** `pending → confirmed → completed`; `pending/confirmed → cancelled`; `confirmed → no_show`. Geçerli değerler CHECK ile, geçişler API'de denetlenir.
- İndeksler: `reservations(start_at)`, `reservations(user_id)`, `menu_items(category_id)`, `notification_logs(reservation_id)`.

---

## 2. Güvenlik önlemleri

| Konu | Uygulama | Dosya |
|---|---|---|
| **Şifre hashleme** | `bcryptjs`, maliyet 10. Düz şifre hiçbir yerde saklanmaz veya yanıtta dönmez. bcrypt yalnızca ilk 72 baytı kullandığı için daha uzun şifre reddedilir. | `server/src/routes/auth.js` |
| **Oturum yönetimi** | Girişte JWT (1 gün geçerli, `id` ve `role` içerir) **httpOnly** çerezde tutulur: JavaScript okuyamaz, XSS ile çalınamaz. Çerez `SameSite=Lax`, üretimde `Secure`. Çıkışta çerez silinir. Her korumalı istekte imza doğrulanır, rol `requireRole('admin')` ile kontrol edilir. Gizli anahtar `.env` dosyasında (`JWT_SECRET`), repoda yok. | `server/src/auth.js` |
| **SQL injection** | Bütün sorgular parametreli (`$1, $2 …`, `pg` kütüphanesi). Kullanıcı girdisi hiçbir zaman SQL metnine eklenmez; arama da `strpos` ile yapılır, `%` ve `_` joker karakter sayılmaz. | `server/src/routes/*.js` |
| **CSRF** | Ayrı bir CSRF token kullanılmıyor. Koruma üç katmanlı: (1) `SameSite=Lax` çerez başka sitelerden gelen POST/PATCH/DELETE isteklerine eklenmez; (2) API yalnızca `application/json` gövde kabul eder, düz HTML formu bu türde istek gönderemez; (3) CORS yalnızca kendi arayüzümüzün adresine izin verir. | `server/src/app.js`, `auth.js` |
| **Girdi doğrulama** | `express-validator`: tür, uzunluk, aralık, gerçek takvim tarihi (30 Şubat reddedilir), sayı sınırları. Hatalar Türkçe ve 400 döner; veritabanı hataları anlamlı kodlara çevrilir (409 çakışma, 400 geçersiz değer). | `server/src/validate.js`, `errors.js` |
| **Kaba kuvvet** | Giriş/kayıt uç noktalarında 15 dakikada 20 deneme sınırı (`express-rate-limit`). Sahte `X-Forwarded-For` ile atlanamaz (vekile yalnızca Vercel'de güvenilir). | `routes/auth.js`, `app.js` |
| **Yetkilendirme** | Müşteri yalnızca kendi rezervasyonunu görür ve değiştirir; başlamış rezervasyonu iptal edemez. Yönetici işlemleri ayrı rol kontrolünden geçer. | `routes/reservations.js`, `admin.js` |
| **Google ile giriş** | Google ID token'ı Google'ın açık anahtarlarıyla doğrulanır (`google-auth-library`); gizli anahtar gerekmez. Doğrulanmış e-posta şartı vardır. Aynı e-postayla önceden açılmış doğrulanmamış hesabın şifresi geçersiz kılınır (hesap ele geçirmeye karşı). | `routes/auth.js` |
| **HTTP başlıkları** | `helmet` (X-Content-Type-Options, X-Frame-Options vb.), `x-powered-by` kapalı, istek gövdesi en fazla 100 KB. | `app.js` |
| **Transaction** | Rezervasyon oluşturma ve saat değiştirme tek transaction içinde, masa satırı `SELECT … FOR UPDATE` ile kilitlenir. | `routes/reservations.js` |

---

## 3. REST API ve ilk sürümden dönüşüm

İlk sürümde (`eski_v1/server_index.js`) uç noktalar işlem adlarıyla tanımlanmıştı ve silme gerçek bir silme değildi. İkinci sürümde kaynak odaklı REST yapısına geçildi:

| İlk sürüm (v1) | Yeni sürüm (v2) | Değişiklik |
|---|---|---|
| `POST /api/register`, `POST /api/login` | `POST /api/auth/register`, `/login`, `/logout`, `GET /api/auth/me`, `POST /api/auth/google` | Kimlik işlemleri `auth` kaynağı altında; oturum sorgusu ve Google girişi eklendi |
| `GET /api/availability` | `GET /api/tables/available?date&time&party_size&duration` | Kaynak adı (masalar) üzerinden |
| `GET /api/reservations/mine` | `GET /api/reservations/my` | |
| `DELETE /api/reservations/:id` (aslında durumu `cancelled` yapıyordu) | `PATCH /api/reservations/:id` `{ "action": "cancel" }` | Kayıt silinmediği için doğru metot PATCH (kısmi güncelleme); geçmiş korunur |
| `PUT /api/reservations/:id` (eskiyi iptal edip yenisini açıyordu) | `PATCH /api/reservations/:id` `{ "action": "reschedule", … }` | Aynı kayıt güncellenir, kimlik numarası değişmez |
| — | `PATCH /api/reservations/:id` `{ "status": … }` | Yönetici durum değişikliği (onay, tamamlandı, gelmedi) |
| `POST /api/admin/categories` | `GET/POST /api/menu/categories`, `PUT/DELETE /api/menu/categories/:id` | Menü kaynağı altında tam CRUD |
| `POST/PUT/DELETE /api/admin/items` | `POST /api/menu/items`, `PUT/PATCH/DELETE /api/menu/items/:id` | PATCH ile yalnızca satış durumu değişir |
| `GET /api/admin/report?range=` | `GET /api/admin/reports/daily?from&to`, `GET /api/admin/reports/weekly?weeks` | Rapor türleri ayrı kaynak; tarih aralığı en fazla 1 yıl |
| `GET /api/admin/reservations` | aynı, `?from&to&status&q` filtreleri ile | |
| — | `GET/POST /api/admin/tables`, `PUT/DELETE /api/admin/tables/:id` | Masa CRUD (yeni) |
| — | `GET /api/admin/schedule?date`, `/dashboard`, `/customers`, `/notifications?type` | Yönetim paneli için yeni |
| `GET /api/hours`, `PUT /api/admin/hours/:d` | aynı | Aktif rezervasyonu saat dışında bırakan değişiklik 409 |
| — | `GET /api/menu`, `/api/menu/allergens`, `/api/health` | |

Yanıt kodları tutarlı kullanılır: 200, 201 (oluşturuldu), 400 (geçersiz girdi), 401 (giriş yok), 403 (yetki yok), 404, 409 (çakışma), 413 (çok büyük gövde), 429 (çok fazla deneme).

---

## 4. Test

`server/test/api.test.js`: Node'un yerleşik test aracıyla 11 senaryo. Eşzamanlı çift rezervasyon, pasif masadaki rezervasyonun iptali, takvimde olmayan tarih, hatalı girdilerin 4xx dönmesi, yetki kuralları, rapor sınırı ve Türkçe arama bunlar arasında. Ayrı bir test veritabanında çalışır (README'de komutlar). Ek olarak 5 ayrı test ajanıyla API, veritabanı kuralları, yönetim işlemleri ve arayüz uçtan uca denendi; bulunan hatalar düzeltildi.

---

## 5. Bilinen eksikler ve sınırlamalar

- **Bildirimler simüle:** SMS/e-posta gönderilmez, yalnızca `notification_logs` tablosuna yazılır.
- **E-posta doğrulaması yok:** kayıt olurken e-posta adresinin sahibi doğrulanmaz (Google ile girişte doğrulanır).
- **Oturum iptali:** JWT durumsuz olduğu için çıkışta çerez silinir ama ele geçirilmiş bir token 1 günlük süresi dolana kadar geçerli kalır; yöneticinin bir oturumu uzaktan kapatma imkânı yok.
- **CSRF token yok:** koruma SameSite çerez, JSON gövde ve CORS ile sağlanıyor (bkz. 2. bölüm).
- **Rezervasyon sınırları:** kullanıcı başına aktif rezervasyon sayısı ve en ileri rezervasyon tarihi sınırlanmıyor.
- **Eski bekleyen talepler:** tarihi geçmiş ve hiç onaylanmamış `pending` rezervasyonlar otomatik kapanmıyor; yönetici iptal etmeli.
- **Çalışma saatleri:** gece yarısını aşan kapanış (ör. 00:30) tanımlanamıyor.
- **Kategori adları** büyük/küçük harfe duyarlı benzersiz ("Tatlılar" ile "tatlılar" ikisi de eklenebilir).
- **Şema üç dosyada** (`schema.sql`, `restoran_db.sql`, `seed_vercel.sql`) tutuluyor; değişiklikler `db/migrations/` ile yapılıp elle eşitleniyor.
- **Erişilebilirlik:** açılır pencerelerde klavye odağı pencere içinde tutulmuyor; bazı aç/kapa düğmelerinde ekran okuyucu etiketi eksik.
- **Barındırma:** ücretsiz Vercel ve Neon kullanıldığından bir süre kullanılmayan sitede ilk istek birkaç saniye sürebilir.
