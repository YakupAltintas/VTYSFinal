// Bulut veritabanı kurulumu (Vercel derlemesinde otomatik çalışır, vercel.json -> buildCommand).
// - Veritabanı boşsa db/seed_vercel.sql dosyasını (pg_dump --inserts) yükler: 9 tablo, kısıtlar,
//   tetikleyici ve örnek veriler.
// - db/migrations/002 ve sonrasını her seferinde uygular (dosyalar tekrar çalıştırılabilir yazılır).
// - Veritabanının saat dilimini Europe/Istanbul yapar (rezervasyon saatleri Türkiye saatidir).
// - ADMIN_PASSWORD tanımlıysa admin@restoran.test şifresini ona ayarlar (README'deki demo şifresi
//   herkese açık olduğu için canlı sitede mutlaka tanımlanmalı).
// Bağlantı adresi Vercel'in gizli ortam değişkenlerinden okunur; hiçbir yere yazılmaz.
// Yerelde elle çalıştırma: DATABASE_URL=... node db/setup.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING
  || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.log('[db/setup] Veritabanı adresi yok, kurulum atlandı.');
  process.exit(0);
}

const TABLES = ['users', 'dining_tables', 'reservations', 'restaurant_hours', 'menu_categories',
  'menu_items', 'allergens', 'menu_item_allergens', 'notification_logs'];
const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20000 });
try {
  await client.connect();
  const { rows: [st] } = await client.query(
    `SELECT count(*) FILTER (WHERE to_regclass('public.' || t) IS NOT NULL)::int AS n FROM unnest($1::text[]) t`, [TABLES]);
  if (st.n === TABLES.length) {
    console.log('[db/setup] Tablolar zaten var, veri yüklenmedi.');
  } else if (st.n > 0) {
    // Yarım kurulum: üzerine yazmak veri kaybettirebilir, derlemeyi durdur
    throw new Error(`Veritabanında 9 tablodan yalnızca ${st.n} tanesi var; elle kontrol edin`);
  } else {
    const sql = fs.readFileSync(path.join(dir, 'seed_vercel.sql'), 'utf8')
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('\\') && !/^SET transaction_timeout/.test(l)) // psql komutları ve PG17+ ayarı
      .join('\n');
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    await client.query('RESET search_path'); // pg_dump arama yolunu boşaltır; sonraki sorgular için geri al
    const { rows: [c] } = await client.query(
      'SELECT (SELECT count(*) FROM public.users) u, (SELECT count(*) FROM public.reservations) r, (SELECT count(*) FROM public.menu_items) i',
    );
    console.log(`[db/setup] Veritabanı kuruldu: ${c.u} kullanıcı, ${c.r} rezervasyon, ${c.i} ürün.`);
  }

  const { rows: [h] } = await client.query('SELECT count(*)::int AS n FROM restaurant_hours');
  if (h.n !== 7) console.warn(`[db/setup] UYARI: restaurant_hours ${h.n} satır (7 olmalı); rezervasyonlar reddedilir`);

  // 001 yalnızca eski yerel veritabanındaki karakter bozulmasını düzeltir; bulut kurulumu zaten temiz
  for (const f of fs.readdirSync(path.join(dir, 'migrations')).filter((n) => n >= '002').sort()) {
    await client.query(fs.readFileSync(path.join(dir, 'migrations', f), 'utf8'));
    console.log(`[db/setup] Göç uygulandı: ${f}`);
  }

  await client.query(`DO $$ BEGIN
    EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Europe/Istanbul');
  END $$`);
  console.log('[db/setup] Saat dilimi: Europe/Istanbul');

  if (process.env.ADMIN_PASSWORD) {
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
    await client.query("UPDATE users SET password_hash = $1 WHERE email = 'admin@restoran.test'", [hash]);
    console.log('[db/setup] Yönetici şifresi ADMIN_PASSWORD ile ayarlandı.');
  } else if (process.env.VERCEL) {
    console.warn('[db/setup] UYARI: ADMIN_PASSWORD tanımlı değil; yönetici şifresi README\'deki demo şifresi olarak kalır');
  }
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('[db/setup] HATA:', e.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
