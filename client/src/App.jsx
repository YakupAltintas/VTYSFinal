import { useState, useEffect } from 'react';
const S = JSON.parse(localStorage.getItem('s') || 'null');
async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (JSON.parse(localStorage.getItem('s') || '{}').token || '') }, body: body && JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const css = `body{font-family:system-ui;margin:0;background:#faf7f2;color:#222}main{max-width:820px;margin:auto;padding:16px}
nav{background:#7a1f2b;padding:10px;display:flex;gap:8px;flex-wrap:wrap}nav button{background:none;color:#fff;border:0;padding:6px 10px;cursor:pointer;border-radius:6px}nav .on{background:#fff3}
input,select,textarea,button{font:inherit;padding:6px 8px;margin:3px}.card{background:#fff;border:1px solid #e5ddd0;border-radius:8px;padding:12px;margin:8px 0}
.err{color:#b00020}.ok{color:#17692f}.bar{background:#7a1f2b;height:14px;display:inline-block;border-radius:3px}`;
const fmt = d => new Date(d).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
const fmtIn = d => { const x = new Date(d), p = n => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}`; };

export default function App() {
  const [user, setUser] = useState(S); const [tab, setTab] = useState('book');
  const out = () => { localStorage.removeItem('s'); setUser(null); setTab('book'); };
  const tabs = [['book', 'Rezervasyon'], ['menu', 'Menü'], ...(user ? [['mine', 'Rezervasyonlarım']] : [['login', 'Giriş']]), ...(user?.role === 'admin' ? [['admin', 'Yönetim']] : [])];
  return <><style>{css}</style><nav>{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
    {user && <button onClick={out} style={{ marginLeft: 'auto' }}>Çıkış ({user.name})</button>}</nav>
    <main>{tab === 'login' ? <Login done={u => { localStorage.setItem('s', JSON.stringify(u)); setUser(u); setTab('book'); }} />
      : tab === 'menu' ? <Menu /> : tab === 'mine' ? <Mine /> : tab === 'admin' ? <Admin /> : <Book user={user} go={setTab} />}</main></>;
}
const Msg = ({ m }) => m ? <p className={m.ok ? 'ok' : 'err'}>{m.t}</p> : null;
function Login({ done }) {
  const [f, setF] = useState({ name: '', email: '', password: '' }), [reg, setReg] = useState(false), [m, setM] = useState();
  const go = async () => { try { done(await api(reg ? '/register' : '/login', 'POST', f)); } catch (e) { setM({ t: e.message }); } };
  const set = k => e => setF({ ...f, [k]: e.target.value });
  return <div className="card"><h2>{reg ? 'Kayıt' : 'Giriş'}</h2>{reg && <input placeholder="Ad" onChange={set('name')} />}
    <input placeholder="E-posta" onChange={set('email')} /><input type="password" placeholder="Şifre" onChange={set('password')} />
    <button onClick={go}>{reg ? 'Kayıt ol' : 'Giriş yap'}</button><button onClick={() => setReg(!reg)}>{reg ? 'Girişe dön' : 'Hesap oluştur'}</button>
    <Msg m={m} /><small>Yönetici: admin@restoran.com / admin123</small></div>;
}
function Book({ user, go }) {
  const today = new Date().toLocaleDateString('sv-SE'); // yerel tarih (toISOString UTC verir)
  const [f, setF] = useState({ date: today, time: '19:00', guests: 2, special_note: '' }), [tables, setTables] = useState(), [m, setM] = useState();
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const search = async () => { setM(); try { setTables(await api(`/availability?date=${f.date}&time=${f.time}&guests=${f.guests}`)); } catch (e) { setTables(); setM({ t: e.message }); } };
  const reserve = async id => { if (!user) return go('login'); try { await api('/reservations', 'POST', { ...f, guests: +f.guests, table_id: id }); setM({ ok: 1, t: 'Rezervasyon onaylandı!' }); setTables(); } catch (e) { setM({ t: e.message }); search(); } };
  return <div className="card"><h2>Masa ara</h2><input type="date" min={today} value={f.date} onChange={set('date')} /><input type="time" value={f.time} onChange={set('time')} />
    <input type="number" min="1" value={f.guests} onChange={set('guests')} style={{ width: 60 }} /> kişi<br />
    <textarea placeholder="Özel gün notu (doğum günü vb.)" value={f.special_note} onChange={set('special_note')} style={{ width: '95%' }} /><br />
    <button onClick={search}>Müsait masaları göster</button><Msg m={m} />
    {tables && (tables.length ? tables.map(t => <div className="card" key={t.id}>{t.label} · {t.capacity} kişilik <button onClick={() => reserve(t.id)}>Rezervasyon yap</button></div>) : <p>Uygun masa yok.</p>)}</div>;
}
function Mine() {
  const [rs, setRs] = useState([]), [m, setM] = useState(); const load = () => api('/reservations/mine').then(setRs);
  useEffect(() => { load(); }, []);
  const move = async r => { const v = prompt('Yeni tarih ve saat (YYYY-MM-DD HH:MM)', fmtIn(r.starts_at)); if (!v) return; const [date, time] = v.split(' ');
    try { await api('/reservations/' + r.id, 'PUT', { table_id: r.table_id, date, time }); setM({ ok: 1, t: 'Güncellendi' }); } catch (e) { setM({ t: e.message }); } load(); };
  return <><h2>Rezervasyonlarım</h2><Msg m={m} />{rs.map(r => <div className="card" key={r.id}><b>{r.label}</b> · {fmt(r.starts_at)} · {r.guests} kişi · {r.status === 'confirmed' ? 'Onaylı' : 'İptal'}
    {r.special_note && <div>Not: {r.special_note}</div>}
    {r.status === 'confirmed' && new Date(r.starts_at) > new Date() && <div><button onClick={() => move(r)}>Saat değiştir</button><button onClick={async () => { await api('/reservations/' + r.id, 'DELETE'); load(); }}>İptal</button></div>}</div>)}</>;
}
function Menu() {
  const [m, setM] = useState([]); useEffect(() => { api('/menu').then(setM); }, []);
  return <>{m.map(c => <div className="card" key={c.id}><h3>{c.name}</h3>{c.items.map(i => <p key={i.id} style={{ opacity: i.is_available ? 1 : .4 }}><b>{i.name}</b> — {i.price} ₺<br /><small>{i.description}</small></p>)}</div>)}</>;
}
function Admin() {
  const [menu, setMenu] = useState([]), [hours, setHours] = useState([]), [rep, setRep] = useState([]), [log, setLog] = useState([]), [res, setRes] = useState([]);
  const [range, setRange] = useState('daily'), [date, setDate] = useState(new Date().toLocaleDateString('sv-SE')), [cat, setCat] = useState(''), [it, setIt] = useState({ category_id: '', name: '', price: '', description: '' });
  const load = () => { api('/menu').then(setMenu); api('/hours').then(setHours); api('/admin/notifications').then(setLog); api('/admin/reservations').then(setRes); };
  useEffect(load, []); useEffect(() => { api(`/admin/report?range=${range}&date=${date}`).then(setRep); }, [range, date]);
  const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'], max = Math.max(1, ...rep.map(r => r.reservations));
  const upd = async (i, patch) => { await api('/admin/items/' + i.id, 'PUT', { ...i, ...patch }); load(); };
  return <>
    <div className="card"><h3>Yoğunluk raporu</h3><select value={range} onChange={e => setRange(e.target.value)}><option value="daily">Günlük</option><option value="weekly">Haftalık (7 gün)</option></select>
      <input type="date" value={date} onChange={e => setDate(e.target.value)} />
      {rep.map(r => <div key={r.label}>{r.label} <span className="bar" style={{ width: r.reservations / max * 200 }} /> {r.reservations} rez. / {r.guests} kişi</div>)}{!rep.length && <p>Veri yok.</p>}</div>
    <div className="card"><h3>Menü yönetimi</h3><input placeholder="Yeni kategori" value={cat} onChange={e => setCat(e.target.value)} />
      <button onClick={async () => { await api('/admin/categories', 'POST', { name: cat }); setCat(''); load(); }}>Kategori ekle</button><br />
      <select value={it.category_id} onChange={e => setIt({ ...it, category_id: e.target.value })}><option value="">Kategori</option>{menu.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <input placeholder="Ürün" value={it.name} onChange={e => setIt({ ...it, name: e.target.value })} />
      <input placeholder="Fiyat" type="number" value={it.price} onChange={e => setIt({ ...it, price: e.target.value })} style={{ width: 80 }} />
      <input placeholder="Açıklama" value={it.description} onChange={e => setIt({ ...it, description: e.target.value })} />
      <button onClick={async () => { await api('/admin/items', 'POST', it); setIt({ ...it, name: '', price: '', description: '' }); load(); }}>Ürün ekle</button>
      {menu.map(c => <div key={c.id}><b>{c.name}</b>{c.items.map(i => <div key={i.id}>{i.name} — {i.price} ₺
        <button onClick={() => { const p = prompt('Yeni fiyat', i.price); if (p) upd(i, { price: p }); }}>Fiyat</button>
        <button onClick={() => upd(i, { is_available: !i.is_available })}>{i.is_available ? 'Gizle' : 'Göster'}</button>
        <button onClick={async () => { await api('/admin/items/' + i.id, 'DELETE'); load(); }}>Sil</button></div>)}</div>)}</div>
    <div className="card"><h3>Çalışma saatleri</h3>{hours.map(h => <div key={h.day_of_week}>{days[h.day_of_week]}
      <input type="time" defaultValue={h.open_time.slice(0, 5)} onChange={e => h.open_time = e.target.value} />
      <input type="time" defaultValue={h.close_time.slice(0, 5)} onChange={e => h.close_time = e.target.value} />
      <label><input type="checkbox" defaultChecked={h.is_closed} onChange={e => h.is_closed = e.target.checked} />Kapalı</label>
      <button onClick={async () => { await api('/admin/hours/' + h.day_of_week, 'PUT', h); alert('Kaydedildi'); }}>Kaydet</button></div>)}</div>
    <div className="card"><h3>Son rezervasyonlar</h3>{res.slice(0, 15).map(r => <div key={r.id}>{fmt(r.starts_at)} · {r.label} · {r.name} · {r.guests} kişi · {r.status}{r.special_note && ` · 🎂 ${r.special_note}`}</div>)}</div>
    <div className="card"><h3>Bildirim günlüğü (simüle)</h3>{log.map(l => <div key={l.id}><small>{fmt(l.created_at)}</small> {l.message}</div>)}</div></>;
}
