import { validationResult } from 'express-validator';
import { httpError } from './errors.js';

/** express-validator kurallarından sonra çalışır; ilk hatayı 400 olarak döner. */
export function validate(req, _res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const first = result.array()[0];
  next(httpError(400, first.msg, result.array().map((e) => ({ field: e.path, message: e.msg }))));
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Takvimde gerçekten var olan bir gün mü? (2027-02-30 gibi tarihler Date'te sonraki aya kayar) */
export const isRealDate = (v) =>
  typeof v === 'string' && DATE_RE.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** "2026-10-23" + "19:00" + 120 dk -> ["2026-10-23 19:00:00", "2026-10-23 21:00:00"] */
export function buildRange(date, time, durationMin) {
  if (!isRealDate(date) || typeof time !== 'string' || !TIME_RE.test(time)) throw httpError(400, 'Geçersiz tarih veya saat');
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const end = new Date(start.getTime() + durationMin * 60000);
  const fmt = (t) => t.toISOString().slice(0, 19).replace('T', ' ');
  return [fmt(start), fmt(end)];
}
