import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { CalendarCheck2, ShieldCheck, Sparkles, Clock, Search, BookOpen, Minus, Plus } from 'lucide-react';
import { addDays, todayStr, DAY_NAMES, SHORT_DAYS } from '../api.js';
import { Button, BRAND } from '../ui.jsx';
import { useHours } from '../components/SlotPicker.jsx';

export default function Home() {
  const nav = useNavigate();
  const hours = useHours();
  const [date, setDate] = useState(addDays(todayStr(), 1));
  const [party, setParty] = useState(2);

  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div className="hero-text">
            <span className="eyebrow"><Sparkles size={15} />Online rezervasyon</span>
            <h1>Masanız sizi <em>bekliyor.</em></h1>
            <p>{BRAND}'nda tarih, saat ve kişi sayınıza göre boş masaları anında görün; birkaç tıkla yerinizi ayırtın. Telefonla uğraşmak yok, çifte rezervasyon yok.</p>
            <form className="hero-search card" onSubmit={(e) => { e.preventDefault(); nav(`/rezervasyon?date=${date}&party=${party}`); }}>
              <label>
                <span>Tarih</span>
                <input type="date" value={date} min={todayStr()} onChange={(e) => setDate(e.target.value)} />
              </label>
              <label>
                <span>Kişi</span>
                <div className="stepper compact">
                  <button type="button" onClick={() => setParty(Math.max(1, party - 1))} aria-label="Azalt"><Minus size={15} /></button>
                  <span>{party}</span>
                  <button type="button" onClick={() => setParty(Math.min(12, party + 1))} aria-label="Arttır"><Plus size={15} /></button>
                </div>
              </label>
              <Button icon={Search} type="submit">Boş masa bul</Button>
            </form>
            <Link to="/menu" className="text-link"><BookOpen size={16} />Menüye göz atın</Link>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="plate p1" /><div className="plate p2" /><div className="plate p3" />
            <div className="hero-card card">
              <div className="hc-row"><span className="dot green" />Masa 3 · Salon</div>
              <strong>Bu akşam 19:00</strong>
              <span className="muted">4 kişi · Doğum günü</span>
              <span className="badge tone-green"><i />Onaylandı</span>
            </div>
          </div>
        </div>
      </section>

      <section className="container features">
        <div className="feature card">
          <div className="feature-icon"><CalendarCheck2 size={22} /></div>
          <h3>Anında uygunluk</h3>
          <p>Seçtiğiniz saatte müsait olan masalar, kişi sayınıza uygun kapasiteyle listelenir.</p>
        </div>
        <div className="feature card">
          <div className="feature-icon"><ShieldCheck size={22} /></div>
          <h3>Çifte rezervasyon yok</h3>
          <p>Aynı masaya aynı saatte ikinci rezervasyon veritabanı seviyesinde engellenir.</p>
        </div>
        <div className="feature card">
          <div className="feature-icon"><Sparkles size={22} /></div>
          <h3>Özel günler</h3>
          <p>Doğum günü, yıldönümü… Notunuzu ekleyin, ekibimiz hazırlıklı olsun.</p>
        </div>
      </section>

      <section className="container hours-strip card">
        <div className="hs-title"><Clock size={20} /><strong>Çalışma saatleri</strong></div>
        <div className="hs-days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (hours || []).find((h) => h.day_of_week === d)).filter(Boolean).map((h) => (
            <div key={h.day_of_week} className={h.is_closed ? 'closed' : ''}>
              <span title={DAY_NAMES[h.day_of_week]}>{SHORT_DAYS[h.day_of_week]}</span>
              <strong>{h.is_closed ? 'Kapalı' : `${h.open_time.slice(0, 5)}–${h.close_time.slice(0, 5)}`}</strong>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
