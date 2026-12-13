// Kullanım: npm run set-password -- <e-posta> <yeni-şifre>
// Bir kullanıcının şifresini bcrypt ile hash'leyip günceller (ör. örnek verideki hesaplar için).
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 6) {
  console.error('Kullanım: npm run set-password -- <e-posta> <yeni-şifre (en az 6 karakter)>');
  process.exit(1);
}
const hash = await bcrypt.hash(password, 10);
const { rowCount } = await pool.query('UPDATE users SET password_hash = $2 WHERE email = $1', [email, hash]);
console.log(rowCount ? `Şifre güncellendi: ${email}` : `Kullanıcı bulunamadı: ${email}`);
await pool.end();
