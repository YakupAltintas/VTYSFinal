import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { STATUS, errMsg } from './api.js';

export const BRAND = 'Lezzet Durağı';

export const Spinner = ({ small }) => <span className={`spinner${small ? ' sm' : ''}`} aria-label="Yükleniyor" />;

export function Button({ variant = 'primary', size, loading, icon: Icon, children, className = '', ...p }) {
  return (
    <button className={`btn btn-${variant}${size ? ` btn-${size}` : ''} ${className}`} disabled={loading || p.disabled} {...p}>
      {loading ? <Spinner small /> : Icon && <Icon size={size === 'sm' ? 15 : 17} strokeWidth={2.2} />}
      {children && <span>{children}</span>}
    </button>
  );
}

export const StatusBadge = ({ status }) => (
  <span className={`badge tone-${STATUS[status]?.tone || 'gray'}`}><i />{STATUS[status]?.label || status}</span>
);

export const Badge = ({ tone = 'gray', children }) => <span className={`badge tone-${tone}`}>{children}</span>;

export function Field({ label, hint, error, children }) {
  return (
    <label className="field">
      {label && <span className="field-label">{label}</span>}
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Kapat"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="empty">
      {Icon && <div className="empty-icon"><Icon size={26} /></div>}
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

/** Sayı kartı. `to` verilirse kart o sayfaya giden bir bağlantı olur. */
export function Stat({ icon: Icon, label, value, sub, tone = 'brand', to }) {
  const body = (
    <>
      <div className={`stat-icon tone-${tone}`}><Icon size={20} /></div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </>
  );
  return to
    ? <Link to={to} className="stat card clickable" title={`${label}: ayrıntıları gör`}>{body}</Link>
    : <div className="stat card">{body}</div>;
}

// ---------- Bildirim (toast) ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const push = useCallback((message, type = 'success') => {
    const k = ++id.current;
    setItems((s) => [...s, { k, message, type }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.k !== k)), 4200);
  }, []);
  const icons = { success: CheckCircle2, error: AlertCircle, info: Info };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => {
          const I = icons[t.type];
          return <div key={t.k} className={`toast toast-${t.type}`}><I size={18} /><span>{t.message}</span></div>;
        })}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Onay penceresi ----------
export function useConfirm() {
  const [state, setState] = useState(null);
  const confirm = (opts) => new Promise((resolve) => setState({ ...opts, resolve }));
  const close = (v) => { state?.resolve(v); setState(null); };
  const dialog = state && (
    <Modal title={state.title} onClose={() => close(false)}
      footer={<>
        <Button variant="ghost" onClick={() => close(false)}>Vazgeç</Button>
        <Button variant={state.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{state.ok || 'Onayla'}</Button>
      </>}>
      <p className="muted">{state.message}</p>
    </Modal>
  );
  return [confirm, dialog];
}

/** Basit veri yükleme kancası */
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const run = useCallback(() => {
    setLoading(true);
    // Hata olursa eski veriyi gösterme: sayfa hata kutusuna düşsün
    return fn().then((d) => { setData(d); setError(null); }).catch((e) => { setError(e); setData(null); }).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { data, error, loading, reload: run, setData };
}

/** Veri henüz yoksa: yükleniyor göstergesi ya da (hata varsa) mesaj ve "Tekrar dene". */
export function Pending({ error, retry }) {
  if (!error) return <div className="page-center"><Spinner /></div>;
  return (
    <div className="page-center">
      <Empty icon={AlertCircle} title="Veriler yüklenemedi">
        {errMsg(error)}{retry && <> <button type="button" className="text-link" onClick={retry}>Tekrar dene</button></>}
      </Empty>
    </div>
  );
}
