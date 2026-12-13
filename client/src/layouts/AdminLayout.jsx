import { useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, CalendarRange, GanttChart, Armchair, BookOpen, Clock, BarChart3, Bell, Users,
  LogOut, UtensilsCrossed, ExternalLink, Menu as MenuIcon,
} from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { BRAND } from '../ui.jsx';

const links = [
  { to: '/yonetim', end: true, icon: LayoutDashboard, label: 'Genel bakış' },
  { to: '/yonetim/rezervasyonlar', icon: CalendarRange, label: 'Rezervasyonlar' },
  { to: '/yonetim/masa-plani', icon: GanttChart, label: 'Masa planı' },
  { to: '/yonetim/masalar', icon: Armchair, label: 'Masalar' },
  { to: '/yonetim/menu', icon: BookOpen, label: 'Menü yönetimi' },
  { to: '/yonetim/calisma-saatleri', icon: Clock, label: 'Çalışma saatleri' },
  { to: '/yonetim/raporlar', icon: BarChart3, label: 'Raporlar' },
  { to: '/yonetim/bildirimler', icon: Bell, label: 'Bildirim günlüğü' },
  { to: '/yonetim/musteriler', icon: Users, label: 'Müşteriler' },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <div className="admin">
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <Link to="/yonetim" className="logo light" onClick={() => setOpen(false)}>
          <span className="logo-mark"><UtensilsCrossed size={18} /></span>
          <span>{BRAND}</span>
        </Link>
        <div className="side-caption">Yönetim</div>
        <nav className="sidenav">
          {links.map(({ to, end, icon: I, label }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}><I size={18} />{label}</NavLink>
          ))}
        </nav>
        <div className="side-bottom">
          <Link to="/" className="side-link"><ExternalLink size={16} />Müşteri sitesi</Link>
          <div className="side-user">
            <span className="avatar">{user.full_name.slice(0, 1)}</span>
            <div>
              <div className="side-user-name">{user.full_name}</div>
              <div className="side-user-mail">{user.email}</div>
            </div>
            <button className="icon-btn" title="Çıkış yap" onClick={async () => { await logout(); nav('/giris'); }}>
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} />}
      <div className="admin-main">
        <div className="admin-mobilebar">
          <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Menü"><MenuIcon size={20} /></button>
          <strong>{BRAND} · Yönetim</strong>
        </div>
        <Outlet />
      </div>
    </div>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}
