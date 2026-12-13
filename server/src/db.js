import pg from 'pg';

// TIMESTAMP (zaman dilimsiz) ve DATE değerleri metin olarak kalsın: sunucu hangi saat
// diliminde çalışırsa çalışsın (ör. bulutta UTC) "2026-10-23 19:00:00" aynen dönsün.
pg.types.setTypeParser(1114, (v) => v); // timestamp
pg.types.setTypeParser(1082, (v) => v); // date
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric -> sayı (fiyatlar)
pg.types.setTypeParser(20, (v) => Number(v)); // bigint (COUNT) -> sayı

export const pool = new pg.Pool({
  // Vercel + Neon entegrasyonu DATABASE_URL (veya POSTGRES_URL) ortam değişkenini kendisi ekler
  connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL || 'postgres://postgres@localhost:5432/restoran_db',
  max: process.env.VERCEL ? 3 : 10, // sunucusuz ortamda az bağlantı
  connectionTimeoutMillis: 10000, // veritabanı uyanmazsa sonsuza kadar bekleme
  idleTimeoutMillis: 30000,
});
// Boştaki bağlantı sunucu tarafında kapanırsa (Neon uykuya geçer, ağ kopar) süreç çökmesin
pool.on('error', (e) => console.error('[db] boştaki bağlantı hatası:', e.message));

export const query = (text, params) => pool.query(text, params).then((r) => r.rows);

/** Fonksiyonu tek bir transaction içinde çalıştırır; hata olursa ROLLBACK yapar. */
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
