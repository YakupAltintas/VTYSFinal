import { useState } from 'react';
import { Plus, Pencil, Trash2, Users, MapPin, Armchair } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Badge, Button, Empty, Field, Modal, Pending, useConfirm, useLoad, useToast } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

export default function Tables() {
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data, error: loadError, reload } = useLoad(() => api.get('/admin/tables').then((r) => r.data));
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const open = (t) => {
    setError('');
    const next = (data || []).reduce((m, x) => Math.max(m, x.table_no), 0) + 1;
    setForm(t ? { ...t, location: t.location || '' } : { table_no: next, capacity: 4, location: '', is_active: true });
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    const body = { table_no: Number(form.table_no), capacity: Number(form.capacity), location: form.location, is_active: form.is_active };
    try {
      if (form.id) await api.put(`/admin/tables/${form.id}`, body); else await api.post('/admin/tables', body);
      toast(form.id ? 'Masa güncellendi' : 'Masa eklendi');
      setForm(null); reload();
    } catch (e2) { setError(errMsg(e2)); } finally { setBusy(false); }
  };
  const remove = async (t) => {
    const ok = await confirm({ title: `Masa ${t.table_no} silinsin mi?`, danger: true, ok: 'Sil', message: 'Rezervasyon geçmişi olan masalar silinemez; bunun yerine pasif yapabilirsiniz.' });
    if (!ok) return;
    try { await api.delete(`/admin/tables/${t.id}`); toast('Masa silindi'); reload(); } catch (e) { toast(errMsg(e), 'error'); }
  };
  const toggle = async (t) => {
    try {
      await api.put(`/admin/tables/${t.id}`, { table_no: t.table_no, capacity: t.capacity, location: t.location, is_active: !t.is_active });
      toast(t.is_active ? `Masa ${t.table_no} pasif yapıldı` : `Masa ${t.table_no} aktif`);
      reload();
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  const locations = [...new Set((data || []).map((t) => t.location).filter(Boolean))];

  return (
    <div className="admin-page">
      <PageHead title="Masalar" sub="Masa ekleyin, kapasite ve konumlarını düzenleyin, gerektiğinde pasif yapın.">
        <Button icon={Plus} onClick={() => open(null)}>Yeni masa</Button>
      </PageHead>
      {!data ? <Pending error={loadError} retry={reload} /> : data.length === 0 ? <Empty icon={Armchair} title="Henüz masa yok" /> : (
        <div className="tables-grid">
          {data.map((t) => (
            <div key={t.id} className={`table-admin card${t.is_active ? '' : ' inactive'}`}>
              <div className="ta-top">
                <span className="ta-no">{t.table_no}</span>
                {t.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="gray">Pasif</Badge>}
              </div>
              <div className="ta-meta"><span><Users size={15} />{t.capacity} kişilik</span><span><MapPin size={15} />{t.location || '—'}</span></div>
              <div className="ta-stats"><span><strong>{t.upcoming}</strong> yaklaşan</span><span><strong>{t.total_reservations}</strong> toplam</span></div>
              <div className="ta-actions">
                <label className="switch" title={t.is_active ? 'Pasif yap' : 'Aktif yap'}>
                  <input type="checkbox" checked={t.is_active} onChange={() => toggle(t)} /><span />
                </label>
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => open(t)} title="Düzenle" />
                <Button size="sm" variant="ghost-danger" icon={Trash2} onClick={() => remove(t)} title="Sil" />
              </div>
            </div>
          ))}
        </div>
      )}

      {form && (
        <Modal title={form.id ? `Masa ${form.table_no} düzenle` : 'Yeni masa'} onClose={() => setForm(null)}
          footer={<><Button variant="ghost" onClick={() => setForm(null)}>Vazgeç</Button><Button form="table-form" type="submit" loading={busy}>Kaydet</Button></>}>
          <form id="table-form" onSubmit={save} className="form-grid">
            {error && <div className="notice error span-2">{error}</div>}
            <Field label="Masa numarası"><input type="number" min="1" max="999" value={form.table_no} onChange={(e) => setForm({ ...form, table_no: e.target.value })} required /></Field>
            <Field label="Kapasite (kişi)"><input type="number" min="1" max="30" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} required /></Field>
            <Field label="Konum" hint="ör. salon, teras, cam kenarı">
              <input list="locs" value={form.location} maxLength={50} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              <datalist id="locs">{locations.map((l) => <option key={l} value={l} />)}</datalist>
            </Field>
            <Field label="Durum">
              <label className="check"><input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />Rezervasyona açık</label>
            </Field>
          </form>
        </Modal>
      )}
      {dialog}
    </div>
  );
}
