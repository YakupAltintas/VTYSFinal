import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Users, Hourglass, Armchair, ArrowRight, PartyPopper, Check, XCircle } from 'lucide-react';
import { api, errMsg, fmtDate, fmtTime, isFuture, STATUS } from '../../api.js';
import { Button, Pending, Stat, StatusBadge, Empty, useConfirm, useLoad, useToast } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';
import { useAuth } from '../../auth.jsx';

// "YYYY-MM-DD" tarihine gün ekler (saat dilimi kaymasın diye UTC üzerinden hesaplanır)
const addDays = (ymd, n) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// Haftanın pazartesisi (sunucudaki date_trunc('week') ile aynı)
const weekStart = (ymd) => addDays(ymd, -((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7));
const resLink = (params) => `/yonetim/rezervasyonlar?${new URLSearchParams(params)}`;

export default function Dashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data: d, error, reload } = useLoad(() => api.get('/admin/dashboard').then((r) => r.data));
  if (!d) return <Pending error={error} retry={reload} />;
  const total = d.statusDist.reduce((s, x) => s + x.n, 0) || 1;
  const ws = weekStart(d.today);

  const change = async (r, status) => {
    if (status === 'cancelled') {
      const ok = await confirm({
        title: 'Rezervasyonu iptal et', danger: true, ok: 'İptal',
        message: `${r.full_name} · ${fmtDate(r.start_at)} ${fmtTime(r.start_at)} · Masa ${r.table_no}. Bu işlem geri alınamaz.`,
      });
      if (!ok) return;
    }
    try {
      await api.patch(`/reservations/${r.id}`, { status });
      toast(`${r.full_name}: ${STATUS[status].label}`);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };

  return (
    <div className="admin-page">
      <PageHead title={`Merhaba, ${user.full_name.split(' ')[0]}`} sub={`${fmtDate(d.today)} · Restoranın genel durumu`} />

      <div className="stats">
        <Stat icon={CalendarDays} label="Bugünkü rezervasyon" value={d.today_count} sub={`${d.today_guests} misafir`}
          to={resLink({ from: d.today, to: d.today })} />
        <Stat icon={Hourglass} label="Onay bekleyen" value={d.pending_count} sub="yaklaşan talepler" tone="amber"
          to={resLink({ status: 'pending', from: d.today })} />
        <Stat icon={Users} label="Bu hafta" value={d.week_count} sub={`${d.customers} kayıtlı müşteri`} tone="blue"
          to={resLink({ from: ws, to: addDays(ws, 6) })} />
        <Stat icon={Armchair} label="Aktif masa" value={`${d.tables.active}/${d.tables.total}`} sub={`${d.tables.seats} kişilik kapasite`} tone="green"
          to="/yonetim/masalar" />
      </div>

      <div className="dash-grid">
        <div className="card pad">
          <div className="card-head">
            <h2>Yaklaşan rezervasyonlar</h2>
            <Link to={resLink({ from: d.today })} className="text-link">Tümü <ArrowRight size={15} /></Link>
          </div>
          {d.upcoming.length === 0 ? <Empty icon={CalendarDays} title="Yaklaşan rezervasyon yok" /> : (
            <div className="mini-list">
              {d.upcoming.map((r) => {
                const day = r.start_at.slice(0, 10);
                return (
                  <div key={r.id} className="mini-row clickable" role="link" tabIndex={0}
                    title="Bu günün rezervasyonlarını aç"
                    onClick={() => nav(resLink({ from: day, to: day }))}
                    onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && nav(resLink({ from: day, to: day }))}>
                    <div className="mini-time"><strong>{fmtTime(r.start_at)}</strong><span>{fmtDate(r.start_at)}</span></div>
                    <div className="mini-main">
                      <strong>{r.full_name}</strong>
                      <span className="muted">Masa {r.table_no} · {r.party_size} kişi{r.occasion_note && <> · <PartyPopper size={13} /> {r.occasion_note}</>}</span>
                    </div>
                    {r.status === 'pending' && isFuture(r.start_at) ? (
                      <div className="mini-actions">
                        <Button size="sm" variant="success" icon={Check} onClick={stop(() => change(r, 'confirmed'))}>Onayla</Button>
                        <Button size="sm" variant="ghost-danger" icon={XCircle} onClick={stop(() => change(r, 'cancelled'))} title="İptal et" />
                      </div>
                    ) : <StatusBadge status={r.status} />}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card pad">
          <div className="card-head"><h2>Durum dağılımı</h2><span className="muted">tüm kayıtlar</span></div>
          <div className="stack-bar">
            {d.statusDist.map((s) => (
              <span key={s.status} className={`seg-${STATUS[s.status].tone}`} style={{ width: `${(s.n / total) * 100}%` }} title={`${STATUS[s.status].label}: ${s.n}`} />
            ))}
          </div>
          <div className="legend">
            {d.statusDist.map((s) => (
              <Link key={s.status} to={resLink({ status: s.status })} className="legend-link" title={`${STATUS[s.status].label} kayıtları`}>
                <span className={`dot ${STATUS[s.status].tone}`} />{STATUS[s.status].label}<strong>{s.n}</strong>
              </Link>
            ))}
          </div>
          <div className="quick-links">
            <Link to="/yonetim/masa-plani" className="quick">Bugünün masa planı <ArrowRight size={15} /></Link>
            <Link to="/yonetim/raporlar" className="quick">Yoğunluk raporları <ArrowRight size={15} /></Link>
            <Link to="/yonetim/bildirimler" className="quick">Bildirim günlüğü <ArrowRight size={15} /></Link>
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}
