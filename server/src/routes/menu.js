import { Router } from 'express';
import { body, param } from 'express-validator';
import { query, tx } from '../db.js';
import { ah, httpError } from '../errors.js';
import { requireAuth, requireRole } from '../auth.js';
import { validate } from '../validate.js';

const r = Router();
const admin = [requireAuth, requireRole('admin')];
const idParam = param('id').isInt({ min: 1, max: 2147483647 }).withMessage('Geçersiz kayıt numarası').toInt();

// ---------- Herkese açık ----------

// GET /api/menu — kategoriler, ürünler ve alerjenler (N:N) tek yanıtta
// ?all=1 (satışta olmayanlar da) yalnızca yönetici içindir
const adminIfAll = (req, res, next) => (req.query.all === '1'
  ? requireAuth(req, res, (err) => (err ? next(err) : requireRole('admin')(req, res, next)))
  : next());

r.get('/', adminIfAll, ah(async (req, res) => {
  const all = req.query.all === '1'; // yönetici paneli: satışta olmayanlar da gelsin
  const categories = await query('SELECT id, name, display_order FROM menu_categories ORDER BY display_order, name');
  const items = await query(
    `SELECT i.id, i.category_id, i.name, i.description, i.price, i.is_available,
            COALESCE(json_agg(json_build_object('id', a.id, 'name', a.name) ORDER BY a.name)
                     FILTER (WHERE a.id IS NOT NULL), '[]') AS allergens
       FROM menu_items i
       LEFT JOIN menu_item_allergens mia ON mia.menu_item_id = i.id
       LEFT JOIN allergens a ON a.id = mia.allergen_id
      WHERE $1 OR i.is_available
      GROUP BY i.id
      ORDER BY i.name`,
    [all],
  );
  res.json(categories.map((c) => ({ ...c, items: items.filter((i) => i.category_id === c.id) })));
}));

r.get('/allergens', ah(async (_req, res) => {
  res.json(await query('SELECT id, name FROM allergens ORDER BY name'));
}));

// ---------- Kategoriler (Admin) ----------

const categoryRules = [
  body('name').trim().isLength({ min: 1, max: 100 }).withMessage('Kategori adı 1-100 karakter olmalı'),
  body('display_order').optional().isInt({ min: 0, max: 1000 }).withMessage('Sıra 0-1000 arası olmalı').toInt(),
];

r.get('/categories', ah(async (_req, res) => {
  res.json(await query(
    `SELECT c.*, COUNT(i.id) AS item_count
       FROM menu_categories c LEFT JOIN menu_items i ON i.category_id = c.id
      GROUP BY c.id ORDER BY c.display_order, c.name`,
  ));
}));

r.post('/categories', ...admin, ...categoryRules, validate, ah(async (req, res) => {
  const [row] = await query(
    'INSERT INTO menu_categories (name, display_order) VALUES ($1, $2) RETURNING *',
    [req.body.name, req.body.display_order ?? 0],
  );
  res.status(201).json(row);
}));

r.put('/categories/:id', ...admin, idParam, ...categoryRules, validate, ah(async (req, res) => {
  const [row] = await query(
    'UPDATE menu_categories SET name = $2, display_order = COALESCE($3, display_order) WHERE id = $1 RETURNING *',
    [req.params.id, req.body.name, req.body.display_order],
  );
  if (!row) throw httpError(404, 'Kategori bulunamadı');
  res.json(row);
}));

r.delete('/categories/:id', ...admin, idParam, validate, ah(async (req, res) => {
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM menu_items WHERE category_id = $1', [req.params.id]);
  if (n > 0) throw httpError(409, `Bu kategoride ${n} ürün var; önce ürünleri silin veya taşıyın`);
  const rows = await query('DELETE FROM menu_categories WHERE id = $1 RETURNING id', [req.params.id]);
  if (!rows.length) throw httpError(404, 'Kategori bulunamadı');
  res.json({ ok: true });
}));

// ---------- Ürünler (Admin) ----------

const itemRules = [
  body('category_id').isInt({ min: 1, max: 2147483647 }).withMessage('Kategori seçin').toInt(),
  body('name').trim().isLength({ min: 1, max: 150 }).withMessage('Ürün adı 1-150 karakter olmalı'),
  body('description').optional({ values: 'null' }).trim().isLength({ max: 1000 }).withMessage('Açıklama en fazla 1000 karakter'),
  body('price').isFloat({ min: 0, max: 100000 }).withMessage('Fiyat 0 veya daha büyük olmalı').toFloat(),
  body('is_available').optional().isBoolean().withMessage('Satış durumu true/false olmalı').toBoolean(),
  body('allergen_ids').optional().isArray().withMessage('Alerjenler liste olmalı'),
  body('allergen_ids.*').isInt({ min: 1, max: 2147483647 }).withMessage('Geçersiz alerjen').toInt(),
];

async function saveAllergens(c, itemId, ids) {
  if (!ids) return;
  await c.query('DELETE FROM menu_item_allergens WHERE menu_item_id = $1', [itemId]);
  if (ids.length)
    await c.query(
      'INSERT INTO menu_item_allergens (menu_item_id, allergen_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING',
      [itemId, [...new Set(ids)]],
    );
}

r.post('/items', ...admin, ...itemRules, validate, ah(async (req, res) => {
  const { category_id, name, description, price, is_available = true, allergen_ids = [] } = req.body;
  const row = await tx(async (c) => {
    const { rows: [item] } = await c.query(
      `INSERT INTO menu_items (category_id, name, description, price, is_available)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [category_id, name, description || null, price, is_available],
    );
    await saveAllergens(c, item.id, allergen_ids);
    return item;
  });
  res.status(201).json(row);
}));

r.put('/items/:id', ...admin, idParam, ...itemRules, validate, ah(async (req, res) => {
  const { category_id, name, description, price, is_available, allergen_ids } = req.body;
  const row = await tx(async (c) => {
    const { rows: [item] } = await c.query(
      `UPDATE menu_items SET category_id = $2, name = $3, description = $4, price = $5, is_available = COALESCE($6, is_available)
        WHERE id = $1 RETURNING *`,
      [req.params.id, category_id, name, description || null, price, is_available ?? null],
    );
    if (!item) throw httpError(404, 'Ürün bulunamadı');
    await saveAllergens(c, item.id, allergen_ids);
    return item;
  });
  res.json(row);
}));

// Hızlı satışa aç/kapat
r.patch('/items/:id', ...admin, idParam,
  body('is_available').isBoolean().withMessage('Satış durumu true/false olmalı').toBoolean(), validate,
  ah(async (req, res) => {
    const [row] = await query('UPDATE menu_items SET is_available = $2 WHERE id = $1 RETURNING *', [req.params.id, req.body.is_available]);
    if (!row) throw httpError(404, 'Ürün bulunamadı');
    res.json(row);
  }));

r.delete('/items/:id', ...admin, idParam, validate, ah(async (req, res) => {
  const rows = await query('DELETE FROM menu_items WHERE id = $1 RETURNING id', [req.params.id]);
  if (!rows.length) throw httpError(404, 'Ürün bulunamadı');
  res.json({ ok: true });
}));

export default r;
