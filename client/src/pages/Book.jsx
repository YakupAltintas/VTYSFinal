import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Armchair, MapPin, Users, Search, PartyPopper, CheckCircle2, CalendarX2 } from 'lucide-react';
import { api, errMsg, addDays, todayStr, fmtDate, dayName } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Button, Field, Empty, Spinner, useToast } from '../ui.jsx';
import SlotPicker from '../components/SlotPicker.jsx';

export default function Book() {
  const [sp] = useSearchParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [slot, setSlot] = useState({
    date: sp.get('date') || addDays(todayStr(), 1),
    time: sp.get('time') || '',
    duration: Number(sp.get('duration')) || 120,
    party: Number(sp.get('party')) || 2,
  });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null);

  const search = async () => {
    if (!slot.time) return;
    setLoading(true); setError(''); setSelected(null);
    try {
      const r = await api.get('/tables/available', { params: { date: slot.date, time: slot.time, party_size: slot.party, duration: slot.duration } });
      setResult(r.data);
    } catch (e) { setResult(null); setError(errMsg(e)); } finally { setLoading(false); }
  };

  // Seçim değişince sonuçlar eskir
  useEffect(() => { setResult(null); setSelected(null); }, [slot.date, slot.time, slot.duration, slot.party]);
  // URL'de saat varsa (girişten dönüş) otomatik ara
  useEffect(() => { if (sp.get('time')) search(); /* eslint-disable-next-line */ }, []);

  const book = async () => {
    if (user?.role === 'admin') return toast('Yönetici hesabıyla müşteri rezervasyonu yapılamaz', 'error');
    if (!user) {
      const q = new URLSearchParams({ date: slot.date, time: slot.time, duration: slot.duration, party: slot.party });
      return nav('/giris', { state: { from: `/rezervasyon?${q}` } });
    }
    setSaving(true);
    try {
      const r = await api.post('/reservations', {
        table_id: selected.id, party_size: slot.party, date: slot.date, time: slot.time, duration: slot.duration, occasion_note: note,
      });
      setDone(r.data);
    } catch (e) {
      toast(errMsg(e), 'error');
      if (e?.response?.status === 409) search(); // masa bu arada doldu: listeyi tazele
    } finally { setSaving(false); }
  };

  if (done) {
    return (
      <div className="container narrow section">
        <div className="card success-card">
          <div className="success-icon"><CheckCircle2 size={34} /></div>
          <h1>Rezervasyon talebiniz alındı</h1>
          <p className="muted">Restoran onayladığında durumu “Onaylandı” olarak görünecek.</p>
          <div className="summary">
            <div><span>Tarih</span><strong>{fmtDate(done.start_at)}, {dayName(done.start_at.slice(0, 10))}</strong></div>
            <div><span>Saat</span><strong>{done.start_at.slice(11, 16)} – {done.end_at.slice(11, 16)}</strong></div>
            <div><span>Masa</span><strong>Masa {done.table_no} · {done.location}</strong></div>
            <div><span>Kişi</span><strong>{done.party_size}</strong></div>
            {done.occasion_note && <div><span>Not</span><strong>{done.occasion_note}</strong></div>}
          </div>
          <div className="row-gap">
            <Button onClick={() => nav('/rezervasyonlarim')}>Rezervasyonlarım</Button>
            <Button variant="ghost" onClick={() => { setDone(null); setResult(null); setNote(''); }}>Yeni rezervasyon</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container section">
      <div className="page-title">
        <h1>Rezervasyon yap</h1>
        <p className="muted">Tarih, saat ve kişi sayısını seçin; size uygun boş masaları gösterelim.</p>
      </div>
      <div className="book-grid">
        <div className="card pad">
          <SlotPicker value={slot} onChange={setSlot} />
          <Button icon={Search} onClick={search} loading={loading} disabled={!slot.time} className="block" style={{ marginTop: 18 }}>
            Boş masaları göster
          </Button>
        </div>

        <div>
          {error && <div className="notice error">{error}</div>}
          {loading && <div className="page-center"><Spinner /></div>}
          {!loading && !result && !error && (
            <div className="card pad"><Empty icon={Armchair} title="Masa seçimi">Soldan tarih ve saati seçip “Boş masaları göster”e tıklayın.</Empty></div>
          )}
          {!loading && result && (
            <div className="card pad">
              <div className="result-head">
                <strong>{fmtDate(result.start_at)} · {result.start_at.slice(11, 16)}–{result.end_at.slice(11, 16)}</strong>
                <span className="muted">{result.tables.length} uygun masa</span>
              </div>
              {result.tables.length === 0 ? (
                <Empty icon={CalendarX2} title="Bu saatte uygun masa yok">Başka bir saat deneyin veya kişi sayısını değiştirin.</Empty>
              ) : (
                <div className="table-cards">
                  {result.tables.map((t) => (
                    <button key={t.id} className={`table-card${selected?.id === t.id ? ' active' : ''}`} onClick={() => setSelected(t)}>
                      <span className="tc-no">{t.table_no}</span>
                      <span className="tc-meta"><Users size={14} />{t.capacity} kişilik</span>
                      <span className="tc-meta"><MapPin size={14} />{t.location || '—'}</span>
                    </button>
                  ))}
                </div>
              )}
              {selected && (
                <div className="confirm-box">
                  <Field label="Özel gün notu" hint="İsteğe bağlı · ör. doğum günü, yıldönümü, bebek sandalyesi">
                    <div className="input-icon">
                      <PartyPopper size={16} />
                      <input value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="Notunuz…" />
                    </div>
                  </Field>
                  <Button onClick={book} loading={saving} className="block">
                    {user ? `Masa ${selected.table_no} için rezervasyon yap` : 'Devam etmek için giriş yapın'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
