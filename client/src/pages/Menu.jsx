import { useMemo, useState } from 'react';
import { Search, Leaf, AlertTriangle } from 'lucide-react';
import { api, fmtPrice } from '../api.js';
import { Empty, Spinner, useLoad } from '../ui.jsx';

export default function MenuPage() {
  const { data, loading, error } = useLoad(() => api.get('/menu').then((r) => r.data));
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [avoid, setAvoid] = useState([]);

  const allergens = useMemo(() => {
    const m = new Map();
    (data || []).forEach((c) => c.items.forEach((i) => i.allergens.forEach((a) => m.set(a.id, a.name))));
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [data]);

  const shown = useMemo(() => (data || [])
    .filter((c) => cat === 'all' || c.id === cat)
    .map((c) => ({
      ...c,
      items: c.items.filter((i) =>
        (!q || `${i.name} ${i.description || ''}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')))
        && !i.allergens.some((a) => avoid.includes(a.id))),
    }))
    .filter((c) => c.items.length), [data, cat, q, avoid]);

  return (
    <div className="container section">
      <div className="page-title">
        <h1>Menü</h1>
        <p className="muted">Menümüz yalnızca bilgilendirme amaçlıdır; siparişler restoranda alınır.</p>
      </div>

      <div className="menu-tools">
        <div className="input-icon grow">
          <Search size={16} />
          <input placeholder="Yemek ara…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="seg">
          <button className={cat === 'all' ? 'active' : ''} onClick={() => setCat('all')}>Tümü</button>
          {(data || []).map((c) => (
            <button key={c.id} className={cat === c.id ? 'active' : ''} onClick={() => setCat(c.id)}>{c.name}</button>
          ))}
        </div>
      </div>
      {allergens.length > 0 && (
        <div className="allergen-filter">
          <span className="muted"><AlertTriangle size={14} />İçermesin:</span>
          {allergens.map((a) => (
            <button key={a.id} className={`chip sm${avoid.includes(a.id) ? ' danger' : ''}`}
              onClick={() => setAvoid(avoid.includes(a.id) ? avoid.filter((x) => x !== a.id) : [...avoid, a.id])}>{a.name}</button>
          ))}
        </div>
      )}

      {loading && <div className="page-center"><Spinner /></div>}
      {error && <div className="notice error">Menü yüklenemedi.</div>}
      {!loading && shown.length === 0 && <Empty icon={Search} title="Sonuç yok">Aramanızı veya filtreleri değiştirin.</Empty>}

      {shown.map((c) => (
        <section key={c.id} className="menu-section">
          <h2>{c.name}</h2>
          <div className="menu-grid">
            {c.items.map((i) => (
              <article key={i.id} className="menu-item card">
                <div className="mi-top">
                  <h3>{i.name}</h3>
                  <span className="price">{fmtPrice(i.price)}</span>
                </div>
                {i.description && <p className="muted">{i.description}</p>}
                <div className="mi-tags">
                  {i.allergens.length === 0
                    ? <span className="tag ok"><Leaf size={13} />Bilinen alerjen yok</span>
                    : i.allergens.map((a) => <span key={a.id} className="tag">{a.name}</span>)}
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
