import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, Users, MapPin, PartyPopper, CalendarClock, XCircle, CalendarPlus, History } from 'lucide-react';
import { api, errMsg, fmtDate, fmtTime, dayName, isFuture } from '../api.js';
import { Button, Empty, Spinner, StatusBadge, useConfirm, useLoad, useToast } from '../ui.jsx';
import RescheduleModal from '../components/RescheduleModal.jsx';

export default function MyReservations() {
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data, loading, reload } = useLoad(() => api.get('/reservations/my').then((r) => r.data));
  const [tab, setTab] = useState('upcoming');
  const [editing, setEditing] = useState(null);

  const active = (r) => ['pending', 'confirmed'].includes(r.status) && isFuture(r.start_at);
  const upcoming = (data || []).filter(active).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const past = (data || []).filter((r) => !active(r));
  const list = tab === 'upcoming' ? upcoming : past;

  const cancel = async (r) => {
    const ok = await confirm({
      title: 'Rezervasyonu iptal et', danger: true, ok: 'İptal et',
      message: `${fmtDate(r.start_at)} ${fmtTime(r.start_at)} tarihli, Masa ${r.table_no} rezervasyonunuz iptal edilecek. Bu işlem geri alınamaz.`,
    });
    if (!ok) return;
    try {
      await api.patch(`/reservations/${r.id}`, { action: 'cancel' });
      toast('Rezervasyonunuz iptal edildi');
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="container section">
      <div className="page-title row-between">
        <div>
          <h1>Rezervasyonlarım</h1>
          <p className="muted">Yaklaşan rezervasyonlarınızı yönetin, geçmişinizi görüntüleyin.</p>
        </div>
        <Link to="/rezervasyon" className="btn btn-primary"><CalendarPlus size={17} /><span>Yeni rezervasyon</span></Link>
      </div>

      <div className="seg" style={{ marginBottom: 18 }}>
        <button className={tab === 'upcoming' ? 'active' : ''} onClick={() => setTab('upcoming')}>Yaklaşan ({upcoming.length})</button>
        <button className={tab === 'past' ? 'active' : ''} onClick={() => setTab('past')}>Geçmiş ({past.length})</button>
      </div>

      {loading && <div className="page-center"><Spinner /></div>}
      {!loading && list.length === 0 && (
        <div className="card pad">
          {tab === 'upcoming'
            ? <Empty icon={CalendarDays} title="Yaklaşan rezervasyonunuz yok"><Link to="/rezervasyon">Hemen bir masa ayırtın</Link></Empty>
            : <Empty icon={History} title="Geçmiş kaydınız yok" />}
        </div>
      )}

      <div className="res-list">
        {list.map((r) => (
          <div key={r.id} className={`res-card card${active(r) ? '' : ' past'}`}>
            <div className="res-date">
              <span className="rd-day">{r.start_at.slice(8, 10)}</span>
              <span className="rd-mon">{fmtDate(r.start_at).split(' ')[1]}</span>
            </div>
            <div className="res-body">
              <div className="res-top">
                <strong>{dayName(r.start_at.slice(0, 10))}, {fmtDate(r.start_at)}</strong>
                <StatusBadge status={r.status} />
              </div>
              <div className="res-meta">
                <span><Clock size={15} />{fmtTime(r.start_at)} – {fmtTime(r.end_at)}</span>
                <span><Users size={15} />{r.party_size} kişi</span>
                <span><MapPin size={15} />Masa {r.table_no} · {r.location}</span>
                {r.occasion_note && <span className="note"><PartyPopper size={15} />{r.occasion_note}</span>}
              </div>
            </div>
            {active(r) && (
              <div className="res-actions">
                <Button variant="ghost" size="sm" icon={CalendarClock} onClick={() => setEditing(r)}>Saati değiştir</Button>
                <Button variant="ghost-danger" size="sm" icon={XCircle} onClick={() => cancel(r)}>İptal et</Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {editing && <RescheduleModal reservation={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {dialog}
    </div>
  );
}
