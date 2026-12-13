import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { query } from './db.js';
import { errorHandler, ah } from './errors.js';
import authRoutes from './routes/auth.js';
import tableRoutes from './routes/tables.js';
import reservationRoutes from './routes/reservations.js';
import menuRoutes from './routes/menu.js';
import adminRoutes from './routes/admin.js';

if (!process.env.JWT_SECRET) {
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (dbUrl && process.env.VERCEL) {
    // Vercel'de JWT_SECRET tanımlanmadıysa: gizli DATABASE_URL'den türetilmiş sabit bir anahtar
    // (her soğuk başlatmada aynı kalır, oturumlar düşmez). Tercihen JWT_SECRET ayrıca tanımlanmalı.
    process.env.JWT_SECRET = crypto.createHmac('sha256', dbUrl).update('restoran-jwt').digest('hex');
  } else {
    // Yerel geliştirme: .env yoksa her başlatmada rastgele anahtar
    process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
    console.warn('[uyarı] JWT_SECRET tanımlı değil, geçici rastgele anahtar kullanılıyor (server/.env.example dosyasına bakın)');
  }
}

const app = express();
app.disable('x-powered-by');
// Yalnızca Vercel'in vekil sunucusuna güven: doğrudan erişimde sahte X-Forwarded-For ile hız sınırı aşılamasın
if (process.env.VERCEL) app.set('trust proxy', 1);
// CSP kapalı: derlenmiş arayüz Express'ten sunulduğunda Google giriş betiği ve fontlar yüklenebilsin.
// COOP "allow-popups": Google giriş penceresi sayfaya sonucu iletebilsin.
app.use(helmet({ contentSecurityPolicy: false, crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' } }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', ah(async (_req, res) => {
  const [{ now }] = await query('SELECT now()::text AS now');
  res.json({ ok: true, now });
}));

// Herkese açık: çalışma saatleri (rezervasyon formu için)
app.get('/api/hours', ah(async (_req, res) => {
  res.json(await query('SELECT day_of_week, open_time, close_time, is_closed FROM restaurant_hours ORDER BY day_of_week'));
}));

app.use('/api/auth', authRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/reservations', reservationRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Uç nokta bulunamadı' }));

// Yerelde üretim modu: derlenmiş React arayüzünü de aynı sunucudan ver (Vercel'de arayüzü Vercel sunar)
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (!process.env.VERCEL && fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);

export default app;
