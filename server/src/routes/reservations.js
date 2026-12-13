import { Router } from 'express';
import { body, param } from 'express-validator';
import { query, tx } from '../db.js';
import { ah, httpError } from '../errors.js';
import { requireAuth } from '../auth.js';
import { validate, isRealDate, TIME_RE, buildRange } from '../validate.js';
import { logNotification } from '../notify.js';
import { precheckSlot } from './tables.js';

const r = Router();
r.use(requireAuth);

/** Durum makinesi: pending → confirmed → completed; pending/confirmed → cancelled; confirmed → no_show */
export const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled', 'no_show'],
  completed: [],
  cancelled: [],
  no_show: [],
};

const SELECT_FULL = `
  SELECT r.id, r.user_id, r.table_id, r.start_at, r.end_at, r.party_size, r.status, r.occasion_note, r.created_at,
         t.table_no, t.location, u.full_name, u.email, u.phone
    FROM reservations r
    JOIN dining_tables t ON t.id = r.table_id
    JOIN users u ON u.id = r.user_id`;

export const getReservation = async (id) => (await query(`${SELECT_FULL} WHERE r.id = $1`, [id]))[0];

const slotRules = [
  body('date').custom(isRealDate).withMessage('Geçerli bir tarih girin (YYYY-AA-GG)'),
  body('time').matches(TIME_RE).withMessage('Saat SS:DD biçiminde olmalı'),
  body('duration').optional().isInt({ min: 30, max: 240 }).withMessage('Süre 30-240 dakika olmalı').toInt(),
];

// POST /api/reservations — müşteri yeni rezervasyon oluşturur (durum: pending)
r.post('/',
  body('table_id').isInt({ min: 1, max: 2147483647 }).withMessage('Masa seçin').toInt(),
  body('party_size').isInt({ min: 1, max: 30 }).withMessage('Kişi sayısı 1-30 arası olmalı').toInt(),
  body('occasion_note').optional({ values: 'falsy' }).isString().withMessage('Not metin olmalı').bail().trim().isLength({ max: 255 }).withMessage('Not en fazla 255 karakter'),
  ...slotRules,
  validate,
  ah(async (req, res) => {
    const { table_id, party_size, occasion_note, date, time, duration = 120 } = req.body;
    const [start, end] = buildRange(date, time, duration);
    await precheckSlot(start, end);
    const id = await tx(async (c) => {
      // Masa satırını kilitle: aynı masaya eşzamanlı gelen istekler sıraya girer
      const { rows: [t] } = await c.query('SELECT id FROM dining_tables WHERE id = $1 FOR UPDATE', [table_id]);
      if (!t) throw httpError(404, 'Masa bulunamadı');
      // Kapasite, aktif masa, çalışma saati: trg_reservation_rules; çakışma: no_double_booking (EXCLUDE)
      const { rows: [row] } = await c.query(
        `INSERT INTO reservations (user_id, table_id, start_at, end_at, party_size, occasion_note)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [req.user.id, table_id, start, end, party_size, occasion_note || null],
      );
      await logNotification(c, row.id, 'created');
      return row.id;
    });
    res.status(201).json(await getReservation(id));
  }));

// GET /api/reservations/my — müşterinin kendi rezervasyonları (geçmiş dahil)
r.get('/my', ah(async (req, res) => {
  res.json(await query(`${SELECT_FULL} WHERE r.user_id = $1 ORDER BY r.start_at DESC`, [req.user.id]));
}));

// PATCH /api/reservations/:id
//   { action: "cancel" }                                   sahibi veya admin
//   { action: "reschedule", date, time, duration, table_id?, party_size? }   sahibi veya admin
//   { status: "confirmed" | "completed" | "no_show" | ... } yalnızca admin
r.patch('/:id',
  param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Geçersiz kayıt numarası').toInt(),
  body('action').optional().isIn(['cancel', 'reschedule']).withMessage('Geçersiz işlem'),
  body('status').optional().isIn(Object.keys(TRANSITIONS)).withMessage('Geçersiz durum'),
  body('table_id').optional().isInt({ min: 1, max: 2147483647 }).withMessage('Geçersiz masa').toInt(),
  body('party_size').optional().isInt({ min: 1, max: 30 }).withMessage('Kişi sayısı 1-30 arası olmalı').toInt(),
  body('date').if(body('action').equals('reschedule')).custom(isRealDate).withMessage('Geçerli bir tarih girin (YYYY-AA-GG)'),
  body('time').if(body('action').equals('reschedule')).matches(TIME_RE).withMessage('Saat SS:DD biçiminde olmalı'),
  body('duration').optional().isInt({ min: 30, max: 240 }).withMessage('Süre 30-240 dakika olmalı').toInt(),
  validate,
  ah(async (req, res) => {
    const { id } = req.params;
    const isAdmin = req.user.role === 'admin';
    const { action } = req.body;
    const newStatus = action === 'cancel' ? 'cancelled' : req.body.status;
    if (!action && !newStatus) throw httpError(400, 'action veya status gerekli');
    if (req.body.status && !isAdmin) throw httpError(403, 'Durumu yalnızca yönetici değiştirebilir');

    await tx(async (c) => {
      const { rows: [cur] } = await c.query('SELECT * FROM reservations WHERE id = $1 FOR UPDATE', [id]);
      if (!cur || (!isAdmin && cur.user_id !== req.user.id)) throw httpError(404, 'Rezervasyon bulunamadı');

      if (action === 'reschedule') {
        if (!['pending', 'confirmed'].includes(cur.status)) throw httpError(400, 'Yalnızca aktif rezervasyonların saati değiştirilebilir');
        const duration = req.body.duration
          ?? Math.round((Date.parse(cur.end_at.replace(' ', 'T')) - Date.parse(cur.start_at.replace(' ', 'T'))) / 60000);
        const [start, end] = buildRange(req.body.date, req.body.time, duration);
        await precheckSlot(start, end);
        const tableId = req.body.table_id ?? cur.table_id;
        const { rows: [t] } = await c.query('SELECT id FROM dining_tables WHERE id = $1 FOR UPDATE', [tableId]);
        if (!t) throw httpError(404, 'Masa bulunamadı');
        // Müşteri onaylı rezervasyonunu değiştirirse yönetici yeniden onaylamalı
        const status = isAdmin ? cur.status : 'pending';
        // Aynı EXCLUDE ve trigger kontrolleri UPDATE için de geçerli; hata olursa eski kayıt korunur
        await c.query(
          'UPDATE reservations SET start_at = $2, end_at = $3, table_id = $4, party_size = $5, status = $6 WHERE id = $1',
          [id, start, end, tableId, req.body.party_size ?? cur.party_size, status],
        );
        await logNotification(c, id, 'rescheduled');
        return;
      }

      if (!TRANSITIONS[cur.status].includes(newStatus))
        throw httpError(400, `Durum "${cur.status}" iken "${newStatus}" yapılamaz`);
      // Başlamış rezervasyonu müşteri iptal edemez; "tamamlandı/gelmedi" ancak başladıktan sonra işaretlenir
      const { rows: [{ started }] } = await c.query(
        "SELECT $1::timestamp <= (now() AT TIME ZONE 'Europe/Istanbul') AS started", [cur.start_at]);
      if (newStatus === 'cancelled' && !isAdmin && started) throw httpError(400, 'Başlamış veya geçmiş bir rezervasyon iptal edilemez');
      if (['completed', 'no_show'].includes(newStatus) && !started) throw httpError(400, 'Rezervasyon saati henüz gelmedi');
      await c.query('UPDATE reservations SET status = $2 WHERE id = $1', [id, newStatus]);
      await logNotification(c, id, newStatus);
    });
    res.json(await getReservation(id));
  }));

export default r;
