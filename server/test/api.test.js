// API regresyon testleri (node:test). Ayrı, atılabilir bir test veritabanı ister:
//   createdb restoran_test  &&  DATABASE_URL=postgres://postgres@localhost:5432/restoran_test node db/setup.js
//   cd server && TEST_DATABASE_URL=postgres://postgres@localhost:5432/restoran_test npm test
// Test verisi bu veritabanına yazılır; asıl veritabanında çalıştırmayın.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const dbUrl = process.env.TEST_DATABASE_URL;
if (!dbUrl) {
  console.log('TEST_DATABASE_URL tanımlı değil, testler atlandı');
  process.exit(0);
}
process.env.DATABASE_URL = dbUrl;
process.env.JWT_SECRET = 'test-secret-0123456789abcdef0123456789';
process.env.AUTH_RATE_LIMIT = '1000';
delete process.env.VERCEL;

const { default: app } = await import('../src/app.js');
const { pool, query } = await import('../src/db.js');
let server, base;

before(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await pool.end(); });

/** Çerezi taşıyan küçük istemci */
function client() {
  let cookie = '';
  return async (method, path, body, raw) => {
    const r = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: raw ?? (body ? JSON.stringify(body) : undefined),
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
async function login(email, password) {
  const c = client();
  const r = await c('POST', '/auth/login', { email, password });
  assert.equal(r.status, 200, `giriş: ${email}`);
  return c;
}
let n = 0;
async function newCustomer() {
  const c = client();
  const r = await c('POST', '/auth/register', { full_name: 'Test Müşteri', email: `t${Date.now()}${n++}@test.com`, password: 'Sifre123!' });
  assert.equal(r.status, 201);
  return c;
}
// İleri bir tarih: aynı testi tekrar çalıştırınca çakışmasın diye her çalıştırmada farklı gün
const day = (() => {
  const d = new Date(Date.now() + (40 + Math.floor(Math.random() * 300)) * 864e5);
  while (d.getUTCDay() === 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
})();
async function freeTable(c, party = 2, time = '19:00') {
  const r = await c('GET', `/tables/available?date=${day}&time=${time}&party_size=${party}`);
  assert.equal(r.status, 200);
  return r.body.tables[0];
}

test('çift rezervasyon: aynı anda gelen 10 istekten yalnızca biri kabul edilir', async () => {
  const users = await Promise.all(Array.from({ length: 10 }, newCustomer));
  const t = await freeTable(users[0], 2, '12:00');
  const res = await Promise.all(users.map((c) => c('POST', '/reservations', { table_id: t.id, party_size: 2, date: day, time: '12:00' })));
  assert.deepEqual(res.map((r) => r.status).sort(), [201, ...Array(9).fill(409)]);
});

test('pasif yapılan / kapasitesi düşen masadaki rezervasyon yine de iptal edilebilir', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const c = await newCustomer();
  const t = await freeTable(c, 2, '14:00');
  const r = await c('POST', '/reservations', { table_id: t.id, party_size: 2, date: day, time: '14:00' });
  assert.equal(r.status, 201);
  // Aktif rezervasyonu olan masa pasif yapılamaz
  const off = await admin('PUT', `/admin/tables/${t.id}`, { table_no: t.table_no, capacity: t.capacity, location: t.location, is_active: false });
  assert.equal(off.status, 409);
  // Veritabanı düzeyinde zorla pasif yapılsa bile durum değişikliği engellenmez (tetikleyici düzeltmesi)
  await query('UPDATE dining_tables SET is_active = false WHERE id = $1', [t.id]);
  try {
    const cancel = await c('PATCH', `/reservations/${r.body.id}`, { action: 'cancel' });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.status, 'cancelled');
  } finally {
    await query('UPDATE dining_tables SET is_active = true WHERE id = $1', [t.id]);
  }
});

test('PUT is_active gönderilmezse masanın aktifliği değişmez', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const [t] = await query('SELECT * FROM dining_tables WHERE NOT is_active LIMIT 1');
  if (!t) return;
  const r = await admin('PUT', `/admin/tables/${t.id}`, { table_no: t.table_no, capacity: t.capacity, location: t.location });
  assert.equal(r.status, 200);
  assert.equal(r.body.is_active, false);
});

test('takvimde olmayan tarih reddedilir (2027-02-30 Mart 2 olmaz)', async () => {
  const c = await newCustomer();
  for (const date of ['2027-02-30', '2027-13-01', '2027-04-31']) {
    const r = await c('POST', '/reservations', { table_id: 1, party_size: 2, date, time: '19:00' });
    assert.equal(r.status, 400, date);
  }
  assert.equal((await c('GET', '/tables/available?date=2027-02-30&time=19:00&party_size=2')).status, 400);
});

test('hatalı girdiler 500 yerine anlamlı 4xx döner', async () => {
  const c = await newCustomer();
  assert.equal((await c('POST', '/auth/login', null, '{"email":')).status, 400); // bozuk JSON
  assert.equal((await c('POST', '/auth/login', null, JSON.stringify({ x: 'a'.repeat(200000) }))).status, 413);
  assert.equal((await c('POST', '/auth/login', { email: 'ayse@test.com', password: 12345678 })).status, 400);
  assert.equal((await c('PATCH', '/reservations/99999999999', { action: 'cancel' })).status, 400);
  assert.equal((await c('POST', '/reservations', { table_id: 99999999999, party_size: 2, date: day, time: '19:00' })).status, 400);
  assert.equal((await c('POST', '/reservations', { table_id: 1, party_size: 2, date: [day], time: '19:00' })).status, 400);
  assert.equal((await c('POST', '/auth/register', { full_name: ['A', 'B'], email: 'x@test.com', password: 'Sifre123!' })).status, 400);
  assert.equal((await c('POST', '/auth/register', { full_name: 'Ad Soyad', email: 'y@test.com', password: 'Sifre123!', phone: '()()()-' })).status, 400);
});

test('müşteri onaylı rezervasyonun saatini değiştirirse yeniden onaya düşer', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const c = await newCustomer();
  const t = await freeTable(c, 2, '16:00');
  const r = await c('POST', '/reservations', { table_id: t.id, party_size: 2, date: day, time: '16:00' });
  assert.equal((await admin('PATCH', `/reservations/${r.body.id}`, { status: 'confirmed' })).status, 200);
  const m = await c('PATCH', `/reservations/${r.body.id}`, { action: 'reschedule', date: day, time: '16:30' });
  assert.equal(m.status, 200);
  assert.equal(m.body.status, 'pending');
  // Gelecekteki rezervasyon "tamamlandı" yapılamaz
  assert.equal((await admin('PATCH', `/reservations/${r.body.id}`, { status: 'confirmed' })).status, 200);
  assert.equal((await admin('PATCH', `/reservations/${r.body.id}`, { status: 'completed' })).status, 400);
  // Olmayan masaya taşıma: 404
  assert.equal((await c('PATCH', `/reservations/${r.body.id}`, { action: 'reschedule', date: day, time: '17:00', table_id: 999999 })).status, 404);
});

test('müşteri geçmiş rezervasyonunu iptal edemez', async () => {
  const [past] = await query("SELECT r.id, u.email FROM reservations r JOIN users u ON u.id = r.user_id WHERE r.status = 'confirmed' AND r.start_at < now() AND u.email = 'ayse@test.com' LIMIT 1");
  if (!past) return;
  const c = await login('ayse@test.com', 'Musteri123!');
  assert.equal((await c('PATCH', `/reservations/${past.id}`, { action: 'cancel' })).status, 400);
});

test('günlük rapor aralığı sınırlı, menüde gizli ürünler yalnızca yöneticiye', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  assert.equal((await admin('GET', '/admin/reports/daily?from=2026-01-01&to=9999-12-31')).status, 400);
  assert.equal((await admin('GET', '/admin/reports/daily?from=2026-12-31&to=2026-12-01')).status, 400);
  assert.equal((await admin('GET', '/admin/reports/daily?from=2026-01-01&to=2026-12-31')).status, 200);
  assert.equal((await client()('GET', '/menu?all=1')).status, 401);
  assert.equal((await admin('GET', '/menu?all=1')).status, 200);
});

test('olmayan kategori/alerjen ile ürün: anlaşılır 400', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const r1 = await admin('POST', '/menu/items', { category_id: 999999, name: 'X', price: 5 });
  assert.equal(r1.status, 400);
  assert.equal(r1.body.error, 'Kategori bulunamadı');
  const [cat] = await query('SELECT id FROM menu_categories LIMIT 1');
  const r2 = await admin('POST', '/menu/items', { category_id: cat.id, name: `X${Date.now()}`, price: 5, allergen_ids: [999] });
  assert.equal(r2.status, 400);
  assert.equal(r2.body.error, 'Alerjen bulunamadı');
});

test('rezervasyon aramasında Türkçe büyük/küçük harf', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const a = await admin('GET', `/admin/reservations?q=${encodeURIComponent('AYŞE')}`);
  const b = await admin('GET', `/admin/reservations?q=${encodeURIComponent('ayşe')}`);
  assert.equal(a.status, 200);
  assert.ok(a.body.length > 0);
  assert.equal(a.body.length, b.body.length);
  assert.equal((await admin('GET', '/admin/reservations?q=%25')).body.length, 0); // % joker değil
});

test('çalışma saati, aktif rezervasyonu dışarıda bırakacaksa değişmez', async () => {
  const admin = await login('admin@restoran.test', 'Admin123!');
  const c = await newCustomer();
  const t = await freeTable(c, 2, '20:00');
  const r = await c('POST', '/reservations', { table_id: t.id, party_size: 2, date: day, time: '20:00' });
  assert.equal(r.status, 201);
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  assert.equal((await admin('PUT', `/admin/hours/${dow}`, { is_closed: true })).status, 409);
  assert.equal((await admin('PUT', `/admin/hours/${dow}`, { is_closed: false, open_time: '11:00', close_time: '21:00' })).status, 409);
  assert.equal((await c('PATCH', `/reservations/${r.body.id}`, { action: 'cancel' })).status, 200);
});
