import { useState } from 'react';
import { NavLink, Link, Outlet, useNavigate } from 'react-router-dom';
import { UtensilsCrossed, CalendarPlus, BookOpen, ListChecks, LayoutDashboard, LogOut, LogIn, Menu as MenuIcon, X } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { BRAND, Button } from '../ui.jsx';

export default function PublicLayout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <div className="public">
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="logo" onClick={close}>
            <span className="logo-mark"><UtensilsCrossed size={18} /></span>
            <span>{BRAND}</span>
          </Link>
          <nav className={`topnav${open ? ' open' : ''}`}>
            <NavLink to="/rezervasyon" onClick={close}><CalendarPlus size={17} />Rezervasyon yap</NavLink>
            <NavLink to="/menu" onClick={close}><BookOpen size={17} />Menü</NavLink>
            {user?.role === 'customer' && <NavLink to="/rezervasyonlarim" onClick={close}><ListChecks size={17} />Rezervasyonlarım</NavLink>}
            {user?.role === 'admin' && <NavLink to="/yonetim" onClick={close}><LayoutDashboard size={17} />Yönetim paneli</NavLink>}
            <div className="topnav-user">
              {user ? (
                <>
                  <span className="avatar" title={user.email}>{user.full_name.slice(0, 1)}</span>
                  <span className="user-name">{user.full_name}</span>
                  <Button variant="ghost" size="sm" icon={LogOut} onClick={async () => { await logout(); close(); nav('/'); }}>Çıkış</Button>
                </>
              ) : (
                <>
                  <Button variant="ghost" size="sm" icon={LogIn} onClick={() => { close(); nav('/giris'); }}>Giriş</Button>
                  <Button size="sm" onClick={() => { close(); nav('/kayit'); }}>Kayıt ol</Button>
                </>
              )}
            </div>
          </nav>
          <button className="icon-btn burger" onClick={() => setOpen(!open)} aria-label="Menüyü aç">
            {open ? <X size={20} /> : <MenuIcon size={20} />}
          </button>
        </div>
      </header>
      <main><Outlet /></main>
      <footer className="footer">
        <div className="container footer-inner">
          <span>{BRAND} · Restoran Rezervasyon ve Menü Yönetim Sistemi</span>
          <span className="muted">Web Veritabanı Uygulamaları · Final Projesi · <Link to="/gizlilik">Gizlilik</Link></span>
        </div>
      </footer>
    </div>
  );
}
