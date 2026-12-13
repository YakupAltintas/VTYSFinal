# Restoran Rezervasyon ve Menü Yönetim Sistemi

Web Veritabanı Uygulamaları dersi final projesi · Dr. Öğr. Üyesi Züleyha Yiner
Ekip: Yakup Altintaş (230304104), Muhammed Eren Özdemir (210304114)

React (Vite, React Router, Axios) · Node.js (Express) · PostgreSQL 18 (`restoran_db`, 9 tablo)

## Özellikler

**Müşteri**
- Kayıt, giriş, çıkış (JWT, httpOnly çerez, bcrypt)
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
- `db/migrations/`: şemaya yapılan düzeltmeler (001: Türkçe karakterler)
- `server/src/`: API (`routes/auth.js`, `tables.js`, `reservations.js`, `menu.js`, `admin.js`)
- `client/src/`: arayüz (`pages/` müşteri sayfaları, `pages/admin/` yönetim paneli)
- `docs/`: ER diyagramı, veri modeli, demo çıktısı, proje dokümanı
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
| POST | `/api/auth/register`, `/login`, `/logout` · GET `/api/auth/me` | Herkes |
| GET | `/api/tables/available?date&time&party_size&duration` | Herkes |
| POST | `/api/reservations` | Müşteri |
| GET | `/api/reservations/my` | Müşteri |
| PATCH | `/api/reservations/:id` (`action: cancel / reschedule`, `status`) | Sahibi / Admin (durum: Admin) |
| GET / CRUD | `/api/menu`, `/api/menu/categories`, `/api/menu/items`, `/api/menu/allergens` | GET herkes, diğerleri Admin |
| CRUD | `/api/admin/tables` | Admin |
| GET | `/api/admin/reservations`, `/schedule`, `/dashboard`, `/notifications`, `/customers` | Admin |
| GET | `/api/admin/reports/daily?from&to`, `/api/admin/reports/weekly` | Admin |
| PUT | `/api/admin/hours/:day` · GET `/api/hours` | Admin · Herkes |

Güvenlik: bcrypt, parametreli sorgular (SQL injection), `express-validator` ile girdi doğrulama, `helmet`, CORS, httpOnly JWT çerezi, giriş denemelerinde hız sınırı, `.env` ile gizli anahtar (`server/.env.example`).

## Sıfırdan kurulum (başka bir bilgisayarda)
```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres -h localhost -E UTF8 -T template0 restoran_db
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d restoran_db -f db\restoran_db.sql
copy server\.env.example server\.env   # DATABASE_URL ve JWT_SECRET değerlerini düzenleyin
.\baslat.ps1
```
