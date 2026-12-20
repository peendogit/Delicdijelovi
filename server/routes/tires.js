// Gume — isto kao modul Gume u starom programu (dimenzija, sezona, tip, gazni sloj, proizvođač, DOT, vozilo, lokacija, napomena)
// + cijena i prodaja. Podaci su u posebnim tabelama (app_tire*), pa uvoz backupa starog programa ostaje isti.
import { app } from '../router.js';
import { db, get, all, run, insert, update, tx, LICENCE } from '../db.js';
import { need } from '../auth.js';
import { uuid, now, bad, notFound, pick, modelLabelById } from '../util.js';
import { assetLabel, resolveLocation, defaultLocation, returnLocation } from '../whsutil.js';

db.exec(`
CREATE TABLE IF NOT EXISTS app_tire (id TEXT PRIMARY KEY, internal_code TEXT, width TEXT, profile TEXT, diameter TEXT, season TEXT, kind TEXT, tread_depth REAL,
  manufacturer TEXT, dot TEXT, vehicle_id TEXT, location_id TEXT, price REAL, currency_id TEXT DEFAULT 'BAM', note TEXT, status TEXT DEFAULT 'UNSOLD',
  sold_price REAL, sold_date TEXT, sold_by_id TEXT, active INTEGER DEFAULT 1, created_by_id TEXT, created_date TEXT, modified_by_id TEXT, modified_date TEXT,
  deleted_by_id TEXT, deleted_date TEXT);
CREATE INDEX IF NOT EXISTS ix_tire_st ON app_tire(active, status, created_date);
CREATE INDEX IF NOT EXISTS ix_tire_code ON app_tire(internal_code);
CREATE TABLE IF NOT EXISTS app_tire_history (id INTEGER PRIMARY KEY AUTOINCREMENT, tire_id TEXT, action TEXT, location_id TEXT, price REAL, note TEXT, created_by_id TEXT, created_date TEXT);
CREATE INDEX IF NOT EXISTS ix_tire_h ON app_tire_history(tire_id);
CREATE INDEX IF NOT EXISTS ix_tire_h_date ON app_tire_history(action, created_date);
CREATE TABLE IF NOT EXISTS app_tire_number (id INTEGER PRIMARY KEY, increment INTEGER);
INSERT OR IGNORE INTO app_tire_number (id, increment) VALUES (1, 0);
`);

// Sve prodaje i povrati (dijelovi, felne i gume) za analitiku i „Danas“: iste kolone kao spare_part_sale_history
export const SALES = `(SELECT created_date, created_by_id, status, the_price, part_id, rims_id, NULL tire_id FROM spare_part_sale_history
  UNION ALL SELECT created_date, created_by_id, CASE action WHEN 'SOLD' THEN 'SOLD' ELSE 'UNSOLD' END, coalesce(price,0), NULL, NULL, tire_id FROM app_tire_history WHERE action IN ('SOLD','RETURN'))`;

const FIELDS = ['width', 'profile', 'diameter', 'season', 'kind', 'tread_depth', 'manufacturer', 'dot', 'vehicle_id', 'price', 'currency_id', 'note'];
export const SEASONS = { SUMMER: 'Ljetne', WINTER: 'Zimske', ALL: 'Cjelogodišnje', OTHER: 'Ostalo' };
export const KINDS = { ONE: 'Jedna', PAIR: 'Par', SET: 'Komplet' };

const SELECT = `SELECT t.*, l.code_extended location_code, v.internal_code vehicle_code, v.model_id vehicle_model_id, u.full_name created_by_name,
  (SELECT a.id FROM lib_attachment a WHERE a.object_id=t.id AND a.active=1 ORDER BY a.main_picture DESC, a.created_date LIMIT 1) image_id
  FROM app_tire t LEFT JOIN whs_ast l ON l.id=t.location_id LEFT JOIN vehicle v ON v.id=t.vehicle_id LEFT JOIN core_user u ON u.id=t.created_by_id`;

export const tireTitle = t => [t.width && t.profile && t.diameter ? `${t.width}/${t.profile} R${t.diameter}` : [t.width, t.profile, t.diameter && 'R' + t.diameter].filter(Boolean).join(' '),
  SEASONS[t.season], t.manufacturer].filter(Boolean).join(' · ');

function decorate(t) {
  t.title = tireTitle(t);
  t.season_label = SEASONS[t.season] || t.season;
  t.kind_label = KINDS[t.kind] || t.kind;
  t.model_label = t.vehicle_model_id ? modelLabelById(t.vehicle_model_id) : null;
  return t;
}

function moveTire(id, loc, userId) {
  const cur = get('SELECT location_id FROM app_tire WHERE id=?', id);
  if (!cur) throw notFound('Guma ne postoji');
  if (cur.location_id === loc) return;
  const t = now();
  if (cur.location_id) insert('app_tire_history', { tire_id: id, action: 'OUT', location_id: cur.location_id, created_by_id: userId, created_date: t });
  if (loc) insert('app_tire_history', { tire_id: id, action: 'IN', location_id: loc, created_by_id: userId, created_date: t });
  run('UPDATE app_tire SET location_id=?, modified_by_id=?, modified_date=? WHERE id=?', loc, userId, t, id);
}

app.get('/api/tires', ctx => {
  need(ctx.user, 'ROLE_RIMS_R', 'ROLE_RIMS');
  const q = ctx.query; const w = ['t.active=1']; const p = [];
  const status = q.status || 'UNSOLD';
  if (status !== 'ALL') { w.push('t.status=?'); p.push(status); }
  for (const k of ['width', 'profile', 'diameter', 'season', 'kind', 'manufacturer', 'vehicle_id']) if (q[k]) { w.push(`t.${k}=?`); p.push(q[k]); }
  if (q.min_tread) { w.push('t.tread_depth>=?'); p.push(Number(q.min_tread)); }
  if (q.q) { const s = q.q.trim(); w.push('(upper(t.internal_code)=? OR t.dot LIKE ? OR t.note LIKE ? OR t.manufacturer LIKE ?)'); p.push(s.toUpperCase(), `%${s}%`, `%${s}%`, `%${s}%`); }
  const where = w.join(' AND ');
  const total = get(`SELECT count(*) n FROM app_tire t WHERE ${where}`, ...p).n;
  const rows = all(`${SELECT} WHERE ${where} ORDER BY t.created_date DESC LIMIT ? OFFSET ?`, ...p, Math.min(Number(q.limit) || 50, 500), Number(q.offset) || 0);
  return { total, rows: rows.map(decorate) };
});

function detail(id) {
  const t = get(`${SELECT} WHERE t.id=?`, id);
  if (!t || !t.active) throw notFound('Guma ne postoji');
  decorate(t);
  t.location_label = assetLabel(t.location_id);
  t.images = all('SELECT id, main_picture, created_date FROM lib_attachment WHERE object_id=? AND active=1 ORDER BY main_picture DESC, created_date', id);
  t.history = all(`SELECT h.*, a.code_extended code, u.full_name user_name FROM app_tire_history h LEFT JOIN whs_ast a ON a.id=h.location_id
    LEFT JOIN core_user u ON u.id=h.created_by_id WHERE h.tire_id=? ORDER BY h.id DESC LIMIT 200`, id);
  return t;
}
app.get('/api/tires/:id', ctx => { need(ctx.user, 'ROLE_RIMS_R', 'ROLE_RIMS', 'ROLE_WHS_CLERK'); return detail(ctx.params.id); });

function withVehicle(d, body) {
  if (body.vehicle_code !== undefined) {
    const c = String(body.vehicle_code || '').trim();
    if (!c) d.vehicle_id = null;
    else { const v = get('SELECT id FROM vehicle WHERE internal_code=? AND active=1', c); if (!v) throw bad('Vozilo ' + c + ' ne postoji'); d.vehicle_id = v.id; }
  }
  return d;
}
function clean(d) {
  for (const k of ['tread_depth', 'price']) if (k in d) d[k] = d[k] === '' || d[k] == null ? null : Number(String(d[k]).replace(',', '.'));
  for (const k of Object.keys(d)) if (d[k] === '') d[k] = null;
  return d;
}

app.post('/api/tires', ctx => {
  need(ctx.user, 'ROLE_RIMS_C');
  const d = withVehicle(clean(pick(ctx.body, FIELDS)), ctx.body);
  if (!d.width || !d.profile || !d.diameter) throw bad('Dimenzija je obavezna (širina / profil / prečnik)');
  if (!d.season) throw bad('Izaberite sezonu');
  if (!d.kind) throw bad('Izaberite tip (jedna, par, komplet)');
  if (d.tread_depth == null) throw bad('Unesite dubinu gazne površine');
  const loc = resolveLocation(ctx.body) || defaultLocation();
  if (!loc) throw bad('Izaberite lokaciju');
  const id = uuid(); const t = now();
  tx(() => {
    run('UPDATE app_tire_number SET increment=increment+1 WHERE id=1');
    const n = get('SELECT increment FROM app_tire_number WHERE id=1').increment;
    insert('app_tire', { ...d, id, internal_code: 'G' + n, currency_id: d.currency_id || 'BAM', status: 'UNSOLD', active: 1,
      created_by_id: ctx.user.id, created_date: t, modified_by_id: ctx.user.id, modified_date: t });
    moveTire(id, loc, ctx.user.id);
  });
  return detail(id);
});

app.put('/api/tires/:id', ctx => {
  need(ctx.user, 'ROLE_RIMS_U');
  const d = withVehicle(clean(pick(ctx.body, FIELDS)), ctx.body);
  d.modified_by_id = ctx.user.id; d.modified_date = now();
  tx(() => {
    update('app_tire', d, 'id=?', ctx.params.id);
    const loc = resolveLocation(ctx.body);
    if (loc) moveTire(ctx.params.id, loc, ctx.user.id);
  });
  return detail(ctx.params.id);
});

app.del('/api/tires/:id', ctx => {
  need(ctx.user, 'ROLE_RIMS_D', 'ROLE_RIMS_U');
  run('UPDATE app_tire SET active=0, deleted_by_id=?, deleted_date=? WHERE id=?', ctx.user.id, now(), ctx.params.id);
  return { ok: true };
});

app.post('/api/tires/:id/move', ctx => {
  need(ctx.user, 'ROLE_RIMS_U', 'ROLE_WHS_CLERK', 'ROLE_SP_LOC_U');
  const loc = resolveLocation(ctx.body);
  if (!loc) throw bad('Unesite lokaciju');
  tx(() => moveTire(ctx.params.id, loc, ctx.user.id));
  const r = detail(ctx.params.id);
  return { ...r, location_label: r.location_label };
});

// prodaja gume (i iz otpremnice): vraća id zapisa u istoriji
export function sellTire(id, body, user) {
  const it = get('SELECT * FROM app_tire WHERE id=? AND active=1', id);
  if (!it) throw notFound('Guma ne postoji');
  if (it.status === 'SOLD') throw bad('Već je prodato');
  const price = body.price === '' || body.price == null ? (it.price || 0) : Number(body.price);
  const t = now();
  if (it.location_id) insert('app_tire_history', { tire_id: it.id, action: 'OUT', location_id: it.location_id, created_by_id: user.id, created_date: t });
  const hid = insert('app_tire_history', { tire_id: it.id, action: 'SOLD', price, note: body.note || null, created_by_id: user.id, created_date: t }).lastInsertRowid;
  run("UPDATE app_tire SET status='SOLD', sold_price=?, sold_date=?, sold_by_id=?, location_id=NULL, modified_by_id=?, modified_date=? WHERE id=?", price, t, user.id, user.id, t, it.id);
  return Number(hid);
}
app.post('/api/tires/:id/sell', ctx => {
  need(ctx.user, 'ROLE_SP_SALE', 'ROLE_RIMS_U');
  tx(() => sellTire(ctx.params.id, ctx.body, ctx.user));
  return detail(ctx.params.id);
});

app.post('/api/tires/:id/return', ctx => {
  need(ctx.user, 'ROLE_SP_SALE', 'ROLE_RIMS_U');
  const it = get('SELECT * FROM app_tire WHERE id=? AND active=1', ctx.params.id);
  if (!it) throw notFound('Guma ne postoji');
  if (it.status !== 'SOLD') throw bad('Nije prodato — ne može se vratiti');
  const t = now();
  tx(() => {
    insert('app_tire_history', { tire_id: it.id, action: 'RETURN', price: ctx.body.price === '' || ctx.body.price == null ? it.sold_price : Number(ctx.body.price), note: ctx.body.note || null, created_by_id: ctx.user.id, created_date: t });
    run("UPDATE app_tire SET status='UNSOLD', sold_price=NULL, sold_date=NULL, sold_by_id=NULL, modified_by_id=?, modified_date=? WHERE id=?", ctx.user.id, t, it.id);
    const loc = resolveLocation(ctx.body) || returnLocation();
    if (loc) moveTire(it.id, loc, ctx.user.id);
  });
  return detail(it.id);
});

// za globalnu pretragu (G12)
export function tireByCode(code) {
  return get('SELECT id, internal_code, status FROM app_tire WHERE upper(internal_code)=? AND active=1', String(code).trim().toUpperCase());
}
