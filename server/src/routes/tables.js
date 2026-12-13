import { Router } from 'express';
import { query as q } from 'express-validator';
import { query } from '../db.js';
import { ah, httpError } from '../errors.js';
import { validate, isRealDate, TIME_RE, buildRange } from '../validate.js';

const r = Router();

/** Çalışma saati / geçmiş zaman ön kontrolü: kullanıcıya anlaşılır mesaj vermek için.
 *  Asıl garanti veritabanındaki trg_reservation_rules tetikleyicisidir. */
export async function precheckSlot(start, end) {
  const [row] = await query(
    `SELECT h.is_closed, h.open_time, h.close_time,
            $1::timestamp < (now() AT TIME ZONE 'Europe/Istanbul') AS in_past,
            $1::timestamp::date <> $2::timestamp::date AS crosses_day,
            $1::timestamp::time < h.open_time OR $2::timestamp::time > h.close_time AS outside
       FROM restaurant_hours h
      WHERE h.day_of_week = EXTRACT(DOW FROM $1::timestamp)`,
    [start, end],
  );
  if (!row || row.is_closed) throw httpError(400, 'Restoran bu gün kapalı');
  if (row.in_past) throw httpError(400, 'Geçmiş zamana rezervasyon yapılamaz');
  if (row.crosses_day || row.outside)
    throw httpError(400, `Rezervasyon çalışma saatleri dışında (${row.open_time.slice(0, 5)} - ${row.close_time.slice(0, 5)})`);
}

// GET /api/tables/available?date=2026-12-20&time=19:00&party_size=4&duration=120
r.get('/available',
  q('date').custom(isRealDate).withMessage('Geçerli bir tarih girin (YYYY-AA-GG)'),
  q('time').matches(TIME_RE).withMessage('Saat SS:DD biçiminde olmalı'),
  q('party_size').isInt({ min: 1, max: 30 }).withMessage('Kişi sayısı 1-30 arası olmalı').toInt(),
  q('duration').optional().isInt({ min: 30, max: 240 }).withMessage('Süre 30-240 dakika olmalı').toInt(),
  q('exclude_reservation').optional().isInt({ min: 0, max: 2147483647 }).withMessage('Geçersiz rezervasyon numarası').toInt(),
  validate,
  ah(async (req, res) => {
    const { date, time, party_size, duration = 120, exclude_reservation = 0 } = req.query;
    const [start, end] = buildRange(date, time, duration);
    await precheckSlot(start, end);
    // NOT EXISTS: seçilen aralıkta aktif (pending/confirmed) rezervasyonu olan masaları dışla
    const tables = await query(
      `SELECT t.id, t.table_no, t.capacity, t.location
         FROM dining_tables t
        WHERE t.is_active
          AND t.capacity >= $3
          AND NOT EXISTS (
                SELECT 1 FROM reservations r
                 WHERE r.table_id = t.id
                   AND r.status IN ('pending', 'confirmed')
                   AND r.id <> $4
                   AND tsrange(r.start_at, r.end_at) && tsrange($1::timestamp, $2::timestamp))
        ORDER BY t.capacity, t.table_no`,
      [start, end, party_size, exclude_reservation],
    );
    res.json({ start_at: start, end_at: end, tables });
  }));

export default r;
