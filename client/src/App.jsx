import { Routes, Route, Navigate } from 'react-router-dom';
import { Protected } from './auth.jsx';
import PublicLayout from './layouts/PublicLayout.jsx';
import AdminLayout from './layouts/AdminLayout.jsx';
import Home from './pages/Home.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Book from './pages/Book.jsx';
import MenuPage from './pages/Menu.jsx';
import MyReservations from './pages/MyReservations.jsx';
import Privacy from './pages/Privacy.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import AdminReservations from './pages/admin/Reservations.jsx';
import Schedule from './pages/admin/Schedule.jsx';
import Tables from './pages/admin/Tables.jsx';
import MenuAdmin from './pages/admin/MenuAdmin.jsx';
import Hours from './pages/admin/Hours.jsx';
import Reports from './pages/admin/Reports.jsx';
import Notifications from './pages/admin/Notifications.jsx';
import Customers from './pages/admin/Customers.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<Home />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="giris" element={<Login />} />
        <Route path="kayit" element={<Register />} />
        <Route path="rezervasyon" element={<Book />} />
        <Route path="gizlilik" element={<Privacy />} />
        <Route path="rezervasyonlarim" element={<Protected role="customer"><MyReservations /></Protected>} />
      </Route>

      <Route path="yonetim" element={<Protected role="admin"><AdminLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="rezervasyonlar" element={<AdminReservations />} />
        <Route path="masa-plani" element={<Schedule />} />
        <Route path="masalar" element={<Tables />} />
        <Route path="menu" element={<MenuAdmin />} />
        <Route path="calisma-saatleri" element={<Hours />} />
        <Route path="raporlar" element={<Reports />} />
        <Route path="bildirimler" element={<Notifications />} />
        <Route path="musteriler" element={<Customers />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
