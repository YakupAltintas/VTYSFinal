import { Router } from 'express';
import { body, param, query as q } from 'express-validator';
import { query } from '../db.js';
import { ah, httpError } from '../errors.js';
import { requireAuth, requireRole } from '../auth.js';
import { validate, DATE_RE, TIME_RE } from '../validate.js';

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
  body('is_active').optional().isBoolean().toBoolean(),
];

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

r.put('/tables/:id', param('id').isInt().toInt(), ...tableRules, validate, ah(async (req, res) => {
  const { table_no, capacity, location, is_active = true } = req.body;
  // Kapasite düşürülürken gelecekteki aktif rezervasyonlar sığmıyorsa uyar
  const [{ n }] = await query(
    `SELECT COUNT(*) AS n FROM reservations
      WHERE table_id = $1 AND status IN ('pending','confirmed') AND start_at >= now() AND party_size > $2`,
    [req.params.id, capacity],
  );
  if (n > 0) throw httpError(409, `Bu masada yeni kapasiteyi aşan ${n} aktif rezervasyon var`);
  const [row] = await query(
    'UPDATE dining_tables SET table_no = $2, capacity = $3, location = $4, is_active = $5 WHERE id = $1 RETURNING *',
    [req.params.id, table_no, capacity, location || null, is_active],
  );
  if (!row) throw httpError(404, 'Masa bulunamadı');
  res.json(row);
}));

r.delete('/tables/:id', param('id').isInt().toInt(), validate, ah(async (req, res) => {
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM reservations WHERE table_id = $1', [req.params.id]);
  if (n > 0) throw httpError(409, `Bu masanın ${n} rezervasyon kaydı var; silmek yerine pasif yapın`);
  const rows = await query('DELETE FROM dining_tables WHERE id = $1 RETURNING id', [req.params.id]);
  if (!rows.length) throw httpError(404, 'Masa bulunamadı');
  res.json({ ok: true });
}));

// ---------- Tüm rezervasyonlar ----------
r.get('/reservations',
  q('from').optional({ values: 'falsy' }).matches(DATE_RE),
  q('to').optional({ values: 'falsy' }).matches(DATE_RE),
  q('status').optional({ values: 'falsy' }).isIn(['pending', 'confirmed', 'completed', 'cancelled', 'no_show']),
  q('q').optional().trim().isLength({ max: 100 }),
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
          AND ($4::text IS NULL OR u.full_name ILIKE '%' || $4 || '%' OR u.email ILIKE '%' || $4 || '%'
               OR r.occasion_note ILIKE '%' || $4 || '%')
        ORDER BY r.start_at DESC
        LIMIT 500`,
      [from || null, to || null, status || null, search || null],
    ));
  }));

// Günlük masa planı: o gün her masanın rezervasyonları (zaman çizelgesi için)
r.get('/schedule', q('date').matches(DATE_RE).withMessage('Tarih gerekli'), validate, ah(async (req, res) => {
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
  q('from').matches(DATE_RE).withMessage('Başlangıç tarihi gerekli'),
  q('to').matches(DATE_RE).withMessage('Bitiş tarihi gerekli'),
  validate,
  ah(async (req, res) => {
    const { from, to } = req.query;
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
  q('weeks').optional().isInt({ min: 1, max: 52 }).toInt(),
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
  param('day').isInt({ min: 0, max: 6 }).toInt(),
  body('is_closed').isBoolean().toBoolean(),
  body('open_time').if(body('is_closed').equals('false')).matches(TIME_RE).withMessage('Açılış saati SS:DD olmalı'),
  body('close_time').if(body('is_closed').equals('false')).matches(TIME_RE).withMessage('Kapanış saati SS:DD olmalı'),
  validate,
  ah(async (req, res) => {
    const { is_closed, open_time, close_time } = req.body;
    if (!is_closed && open_time >= close_time) throw httpError(400, 'Açılış saati kapanıştan önce olmalı');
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
            COUNT(r.id) FILTER (WHERE r.status = 'no_show') AS no_show, MAX(r.start_at) AS last_visit
       FROM users u LEFT JOIN reservations r ON r.user_id = u.id
      GROUP BY u.id ORDER BY u.role, u.full_name`,
  ));
}));

export default r;
