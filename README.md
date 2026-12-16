# Restoran Rezervasyon ve Menü Yönetim Sistemi ("Lezzet Durağı")

Web Veritabanı Uygulamaları dersi final projesi · Dr. Öğr. Üyesi Züleyha Yiner

| Grup üyesi | Öğrenci no |
|---|---|
| Yakup Altintaş | 230304104 |
| Muhammed Eren Özdemir | 210304114 |

Proje iki kişi birlikte çalışılarak geliştirildi; commit'ler ortak çalışma sırasında Yakup Altintaş'ın GitHub hesabından atıldı.

**Canlı sürüm:** https://vtysfinal.vercel.app · **Proje raporu:** [docs/Rapor.pdf](docs/Rapor.pdf) (görselli PDF) · [docs/RAPOR.md](docs/RAPOR.md) (aynı içerik, metin) — tablolar, güvenlik önlemleri, REST API dönüşümü, bilinen eksikler

Bir restoranın masa rezervasyonlarını ve menüsünü yöneten web uygulaması. Müşteri müsait masayı bulup rezervasyon yapar; aynı masaya aynı saatte ikinci rezervasyonu veritabanı engeller. Yönetici rezervasyonları onaylar, masaları, menüyü ve çalışma saatlerini yönetir, raporları görür.

## Kullanılan teknolojiler
- **Veritabanı:** PostgreSQL 18 (`restoran_db`, 9 tablo), EXCLUDE (GiST) kısıtı, PL/pgSQL tetikleyici
- **Sunucu:** Node.js, Express, `pg`, `bcryptjs`, `jsonwebtoken`, `express-validator`, `helmet`, `express-rate-limit`, `google-auth-library`
- **Arayüz:** React 18 (Vite), React Router, Axios
- **Yayın:** Vercel (sunucusuz API + statik arayüz), Neon (bulut PostgreSQL)
- **Test:** Node.js yerleşik test aracı (`node:test`)

## Özellikler

**Müşteri**
- Kayıt, giriş, çıkış (JWT, httpOnly çerez, bcrypt) ve Google ile giriş
- Tarih, saat, süre ve kişi sayısına göre müsait masa arama (NOT EXISTS sorgusu)
- Rezervasyon oluşturma, özel gün notu ekleme, iptal ve saat/masa değiştirme
- Yaklaşan ve geçmiş rezervasyonlar
- Menü: kategori sekmeleri, arama, alerjen filtresi ("içermesin")

**Yönetici** (`/yonetim`)
- Genel bakış: bugünkü rezervasyon ve misafir sayısı, bekleyen talepler, yaklaşan rezervasyonlar, durum dağılımı
- Rezervasyonlar: filtreleme (tarih, durum, müşteri adı); onaylama, tamamlandı, gelmedi, iptal, saat değiştirme
- Masa planı: seçilen günde her masanın zaman çizelgesi
- Masa ekleme, düzenleme, silme ve pasif yapma
- Menü kategori ve ürün CRUD, alerjen (N:N) atama, satışa açma ve kapama
- Çalışma saatleri (gün bazında açık/kapalı)
- Raporlar: günlük ve haftalık yoğunluk, saatlere göre dağılım, masa kullanımı
- Bildirim günlüğü (simüle SMS/e-posta) ve müşteri listesi

**İş kuralları:** belgelerdeki kuralların hepsi **veritabanında** garanti edilir; API aynı kuralları önceden kontrol edip kullanıcıya anlaşılır mesaj döner.

| Kural | Veritabanı | API |
|---|---|---|
| Aynı masada çakışan iki aktif rezervasyon olamaz | `no_double_booking` EXCLUDE (GiST) | transaction + masa satırına `FOR UPDATE`; hata 23P01 → 409 "Bu masa seçilen saatte dolu" |
| Kapasite, pasif masa, çalışma saati, geçmiş zaman | `trg_reservation_rules` tetikleyicisi | `express-validator` + ön kontrol |
| Saat değiştirme de aynı kontrollerden geçer | aynı tetikleyici ve EXCLUDE (UPDATE) | `PATCH /api/reservations/:id` |
| Durum makinesi: pending → confirmed → completed; pending/confirmed → cancelled; confirmed → no_show | `CHECK` (geçerli durumlar) | geçiş tablosu (`TRANSITIONS`) |

## Klasörler
- `db/restoran_db.sql`: veritabanının tam yedeği (pg_dump, plain SQL); `db/schema.sql`: yalnızca şema
- `db/demo.sql` + `demo.ps1`: sunum için 11 adımlı canlı SQL demosu (tek transaction, sonunda ROLLBACK)
- `db/migrations/`: şemaya yapılan düzeltmeler (001: Türkçe karakterler, 002: tetikleyici düzeltmesi)
- `db/setup.js`: bulut veritabanını kurar (Vercel derlemesinde otomatik çalışır)
- `server/test/`: API testleri
- `server/src/`: API (`routes/auth.js`, `tables.js`, `reservations.js`, `menu.js`, `admin.js`)
- `client/src/`: arayüz (`pages/` müşteri sayfaları, `pages/admin/` yönetim paneli)
- `docs/`: proje raporu (`Rapor.pdf`, `RAPOR.md`), ER diyagramı, veri modeli, demo çıktısı, sunum dokümanı
- `eski_v1/`: ilk sürüm (7 tablolu `restoran` veritabanı), yalnızca arşiv

![ER diyagramı](docs/er_diyagrami.png)

## Hızlı başlatma
Veritabanı (`restoran_db`) bu bilgisayarda kurulu. Proje klasöründe:

```powershell
.\baslat.ps1
```

API (:3001) ve arayüz (:5173) iki pencerede açılır, tarayıcı http://localhost:5173 adresine gider.

Demo hesaplar (örnek verideki kullanıcılar):

| Rol | E-posta | Şifre |
|---|---|---|
| Yönetici | `admin@restoran.test` | `Admin123!` |
| Müşteri | `ayse@test.com` | `Musteri123!` |

Diğer örnek müşterilerin (`mehmet@`, `zeynep@`, `can@test.com`) şifresini belirlemek için:
```powershell
cd server; npm run set-password -- mehmet@test.com YeniSifre123
```

## Canlı SQL demosu (sunum)
```powershell
.\demo.ps1
```
Sırasıyla: şema ve kısıtlar → müsait masa araması → başarılı rezervasyon → **çakışma (EXCLUDE) hatası** → bitişik saat kabulü → **tetikleyici hataları** (kapasite, pasif masa, çalışma saati, geçmiş zaman) → **saat değiştirmede çakışma** → iptal edip yeniden rezervasyon → JOIN listesi → günlük rapor → N:N alerjen sorgusu.
Kırmızı satırlar beklenen hatalardır. Demo sonunda her şey geri alınır, tekrar çalıştırılabilir.
"running scripts is disabled" hatası alırsanız: `powershell -ExecutionPolicy Bypass -File .\demo.ps1`. Yedek çıktı: `docs/demo_ciktisi.txt`.

## REST API

| Metot | Uç nokta | Yetki |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/logout`, `/google` · GET `/api/auth/me`, `/api/auth/config` | Herkes |
| GET | `/api/tables/available?date&time&party_size&duration` | Herkes |
| POST | `/api/reservations` | Müşteri |
| GET | `/api/reservations/my` | Müşteri |
| PATCH | `/api/reservations/:id` (`action: cancel / reschedule`, `status`) | Sahibi / Admin (durum: Admin) |
| GET | `/api/menu`, `/api/menu/categories`, `/api/menu/allergens` · `/api/menu?all=1` (satışta olmayanlar dahil) | Herkes · Admin |
| POST / PUT / DELETE | `/api/menu/categories`, `/api/menu/items` (+ PATCH `/items/:id` satış durumu) | Admin |
| CRUD | `/api/admin/tables` | Admin |
| GET | `/api/admin/reservations`, `/schedule`, `/dashboard`, `/notifications`, `/customers` | Admin |
| GET | `/api/admin/reports/daily?from&to`, `/api/admin/reports/weekly` | Admin |
| PUT | `/api/admin/hours/:day` · GET `/api/hours` | Admin · Herkes |
| GET | `/api/health` | Herkes |

İlk sürümden REST yapısına dönüşümün ayrıntısı raporda: [docs/RAPOR.md](docs/RAPOR.md#3-rest-api-ve-ilk-sürümden-dönüşüm).

Güvenlik: bcrypt ile şifre hashleme, httpOnly + SameSite JWT çerezi (oturum), parametreli sorgular (SQL injection), SameSite çerez + yalnızca JSON + CORS (CSRF), `express-validator` ile girdi doğrulama, `helmet`, giriş denemelerinde hız sınırı, `.env` ile gizli anahtar (`server/.env.example`). Ayrıntılar: [docs/RAPOR.md](docs/RAPOR.md#2-güvenlik-önlemleri).

## Sıfırdan kurulum (başka bir bilgisayarda)
```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres -h localhost -E UTF8 -T template0 restoran_db
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d restoran_db -f db\restoran_db.sql
copy server\.env.example server\.env   # DATABASE_URL ve JWT_SECRET değerlerini düzenleyin
.\baslat.ps1
```

## Testler
Ayrı, atılabilir bir veritabanında çalışır (asıl veritabanını kullanmayın):
```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres -h localhost -E UTF8 -T template0 restoran_test
$env:DATABASE_URL="postgres://postgres@localhost:5432/restoran_test"; node db\setup.js
cd server; $env:TEST_DATABASE_URL=$env:DATABASE_URL; npm test
```

## Bilinen eksikler
- Bildirimler simüle: SMS/e-posta gönderilmez, `notification_logs` tablosuna yazılır.
- Kayıtta e-posta doğrulaması yok (Google ile girişte var).
- JWT durumsuz: çıkışta çerez silinir, ama token süresi (1 gün) dolmadan sunucudan iptal edilemez.
- Ayrı CSRF token yok; koruma SameSite çerez, JSON gövde ve CORS ile.
- Kullanıcı başına rezervasyon sayısı ve en ileri tarih sınırlanmıyor; tarihi geçmiş onaysız talepler otomatik kapanmıyor.
- Gece yarısını aşan çalışma saati tanımlanamıyor.
- Şema üç dosyada tutuluyor (`schema.sql`, `restoran_db.sql`, `seed_vercel.sql`); değişiklikler `db/migrations/` ile yapılıp elle eşitleniyor.

Tam liste: [docs/RAPOR.md](docs/RAPOR.md#5-bilinen-eksikler-ve-sınırlamalar).