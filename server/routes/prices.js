// 1) Cjenovnik vozila: kad vozilo stigne, upiše se koliko koja vrsta dijela sa njega košta.
//    Novi dio sa tog vozila (bez upisane cijene) automatski dobije tu cijenu.
// 2) „Rekao sam”: brzi upis cijene koju je neko rekao kupcu za dio (iznos, ko, kad).
// Podaci su u posebnim tabelama (app_*), uvoz backupa starog programa ostaje isti.
import { app } from '../router.js';
import { db, get, all, run, insert, tx } from '../db.js';
import { need, can } from '../auth.js';
import { uuid, now, bad, notFound } from '../util.js';

db.exec(`
CREATE TABLE IF NOT EXISTS app_vehicle_price (id TEXT PRIMARY KEY, vehicle_id TEXT, type_id TEXT, price REAL, created_by_id TEXT, created_date TEXT, modified_by_id TEXT, modified_date TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_vprice ON app_vehicle_price(vehicle_id, type_id);
CREATE TABLE IF NOT EXISTS app_part_quote (id TEXT PRIMARY KEY, part_id TEXT, amount REAL, note TEXT, created_by_id TEXT, created_date TEXT);
CREATE INDEX IF NOT EXISTS ix_pquote ON app_part_quote(part_id, created_date);
`);

const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));

// Cijena iz cjenovnika vozila za datu vrstu (ili null)
export function plannedPrice(vehicleId, typeId) {
  if (!vehicleId || !typeId) return null;
  return get('SELECT price FROM app_vehicle_price WHERE vehicle_id=? AND type_id=?', vehicleId, typeId)?.price ?? null;
}

function priceList(vehicleId) {
  return all(`SELECT vp.id, vp.type_id, vp.price, t.title type_title, vp.modified_date, u.full_name user_name,
      (SELECT count(*) FROM spare_part p WHERE p.vehicle_id=vp.vehicle_id AND p.type_id=vp.type_id AND p.active=1 AND p.status='UNSOLD') unsold,
      (SELECT count(*) FROM spare_part p WHERE p.vehicle_id=vp.vehicle_id AND p.type_id=vp.type_id AND p.active=1 AND p.status='UNSOLD' AND (p.price IS NULL OR p.price<>vp.price)) differs
    FROM app_vehicle_price vp LEFT JOIN spare_part_type t ON t.id=vp.type_id LEFT JOIN core_user u ON u.id=vp.modified_by_id
    WHERE vp.vehicle_id=? ORDER BY t.title`, vehicleId);
}

app.get('/api/vehicles/:id/prices', ctx => {
  need(ctx.user, 'ROLE_VEH_R', 'ROLE_VEH', 'ROLE_SP_R', 'ROLE_SP');
  // vrste dijelova koje su već skinute sa vozila, a nemaju cijenu u cjenovniku — kao prijedlog šta upisati
  const missing = all(`SELECT p.type_id, t.title type_title, count(*) n FROM spare_part p JOIN spare_part_type t ON t.id=p.type_id
    WHERE p.vehicle_id=? AND p.active=1 AND p.type_id NOT IN (SELECT type_id FROM app_vehicle_price WHERE vehicle_id=?)
    GROUP BY p.type_id ORDER BY t.title`, ctx.params.id, ctx.params.id);
  return { rows: priceList(ctx.params.id), missing };
});

// Upis/izmjena jedne ili više stavki: { items: [{ type_id, price }] } — prazna cijena briše stavku
app.put('/api/vehicles/:id/prices', ctx => {
  need(ctx.user, 'ROLE_VEH_U', 'ROLE_SP_U');
  const vid = ctx.params.id;
  if (!get('SELECT id FROM vehicle WHERE id=? AND active=1', vid)) throw notFound('Vozilo ne postoji');
  const items = Array.isArray(ctx.body.items) ? ctx.body.items : [];
  const t = now();
  tx(() => {
    for (const it of items) {
      if (!it.type_id) continue;
      const price = num(it.price);
      if (price == null) { run('DELETE FROM app_vehicle_price WHERE vehicle_id=? AND type_id=?', vid, it.type_id); continue; }
      if (!(price >= 0)) throw bad('Neispravna cijena');
      const ex = get('SELECT id FROM app_vehicle_price WHERE vehicle_id=? AND type_id=?', vid, it.type_id);
      if (ex) run('UPDATE app_vehicle_price SET price=?, modified_by_id=?, modified_date=? WHERE id=?', price, ctx.user.id, t, ex.id);
      else insert('app_vehicle_price', { id: uuid(), vehicle_id: vid, type_id: it.type_id, price, created_by_id: ctx.user.id, created_date: t, modified_by_id: ctx.user.id, modified_date: t });
    }
  });
  return { rows: priceList(vid) };
});

// Postavi cijene iz cjenovnika na dijelove ovog vozila koji su na stanju.
// all=false: samo dijelovi bez cijene; all=true: i oni koji imaju drugačiju cijenu.
app.post('/api/vehicles/:id/prices/apply', ctx => {
  need(ctx.user, 'ROLE_SP_U');
  const vid = ctx.params.id; const t = now();
  const cond = ctx.body.all ? '(p.price IS NULL OR p.price<>vp.price)' : '(p.price IS NULL OR p.price=0)';
  const ids = all(`SELECT p.id, vp.price FROM spare_part p JOIN app_vehicle_price vp ON vp.vehicle_id=p.vehicle_id AND vp.type_id=p.type_id
    WHERE p.vehicle_id=? AND p.active=1 AND p.status='UNSOLD' AND ${cond}`, vid);
  tx(() => { for (const r of ids) run("UPDATE spare_part SET price=?, currency_id=coalesce(currency_id,'BAM'), modified_by_id=?, modified_date=? WHERE id=?", r.price, ctx.user.id, t, r.id); });
  return { updated: ids.length, rows: priceList(vid) };
});

// ---- „Rekao sam” ----
export const partQuotes = partId => all(`SELECT q.id, q.amount, q.note, q.created_date, q.created_by_id, u.full_name user_name FROM app_part_quote q
  LEFT JOIN core_user u ON u.id=q.created_by_id WHERE q.part_id=? ORDER BY q.created_date DESC LIMIT 50`, partId);

app.post('/api/parts/:id/quotes', ctx => {
  need(ctx.user, 'ROLE_SP_R', 'ROLE_SP', 'ROLE_SP_SALE');
  const amount = num(ctx.body.amount);
  if (amount == null || !(amount >= 0)) throw bad('Upišite iznos koji ste rekli');
  if (!get('SELECT id FROM spare_part WHERE id=? AND active=1', ctx.params.id)) throw notFound('Dio ne postoji');
  insert('app_part_quote', { id: uuid(), part_id: ctx.params.id, amount, note: (ctx.body.note || '').trim() || null, created_by_id: ctx.user.id, created_date: now() });
  return { quotes: partQuotes(ctx.params.id) };
});

app.del('/api/parts/:id/quotes/:qid', ctx => {
  const q = get('SELECT * FROM app_part_quote WHERE id=? AND part_id=?', ctx.params.qid, ctx.params.id);
  if (!q) throw notFound();
  if (q.created_by_id !== ctx.user.id && !can(ctx.user, 'ROLE_SP_U')) throw bad('Možete obrisati samo svoj upis');
  run('DELETE FROM app_part_quote WHERE id=?', q.id);
  return { quotes: partQuotes(ctx.params.id) };
});

// ---- Prijedlog cjenovnika: iz prodaja istog modela (pa iste vrste uopšte) i iz cjenovnika drugih vozila istog modela ----
const up5 = n => Math.ceil(n / 5) * 5; // uvijek naviše na 5 KM
app.get('/api/vehicles/:id/prices/suggest', ctx => {
  need(ctx.user, 'ROLE_VEH_U', 'ROLE_SP_U');
  const v = get('SELECT id, model_id, make_id FROM vehicle WHERE id=?', ctx.params.id);
  if (!v) throw notFound('Vozilo ne postoji');
  const have = new Set(all('SELECT type_id FROM app_vehicle_price WHERE vehicle_id=?', v.id).map(r => r.type_id));
  const since = "date('now','-2 years')";
  // vrste: skinute sa ovog vozila + najprodavanije vrste ovog modela
  const types = new Map();
  for (const r of all(`SELECT p.type_id, t.title, count(*) n FROM spare_part p JOIN spare_part_type t ON t.id=p.type_id WHERE p.vehicle_id=? AND p.active=1 GROUP BY p.type_id`, v.id))
    types.set(r.type_id, { type_id: r.type_id, type_title: r.title, on_vehicle: r.n });
  for (const r of all(`SELECT p.type_id, t.title FROM spare_part_sale_history h JOIN spare_part p ON p.id=h.part_id JOIN spare_part_type t ON t.id=p.type_id
      WHERE h.status='SOLD' AND p.model_id=? AND h.created_date>=${since} GROUP BY p.type_id ORDER BY count(*) DESC LIMIT 40`, v.model_id))
    if (!types.has(r.type_id)) types.set(r.type_id, { type_id: r.type_id, type_title: r.title, on_vehicle: 0 });
  const stat = (where, ...a) => get(`SELECT count(*) n, avg(h.the_price) avg FROM spare_part_sale_history h JOIN spare_part p ON p.id=h.part_id
      WHERE h.status='SOLD' AND h.the_price>0 AND h.created_date>=${since} AND ${where}`, ...a);
  const rows = [];
  for (const t of types.values()) {
    if (have.has(t.type_id)) continue;
    let s = stat('p.type_id=? AND p.model_id=?', t.type_id, v.model_id), src = 'isti model';
    if (s.n < 2) { const s2 = stat('p.type_id=? AND p.make_id=?', t.type_id, v.make_id); if (s2.n >= 2) { s = s2; src = 'ista marka'; } }
    if (s.n < 2) { const s3 = stat('p.type_id=?', t.type_id); if (s3.n >= 3) { s = s3; src = 'sve marke'; } }
    rows.push({ ...t, price: s.n ? up5(s.avg) : null, sales: s.n, source: s.n ? src : null });
  }
  rows.sort((a, b) => (b.on_vehicle > 0) - (a.on_vehicle > 0) || (b.sales - a.sales) || a.type_title.localeCompare(b.type_title));
  const others = all(`SELECT v2.id, v2.internal_code, v2.model_year, count(vp.id) n FROM vehicle v2 JOIN app_vehicle_price vp ON vp.vehicle_id=v2.id
    WHERE v2.model_id=? AND v2.id<>? AND v2.active=1 GROUP BY v2.id ORDER BY v2.created_date DESC LIMIT 10`, v.model_id, v.id);
  return { rows, others };
});

app.post('/api/vehicles/:id/prices/copy', ctx => {
  need(ctx.user, 'ROLE_VEH_U', 'ROLE_SP_U');
  const from = ctx.body.from_id; const vid = ctx.params.id; const t = now();
  if (!from || from === vid) throw bad('Izaberite vozilo');
  let n = 0;
  tx(() => {
    for (const r of all('SELECT type_id, price FROM app_vehicle_price WHERE vehicle_id=?', from)) {
      if (get('SELECT 1 x FROM app_vehicle_price WHERE vehicle_id=? AND type_id=?', vid, r.type_id)) continue;
      insert('app_vehicle_price', { id: uuid(), vehicle_id: vid, type_id: r.type_id, price: r.price, created_by_id: ctx.user.id, created_date: t, modified_by_id: ctx.user.id, modified_date: t });
      n++;
    }
  });
  return { copied: n, rows: priceList(vid) };
});
