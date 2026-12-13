import { useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { api, addDays, todayStr, fmtDate, dayName, fmtTime, STATUS } from '../../api.js';
import { Button, Empty, Spinner, useLoad } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Günlük masa planı: her masa bir satır, rezervasyonlar zaman çizelgesinde blok */
export default function Schedule() {
  const [date, setDate] = useState(todayStr());
  const { data, loading } = useLoad(() => api.get('/admin/schedule', { params: { date } }).then((r) => r.data), [date]);

  const h = data?.hours;
  const open = h && !h.is_closed ? toMin(h.open_time) : 11 * 60;
  const close = h && !h.is_closed ? toMin(h.close_time) : 23 * 60;
  const span = close - open;
  const ticks = [];
  for (let m = Math.ceil(open / 60) * 60; m <= close; m += 60) ticks.push(m);
  const pos = (ts) => ((toMin(ts.slice(11, 16)) - open) / span) * 100;

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow = date === todayStr() && nowMin >= open && nowMin <= close;

  return (
    <div className="admin-page">
      <PageHead title="Masa planı" sub="Seçilen günde masaların doluluğunu zaman çizelgesinde görün.">
        <div className="date-nav">
          <Button variant="ghost" size="sm" icon={ChevronLeft} onClick={() => setDate(addDays(date, -1))} title="Önceki gün" />
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <Button variant="ghost" size="sm" icon={ChevronRight} onClick={() => setDate(addDays(date, 1))} title="Sonraki gün" />
          <Button variant="ghost" size="sm" onClick={() => setDate(todayStr())}>Bugün</Button>
        </div>
      </PageHead>

      <div className="card pad">
        <div className="card-head">
          <h2>{dayName(date)}, {fmtDate(date)}</h2>
          <span className="muted">
            {h?.is_closed ? 'Kapalı' : h ? `${h.open_time.slice(0, 5)} – ${h.close_time.slice(0, 5)}` : ''}
            {data && ` · ${data.reservations.length} rezervasyon`}
          </span>
        </div>
        {loading || !data ? <div className="page-center"><Spinner /></div> : h?.is_closed ? (
          <Empty icon={CalendarDays} title="Restoran bu gün kapalı" />
        ) : (
          <div className="gantt">
            <div className="gantt-row gantt-axis">
              <div className="gantt-label" />
              <div className="gantt-track">
                {ticks.map((m) => <span key={m} style={{ left: `${((m - open) / span) * 100}%` }}>{String(m / 60).padStart(2, '0')}:00</span>)}
              </div>
            </div>
            {data.tables.map((t) => (
              <div key={t.id} className={`gantt-row${t.is_active ? '' : ' inactive'}`}>
                <div className="gantt-label">
                  <strong>Masa {t.table_no}</strong>
                  <span>{t.capacity} kişi · {t.location}{t.is_active ? '' : ' · pasif'}</span>
                </div>
                <div className="gantt-track">
                  {ticks.map((m) => <i key={m} className="grid-line" style={{ left: `${((m - open) / span) * 100}%` }} />)}
                  {showNow && <i className="now-line" style={{ left: `${((nowMin - open) / span) * 100}%` }} />}
                  {data.reservations.filter((r) => r.table_id === t.id).map((r) => (
                    <div key={r.id} className={`gantt-bar tone-${STATUS[r.status].tone}`}
                      style={{ left: `${pos(r.start_at)}%`, width: `${pos(r.end_at) - pos(r.start_at)}%` }}
                      title={`${r.full_name} · ${fmtTime(r.start_at)}–${fmtTime(r.end_at)} · ${r.party_size} kişi · ${STATUS[r.status].label}${r.occasion_note ? ` · ${r.occasion_note}` : ''}`}>
                      <strong>{r.full_name}</strong>
                      <span>{fmtTime(r.start_at)}–{fmtTime(r.end_at)} · {r.party_size}k</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="legend inline">
          {['pending', 'confirmed', 'completed', 'no_show'].map((s) => <div key={s}><span className={`dot ${STATUS[s].tone}`} />{STATUS[s].label}</div>)}
        </div>
      </div>
    </div>
  );
}
