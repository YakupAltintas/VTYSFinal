import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Check, CheckCheck, UserX, XCircle, CalendarClock, PartyPopper, RotateCcw, CalendarRange } from 'lucide-react';
import { api, errMsg, fmtDate, fmtTime, isFuture, STATUS, TRANSITIONS } from '../../api.js';
import { Button, Empty, Spinner, StatusBadge, useConfirm, useLoad, useToast } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';
import RescheduleModal from '../../components/RescheduleModal.jsx';

const ACTIONS = {
  confirmed: { label: 'Onayla', icon: Check, variant: 'success' },
  completed: { label: 'Tamamlandı', icon: CheckCheck, variant: 'ghost' },
  no_show: { label: 'Gelmedi', icon: UserX, variant: 'ghost' },
  cancelled: { label: 'İptal', icon: XCircle, variant: 'ghost-danger' },
};

const EMPTY = { from: '', to: '', status: '', q: '' };
const fromParams = (sp) => ({
  from: sp.get('from') || '', to: sp.get('to') || '', status: sp.get('status') || '', q: sp.get('q') || '',
});

export default function AdminReservations() {
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  // Filtreler adres çubuğunda tutulur: genel bakıştaki kartlar buraya filtreli bağlantı verir
  const [sp, setSp] = useSearchParams();
  const applied = useMemo(() => fromParams(sp), [sp]);
  const [filters, setFilters] = useState(applied);
  useEffect(() => setFilters(applied), [applied]);
  const setApplied = (f) => setSp(Object.fromEntries(Object.entries(f).filter(([, v]) => v)), { replace: true });
  const { data, loading, reload } = useLoad(
    () => api.get('/admin/reservations', { params: applied }).then((r) => r.data), [applied],
  );
  const [editing, setEditing] = useState(null);
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });

  const change = async (r, status) => {
    if (status === 'cancelled' || status === 'no_show') {
      const ok = await confirm({
        title: status === 'cancelled' ? 'Rezervasyonu iptal et' : 'Gelmedi olarak işaretle', danger: true,
        message: `${r.full_name} · ${fmtDate(r.start_at)} ${fmtTime(r.start_at)} · Masa ${r.table_no}. Bu işlem geri alınamaz.`,
        ok: ACTIONS[status].label,
      });
      if (!ok) return;
    }
    try {
      await api.patch(`/reservations/${r.id}`, { status });
      toast(`Durum güncellendi: ${STATUS[status].label}`);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="admin-page">
      <PageHead title="Rezervasyonlar" sub="Tüm rezervasyonları görüntüleyin, onaylayın, iptal edin veya saatini değiştirin." />

      <form className="filters card" onSubmit={(e) => { e.preventDefault(); setApplied(filters); }}>
        <div className="input-icon grow">
          <Search size={16} />
          <input placeholder="Müşteri adı, e-posta veya not…" value={filters.q} onChange={set('q')} />
        </div>
        <input type="date" value={filters.from} onChange={set('from')} title="Başlangıç" />
        <input type="date" value={filters.to} onChange={set('to')} title="Bitiş" />
        <select value={filters.status} onChange={set('status')}>
          <option value="">Tüm durumlar</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <Button type="submit" icon={Search}>Filtrele</Button>
        <Button type="button" variant="ghost" icon={RotateCcw} onClick={() => { setFilters(EMPTY); setApplied(EMPTY); }} title="Sıfırla" />
      </form>

      <div className="card">
        {loading ? <div className="page-center"><Spinner /></div> : data.length === 0 ? (
          <Empty icon={CalendarRange} title="Kayıt bulunamadı">Filtreleri değiştirmeyi deneyin.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr><th>#</th><th>Tarih / saat</th><th>Müşteri</th><th>Masa</th><th>Kişi</th><th>Not</th><th>Durum</th><th className="right">İşlemler</th></tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id}>
                    <td className="muted">{r.id}</td>
                    <td><strong>{fmtDate(r.start_at)}</strong><div className="muted small">{fmtTime(r.start_at)} – {fmtTime(r.end_at)}</div></td>
                    <td>{r.full_name}<div className="muted small">{r.phone || r.email}</div></td>
                    <td>Masa {r.table_no}<div className="muted small">{r.location}</div></td>
                    <td>{r.party_size}</td>
                    <td className="note-cell">{r.occasion_note ? <span className="note"><PartyPopper size={14} />{r.occasion_note}</span> : <span className="muted">—</span>}</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td className="right">
                      <div className="row-actions">
                        {TRANSITIONS[r.status].map((s) => {
                          const A = ACTIONS[s];
                          return <Button key={s} size="sm" variant={A.variant} icon={A.icon} onClick={() => change(r, s)} title={A.label}>{s === 'confirmed' ? A.label : null}</Button>;
                        })}
                        {['pending', 'confirmed'].includes(r.status) && isFuture(r.start_at) && (
                          <Button size="sm" variant="ghost" icon={CalendarClock} onClick={() => setEditing(r)} title="Saati değiştir" />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="muted small legend-help">
        Durum akışı: Onay bekliyor → Onaylandı → Tamamlandı · Onay bekliyor/Onaylandı → İptal · Onaylandı → Gelmedi
      </p>
      {editing && <RescheduleModal reservation={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {dialog}
    </div>
  );
}
