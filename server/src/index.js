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
  // Geliştirme kolaylığı: .env yoksa her başlatmada rastgele anahtar (oturumlar yeniden başlatınca düşer)
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  console.warn('[uyarı] JWT_SECRET tanımlı değil, geçici rastgele anahtar kullanılıyor (server/.env.example dosyasına bakın)');
}

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

app.get('/api/health', ah(async (_req, res) => {
  const [{ now }] = await query('SELECT now()::text AS now');
  res.json({ ok: true, db: 'restoran_db', now });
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

// Üretimde derlenmiş React arayüzünü de aynı sunucudan ver
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => console.log(`API hazır: http://localhost:${port}/api  (veritabanı: restoran_db)`));
