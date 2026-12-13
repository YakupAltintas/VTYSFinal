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

/** "2026-10-23" + "19:00" + 120 dk -> ["2026-10-23 19:00:00", "2026-10-23 21:00:00"] */
export function buildRange(date, time, durationMin) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, hh, mm));
  const end = new Date(start.getTime() + durationMin * 60000);
  const fmt = (t) => t.toISOString().slice(0, 19).replace('T', ' ');
  return [fmt(start), fmt(end)];
}
