import { useState } from 'react';
import { Bell, MessageSquareText } from 'lucide-react';
import { api, fmtDateTime, NOTIF } from '../../api.js';
import { Empty, Spinner, useLoad } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

const TONE = { created: 'blue', confirmed: 'green', rescheduled: 'amber', cancelled: 'gray', completed: 'blue', no_show: 'red' };

export default function Notifications() {
  const [type, setType] = useState('');
  const { data, loading } = useLoad(() => api.get('/admin/notifications', { params: { type: type || undefined } }).then((r) => r.data), [type]);

  return (
    <div className="admin-page">
      <PageHead title="Bildirim günlüğü" sub="Müşterilere gönderilen (simüle edilmiş) SMS / e-posta bildirimleri. Her rezervasyon işleminde otomatik kaydedilir." />
      <div className="seg" style={{ marginBottom: 16 }}>
        <button className={type === '' ? 'active' : ''} onClick={() => setType('')}>Tümü</button>
        {Object.entries(NOTIF).map(([k, v]) => <button key={k} className={type === k ? 'active' : ''} onClick={() => setType(k)}>{v}</button>)}
      </div>
      <div className="card">
        {loading ? <div className="page-center"><Spinner /></div> : data.length === 0 ? <Empty icon={Bell} title="Kayıt yok" /> : (
          <div className="timeline">
            {data.map((n) => (
              <div key={n.id} className="tl-item">
                <span className={`tl-dot tone-${TONE[n.type] || 'gray'}`}><MessageSquareText size={15} /></span>
                <div className="tl-body">
                  <div className="tl-top">
                    <strong>{n.full_name}</strong>
                    <span className={`badge tone-${TONE[n.type] || 'gray'}`}>{NOTIF[n.type] || n.type}</span>
                    <span className="muted small">Rezervasyon #{n.reservation_id}</span>
                    <span className="muted small tl-time">{fmtDateTime(n.created_at)}</span>
                  </div>
                  <p>{n.message}</p>
                  <span className="muted small">Alıcı: {n.phone || n.email}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
