import { Router } from 'express';
import { body, param, query as q } from 'express-validator';
import { query } from '../db.js';
import { ah, httpError } from '../errors.js';
import { requireAuth, requireRole } from '../auth.js';
import { validate, isRealDate, TIME_RE } from '../validate.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

// YYYY-MM-DD, restoranın saat diliminde (Vercel sunucuları UTC çalışır)
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

// ---------- Panel özeti ----------
r.get('/dashboard', ah(async (_req, res) => {
  const d = today();
  const [stats] = await query(
    `SELECT
        COUNT(*) FILTER (WHERE start_at::date = $1 AND status IN ('pending','confirmed','completed')) AS today_count,
        COALESCE(SUM(party_size) FILTER (WHERE start_at::date = $1 AND status IN ('pending','confirmed','completed')), 0) AS today_guests,
        COUNT(*) FILTER (WHERE status = 'pending' AND start_at >= now()) AS pending_count,
        COUNT(*) FILTER (WHERE status IN ('pending','confirmed') AND start_at >= now()) AS upcoming_count,
        COUNT(*) FILTER (WHERE start_at >= date_trunc('week', $1::date) AND start_at < date_trunc('week', $1::date) + interval '7 days'
                         AND status IN ('pending','confirmed','completed')) AS week_count
       FROM reservations`,
    [d],
  );
  const [tables] = await query('SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total, COALESCE(SUM(capacity) FILTER (WHERE is_active),0) AS seats FROM dining_tables');
  const [customers] = await query("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'");
  const statusDist = await query('SELECT status, COUNT(*) AS n FROM reservations GROUP BY status ORDER BY n DESC');
  const upcoming = await query(
    `SELECT r.id, r.start_at, r.end_at, r.party_size, r.status, r.occasion_note, t.table_no, u.full_name
       FROM reservations r JOIN dining_tables t ON t.id = r.table_id JOIN users u ON u.id = r.user_id
      WHERE r.status IN ('pending','confirmed') AND r.end_at >= now()
      ORDER BY r.start_at LIMIT 8`,
  );
  res.json({ today: d, ...stats, tables, customers: customers.n, statusDist, upcoming });
}));

// ---------- Masalar (CRUD) ----------
const tableRules = [
  body('table_no').isInt({ min: 1, max: 999 }).withMessage('Masa numarası 1-999 arası olmalı').toInt(),
  body('capacity').isInt({ min: 1, max: 30 }).withMessage('Kapasite 1-30 arası olmalı').toInt(),
  body('location').optional({ values: 'null' }).trim().isLength({ max: 50 }).withMessage('Konum en fazla 50 karakter'),
  body('is_active').optional().isBoolean().withMessage('Aktiflik true/false olmalı').toBoolean(),
];
const idParam = param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Geçersiz kayıt numarası').toInt();

r.get('/tables', ah(async (_req, res) => {
  res.json(await query(
    `SELECT t.*,
            COUNT(r.id) FILTER (WHERE r.status IN ('pending','confirmed') AND r.end_at >= now()) AS upcoming,
            COUNT(r.id) AS total_reservations
       FROM dining_tables t LEFT JOIN reservations r ON r.table_id = t.id
      GROUP BY t.id ORDER BY t.table_no`,
  ));
}));

r.post('/tables', ...tableRules, validate, ah(async (req, res) => {
  const { table_no, capacity, location, is_active = true } = req.body;
  const [row] = await query(
    'INSERT INTO dining_tables (table_no, capacity, location, is_active) VALUES ($1, $2, $3, $4) RETURNING *',
    [table_no, capacity, location || null, is_active],
  );
  res.status(201).json(row);
}));

r.put('/tables/:id', idParam, ...tableRules, validate, ah(async (req, res) => {
  const { table_no, capacity, location, is_active } = req.body;
  // Bitmemiş aktif rezervasyonlar: kapasite onlara sığmalı, masa pasif yapılamaz
  const [{ over, active }] = await query(
    `SELECT COUNT(*) FILTER (WHERE party_size > $2) AS over, COUNT(*) AS active FROM reservations
      WHERE table_id = $1 AND status IN ('pending','confirmed') AND end_at >= now()`,
    [req.params.id, capacity],
  );
  if (over > 0) throw httpError(409, `Bu masada yeni kapasiteyi aşan ${over} aktif rezervasyon var`);
  if (is_active === false && active > 0)
    throw httpError(409, `Bu masada ${active} aktif rezervasyon var; önce onları iptal edin veya taşıyın`);
  const [row] = await query(
    `UPDATE dining_tables SET table_no = $2, capacity = $3, location = $4, is_active = COALESCE($5, is_active)
      WHERE id = $1 RETURNING *`,
    [req.params.id, table_no, capacity, location || null, is_active ?? null],
  );
  if (!row) throw httpError(404, 'Masa bulunamadı');
  res.json(row);
}));

r.delete('/tables/:id', idParam, validate, ah(async (req, res) => {
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM reservations WHERE table_id = $1', [req.params.id]);
  if (n > 0) throw httpError(409, `Bu masanın ${n} rezervasyon kaydı var; silmek yerine pasif yapın`);
  const rows = await query('DELETE FROM dining_tables WHERE id = $1 RETURNING id', [req.params.id]);
  if (!rows.length) throw httpError(404, 'Masa bulunamadı');
  res.json({ ok: true });
}));

// ---------- Tüm rezervasyonlar ----------
r.get('/reservations',
  q('from').optional({ values: 'falsy' }).custom(isRealDate).withMessage('Geçerli bir başlangıç tarihi girin'),
  q('to').optional({ values: 'falsy' }).custom(isRealDate).withMessage('Geçerli bir bitiş tarihi girin'),
  q('status').optional({ values: 'falsy' }).isIn(['pending', 'confirmed', 'completed', 'cancelled', 'no_show']).withMessage('Geçersiz durum'),
  q('q').optional().isString().withMessage('Arama metni geçersiz').bail().trim().isLength({ max: 100 }).withMessage('Arama en fazla 100 karakter'),
  validate,
  ah(async (req, res) => {
    const { from, to, status, q: search } = req.query;
    res.json(await query(
      `SELECT r.id, r.user_id, r.table_id, r.start_at, r.end_at, r.party_size, r.status, r.occasion_note, r.created_at,
              t.table_no, t.location, u.full_name, u.email, u.phone
         FROM reservations r
         JOIN dining_tables t ON t.id = r.table_id
         JOIN users u ON u.id = r.user_id
        WHERE ($1::date IS NULL OR r.start_at >= $1::date)
          AND ($2::date IS NULL OR r.start_at < $2::date + 1)
          AND ($3::text IS NULL OR r.status = $3)
          AND ($4::text IS NULL OR strpos(lower(concat_ws(' ', u.full_name, u.email, r.occasion_note) COLLATE "tr-TR-x-icu"),
                                          lower($4 COLLATE "tr-TR-x-icu")) > 0)
        ORDER BY r.start_at DESC
        LIMIT 500`,
      // Türkçe büyük/küçük harf (İ/ı, Ş/ş) ICU kuralıyla; strpos ile % ve _ joker karakter sayılmaz
      [from || null, to || null, status || null, search || null],
    ));
  }));

// Günlük masa planı: o gün her masanın rezervasyonları (zaman çizelgesi için)
r.get('/schedule', q('date').custom(isRealDate).withMessage('Tarih gerekli'), validate, ah(async (req, res) => {
  const { date } = req.query;
  const [hours] = await query('SELECT * FROM restaurant_hours WHERE day_of_week = EXTRACT(DOW FROM $1::date)', [date]);
  const tables = await query('SELECT * FROM dining_tables ORDER BY table_no');
  const reservations = await query(
    `SELECT r.id, r.table_id, r.start_at, r.end_at, r.party_size, r.status, r.occasion_note, u.full_name
       FROM reservations r JOIN users u ON u.id = r.user_id
      WHERE r.start_at::date = $1 AND r.status <> 'cancelled'
      ORDER BY r.start_at`,
    [date],
  );
  res.json({ date, hours, tables, reservations });
}));

// ---------- Raporlar ----------
// Günlük yoğunluk raporu (JOIN + GROUP BY + aggregate), belgedeki sorgunun genişletilmiş hali
r.get('/reports/daily',
  q('from').custom(isRealDate).withMessage('Başlangıç tarihi gerekli'),
  q('to').custom(isRealDate).withMessage('Bitiş tarihi gerekli'),
  validate,
  ah(async (req, res) => {
    const { from, to } = req.query;
    const span = (Date.parse(to) - Date.parse(from)) / 86400000;
    if (span < 0) throw httpError(400, 'Başlangıç tarihi bitişten sonra olamaz');
    if (span > 366) throw httpError(400, 'Rapor aralığı en fazla 1 yıl olabilir');
    const days = await query(
      `SELECT d::date AS gun,
              COUNT(r.id) FILTER (WHERE r.status IN ('confirmed','completed')) AS rezervasyon_sayisi,
              COALESCE(SUM(r.party_size) FILTER (WHERE r.status IN ('confirmed','completed')), 0) AS toplam_kisi,
              COUNT(r.id) FILTER (WHERE r.status = 'pending') AS bekleyen,
              COUNT(r.id) FILTER (WHERE r.status = 'cancelled') AS iptal,
              COUNT(r.id) FILTER (WHERE r.status = 'no_show') AS gelmedi
         FROM generate_series($1::date, $2::date, interval '1 day') d
         LEFT JOIN reservations r ON r.start_at::date = d::date
         LEFT JOIN dining_tables t ON t.id = r.table_id
        GROUP BY d ORDER BY d`,
      [from, to],
    );
    const hours = await query(
      `SELECT EXTRACT(HOUR FROM r.start_at)::int AS saat, COUNT(*) AS rezervasyon_sayisi, SUM(r.party_size) AS toplam_kisi
         FROM reservations r
        WHERE r.status IN ('confirmed','completed') AND r.start_at::date BETWEEN $1 AND $2
        GROUP BY 1 ORDER BY 1`,
      [from, to],
    );
    const tables = await query(
      `SELECT t.table_no, t.capacity, t.location, COUNT(r.id) AS rezervasyon_sayisi,
              COALESCE(SUM(r.party_size), 0) AS toplam_kisi,
              COALESCE(SUM(EXTRACT(EPOCH FROM r.end_at - r.start_at) / 3600), 0)::numeric(10,1) AS dolu_saat
         FROM dining_tables t
         LEFT JOIN reservations r ON r.table_id = t.id AND r.status IN ('confirmed','completed')
                                  AND r.start_at::date BETWEEN $1 AND $2
        GROUP BY t.id ORDER BY rezervasyon_sayisi DESC, t.table_no`,
      [from, to],
    );
    res.json({ from, to, days, hours, tables });
  }));

r.get('/reports/weekly',
  q('weeks').optional().isInt({ min: 1, max: 52 }).withMessage('Hafta sayısı 1-52 arası olmalı').toInt(),
  validate,
  ah(async (req, res) => {
    const weeks = req.query.weeks || 8;
    res.json(await query(
      `SELECT w::date AS hafta_baslangic, (w + interval '6 days')::date AS hafta_bitis,
              COUNT(r.id) FILTER (WHERE r.status IN ('confirmed','completed')) AS rezervasyon_sayisi,
              COALESCE(SUM(r.party_size) FILTER (WHERE r.status IN ('confirmed','completed')), 0) AS toplam_kisi,
              COUNT(r.id) FILTER (WHERE r.status = 'cancelled') AS iptal,
              COUNT(r.id) FILTER (WHERE r.status = 'no_show') AS gelmedi
         FROM generate_series(date_trunc('week', now()) - ($1 - 1) * interval '1 week',
                              date_trunc('week', now()), interval '1 week') w
         LEFT JOIN reservations r ON r.start_at >= w AND r.start_at < w + interval '1 week'
        GROUP BY w ORDER BY w`,
      [weeks],
    ));
  }));

// ---------- Çalışma saatleri ----------
r.put('/hours/:day',
  param('day').isInt({ min: 0, max: 6 }).withMessage('Gün 0 (Pazar) - 6 (Cumartesi) arası olmalı').toInt(),
  body('is_closed').isBoolean().withMessage('Kapalı bilgisi true/false olmalı').toBoolean(),
  body('open_time').if(body('is_closed').equals('false')).matches(TIME_RE).withMessage('Açılış saati SS:DD olmalı'),
  body('close_time').if(body('is_closed').equals('false')).matches(TIME_RE).withMessage('Kapanış saati SS:DD olmalı'),
  validate,
  ah(async (req, res) => {
    const { is_closed, open_time, close_time } = req.body;
    if (!is_closed && open_time >= close_time) throw httpError(400, 'Açılış saati kapanıştan önce olmalı');
    // Yeni saatlerin dışında kalacak, henüz bitmemiş aktif rezervasyon varsa değişikliğe izin verme
    const [{ n }] = await query(
      `SELECT COUNT(*) AS n FROM reservations
        WHERE status IN ('pending','confirmed') AND end_at >= now() AND EXTRACT(DOW FROM start_at) = $1
          AND ($2 OR start_at::time < $3::time OR end_at::time > $4::time OR end_at::date > start_at::date)`,
      [req.params.day, is_closed, is_closed ? '00:00' : open_time, is_closed ? '23:59' : close_time],
    );
    if (n > 0) throw httpError(409, `Bu değişiklik ${n} aktif rezervasyonu saat dışında bırakıyor; önce onları iptal edin veya taşıyın`);
    const [row] = await query(
      `INSERT INTO restaurant_hours (day_of_week, open_time, close_time, is_closed) VALUES ($1, $2, $3, $4)
       ON CONFLICT (day_of_week) DO UPDATE SET open_time = EXCLUDED.open_time, close_time = EXCLUDED.close_time,
                                               is_closed = EXCLUDED.is_closed
       RETURNING *`,
      [req.params.day, is_closed ? null : open_time, is_closed ? null : close_time, is_closed],
    );
    res.json(row);
  }));

// ---------- Bildirim günlüğü ----------
r.get('/notifications', ah(async (req, res) => {
  const type = req.query.type || null;
  res.json(await query(
    `SELECT n.id, n.reservation_id, n.type, n.message, n.created_at, u.full_name, u.email, u.phone
       FROM notification_logs n
       JOIN reservations r ON r.id = n.reservation_id
       JOIN users u ON u.id = r.user_id
      WHERE ($1::text IS NULL OR n.type = $1)
      ORDER BY n.created_at DESC, n.id DESC LIMIT 300`,
    [type],
  ));
}));

// ---------- Müşteriler ----------
r.get('/customers', ah(async (_req, res) => {
  res.json(await query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.created_at,
            COUNT(r.id) AS total, COUNT(r.id) FILTER (WHERE r.status = 'completed') AS completed,
            COUNT(r.id) FILTER (WHERE r.status = 'no_show') AS no_show,
            MAX(r.start_at) FILTER (WHERE r.status = 'completed') AS last_visit
       FROM users u LEFT JOIN reservations r ON r.user_id = u.id
      WHERE u.role = 'customer'
      GROUP BY u.id ORDER BY u.full_name`,
  ));
}));

export default r;
