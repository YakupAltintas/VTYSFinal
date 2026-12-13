import { writeFileSync } from 'fs';
const out = process.argv[2];
const RH = 26, HH = 40, PAD = 8;
const C = { main: '#7a1f2b', menu: '#2f5d50', cfg: '#4a5568', extra: '#b7791f', line: '#333', bg: '#faf7f2' };
const tagColor = { PK: '#c58b00', FK: '#2b6cb0', UK: '#6b46c1' };
const E = {
  users: { x: 60, y: 130, w: 310, color: C.main, f: [['id', 'int', 'PK'], ['name', 'text'], ['email', 'text', 'UK'], ['password_hash', 'text'], ['role', "text  customer | admin"]] },
  reservations: { x: 570, y: 90, w: 390, color: C.main, f: [['id', 'int', 'PK'], ['user_id', 'int', 'FK'], ['table_id', 'int', 'FK'], ['starts_at', 'timestamp'], ['ends_at', 'timestamp'], ['guests', 'int'], ['special_note', 'text'], ['status', 'text  confirmed | cancelled'], ['created_at', 'timestamp']] },
  tables: { x: 1160, y: 130, w: 290, color: C.main, f: [['id', 'int', 'PK'], ['label', 'text', 'UK'], ['capacity', 'int']] },
  restaurant_hours: { x: 1160, y: 360, w: 290, color: C.cfg, below: 'Bağımsız yapılandırma tablosu (ilişkisi yok)', f: [['day_of_week', 'int  0=Pazar', 'PK'], ['open_time', 'time'], ['close_time', 'time'], ['is_closed', 'boolean']] },
  notification_log: { x: 60, y: 560, w: 330, color: C.extra, dashed: true, note: 'EKSTRA: simüle bildirim', f: [['id', 'int', 'PK'], ['user_id', 'int', 'FK'], ['reservation_id', 'int', 'FK'], ['type', 'text'], ['message', 'text'], ['created_at', 'timestamp']] },
  menu_categories: { x: 570, y: 590, w: 280, color: C.menu, f: [['id', 'int', 'PK'], ['name', 'text', 'UK'], ['sort_order', 'int']] },
  menu_items: { x: 1000, y: 590, w: 320, color: C.menu, f: [['id', 'int', 'PK'], ['category_id', 'int', 'FK'], ['name', 'text'], ['description', 'text'], ['price', 'numeric(8,2)'], ['is_available', 'boolean']] },
};
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const h = e => HH + e.f.length * RH + PAD;
const rowY = (e, name) => e.y + HH + e.f.findIndex(f => f[0] === name) * RH + RH / 2;
let s = '';
for (const [n, e] of Object.entries(E)) {
  const H = h(e);
  s += `<g><rect x="${e.x + 4}" y="${e.y + 5}" width="${e.w}" height="${H}" rx="10" fill="#0000000f"/>`;
  s += `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${H}" rx="10" fill="#fff" stroke="${e.color}" stroke-width="2" ${e.dashed ? 'stroke-dasharray="8 5"' : ''}/>`;
  s += `<path d="M${e.x} ${e.y + 10} a10 10 0 0 1 10 -10 h${e.w - 20} a10 10 0 0 1 10 10 v${HH - 10} h-${e.w} z" fill="${e.color}"/>`;
  s += `<text x="${e.x + 14}" y="${e.y + 26}" class="t">${n}</text>`;
  if (e.below) s += `<text x="${e.x + e.w / 2}" y="${e.y + H + 24}" class="nt2" text-anchor="middle">${esc(e.below)}</text>`;
  if (e.note) s += `<text x="${e.x + e.w - 12}" y="${e.y + 25}" class="nt" text-anchor="end">${esc(e.note)}</text>`;
  e.f.forEach(([fn, ty, tag], i) => {
    const y = e.y + HH + i * RH;
    if (i % 2) s += `<rect x="${e.x + 2}" y="${y}" width="${e.w - 4}" height="${RH}" fill="#f6f1ea"/>`;
    if (tag) s += `<rect x="${e.x + 10}" y="${y + 5}" width="28" height="16" rx="4" fill="${tagColor[tag]}"/><text x="${e.x + 24}" y="${y + 17}" class="tag" text-anchor="middle">${tag}</text>`;
    s += `<text x="${e.x + 46}" y="${y + 18}" class="f${tag === 'PK' ? ' b' : ''}">${esc(fn)}</text>`;
    s += `<text x="${e.x + e.w - 12}" y="${y + 18}" class="ty" text-anchor="end">${esc(ty)}</text>`;
  });
  s += '</g>';
}
// uç işaretleri: (x,y) varlık kenarı, (dx,dy) çizgiden varlığa doğru birim yön
const one = (x, y, dx, dy) => { const px = -dy, py = dx; return [10, 16].map(d => `<line x1="${x - dx * d + px * 8}" y1="${y - dy * d + py * 8}" x2="${x - dx * d - px * 8}" y2="${y - dy * d - py * 8}"/>`).join(''); };
const many = (x, y, dx, dy) => { const px = -dy, py = dx, bx = x - dx * 16, by = y - dy * 16;
  return `<line x1="${bx}" y1="${by}" x2="${x + px * 9}" y2="${y + py * 9}"/><line x1="${bx}" y1="${by}" x2="${x}" y2="${y}"/><line x1="${bx}" y1="${by}" x2="${x - px * 9}" y2="${y - py * 9}"/><circle cx="${x - dx * 24}" cy="${y - dy * 24}" r="6" fill="#fff"/>`; };
const lbl = (x, y, t) => `<g><rect x="${x - t.length * 3.9 - 8}" y="${y - 13}" width="${t.length * 7.8 + 16}" height="22" rx="11" fill="${C.bg}" stroke="#ccc"/><text x="${x}" y="${y + 3}" class="rl" text-anchor="middle">${esc(t)}</text></g>`;
const { users: U, reservations: R, tables: T, notification_log: N, menu_categories: MC, menu_items: MI } = E;
let L = '';
// users 1:N reservations
{ const y1 = rowY(U, 'id'), y2 = rowY(R, 'user_id'), x1 = U.x + U.w, x2 = R.x, mx = 470;
  L += `<path d="M${x1} ${y1} H${mx} V${y2} H${x2}"/>` + one(x1, y1, -1, 0) + many(x2, y2, 1, 0) + lbl(mx, (y1 + y2) / 2 - 22, 'yapar  1:N'); }
// tables 1:N reservations
{ const y1 = rowY(T, 'id'), y2 = rowY(R, 'table_id'), x1 = T.x, x2 = R.x + R.w, mx = 1060;
  L += `<path d="M${x1} ${y1} H${mx} V${y2} H${x2}"/>` + one(x1, y1, 1, 0) + many(x2, y2, -1, 0) + lbl(mx, y1 - 24, 'rezerve edilir  1:N'); }
// menu_categories 1:N menu_items
{ const y1 = rowY(MC, 'id'), y2 = rowY(MI, 'category_id'), x1 = MC.x + MC.w, x2 = MI.x, mx = 925;
  L += `<path d="M${x1} ${y1} H${mx} V${y2} H${x2}"/>` + one(x1, y1, -1, 0) + many(x2, y2, 1, 0) + lbl(mx, y1 - 22, 'içerir  1:N'); }
// users 1:N notification_log
{ const x = 150, y1 = U.y + h(U), y2 = N.y;
  L += `<path d="M${x} ${y1} V${y2}" class="ex"/>` + one(x, y1, 0, -1) + many(x, y2, 0, 1) + lbl(x + 50, (y1 + y2) / 2, 'alır  1:N'); }
// reservations 1:N notification_log
{ const y1 = rowY(R, 'created_at'), x1 = R.x, y2 = rowY(N, 'reservation_id'), x2 = N.x + N.w, mx = 480;
  L += `<path d="M${x1} ${y1} H${mx} V${y2} H${x2}" class="ex"/>` + one(x1, y1, 1, 0) + many(x2, y2, -1, 0) + lbl(mx, y1 + 90, 'üretir  1:N'); }
// EXCLUDE notu
const ny = R.y + h(R) + 18;
const note = `<g><rect x="${R.x}" y="${ny}" width="${R.w}" height="92" rx="8" fill="#fff4e5" stroke="${C.main}" stroke-dasharray="4 3"/>
<text x="${R.x + 14}" y="${ny + 22}" class="nb">EXCLUDE USING gist  (no_overlap)</text>
<text x="${R.x + 14}" y="${ny + 42}" class="nx">(table_id WITH =, tsrange(starts_at,ends_at) WITH &amp;&amp;)</text>
<text x="${R.x + 14}" y="${ny + 60}" class="nx">WHERE status = 'confirmed'</text>
<text x="${R.x + 14}" y="${ny + 80}" class="nw">→ Aynı masa + çakışan zaman aralığı yasak</text></g>
<line x1="${R.x + R.w / 2}" y1="${R.y + h(R)}" x2="${R.x + R.w / 2}" y2="${ny}" stroke="${C.main}" stroke-dasharray="4 3"/>`;
const W = 1510, Hh = 870;
const legend = `<g transform="translate(60 ${Hh - 40})"><text class="lg" x="0" y="0">Gösterim:</text>
<g stroke="${C.line}" stroke-width="1.6" fill="none">${one(110, -5, -1, 0)}<line x1="110" y1="-5" x2="150" y2="-5"/></g><text class="lg" x="160" y="0">bir (zorunlu)</text>
<g stroke="${C.line}" stroke-width="1.6" fill="none"><line x1="260" y1="-5" x2="300" y2="-5"/>${many(300, -5, 1, 0)}</g><text class="lg" x="312" y="0">sıfır veya çok</text>
<rect x="430" y="-13" width="28" height="16" rx="4" fill="${tagColor.PK}"/><text x="444" y="-1" class="tag" text-anchor="middle">PK</text><text class="lg" x="464" y="0">birincil anahtar</text>
<rect x="590" y="-13" width="28" height="16" rx="4" fill="${tagColor.FK}"/><text x="604" y="-1" class="tag" text-anchor="middle">FK</text><text class="lg" x="624" y="0">yabancı anahtar</text>
<rect x="750" y="-13" width="28" height="16" rx="4" fill="${tagColor.UK}"/><text x="764" y="-1" class="tag" text-anchor="middle">UK</text><text class="lg" x="784" y="0">benzersiz</text>
<rect x="880" y="-14" width="40" height="18" rx="4" fill="#fff" stroke="${C.extra}" stroke-dasharray="6 4" stroke-width="2"/><text class="lg" x="928" y="0">ekstra puan özelliği</text></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" font-family="Segoe UI, Arial, sans-serif">
<style>.t{fill:#fff;font-size:17px;font-weight:700}.nt{fill:#ffffffcc;font-size:12px;font-style:italic}.f{font-size:14px;fill:#222}.b{font-weight:700}.ty{font-size:12.5px;fill:#777}
.tag{fill:#fff;font-size:10px;font-weight:700}.rl{font-size:13px;fill:#333;font-weight:600}.nb{font-size:14px;font-weight:700;fill:${C.main};font-family:Consolas,monospace}
.nx{font-size:12.5px;fill:#333;font-family:Consolas,monospace}.nw{font-size:13.5px;fill:${C.main};font-weight:700}.nt2{font-size:13px;fill:#555;font-style:italic}.lg{font-size:13px;fill:#444}.h1{font-size:26px;font-weight:700;fill:#222}.h2{font-size:14px;fill:#666}
.ln path,.ln line{stroke:${C.line};stroke-width:1.8;fill:none}.ln .ex{stroke-dasharray:7 5}.ln circle{stroke:${C.line};stroke-width:1.8}</style>
<rect width="${W}" height="${Hh}" fill="${C.bg}"/>
<text x="60" y="52" class="h1">Restoran Rezervasyon ve Menü Yönetim Sistemi — ER Diyagramı</text>
<text x="60" y="76" class="h2">PostgreSQL · 7 tablo · 3 ana ilişki (1:N) + ekstra bildirim günlüğü</text>
<g class="ln">${L}</g>${note}${s}${legend}</svg>`;
writeFileSync(out + '.svg', svg);
writeFileSync(out + '.html', `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0}</style></head><body>${svg}</body></html>`);
console.log('ok');
