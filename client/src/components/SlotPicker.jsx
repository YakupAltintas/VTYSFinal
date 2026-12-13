import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { api, todayStr, dayName } from '../api.js';
import { Field } from '../ui.jsx';

let hoursCache = null;
export function useHours() {
  const [hours, setHours] = useState(hoursCache);
  useEffect(() => {
    if (!hoursCache) api.get('/hours').then((r) => { hoursCache = r.data; setHours(r.data); }).catch(() => setHours([]));
  }, []);
  return hours;
}
export const invalidateHours = () => { hoursCache = null; };

const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Seçilen günün çalışma saatlerine göre 30 dakikalık başlangıç saatleri */
export function slotsFor(hours, date, duration) {
  if (!hours || !date) return { closed: false, slots: [] };
  const h = hours.find((x) => x.day_of_week === new Date(`${date}T12:00:00`).getDay());
  if (!h || h.is_closed) return { closed: true, slots: [] };
  const now = new Date();
  const nowMin = date === todayStr() ? now.getHours() * 60 + now.getMinutes() : -1;
  const slots = [];
  for (let m = toMin(h.open_time); m + duration <= toMin(h.close_time); m += 30) if (m > nowMin) slots.push(toHHMM(m));
  return { closed: false, slots, open: h.open_time.slice(0, 5), close: h.close_time.slice(0, 5) };
}

export const DURATIONS = [
  { v: 90, l: '1,5 saat' }, { v: 120, l: '2 saat' }, { v: 150, l: '2,5 saat' }, { v: 180, l: '3 saat' },
];

/** Tarih, saat, süre ve (isteğe bağlı) kişi sayısı seçici */
export default function SlotPicker({ value, onChange, showParty = true }) {
  const hours = useHours();
  const { date, time, duration, party } = value;
  const info = useMemo(() => slotsFor(hours, date, duration), [hours, date, duration]);
  const set = (k, v) => onChange({ ...value, [k]: v });

  // Seçili saat artık geçerli değilse ilk uygun saate geç
  useEffect(() => {
    if (hours && !info.slots.includes(time)) onChange({ ...value, time: info.slots.find((s) => s >= '19:00') || info.slots[0] || '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info]);

  return (
    <div className="slot-picker">
      <div className="grid-3">
        <Field label="Tarih" hint={date ? `${dayName(date)}${info.open ? ` · ${info.open}–${info.close}` : ''}` : ''}>
          <input type="date" value={date} min={todayStr()} onChange={(e) => set('date', e.target.value)} required />
        </Field>
        <Field label="Süre">
          <select value={duration} onChange={(e) => set('duration', Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}
          </select>
        </Field>
        {showParty && (
          <Field label="Kişi sayısı">
            <div className="stepper">
              <button type="button" onClick={() => set('party', Math.max(1, party - 1))} aria-label="Azalt"><Minus size={16} /></button>
              <span>{party} kişi</span>
              <button type="button" onClick={() => set('party', Math.min(12, party + 1))} aria-label="Arttır"><Plus size={16} /></button>
            </div>
          </Field>
        )}
      </div>
      <div className="field-label" style={{ marginTop: 14 }}>Saat</div>
      {info.closed ? (
        <div className="notice warn">Restoran bu gün kapalı. Lütfen başka bir gün seçin.</div>
      ) : info.slots.length === 0 ? (
        <div className="notice warn">{hours ? 'Bu gün için uygun başlangıç saati kalmadı.' : 'Çalışma saatleri yükleniyor…'}</div>
      ) : (
        <div className="chips">
          {info.slots.map((s) => (
            <button type="button" key={s} className={`chip${s === time ? ' active' : ''}`} onClick={() => set('time', s)}>{s}</button>
          ))}
        </div>
      )}
    </div>
  );
}
