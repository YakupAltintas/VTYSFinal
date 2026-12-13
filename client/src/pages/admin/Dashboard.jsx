import { Link } from 'react-router-dom';
import { CalendarDays, Users, Hourglass, Armchair, ArrowRight, PartyPopper } from 'lucide-react';
import { api, fmtDate, fmtTime, STATUS } from '../../api.js';
import { Spinner, Stat, StatusBadge, Empty, useLoad } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';
import { useAuth } from '../../auth.jsx';

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, loading } = useLoad(() => api.get('/admin/dashboard').then((r) => r.data));
  if (loading || !d) return <div className="page-center"><Spinner /></div>;
  const total = d.statusDist.reduce((s, x) => s + x.n, 0) || 1;

  return (
    <div className="admin-page">
      <PageHead title={`Merhaba, ${user.full_name.split(' ')[0]}`} sub={`${fmtDate(d.today)} · Restoranın genel durumu`} />

      <div className="stats">
        <Stat icon={CalendarDays} label="Bugünkü rezervasyon" value={d.today_count} sub={`${d.today_guests} misafir`} />
        <Stat icon={Hourglass} label="Onay bekleyen" value={d.pending_count} sub="yaklaşan talepler" tone="amber" />
        <Stat icon={Users} label="Bu hafta" value={d.week_count} sub={`${d.customers} kayıtlı müşteri`} tone="blue" />
        <Stat icon={Armchair} label="Aktif masa" value={`${d.tables.active}/${d.tables.total}`} sub={`${d.tables.seats} kişilik kapasite`} tone="green" />
      </div>

      <div className="dash-grid">
        <div className="card pad">
          <div className="card-head">
            <h2>Yaklaşan rezervasyonlar</h2>
            <Link to="/yonetim/rezervasyonlar" className="text-link">Tümü <ArrowRight size={15} /></Link>
          </div>
          {d.upcoming.length === 0 ? <Empty icon={CalendarDays} title="Yaklaşan rezervasyon yok" /> : (
            <div className="mini-list">
              {d.upcoming.map((r) => (
                <div key={r.id} className="mini-row">
                  <div className="mini-time"><strong>{fmtTime(r.start_at)}</strong><span>{fmtDate(r.start_at)}</span></div>
                  <div className="mini-main">
                    <strong>{r.full_name}</strong>
                    <span className="muted">Masa {r.table_no} · {r.party_size} kişi{r.occasion_note && <> · <PartyPopper size={13} /> {r.occasion_note}</>}</span>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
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
              <div key={s.status}><span className={`dot ${STATUS[s.status].tone}`} />{STATUS[s.status].label}<strong>{s.n}</strong></div>
            ))}
          </div>
          <div className="quick-links">
            <Link to="/yonetim/masa-plani" className="quick">Bugünün masa planı <ArrowRight size={15} /></Link>
            <Link to="/yonetim/raporlar" className="quick">Yoğunluk raporları <ArrowRight size={15} /></Link>
            <Link to="/yonetim/bildirimler" className="quick">Bildirim günlüğü <ArrowRight size={15} /></Link>
          </div>
        </div>
      </div>
    </div>
  );
}
