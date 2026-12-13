import { useState } from 'react';
import { CalendarDays, Users, XCircle, UserX } from 'lucide-react';
import { api, addDays, todayStr, fmtDate } from '../../api.js';
import { Pending, Stat, useLoad } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

const PRESETS = [
  { l: 'Son 7 gün', from: () => addDays(todayStr(), -6), to: () => todayStr() },
  { l: 'Önümüzdeki 7 gün', from: () => todayStr(), to: () => addDays(todayStr(), 6) },
  { l: 'Son 30 gün', from: () => addDays(todayStr(), -29), to: () => todayStr() },
  { l: 'Son 90 gün', from: () => addDays(todayStr(), -89), to: () => todayStr() },
];

/** Basit çubuk grafik (bağımlılıksız, SVG yerine esnek kutular) */
function Bars({ rows, label, value, sub, height = 180 }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <div className={`bars${rows.length > 31 ? ' dense' : ''}`} style={{ height }}>
      {rows.map((r, i) => (
        <div key={i} className="bar-col" title={`${label(r)}: ${value(r)}${sub ? ` · ${sub(r)}` : ''}`}>
          <span className="bar-val">{value(r) || ''}</span>
          <div className="bar" style={{ height: `${(value(r) / max) * 100}%` }} />
          <span className="bar-label">{label(r)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Reports() {
  const [range, setRange] = useState({ from: PRESETS[3].from(), to: PRESETS[3].to() });
  const { data, error, reload } = useLoad(() => api.get('/admin/reports/daily', { params: range }).then((r) => r.data), [range.from, range.to]);
  const weekly = useLoad(() => api.get('/admin/reports/weekly', { params: { weeks: 12 } }).then((r) => r.data));

  const sum = (k) => (data?.days || []).reduce((s, d) => s + Number(d[k]), 0);
  const dayLabel = (d) => d.gun.slice(8, 10) + '.' + d.gun.slice(5, 7);

  return (
    <div className="admin-page">
      <PageHead title="Raporlar" sub="Günlük ve haftalık rezervasyon yoğunluğu (onaylanan ve tamamlanan rezervasyonlar).">
        <div className="date-nav">
          <input type="date" value={range.from} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
          <span className="muted">–</span>
          <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
        </div>
      </PageHead>
      <div className="chips" style={{ marginBottom: 16 }}>
        {PRESETS.map((p) => <button key={p.l} className="chip sm" onClick={() => setRange({ from: p.from(), to: p.to() })}>{p.l}</button>)}
      </div>

      {!data ? <Pending error={error} retry={reload} /> : (
        <>
          <div className="stats">
            <Stat icon={CalendarDays} label="Rezervasyon" value={sum('rezervasyon_sayisi')} sub={`${fmtDate(data.from)} – ${fmtDate(data.to)}`} />
            <Stat icon={Users} label="Toplam misafir" value={sum('toplam_kisi')} sub="onaylı + tamamlanan" tone="blue" />
            <Stat icon={XCircle} label="İptal" value={sum('iptal')} tone="gray" />
            <Stat icon={UserX} label="Gelmedi" value={sum('gelmedi')} tone="red" />
          </div>

          <div className="card pad">
            <div className="card-head"><h2>Günlük yoğunluk</h2><span className="muted">rezervasyon sayısı</span></div>
            {data.days.length > 92
              ? <p className="muted">Grafik için en fazla 92 günlük aralık seçin.</p>
              : <Bars rows={data.days} label={dayLabel} value={(d) => Number(d.rezervasyon_sayisi)} sub={(d) => `${d.toplam_kisi} kişi`} />}
          </div>

          <div className="dash-grid">
            <div className="card pad">
              <div className="card-head"><h2>Saatlere göre</h2><span className="muted">başlangıç saati</span></div>
              {data.hours.length === 0 ? <p className="muted">Bu aralıkta veri yok.</p>
                : <Bars height={160} rows={data.hours} label={(h) => `${String(h.saat).padStart(2, '0')}:00`} value={(h) => Number(h.rezervasyon_sayisi)} sub={(h) => `${h.toplam_kisi} kişi`} />}
            </div>
            <div className="card pad">
              <div className="card-head"><h2>Masa kullanımı</h2><span className="muted">bu aralıkta</span></div>
              <div className="hbar-list">
                {data.tables.map((t) => {
                  const max = Math.max(1, ...data.tables.map((x) => Number(x.dolu_saat)));
                  return (
                    <div key={t.table_no} className="hbar-row">
                      <span className="hbar-label">Masa {t.table_no} <span className="muted small">{t.location}</span></span>
                      <div className="hbar"><div style={{ width: `${(Number(t.dolu_saat) / max) * 100}%` }} /></div>
                      <span className="hbar-val">{t.rezervasyon_sayisi} rez · {t.dolu_saat} sa</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head pad-x" style={{ paddingTop: 18 }}><h2>Günlük tablo</h2></div>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Gün</th><th className="right">Rezervasyon</th><th className="right">Kişi</th><th className="right">Bekleyen</th><th className="right">İptal</th><th className="right">Gelmedi</th></tr></thead>
                <tbody>
                  {data.days.filter((d) => Number(d.rezervasyon_sayisi) + Number(d.bekleyen) + Number(d.iptal) + Number(d.gelmedi) > 0).map((d) => (
                    <tr key={d.gun}><td>{fmtDate(d.gun)}</td><td className="right"><strong>{d.rezervasyon_sayisi}</strong></td><td className="right">{d.toplam_kisi}</td><td className="right">{d.bekleyen}</td><td className="right">{d.iptal}</td><td className="right">{d.gelmedi}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="card pad">
        <div className="card-head"><h2>Haftalık yoğunluk</h2><span className="muted">son 12 hafta</span></div>
        {!weekly.data ? <Pending error={weekly.error} retry={weekly.reload} /> : (
          <Bars rows={weekly.data} label={(w) => w.hafta_baslangic.slice(8, 10) + '.' + w.hafta_baslangic.slice(5, 7)}
            value={(w) => Number(w.rezervasyon_sayisi)} sub={(w) => `${w.toplam_kisi} kişi · ${fmtDate(w.hafta_baslangic)} haftası`} />
        )}
      </div>
    </div>
  );
}
