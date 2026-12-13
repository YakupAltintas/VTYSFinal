import { useEffect, useState } from 'react';
import { Users, MapPin, Search } from 'lucide-react';
import { api, errMsg, fmtDateTime, isFuture, addDays, todayStr } from '../api.js';
import { Button, Modal, Spinner, useToast } from '../ui.jsx';
import SlotPicker from './SlotPicker.jsx';

/** Saat değiştirme: yeni zaman için uygun masaları (rezervasyonun kendisi hariç) gösterir.
 *  Sunucu da aynı çakışma ve kural kontrollerini uygular. */
export default function RescheduleModal({ reservation: r, onClose, onSaved }) {
  const toast = useToast();
  const dur = Math.round((new Date(r.end_at.replace(' ', 'T')) - new Date(r.start_at.replace(' ', 'T'))) / 60000);
  const [slot, setSlot] = useState({
    date: isFuture(r.start_at) ? r.start_at.slice(0, 10) : addDays(todayStr(), 1),
    time: r.start_at.slice(11, 16),
    duration: [90, 120, 150, 180].includes(dur) ? dur : 120,
    party: r.party_size,
  });
  const [tables, setTables] = useState(null);
  const [tableId, setTableId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setTables(null); setError(''); }, [slot.date, slot.time, slot.duration, slot.party]);

  const check = async () => {
    setBusy(true); setError('');
    try {
      const res = await api.get('/tables/available', {
        params: { date: slot.date, time: slot.time, party_size: slot.party, duration: slot.duration, exclude_reservation: r.id },
      });
      setTables(res.data.tables);
      setTableId(res.data.tables.some((t) => t.id === r.table_id) ? r.table_id : res.data.tables[0]?.id ?? null);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      await api.patch(`/reservations/${r.id}`, {
        action: 'reschedule', date: slot.date, time: slot.time, duration: slot.duration, table_id: tableId, party_size: slot.party,
      });
      toast('Rezervasyon güncellendi');
      onSaved();
      setBusy(false);
    } catch (e) {
      setBusy(false);
      // Masa bu arada doldu: listeyi tazele, hatayı da göster
      if (e?.response?.status === 409) await check();
      setError(errMsg(e));
    }
  };

  return (
    <Modal title="Saati değiştir" onClose={onClose} wide
      footer={<>
        <Button variant="ghost" onClick={onClose}>Vazgeç</Button>
        {tables === null
          ? <Button icon={Search} onClick={check} loading={busy} disabled={!slot.time}>Uygunluğu kontrol et</Button>
          : <Button onClick={save} loading={busy} disabled={!tableId}>Kaydet</Button>}
      </>}>
      <p className="muted" style={{ marginTop: 0 }}>
        Mevcut: <strong>{fmtDateTime(r.start_at)}</strong> · Masa {r.table_no}{r.full_name ? ` · ${r.full_name}` : ''}
      </p>
      <SlotPicker value={slot} onChange={setSlot} />
      {error && <div className="notice error" style={{ marginTop: 14 }}>{error}</div>}
      {busy && tables === null && <div className="page-center"><Spinner /></div>}
      {tables && (
        <div style={{ marginTop: 16 }}>
          <div className="field-label">Masa</div>
          {tables.length === 0
            ? <div className="notice warn">Bu saatte uygun masa yok, başka bir saat seçin.</div>
            : (
              <div className="table-cards small">
                {tables.map((t) => (
                  <button key={t.id} type="button" className={`table-card${tableId === t.id ? ' active' : ''}`} onClick={() => setTableId(t.id)}>
                    <span className="tc-no">{t.table_no}</span>
                    <span className="tc-meta"><Users size={13} />{t.capacity}</span>
                    <span className="tc-meta"><MapPin size={13} />{t.location || '—'}</span>
                  </button>
                ))}
              </div>
            )}
        </div>
      )}
    </Modal>
  );
}
