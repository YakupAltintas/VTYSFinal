import axios from 'axios';

// Vite geliştirme sunucusu /api isteklerini localhost:3001'e yönlendirir (vite.config.js).
// JWT httpOnly çerezde tutulur; withCredentials ile her istekte gönderilir.
export const api = axios.create({ baseURL: '/api', withCredentials: true });

export const errMsg = (e) => e?.response?.data?.error || (e?.response ? 'Beklenmeyen bir hata oluştu' : 'Sunucuya ulaşılamıyor');

// ---------- Tarih / biçim yardımcıları ----------
export const todayStr = () => new Date().toLocaleDateString('sv-SE');
export const addDays = (d, n) => {
  const t = new Date(`${d}T12:00:00`);
  t.setDate(t.getDate() + n);
  return t.toLocaleDateString('sv-SE');
};
const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
export const DAY_NAMES = days;
export const dayName = (d) => days[new Date(`${d}T12:00:00`).getDay()];
/** "2026-10-23 19:00:00" -> "23 Eki 2026" */
export const fmtDate = (ts) => {
  const [y, m, d] = ts.slice(0, 10).split('-');
  return `${Number(d)} ${months[Number(m) - 1]} ${y}`;
};
export const fmtTime = (ts) => ts.slice(11, 16);
export const fmtDateTime = (ts) => `${fmtDate(ts)} · ${fmtTime(ts)}`;
export const fmtPrice = (n) => `${Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₺`;
export const isFuture = (ts) => new Date(ts.replace(' ', 'T')) > new Date();

export const STATUS = {
  pending: { label: 'Onay bekliyor', tone: 'amber' },
  confirmed: { label: 'Onaylandı', tone: 'green' },
  completed: { label: 'Tamamlandı', tone: 'blue' },
  cancelled: { label: 'İptal', tone: 'gray' },
  no_show: { label: 'Gelmedi', tone: 'red' },
};
// Sunucudaki durum makinesiyle aynı
export const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'no_show', 'cancelled'],
  completed: [],
  cancelled: [],
  no_show: [],
};
export const NOTIF = {
  created: 'Oluşturuldu', confirmed: 'Onaylandı', rescheduled: 'Saat değişti',
  cancelled: 'İptal', completed: 'Tamamlandı', no_show: 'Gelmedi',
};
