// Pretraga dijelova kao na webshopu (peendogit/delicauto-shop, /dijelovi):
//  - kataloški broj = TAČNO taj broj (spojen, bez razmaka/crtica/tačaka): 7P5941591A ne vraća 7P5941591AD/AH/AJ
//    (gleda i drugi, proizvođačev broj); kad tačnog nema, nude se slični brojevi koji njime počinju
//  - polje Pretraga: jedan kataloški broj ili broj s razmacima („1K6 941 005 S“) → tačno taj broj
//  - tip dijela kucanjem: glavna riječ naziva („volan“ = Volan, a Špula volana ide u „Tražite možda“), množina, sinonimi, slovne greške
//  - model kucanjem i bez izbora marke („golf 7“ → sve generacije Golfa 7)
//  - detaljna polja: kubikaža u litrama, kW, kod motora, kod mjenjača, kod boje, broj brzina
import { app } from './router.js';
import { db, get, all } from './db.js';
import { need } from './auth.js';
import { modelLabel } from './util.js';
import { fold, resolve, correct, makeVocab } from './smart.js';
import { ftsWord } from './partfts.js';

// spojen kataloški broj u SQL-u (isti izraz kao u indeksu, da upit ide preko indeksa)
const NC = c => `upper(replace(replace(replace(replace(${c},' ',''),'-',''),'.',''),'/',''))`;
const CAT1 = NC('catalog_number'), CAT2 = NC('catalog_number_manufacturer');
export const CAT_EQ = `${CAT1}=? OR ${CAT2}=?`;
// Isti uslov, ali tako da baza sigurno koristi indekse kataloških brojeva (inače zna izabrati indeks statusa i preći sve dijelove)
const CAT_IN_EQ = a => `${a}.rowid IN (SELECT rowid FROM spare_part WHERE ${CAT1}=? UNION SELECT rowid FROM spare_part WHERE ${CAT2}=?)`;
const CAT_IN_RANGE = (a, lo = '>=') => `${a}.rowid IN (SELECT rowid FROM spare_part WHERE ${CAT1} ${lo} ? AND ${CAT1} < ? UNION SELECT rowid FROM spare_part WHERE ${CAT2} ${lo} ? AND ${CAT2} < ?)`; // spojen kataloški broj = tačno taj (dva parametra)
db.exec(`CREATE INDEX IF NOT EXISTS ix_sp_cat_norm ON spare_part(${CAT1});
CREATE INDEX IF NOT EXISTS ix_sp_cat2_norm ON spare_part(${CAT2});`);

export const normCat = s => String(s || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const like = v => '%' + String(v).replace(/[\\%_]/g, '\\$&') + '%';
const cache = new Map();
const cached = (k, ms, fn) => { const e = cache.get(k); if (e && Date.now() - e.t < ms) return e.v; const v = fn(); cache.set(k, { t: Date.now(), v }); return v; };
const yy = d => (d ? String(d).slice(2, 4) : '');
const compact = x => fold(x).replace(/[^a-z0-9]/g, '');

// jedna „riječ“ koja je kataloški broj (6–24 slova/cifre, bar 3 cifre; broj šasije od 17 znakova nije)
export function katOne(q) {
  const s = String(q || '').trim();
  if (!s || /\s/.test(s)) return null;
  const n = normCat(s);
  if (n.length < 6 || n.length > 24 || n.length === 17 || (n.match(/\d/g) || []).length < 3) return null;
  return n;
}
// kataloški broj s razmacima/tačkama/crticama („1K6 941 005 S“, „0 124 425 059“) → jedan broj; „A4 B6 2007“ ostaje obična pretraga
export function katFromQ(q) {
  const s = String(q || '').trim();
  if (!/[\s.\-/]/.test(s)) return null;
  const toks = s.split(/[\s.\-/]+/).filter(Boolean);
  if (toks.length < 2 || toks.some(t => !/^[A-Za-z0-9]+$/.test(t) || /^[A-Za-z]{3,}$/.test(t))) return null;
  const n = toks.join('').toUpperCase();
  return n.length >= 6 && n.length <= 24 && (n.match(/\d/g) || []).length >= 3 ? n : null;
}
const catPrefix = n => !!get(`SELECT 1 FROM spare_part s WHERE active=1 AND ${CAT_IN_RANGE('s')} LIMIT 1`, n, n + '~', n, n + '~');
// kad tačnog broja nema: brojevi na stanju koji njime počinju (7P5941591A → 7P5941591AD, AH, AJ), s brojem komada
export function catSimilar(n, status = 'UNSOLD') {
  if (!n || n.length < 5) return [];
  const st = status === 'ALL' ? '' : ' AND status=?', sp = status === 'ALL' ? [] : [status];
  const m = new Map(); // broj → dijelovi (dio s oba broja koji počinju traženim broji se jednom po broju)
  for (const r of all(`SELECT id, ${CAT1} c1, ${CAT2} c2 FROM spare_part s WHERE active=1${st} AND ${CAT_IN_RANGE('s', '>')} LIMIT 2000`, ...sp, n, n + '~', n, n + '~'))
    for (const c of new Set([r.c1, r.c2])) if (c && c > n && c.startsWith(n)) (m.get(c) || m.set(c, new Set()).get(c)).add(r.id);
  return [...m].map(([num, ids]) => ({ n: num, c: ids.size })).sort((a, b) => b.c - a.c || a.n.localeCompare(b.n)).slice(0, 12);
}

// ---------- tip dijela ----------
const types = () => cached('types', 60000, () => all('SELECT id, title FROM spare_part_type WHERE deleted_date IS NULL AND coalesce(active,1)=1')
  .map(t => ({ id: t.id, t: t.title, f: fold(t.title).replace(/[^a-z0-9]+/g, ' ').trim(), words: fold(t.title).split(/[^a-z0-9]+/).filter(Boolean) })));
const vocab = () => cached('vocab', 60000, () => makeVocab([...types().map(t => t.t), ...all('SELECT name FROM car_make').map(r => r.name), ...all('SELECT DISTINCT name FROM car_model').map(r => r.name)]));
// riječi ispred glavne riječi naziva koje je samo opisuju (PREDNJI BRANIK, LIJEVI FAR, KOMPLET KVAČILO…) — isto kao na webshopu
const TYPE_MOD = /^(?:(?:predn|zadn|lijev|liev|levi|leva|levo|desn|gornj|donj|sredn|unutr|unutar|vanjsk|spolj|komplet|orig|novi|nova|novo|polovn|stari|stara|mali|mala|veliki|velika|elektricn|rucn|mehanick|hidraulicn|automatsk|manueln|xenon|ksenon|led|halogen|limen|plasticn|kozn|sportsk)|(?:l|d|pr|zd|kpl|alu)$)/;
// tip po tekstu: { ids: tipovi koji su rezultat, rel: srodni tipovi („Tražite možda“), note: ispravka slovne greške }
export function matchTypes(text) {
  const ts = types();
  const ft = fold(text).replace(/[^a-z0-9]+/g, ' ').trim();
  const exact = ts.filter(x => x.f === ft);
  const toks = ft.split(' ').filter(Boolean).slice(0, 5);
  if (!toks.length) return { ids: [], rel: [] };
  const run = fuzzy => {
    const fixes = [];
    const alts = toks.map(t => { const r = resolve(t, vocab(), fuzzy); if (r.fixed) fixes.push([t, r.fixed]); return r.vars.length ? r.vars : [t]; });
    const hitX = ts.filter(x => alts.every(al => al.some(v => x.words.some(w => w.startsWith(v)))));
    // GLAVNA RIJEČ: dio je ono čime naziv POČINJE (preskaču se samo prednji/lijevi/gornji…); ostali pogođeni tipovi idu u „Tražite možda“
    const head = x => alts.some(al => al.some(v => { const i = x.words.findIndex(w => w.startsWith(v)); return i >= 0 && x.words.slice(0, i).every(w => TYPE_MOD.test(w)); }));
    const main = hitX.filter(head), rel = main.length ? hitX.filter(x => !head(x)) : [];
    return { hit: main.length ? main : hitX, rel, fixes };
  };
  const a = run(false);
  if (exact.length) return { ids: exact.map(x => x.id), rel: [...a.hit, ...a.rel].filter(x => !exact.includes(x)).map(x => x.id) };
  if (a.hit.length) return { ids: a.hit.map(x => x.id), rel: a.rel.map(x => x.id) };
  const b = run(true);
  return b.hit.length ? { ids: b.hit.map(x => x.id), rel: b.rel.map(x => x.id), note: { from: b.fixes.map(x => x[0]).join(' '), to: b.fixes.map(x => x[1]).join(' ') } } : { ids: [], rel: [] };
}

// ---------- model (kucanjem, i bez marke) ----------
const combos = () => cached('combos', 60000, () => {
  const cnt = new Map(all("SELECT model_id, count(*) n, sum(status='UNSOLD') u FROM spare_part WHERE active=1 AND model_id IS NOT NULL GROUP BY model_id").map(r => [r.model_id, r]));
  return all('SELECT mo.*, mk.name make_name FROM car_model mo JOIN car_make mk ON mk.id=mo.make_id').map(m => {
    const base = [m.make_name, m.name, m.generation_name].filter(Boolean).join(' ');
    const c = cnt.get(m.id);
    return { id: m.id, make_id: m.make_id, base, yrs: m.date_from ? `${yy(m.date_from)}-${yy(m.date_to)}` : '', label: modelLabel(m, m.make_name), make: m.make_name,
      n: c ? c.u : 0, all: c ? c.n : 0, f: fold(base).replace(/\s+/g, ' ').trim(), c: compact(base), words: fold(base).split(/[^a-z0-9]+/).filter(Boolean) };
  });
});
const byId = () => cached('comboById', 60000, () => new Map(combos().map(c => [c.id, c])));
// „golf 7“ → Volkswagen Golf 7 (sve generacije); „Volkswagen Golf 7 (12-17)“ → tačno ta generacija
export function matchModels(text, makeId) {
  text = String(text || '');
  const ym = /\(\s*(\d{2})\s*-\s*(\d{2})?\s*\)\s*$/.exec(text), yrs = ym ? `${ym[1]}-${ym[2] || ''}` : '';
  if (ym) text = text.slice(0, ym.index);
  const toks = fold(text).split(/\s+/).filter(Boolean).slice(0, 5);
  if (!toks.length) return [];
  // samo modeli koji imaju dijelova (kao na webshopu): „pasat“ tada ispravi na Passat, a ne na prazan model istog imena iz šifarnika
  const list = combos().filter(c => c.all > 0 && (!yrs || c.yrs === yrs) && (!makeId || c.make_id === makeId));
  const ft = fold(text).replace(/\s+/g, ' ').trim(), exact = list.filter(c => c.f === ft);
  if (exact.length) return [...exact, ...(yrs ? [] : list.filter(c => c.f.startsWith(ft + ' ')))];
  const match = tk => list.filter(c => tk.every(t => c.words.some(w => w.startsWith(t.replace(/[^a-z0-9]/g, ''))) || (compact(t).length >= 3 && c.c.includes(compact(t)))));
  let hit = match(toks);
  if (!hit.length) { // slovne greške („pasat“ → Passat)
    const cv = makeVocab(list.map(c => c.base));
    hit = match(toks.map(t => correct(t, cv) || t));
  }
  const t0 = toks[0];
  return hit.sort((a, b) => ((b.f.startsWith(t0) ? 1 : 0) - (a.f.startsWith(t0) ? 1 : 0)) || ((b.words.includes(t0) ? 1 : 0) - (a.words.includes(t0) ? 1 : 0)) || b.n - a.n || a.label.localeCompare(b.label));
}

// ---------- uslovi za spisak dijelova ----------
// w/p: uslovi i parametri listWhere; info: šta je pretraga razumjela (za odgovor)
export function searchWhere(q, w, p, info) {
  if (q.catalog) { const n = normCat(q.catalog); if (n) { w.push(CAT_IN_EQ('p')); p.push(n, n); info.cat = n; } }
  const k1 = q.q ? katOne(q.q) : null, kq = q.q && !k1 ? katFromQ(q.q) : null;
  if (k1 || (kq && catPrefix(kq))) { // jedan kataloški broj u polju Pretraga: tačno taj (ili interna šifra, ako je to)
    const n = k1 || kq;
    w.push(`(${CAT_IN_EQ('p')} OR p.rowid IN (SELECT rowid FROM spare_part WHERE internal_code=?))`); p.push(n, n, String(q.q).trim().toUpperCase()); info.cat = info.cat || n;
  } else if (q.q) {
    const words = String(q.q).trim().split(/\s+/).slice(0, 8);
    for (const word of words) {
      // kratak broj („golf 8“, „a 4“) samo kao cijela riječ u nazivu, a ne početak kataloškog broja ili šifre
      if (/^\d{1,2}$/.test(word) && words.length > 1) { w.push("(' '||replace(replace(p.title,'(',' '),')',' ')||' ') LIKE ?"); p.push('% ' + word + ' %'); continue; }
      const cw = normCat(word) || word, m = ftsWord(word, cw);
      // brzo: indeks riječi (FTS5) — isti rezultat kao LIKE ispod
      if (m) { w.push('p.rowid IN (SELECT rowid FROM app_sp_fts WHERE app_sp_fts MATCH ? UNION SELECT rowid FROM spare_part WHERE internal_code=?)'); p.push(m, word.toUpperCase()); continue; }
      const l = like(word), lc = like(cw);
      w.push(`(p.title LIKE ? ESCAPE '\\' OR ${CAT1} LIKE ? ESCAPE '\\' OR ${CAT2} LIKE ? ESCAPE '\\' OR p.internal_code=? OR p.engine_code LIKE ? ESCAPE '\\' OR p.note LIKE ? ESCAPE '\\' OR p.chassis_number LIKE ? ESCAPE '\\')`);
      p.push(l, lc, lc, word.toUpperCase(), l, l, l);
    }
  }
  if (q.tip && !q.type_id) {
    const mt = matchTypes(q.tip);
    if (mt.note) info.note = mt.note;
    info.rel = mt.rel;
    if (!mt.ids.length) w.push('0=1');
    else { const ids = mt.ids.slice(0, 300); w.push(`p.type_id IN (${ids.map(() => '?').join(',')})`); p.push(...ids); }
  }
  if (q.vm && !q.model_id) {
    const m = matchModels(q.vm, q.make_id).slice(0, 300);
    if (!m.length) w.push('0=1');
    else { w.push(`p.model_id IN (${m.map(() => '?').join(',')})`); p.push(...m.map(c => c.id)); }
  }
  if (q.ccm) { const l = Number(String(q.ccm).replace(',', '.')); if (l > 0) { const L = l < 20 ? l : Math.floor(l / 100 + 0.55) / 10;
    w.push('(CASE WHEN p.cylinder_capacity >= 20 THEN CAST(p.cylinder_capacity/100.0 + 0.55 AS INTEGER)/10.0 ELSE round(p.cylinder_capacity,1) END) = ?'); p.push(Math.round(L * 10) / 10); } }
  if (q.kw && Number.isFinite(parseFloat(q.kw))) { w.push('p.power=?'); p.push(parseFloat(q.kw)); }
  if (q.engine_code) { w.push("p.engine_code LIKE ? ESCAPE '\\'"); p.push(like(String(q.engine_code).trim())); }
  if (q.gearbox_code) { w.push("p.gearbox_code LIKE ? ESCAPE '\\'"); p.push(like(String(q.gearbox_code).trim())); }
  if (q.gearbox_speed) { w.push('p.gearbox_speed=?'); p.push(Number(q.gearbox_speed)); }
  // kod boje: bez razmaka i crtica, mala/velika slova svejedno (LC9X = lc 9x = LC-9X)
  if (q.color) { const b = String(q.color).replace(/[\s-]+/g, '').toUpperCase(); if (b) { w.push("replace(replace(upper(p.color),' ',''),'-','') LIKE ? ESCAPE '\\'"); p.push(like(b)); } }
}

// ---------- prijedlozi dok se kuca ----------
const AUTH = ['ROLE_SP_R', 'ROLE_SP', 'ROLE_WHS_CLERK'];
const plural = n => (n % 10 === 1 && n % 100 !== 11 ? 'dio' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'dijela' : 'dijelova');
// kataloški brojevi na stanju: prvo oni koji POČINJU unesenim, pa oni koji ga sadrže; uz tip dijela, vozilo i broj komada
app.get('/api/parts/ac/catalog', ctx => {
  need(ctx.user, ...AUTH);
  const q = normCat(String(ctx.query.q || '').slice(0, 40));
  if (q.length < 2) return [];
  const pick = new Map(), seen = new Set();
  const collect = (rows, starts) => {
    for (const r of rows) if (!seen.has(r.id) && seen.add(r.id)) for (const c of new Set([r.c1, r.c2])) {
      if (!c || !(starts ? c.startsWith(q) : c.includes(q))) continue;
      const e = pick.get(c);
      if (e) { e.n++; continue; }
      pick.set(c, { v: c, l: [r.type_title, byId().get(r.model_id)?.label].filter(Boolean).join(' · '), n: 1, s: starts ? 0 : 1 });
    }
  };
  const SEL = `SELECT p.id, ${CAT1} c1, ${CAT2} c2, t.title type_title, p.model_id FROM spare_part p LEFT JOIN spare_part_type t ON t.id=p.type_id WHERE p.active=1 AND p.status='UNSOLD'`;
  collect(all(`${SEL} AND ${CAT_IN_RANGE('p')} LIMIT 400`, q, q + '~', q, q + '~'), true);
  if (pick.size < 12 && q.length >= 4) collect(all(`${SEL} AND (${CAT1} LIKE ? OR ${CAT2} LIKE ?) LIMIT 400`, like(q), like(q)), false);
  return [...pick.values()].sort((a, b) => a.s - b.s || (a.v === q ? -1 : b.v === q ? 1 : 0) || a.v.length - b.v.length || b.n - a.n || a.v.localeCompare(b.v))
    .slice(0, 12).map(e => ({ v: e.v, l: e.l + (e.n > 1 ? ` (${e.n} kom)` : '') }));
});
// modeli koji imaju dijelova: sve otkucane riječi u „marka model generacija“, prvo oni koji počinju otkucanim
app.get('/api/parts/ac/models', ctx => {
  need(ctx.user, ...AUTH);
  const q = String(ctx.query.q || '').slice(0, 60);
  return matchModels(q, ctx.query.make_id || '').slice(0, 30)
    .map(c => ({ v: c.id, make_id: c.make_id, l: c.label, sub: c.n ? `${c.n} ${plural(c.n)} na stanju` : 'nema na stanju' }));
});
// kodovi boje: prvo oni koji počinju unesenim, uz broj dijelova i marke
app.get('/api/parts/ac/colors', ctx => {
  need(ctx.user, ...AUTH);
  const q = String(ctx.query.q || '').slice(0, 30).replace(/[\s-]+/g, '').toUpperCase();
  if (!q) return [];
  const N = "replace(replace(upper(p.color),' ',''),'-','')";
  return all(`SELECT ${N} k, min(p.color) v, count(*) n, group_concat(DISTINCT mk.name) mk FROM spare_part p LEFT JOIN car_make mk ON mk.id=p.make_id
    WHERE p.active=1 AND p.status='UNSOLD' AND p.color IS NOT NULL AND p.color <> '' AND ${N} LIKE ? ESCAPE '\\' GROUP BY k ORDER BY (instr(k, ?) = 1) DESC, n DESC, k LIMIT 25`, like(q), q)
    .map(r => ({ v: r.v, l: `${r.n} ${plural(r.n)}${r.mk ? ' · ' + String(r.mk).split(',').slice(0, 3).join(', ') : ''}` }));
});
// izbor za detaljnu pretragu: kubikaže u litrama i broj brzina koji postoje na stanju
app.get('/api/parts/ac/options', ctx => {
  need(ctx.user, ...AUTH);
  return cached('options', 60000, () => ({
    ccm: [...new Set(all("SELECT DISTINCT cylinder_capacity c FROM spare_part WHERE active=1 AND status='UNSOLD' AND cylinder_capacity > 0").map(r => (r.c < 20 ? r.c : Math.floor(r.c / 100 + 0.55) / 10).toFixed(1)))].sort((a, b) => a - b),
    gears: all("SELECT DISTINCT gearbox_speed g FROM spare_part WHERE active=1 AND status='UNSOLD' AND gearbox_speed > 0 ORDER BY 1").map(r => r.g),
  }));
});
