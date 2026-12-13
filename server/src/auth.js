import jwt from 'jsonwebtoken';
import { httpError } from './errors.js';

const COOKIE = 'token';
const secret = () => process.env.JWT_SECRET;

export function issueToken(res, user) {
  const token = jwt.sign({ id: user.id, role: user.role, name: user.full_name }, secret(), { expiresIn: '1d' });
  // httpOnly: JavaScript (ve olası XSS) token'ı okuyamaz
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000,
  });
}

export const clearToken = (res) => res.clearCookie(COOKIE);

/** Giriş zorunlu: geçerli JWT yoksa 401. */
export function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.[COOKIE] || (req.headers.authorization || '').replace(/^Bearer /, '');
    req.user = jwt.verify(token, secret());
    next();
  } catch {
    next(httpError(401, 'Bu işlem için giriş yapmalısınız'));
  }
}

/** Rol kontrolü: requireAuth'tan sonra kullanılır. */
export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(httpError(403, 'Bu işlem için yetkiniz yok'));
