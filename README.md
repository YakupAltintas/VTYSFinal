# Restoran Rezervasyon ve Menü Yönetim Sistemi

Web Veritabanı Uygulamaları dersi final projesi · Dr. Öğr. Üyesi Züleyha Yiner
Ekip: Yakup Altintaş, Eren Özdemir

React (Vite) + Node.js (Express) + PostgreSQL 18

## Klasörler
- `db/schema.sql` – tablolar, kısıtlar (EXCLUDE dahil), başlangıç verisi
- `db/demo.sql` – sunum için 10 adımlı canlı SQL demosu (3. adımdaki hata beklenen davranış)
- `server/` – API (:3001)
- `client/` – arayüz (:5173)
- `docs/` – proje dokümanı ve ER diyagramı (`er_diyagrami.png` / `.svg`; şema değişirse `node docs/er_diyagrami_uret.mjs docs/er_diyagrami` ile yeniden üretilir, PNG için SVG'yi tarayıcıda açıp kaydedin)

![ER diyagramı](docs/er_diyagrami.png)

## Hızlı başlatma
Veritabanı zaten kurulu. Proje klasöründe:

```powershell
.\baslat.ps1
```

Tarayıcıda http://localhost:5173 açılır. Yönetici: `admin@restoran.com` / `admin123`
(Şifre, `%APPDATA%\postgresql\pgpass.conf` dosyasından otomatik okunur.)

## Canlı demo (sunum)
```powershell
chcp 65001
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d restoran -f db\demo.sql
```
Demo tekrar çalıştırılabilir; her seferinde 15.01.2027 tarihli rezervasyonları silip baştan kurar.

## Sıfırdan kurulum (başka bir bilgisayarda)
```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres -h localhost -E UTF8 -T template0 restoran
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d restoran -f db\schema.sql
cd server; npm i; cd ..\client; npm i; cd ..
```

Çakışma koruması: `reservations` üzerinde GiST EXCLUDE constraint + transaction içinde masa satırı kilidi (FOR UPDATE).
