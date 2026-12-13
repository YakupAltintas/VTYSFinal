import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { api, errMsg, DAY_NAMES } from '../../api.js';
import { Button, Pending, useLoad, useToast } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';
import { invalidateHours } from '../../components/SlotPicker.jsx';

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Pazartesi'den başla

export default function Hours() {
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api.get('/hours').then((r) => r.data));
  const [rows, setRows] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    if (!data) return;
    const m = {};
    ORDER.forEach((d) => {
      const h = data.find((x) => x.day_of_week === d);
      m[d] = { is_closed: h ? h.is_closed : true, open_time: h?.open_time?.slice(0, 5) || '11:00', close_time: h?.close_time?.slice(0, 5) || '23:00' };
    });
    setRows(m);
  }, [data]);

  if (!data || !rows[1]) return <Pending error={error} retry={reload} />;
  const orig = (d) => {
    const h = data.find((x) => x.day_of_week === d);
    return h ? { is_closed: h.is_closed, open_time: h.open_time?.slice(0, 5) || '11:00', close_time: h.close_time?.slice(0, 5) || '23:00' } : null;
  };
  const dirty = (d) => JSON.stringify(orig(d)) !== JSON.stringify(rows[d]);
  const set = (d, k, v) => setRows({ ...rows, [d]: { ...rows[d], [k]: v } });

  const save = async (d) => {
    setBusy(d);
    try {
      await api.put(`/admin/hours/${d}`, rows[d]);
      invalidateHours();
      toast(`${DAY_NAMES[d]} güncellendi`);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); } finally { setBusy(null); }
  };

  return (
    <div className="admin-page">
      <PageHead title="Çalışma saatleri" sub="Rezervasyonlar yalnızca bu saatler içinde alınır; kapalı günlerde rezervasyon yapılamaz." />
      <div className="card hours-list">
        {ORDER.map((d) => {
          const r = rows[d];
          return (
            <div key={d} className={`hours-row${r.is_closed ? ' closed' : ''}`}>
              <strong className="hr-day">{DAY_NAMES[d]}</strong>
              <label className="switch-label">
                <label className="switch"><input type="checkbox" checked={!r.is_closed} onChange={(e) => set(d, 'is_closed', !e.target.checked)} /><span /></label>
                {r.is_closed ? 'Kapalı' : 'Açık'}
              </label>
              <div className="hr-times">
                <input type="time" step="1800" value={r.open_time} disabled={r.is_closed} onChange={(e) => set(d, 'open_time', e.target.value)} />
                <span className="muted">–</span>
                <input type="time" step="1800" value={r.close_time} disabled={r.is_closed} onChange={(e) => set(d, 'close_time', e.target.value)} />
              </div>
              <Button size="sm" icon={Save} variant={dirty(d) ? 'primary' : 'ghost'} disabled={!dirty(d)} loading={busy === d} onClick={() => save(d)}>Kaydet</Button>
            </div>
          );
        })}
      </div>
      <p className="muted small legend-help">Not: Yeni saatler yeni rezervasyonlara ve saat değişikliklerine uygulanır (veritabanı tetikleyicisi trg_reservation_rules). Aktif bir rezervasyonu saat dışında bırakacak değişiklik reddedilir; önce o rezervasyonu iptal edin veya taşıyın.</p>
    </div>
  );
}
