import express from 'express'; import cors from 'cors'; import pg from 'pg';
import bcrypt from 'bcryptjs'; import jwt from 'jsonwebtoken';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/restoran' });
const SECRET = process.env.JWT_SECRET || 'dev-secret', DURATION_H = 2;
const app = express(); app.use(cors(), express.json());
const q = (t, p) => pool.query(t, p).then(r => r.rows);
const wrap = f => (req, res) => f(req, res).catch(e => { console.error(e); res.status(e.status || 500).json({ error: e.message }); });
const err = (status, message) => Object.assign(new Error(message), { status });
const auth = (req, res, next) => { try { req.user = jwt.verify((req.headers.authorization || '').slice(7), SECRET); next(); } catch { res.status(401).json({ error: 'Giriş gerekli' }); } };
const admin = (req, res, next) => req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Yetkisiz' });
const token = u => ({ token: jwt.sign({ id: u.id, role: u.role, name: u.name }, SECRET, { expiresIn: '1d' }), name: u.name, role: u.role });

app.post('/api/register', wrap(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) throw err(400, 'Eksik alan');
  const [u] = await q('INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING *', [name, email, await bcrypt.hash(password, 10)]);
  if (!u) throw err(409, 'E-posta kayıtlı'); res.json(token(u));
}));
app.post('/api/login', wrap(async (req, res) => {
  const [u] = await q('SELECT * FROM users WHERE email=$1', [req.body.email]);
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash))) throw err(401, 'Hatalı bilgi');
  res.json(token(u));
}));

// Çalışma saati kontrolü: başlangıç ve bitiş açılış-kapanış aralığında olmalı
async function checkHours(db, date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) throw err(400, 'Tarih/saat biçimi hatalı');
  if (new Date(`${date}T${time}`) < new Date()) throw err(400, 'Geçmiş bir zamana rezervasyon yapılamaz');
  const [r] = (await db.query(`SELECT * FROM restaurant_hours WHERE day_of_week = EXTRACT(dow FROM $1::date)`, [date])).rows;
  if (!r || r.is_closed) throw err(400, 'Restoran bu gün kapalı');
  // Not: time + interval gece yarısında başa sarar (22:00+2s = 00:00), bu yüzden tarih+saat (timestamp) üzerinden karşılaştırılır
  const ok = (await db.query(`SELECT ($1::date + $2::time >= $1::date + $3::time
    AND $1::date + $2::time + interval '${DURATION_H} hours' <= $1::date + $4::time) ok`, [date, time, r.open_time, r.close_time])).rows[0].ok;
  if (!ok) throw err(400, `Çalışma saatleri dışında (${r.open_time.slice(0, 5)}-${r.close_time.slice(0, 5)}, süre ${DURATION_H} saat)`);
}
app.get('/api/availability', wrap(async (req, res) => {
  const { date, time, guests = 1 } = req.query;
  await checkHours(pool, date, time);
  res.json(await q(`SELECT t.* FROM tables t WHERE t.capacity >= $3 AND NOT EXISTS (
    SELECT 1 FROM reservations r WHERE r.table_id=t.id AND r.status='confirmed'
    AND tsrange(r.starts_at,r.ends_at) && tsrange($1::date+$2::time, $1::date+$2::time+interval '${DURATION_H} hours'))
    ORDER BY t.capacity,t.id`, [date, time, guests]));
}));

// Transaction + masa satırı kilidi + EXCLUDE constraint (son savunma hattı)
async function book(userId, { table_id, date, time, guests, special_note }, replaceId) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await checkHours(c, date, time);
    const [t] = (await c.query('SELECT * FROM tables WHERE id=$1 FOR UPDATE', [table_id])).rows;
    if (!t) throw err(404, 'Masa yok');
    if (guests > t.capacity) throw err(400, 'Masa kapasitesi yetersiz');
    if (replaceId) await c.query(`UPDATE reservations SET status='cancelled' WHERE id=$1 AND user_id=$2 AND status='confirmed'`, [replaceId, userId]);
    const { rows: [r] } = await c.query(`INSERT INTO reservations(user_id,table_id,starts_at,ends_at,guests,special_note)
      VALUES($1,$2,$3::date+$4::time,$3::date+$4::time+interval '${DURATION_H} hours',$5,$6) RETURNING *`, [userId, table_id, date, time, guests, special_note || null]);
    await c.query(`INSERT INTO notification_log(user_id,reservation_id,type,message) VALUES($1,$2,'confirmation',$3),($1,$2,'reminder',$4)`, [userId, r.id,
      `[SMS/E-posta simülasyonu] Rezervasyonunuz onaylandı: ${t.label}, ${date} ${time}`,
      `[Hatırlatma simülasyonu] ${date} ${time} rezervasyonu için hatırlatma planlandı`]);
    await c.query('COMMIT'); return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e.code === '23P01' ? err(409, 'Bu masa seçilen saatte dolu') : e;
  } finally { c.release(); }
}
app.post('/api/reservations', auth, wrap(async (req, res) => res.status(201).json(await book(req.user.id, req.body))));
app.get('/api/reservations/mine', auth, wrap(async (req, res) => res.json(await q(
  `SELECT r.*, t.label FROM reservations r JOIN tables t ON t.id=r.table_id WHERE user_id=$1 ORDER BY starts_at DESC`, [req.user.id]))));
app.delete('/api/reservations/:id', auth, wrap(async (req, res) => {
  const [r] = await q(`UPDATE reservations SET status='cancelled' WHERE id=$1 AND (user_id=$2 OR $3='admin') AND status='confirmed' RETURNING *`, [req.params.id, req.user.id, req.user.role]);
  if (!r) throw err(404, 'Bulunamadı');
  await q(`INSERT INTO notification_log(user_id,reservation_id,type,message) VALUES($1,$2,'cancellation','[Simülasyon] Rezervasyon iptal edildi')`, [r.user_id, r.id]);
  res.json(r);
}));
// Saat değiştirme: eskisini iptal + yenisini oluştur, tek transaction
app.put('/api/reservations/:id', auth, wrap(async (req, res) => {
  const [old] = await q(`SELECT * FROM reservations WHERE id=$1 AND user_id=$2 AND status='confirmed'`, [req.params.id, req.user.id]);
  if (!old) throw err(404, 'Bulunamadı');
  res.json(await book(req.user.id, { guests: old.guests, special_note: old.special_note, ...req.body }, old.id));
}));

app.get('/api/menu', wrap(async (_, res) => res.json(await q(
  `SELECT c.id,c.name,COALESCE(json_agg(i ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL),'[]') items
   FROM menu_categories c LEFT JOIN menu_items i ON i.category_id=c.id GROUP BY c.id ORDER BY c.sort_order,c.id`))));
app.post('/api/admin/categories', auth, admin, wrap(async (req, res) => res.json((await q('INSERT INTO menu_categories(name) VALUES($1) RETURNING *', [req.body.name]))[0])));
app.post('/api/admin/items', auth, admin, wrap(async (req, res) => { const b = req.body;
  res.json((await q('INSERT INTO menu_items(category_id,name,description,price) VALUES($1,$2,$3,$4) RETURNING *', [b.category_id, b.name, b.description, b.price]))[0]); }));
app.put('/api/admin/items/:id', auth, admin, wrap(async (req, res) => { const b = req.body;
  res.json((await q('UPDATE menu_items SET name=$2,description=$3,price=$4,is_available=$5 WHERE id=$1 RETURNING *', [req.params.id, b.name, b.description, b.price, b.is_available ?? true]))[0]); }));
app.delete('/api/admin/items/:id', auth, admin, wrap(async (req, res) => { await q('DELETE FROM menu_items WHERE id=$1', [req.params.id]); res.json({ ok: 1 }); }));

app.get('/api/hours', wrap(async (_, res) => res.json(await q('SELECT * FROM restaurant_hours ORDER BY day_of_week'))));
app.put('/api/admin/hours/:d', auth, admin, wrap(async (req, res) => { const b = req.body;
  res.json((await q('UPDATE restaurant_hours SET open_time=$2,close_time=$3,is_closed=$4 WHERE day_of_week=$1 RETURNING *', [req.params.d, b.open_time, b.close_time, !!b.is_closed]))[0]); }));

app.get('/api/admin/report', auth, admin, wrap(async (req, res) => {
  const { range = 'daily', date = new Date().toLocaleDateString('sv-SE') } = req.query; const daily = range === 'daily';
  res.json(await q(`SELECT ${daily ? `to_char(starts_at,'HH24:00')` : `to_char(starts_at,'YYYY-MM-DD')`} AS label,
    COUNT(*)::int AS reservations, SUM(guests)::int AS guests FROM reservations WHERE status='confirmed'
    AND starts_at >= $1::date AND starts_at < $1::date + interval '${daily ? '1 day' : '7 days'}' GROUP BY 1 ORDER BY 1`, [date]));
}));
app.get('/api/admin/reservations', auth, admin, wrap(async (_, res) => res.json(await q(
  `SELECT r.*,t.label,u.name FROM reservations r JOIN tables t ON t.id=r.table_id JOIN users u ON u.id=r.user_id ORDER BY starts_at DESC LIMIT 100`))));
app.get('/api/admin/notifications', auth, admin, wrap(async (_, res) => res.json(await q('SELECT * FROM notification_log ORDER BY id DESC LIMIT 50'))));

const [a] = await q(`SELECT 1 FROM users WHERE role='admin'`);
if (!a) await q(`INSERT INTO users(name,email,password_hash,role) VALUES('Yönetici','admin@restoran.com',$1,'admin')`, [await bcrypt.hash('admin123', 10)]);
app.listen(3001, () => console.log('API :3001'));
