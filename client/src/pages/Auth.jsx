import { useState } from 'react';
import { Link, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { LogIn, UserPlus } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { Button, Field, useToast } from '../ui.jsx';
import GoogleButton from '../components/GoogleButton.jsx';

function useAfterAuth() {
  const nav = useNavigate();
  const loc = useLocation();
  // Geri dönülecek sayfa kullanıcının rolüne uygunsa oraya, değilse rolün ana sayfasına
  return (user) => {
    const from = loc.state?.from;
    const admin = user.role === 'admin';
    const ok = from && from.startsWith('/yonetim') === admin;
    nav(ok ? from : admin ? '/yonetim' : '/rezervasyonlarim', { replace: true });
  };
}

/** Google düğmesinden gelen kimlikle giriş yapar (hesap yoksa açılır). */
function useGoogleLogin(setError) {
  const { loginGoogle } = useAuth();
  const after = useAfterAuth();
  const toast = useToast();
  return async (credential) => {
    setError('');
    try {
      const { user: u, created } = await loginGoogle(credential);
      toast(created ? `Hesabınız oluşturuldu, hoş geldiniz ${u.full_name}` : `Hoş geldiniz, ${u.full_name}`);
      after(u);
    } catch (e) { setError(errMsg(e)); }
  };
}

export function Login() {
  const { user, login } = useAuth();
  const after = useAfterAuth();
  const toast = useToast();
  const loc = useLocation();
  const [f, setF] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const onGoogle = useGoogleLogin(setError);
  if (user) return <Navigate to={user.role === 'admin' ? '/yonetim' : '/'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const u = await login(f.email, f.password);
      toast(`Hoş geldiniz, ${u.full_name}`);
      after(u);
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <form className="auth card" onSubmit={submit}>
        <div className="auth-icon"><LogIn size={22} /></div>
        <h1>Giriş yap</h1>
        <p className="muted">Rezervasyonlarınızı yönetmek için hesabınıza giriş yapın.</p>
        {error && <div className="notice error">{error}</div>}
        <GoogleButton onCredential={onGoogle} text="signin_with" />
        <Field label="E-posta">
          <input type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        </Field>
        <Field label="Şifre">
          <input type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        </Field>
        <Button type="submit" loading={busy} className="block">Giriş yap</Button>
        <p className="auth-alt">Hesabınız yok mu? <Link to="/kayit" state={loc.state}>Kayıt olun</Link></p>
      </form>
    </div>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const after = useAfterAuth();
  const toast = useToast();
  const loc = useLocation();
  const [f, setF] = useState({ full_name: '', email: '', phone: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const onGoogle = useGoogleLogin(setError);
  if (user) return <Navigate to="/" replace />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const u = await register(f);
      toast('Hesabınız oluşturuldu');
      after(u);
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <form className="auth card" onSubmit={submit}>
        <div className="auth-icon"><UserPlus size={22} /></div>
        <h1>Kayıt ol</h1>
        <p className="muted">Birkaç bilgiyle hesabınızı oluşturun, hemen rezervasyon yapın.</p>
        {error && <div className="notice error">{error}</div>}
        <GoogleButton onCredential={onGoogle} text="signup_with" />
        <Field label="Ad soyad"><input value={f.full_name} onChange={set('full_name')} autoComplete="name" required minLength={2} /></Field>
        <Field label="E-posta"><input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></Field>
        <Field label="Telefon" hint="İsteğe bağlı"><input type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="05xx xxx xx xx" /></Field>
        <Field label="Şifre" hint="En az 6 karakter"><input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" required minLength={6} /></Field>
        <Button type="submit" loading={busy} className="block">Hesap oluştur</Button>
        <p className="auth-alt">Zaten hesabınız var mı? <Link to="/giris" state={loc.state}>Giriş yapın</Link></p>
      </form>
    </div>
  );
}
