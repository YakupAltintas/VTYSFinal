// Bulut veritabanı kurulumu (Vercel derlemesinde otomatik çalışır, vercel.json -> buildCommand).
// - Veritabanı boşsa db/seed_vercel.sql dosyasını (pg_dump --inserts) yükler: 9 tablo, kısıtlar,
//   tetikleyici ve örnek veriler.
// - Veritabanının saat dilimini Europe/Istanbul yapar (rezervasyon saatleri Türkiye saatidir).
// Bağlantı adresi Vercel'in gizli ortam değişkenlerinden okunur; hiçbir yere yazılmaz.
// Yerelde elle çalıştırma: DATABASE_URL=... node db/setup.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (!url) {
  console.log('[db/setup] Veritabanı adresi yok, kurulum atlandı.');
  process.exit(0);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const { rows: [{ exists }] } = await client.query("SELECT to_regclass('public.users') IS NOT NULL AS exists");
  if (exists) {
    console.log('[db/setup] Tablolar zaten var, veri yüklenmedi.');
  } else {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'seed_vercel.sql');
    const sql = fs.readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .filter((l) => !l.startsWith('\\') && !/^SET transaction_timeout/.test(l)) // psql komutları ve PG17+ ayarı
      .join('\n');
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    const { rows: [c] } = await client.query(
      'SELECT (SELECT count(*) FROM public.users) u, (SELECT count(*) FROM public.reservations) r, (SELECT count(*) FROM public.menu_items) i',
    );
    console.log(`[db/setup] Veritabanı kuruldu: ${c.u} kullanıcı, ${c.r} rezervasyon, ${c.i} ürün.`);
  }
  await client.query(`DO $$ BEGIN
    EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'Europe/Istanbul');
  END $$`);
  console.log('[db/setup] Saat dilimi: Europe/Istanbul');
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('[db/setup] HATA:', e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
