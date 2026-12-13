import crypto from 'node:crypto';
import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { body } from 'express-validator';
import { query } from '../db.js';
import { ah, httpError } from '../errors.js';
import { issueToken, clearToken, requireAuth } from '../auth.js';
import { validate } from '../validate.js';

const r = Router();
const publicUser = ({ id, full_name, email, phone, role, created_at }) => ({ id, full_name, email, phone, role, created_at });

// Kaba kuvvet denemelerine karşı: 15 dakikada en fazla 20 giriş/kayıt denemesi
// (AUTH_RATE_LIMIT yalnızca yerel testlerde sınırı yükseltmek için; varsayılan 20)
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT) || 20, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Çok fazla deneme yapıldı, birkaç dakika sonra tekrar deneyin' } });

r.post('/register', limiter,
  body('full_name').isString().withMessage('Ad soyad metin olmalı').bail().trim().isLength({ min: 2, max: 100 }).withMessage('Ad soyad 2-100 karakter olmalı'),
  body('email').isString().withMessage('Geçerli bir e-posta girin').bail().trim().isEmail().withMessage('Geçerli bir e-posta girin').normalizeEmail({ gmail_remove_dots: false }),
  // bcrypt yalnızca ilk 72 baytı kullanır; daha uzun şifreler sessizce kesilmesin
  body('password').isString().withMessage('Şifre metin olmalı').bail()
    .isLength({ min: 6 }).withMessage('Şifre en az 6 karakter olmalı').bail()
    .custom((v) => Buffer.byteLength(v) <= 72).withMessage('Şifre en fazla 72 bayt olabilir'),
  body('phone').optional({ values: 'falsy' }).isString().withMessage('Geçerli bir telefon girin').bail().trim()
    .matches(/^(?=(?:\D*\d){7,15}\D*$)[0-9 +()-]{7,20}$/).withMessage('Geçerli bir telefon girin'),
  validate,
  ah(async (req, res) => {
    const { full_name, email, password, phone } = req.body;
    const hash = await bcrypt.hash(password, 10);
    const [user] = await query(
      `INSERT INTO users (full_name, email, password_hash, phone) VALUES ($1, $2, $3, $4) RETURNING *`,
      [full_name, email, hash, phone || null],
    );
    issueToken(res, user);
    res.status(201).json({ user: publicUser(user) });
  }));

r.post('/login', limiter,
  body('email').isString().withMessage('Geçerli bir e-posta girin').bail().trim().isEmail().withMessage('Geçerli bir e-posta girin').normalizeEmail({ gmail_remove_dots: false }),
  body('password').isString().withMessage('Şifre gerekli').bail().notEmpty().withMessage('Şifre gerekli'),
  validate,
  ah(async (req, res) => {
    const [user] = await query('SELECT * FROM users WHERE email = $1', [req.body.email]);
    const ok = user && (await bcrypt.compare(req.body.password, user.password_hash));
    if (!ok) throw httpError(401, 'E-posta veya şifre hatalı');
    issueToken(res, user);
    res.json({ user: publicUser(user) });
  }));

// ---- Google ile giriş ----
// Arayüz Google'ın verdiği kimlik belirtecini (ID token) gönderir; imzası, hedef uygulaması (aud)
// ve süresi Google'ın açık anahtarlarıyla doğrulanır. Gizli anahtar (client secret) gerekmez.
const googleClientId = () => process.env.GOOGLE_CLIENT_ID || '';
let googleClient;

r.get('/config', (_req, res) => res.json({ googleClientId: googleClientId() || null }));

r.post('/google', limiter,
  body('credential').isString().isLength({ min: 20, max: 4096 }).withMessage('Google kimliği eksik'),
  validate,
  ah(async (req, res) => {
    if (!googleClientId()) throw httpError(503, 'Google ile giriş bu sunucuda etkin değil');
    googleClient ??= new OAuth2Client(googleClientId());
    let p;
    try {
      const ticket = await googleClient.verifyIdToken({ idToken: req.body.credential, audience: googleClientId() });
      p = ticket.getPayload();
    } catch {
      throw httpError(401, 'Google kimliği doğrulanamadı, tekrar deneyin');
    }
    if (!p?.email || !p.email_verified) throw httpError(401, 'Google hesabının e-postası doğrulanmamış');
    const email = p.email.toLowerCase();

    let [user] = await query('SELECT * FROM users WHERE lower(email) = $1', [email]);
    let created = false;
    if (!user) {
      // İlk girişte müşteri hesabı açılır. Şifreyle giriş kapalı kalsın diye kimsenin bilmediği rastgele bir şifre konur.
      const hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      const name = (p.name || email.split('@')[0]).slice(0, 100);
      [user] = await query(
        `INSERT INTO users (full_name, email, password_hash) VALUES ($1, $2, $3) RETURNING *`,
        [name.length >= 2 ? name : email.split('@')[0], email, hash],
      );
      created = true;
    } else if (user.role === 'customer') {
      // Kayıtta e-posta doğrulanmadığı için başkası bu adresle şifreli hesap açmış olabilir.
      // Gerçek sahibi Google ile kanıtladı: eski (doğrulanmamış) şifreyi geçersiz kıl.
      const hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      await query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, hash]);
    }
    issueToken(res, user);
    res.status(created ? 201 : 200).json({ user: publicUser(user), created });
  }));

r.post('/logout', (_req, res) => {
  clearToken(res);
  res.json({ ok: true });
});

// Oturum yoksa hata değil { user: null } döner (arayüz açılışta bunu sorar)
r.get('/me', (req, res, next) => requireAuth(req, res, (err) => (err ? res.json({ user: null }) : next())),
  ah(async (req, res) => {
    const [user] = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    res.json({ user: user ? publicUser(user) : null });
  }));

export default r;
