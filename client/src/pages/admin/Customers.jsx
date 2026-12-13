import { useState } from 'react';
import { Search, Users } from 'lucide-react';
import { api, fmtDate } from '../../api.js';
import { Badge, Empty, Spinner, useLoad } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

export default function Customers() {
  const { data, loading } = useLoad(() => api.get('/admin/customers').then((r) => r.data));
  const [q, setQ] = useState('');
  const list = (data || []).filter((u) => `${u.full_name} ${u.email} ${u.phone || ''}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')));

  return (
    <div className="admin-page">
      <PageHead title="Müşteriler" sub="Kayıtlı kullanıcılar ve rezervasyon geçmişleri." />
      <div className="filters card">
        <div className="input-icon grow"><Search size={16} /><input placeholder="Ad, e-posta veya telefon…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      <div className="card">
        {loading ? <div className="page-center"><Spinner /></div> : list.length === 0 ? <Empty icon={Users} title="Kullanıcı bulunamadı" /> : (
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Ad soyad</th><th>İletişim</th><th>Rol</th><th className="right">Rezervasyon</th><th className="right">Tamamlanan</th><th className="right">Gelmedi</th><th>Son rezervasyon</th><th>Kayıt</th></tr></thead>
              <tbody>
                {list.map((u) => (
                  <tr key={u.id}>
                    <td><div className="person"><span className="avatar sm">{u.full_name.slice(0, 1)}</span><strong>{u.full_name}</strong></div></td>
                    <td>{u.email}<div className="muted small">{u.phone || '—'}</div></td>
                    <td>{u.role === 'admin' ? <Badge tone="brand">Yönetici</Badge> : <Badge tone="gray">Müşteri</Badge>}</td>
                    <td className="right">{u.total}</td>
                    <td className="right">{u.completed}</td>
                    <td className="right">{u.no_show > 0 ? <Badge tone="red">{u.no_show}</Badge> : 0}</td>
                    <td>{u.last_visit ? fmtDate(u.last_visit) : <span className="muted">—</span>}</td>
                    <td className="muted">{fmtDate(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
