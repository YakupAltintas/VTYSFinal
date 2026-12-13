import { useState } from 'react';
import { Plus, Pencil, Trash2, FolderPlus, BookOpen } from 'lucide-react';
import { api, errMsg, fmtPrice } from '../../api.js';
import { Button, Empty, Field, Modal, Spinner, useConfirm, useLoad, useToast } from '../../ui.jsx';
import { PageHead } from '../../layouts/AdminLayout.jsx';

export default function MenuAdmin() {
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data, loading, reload } = useLoad(() => Promise.all([
    api.get('/menu', { params: { all: 1 } }).then((r) => r.data),
    api.get('/menu/allergens').then((r) => r.data),
  ]));
  const [cat, setCat] = useState(null);
  const [item, setItem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (loading || !data) return <div className="page-center"><Spinner /></div>;
  const [categories, allergens] = data;

  const run = async (fn, msg, close) => {
    setBusy(true); setError('');
    try { await fn(); toast(msg); close?.(); reload(); } catch (e) { setError(errMsg(e)); toast(errMsg(e), 'error'); } finally { setBusy(false); }
  };

  const saveCat = (e) => {
    e.preventDefault();
    const body = { name: cat.name, display_order: Number(cat.display_order) };
    run(() => (cat.id ? api.put(`/menu/categories/${cat.id}`, body) : api.post('/menu/categories', body)),
      cat.id ? 'Kategori güncellendi' : 'Kategori eklendi', () => setCat(null));
  };
  const delCat = async (c) => {
    if (await confirm({ title: `“${c.name}” silinsin mi?`, danger: true, ok: 'Sil', message: 'İçinde ürün olan kategoriler silinemez.' }))
      run(() => api.delete(`/menu/categories/${c.id}`), 'Kategori silindi');
  };
  const saveItem = (e) => {
    e.preventDefault();
    const body = { category_id: Number(item.category_id), name: item.name, description: item.description, price: Number(item.price), is_available: item.is_available, allergen_ids: item.allergen_ids };
    run(() => (item.id ? api.put(`/menu/items/${item.id}`, body) : api.post('/menu/items', body)),
      item.id ? 'Ürün güncellendi' : 'Ürün eklendi', () => setItem(null));
  };
  const delItem = async (i) => {
    if (await confirm({ title: `“${i.name}” silinsin mi?`, danger: true, ok: 'Sil', message: 'Ürün menüden kalıcı olarak kaldırılacak.' }))
      run(() => api.delete(`/menu/items/${i.id}`), 'Ürün silindi');
  };
  const toggle = (i) => run(() => api.patch(`/menu/items/${i.id}`, { is_available: !i.is_available }), i.is_available ? `${i.name} satışa kapatıldı` : `${i.name} satışta`);
  const newItem = (categoryId) => { setError(''); setItem({ category_id: categoryId, name: '', description: '', price: '', is_available: true, allergen_ids: [] }); };

  return (
    <div className="admin-page">
      <PageHead title="Menü yönetimi" sub="Kategorileri ve ürünleri düzenleyin; alerjenleri işaretleyin, ürünleri satışa açıp kapatın.">
        <Button variant="ghost" icon={FolderPlus} onClick={() => { setError(''); setCat({ name: '', display_order: categories.length + 1 }); }}>Kategori</Button>
        <Button icon={Plus} onClick={() => newItem(categories[0]?.id)} disabled={!categories.length}>Ürün</Button>
      </PageHead>

      {categories.length === 0 && <div className="card pad"><Empty icon={BookOpen} title="Henüz kategori yok">Önce bir kategori ekleyin.</Empty></div>}

      {categories.map((c) => (
        <div key={c.id} className="card menu-admin-cat">
          <div className="mac-head">
            <div>
              <h2>{c.name}</h2>
              <span className="muted small">Sıra {c.display_order} · {c.items.length} ürün</span>
            </div>
            <div className="row-actions">
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => newItem(c.id)}>Ürün ekle</Button>
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => { setError(''); setCat({ id: c.id, name: c.name, display_order: c.display_order }); }} title="Kategoriyi düzenle" />
              <Button size="sm" variant="ghost-danger" icon={Trash2} onClick={() => delCat(c)} title="Kategoriyi sil" />
            </div>
          </div>
          {c.items.length === 0 ? <p className="muted pad-x">Bu kategoride ürün yok.</p> : (
            <div className="table-wrap">
              <table className="data">
                <tbody>
                  {c.items.map((i) => (
                    <tr key={i.id} className={i.is_available ? '' : 'dim'}>
                      <td><strong>{i.name}</strong><div className="muted small clamp">{i.description}</div></td>
                      <td>{i.allergens.map((a) => <span key={a.id} className="tag">{a.name}</span>)}</td>
                      <td className="right nowrap"><strong>{fmtPrice(i.price)}</strong></td>
                      <td className="right nowrap">
                        <div className="row-actions">
                          <label className="switch" title={i.is_available ? 'Satışta' : 'Satışa kapalı'}>
                            <input type="checkbox" checked={i.is_available} onChange={() => toggle(i)} /><span />
                          </label>
                          <Button size="sm" variant="ghost" icon={Pencil} title="Düzenle"
                            onClick={() => { setError(''); setItem({ ...i, description: i.description || '', allergen_ids: i.allergens.map((a) => a.id) }); }} />
                          <Button size="sm" variant="ghost-danger" icon={Trash2} onClick={() => delItem(i)} title="Sil" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}

      {cat && (
        <Modal title={cat.id ? 'Kategoriyi düzenle' : 'Yeni kategori'} onClose={() => setCat(null)}
          footer={<><Button variant="ghost" onClick={() => setCat(null)}>Vazgeç</Button><Button form="cat-form" type="submit" loading={busy}>Kaydet</Button></>}>
          <form id="cat-form" onSubmit={saveCat} className="form-grid">
            {error && <div className="notice error span-2">{error}</div>}
            <Field label="Kategori adı"><input value={cat.name} maxLength={100} onChange={(e) => setCat({ ...cat, name: e.target.value })} required autoFocus /></Field>
            <Field label="Görüntüleme sırası"><input type="number" min="0" value={cat.display_order} onChange={(e) => setCat({ ...cat, display_order: e.target.value })} /></Field>
          </form>
        </Modal>
      )}

      {item && (
        <Modal wide title={item.id ? 'Ürünü düzenle' : 'Yeni ürün'} onClose={() => setItem(null)}
          footer={<><Button variant="ghost" onClick={() => setItem(null)}>Vazgeç</Button><Button form="item-form" type="submit" loading={busy}>Kaydet</Button></>}>
          <form id="item-form" onSubmit={saveItem} className="form-grid">
            {error && <div className="notice error span-2">{error}</div>}
            <Field label="Ürün adı"><input value={item.name} maxLength={150} onChange={(e) => setItem({ ...item, name: e.target.value })} required autoFocus /></Field>
            <Field label="Kategori">
              <select value={item.category_id} onChange={(e) => setItem({ ...item, category_id: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Fiyat (₺)"><input type="number" min="0" step="0.01" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} required /></Field>
            <Field label="Durum">
              <label className="check"><input type="checkbox" checked={item.is_available} onChange={(e) => setItem({ ...item, is_available: e.target.checked })} />Satışta</label>
            </Field>
            <div className="span-2">
              <Field label="Açıklama"><textarea rows={2} value={item.description} onChange={(e) => setItem({ ...item, description: e.target.value })} /></Field>
            </div>
            <div className="span-2">
              <div className="field-label">Alerjenler</div>
              <div className="chips">
                {allergens.map((a) => {
                  const on = item.allergen_ids.includes(a.id);
                  return (
                    <button type="button" key={a.id} className={`chip sm${on ? ' danger' : ''}`}
                      onClick={() => setItem({ ...item, allergen_ids: on ? item.allergen_ids.filter((x) => x !== a.id) : [...item.allergen_ids, a.id] })}>
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </Modal>
      )}
      {dialog}
    </div>
  );
}
