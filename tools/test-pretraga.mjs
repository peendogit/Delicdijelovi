// Provjera pretrage dijelova (kao na webshopu) na probnoj bazi (schema + seed + probni dijelovi). Ne dira produkciju.
// Upotreba: node --no-warnings tools/test-pretraga.mjs <folder s granom> <postojeći privremeni direktorij>
// Treba Node 22.13+ (node:sqlite).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const [DIR, parent] = process.argv.slice(2);
const TMP = fs.mkdtempSync(path.resolve(parent, 'pretraga-test-'));
const DB = TMP + '/test.db', PORT = 3996;
const env = { ...process.env, DB_PATH: DB, PORT: String(PORT), SESSION_SECRET: 'x', SCHEDULER: '0', QUICK_ADMIN: 'tester', UPLOADS_DIR: TMP + '/up', BACKUP_DIR: TMP + '/bk', TZ: 'Europe/Sarajevo' };
const results = []; const ok = (name, cond, info = '') => results.push([cond ? 'OK ' : 'FAIL', name, cond ? '' : info]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const local = path.join(TMP, 'local.cjs');
fs.writeFileSync(local, `const s = require('node:http').Server.prototype; const l = s.listen; s.listen = function(p, cb) { return l.call(this, p, '127.0.0.1', cb); };`);
async function start() {
  const p = spawn(process.execPath, ['--no-warnings', '--require', local, 'server/index.js'], { cwd: DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d);
  for (let i = 0; i < 100; i++) { await sleep(150); if (log.includes('radi na')) return p; if (p.exitCode != null) break; }
  throw new Error('server nije krenuo:\n' + log);
}
const stop = p => new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); });
let cookie = '';
async function api(url) {
  const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method: url === '/api/auth/quick' ? 'POST' : 'GET', headers: { cookie } });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); if (r.status >= 400) throw new Error(`${url} ${r.status} ${t}`); return JSON.parse(t);
}

// 1) prazna probna baza (schema + seed), korisnik i probni dijelovi
let p = await start(); await stop(p);
const d = new DatabaseSync(DB);
d.prepare("INSERT INTO core_user(id, username, full_name, active, licence) VALUES ('u-test','tester','Tester',1,'autodelic')").run();
d.prepare("INSERT INTO core_role(id, name, the_type, user_id, licence, active) VALUES (9999,'t','USER','u-test','autodelic',1)").run();
d.prepare("INSERT INTO core_role_auth(role_id, authority) VALUES (9999,'ROLE_SUPERADMIN')").run();
const VW = d.prepare("SELECT id FROM car_make WHERE name='VW'").get().id;
const mod = (name, from) => d.prepare('SELECT id FROM car_model WHERE make_id=? AND name=? AND date_from LIKE ?').get(VW, name, from + '%').id;
const G7a = mod('Golf 7', '2012'), G7b = mod('Golf 7', '2017'), G6 = mod('Golf 6', '2008'), PB = d.prepare("SELECT id FROM car_model WHERE make_id=? AND name='Passat' ORDER BY date_from DESC LIMIT 1").get(VW).id;
const T = title => d.prepare('SELECT id FROM spare_part_type WHERE title=?').get(title).id;
const tVolan = T('VOLAN'), tSpula = T('SPULA VOLANA'), tFar = T('FAR'), tAlt = T('ALTERNATOR'), tBranik = T('PREDNJI BRANIK');
let n = 0;
const ins = d.prepare(`INSERT INTO spare_part(id, internal_code, title, type_id, make_id, model_id, catalog_number, catalog_number_manufacturer, status, active, licence,
  cylinder_capacity, power, engine_code, gearbox_code, gearbox_speed, color, side, created_date) VALUES (?,?,?,?,?,?,?,?,?,1,'autodelic',?,?,?,?,?,?,?,?)`);
const part = (o) => { n++; const id = crypto.randomUUID(); const t = d.prepare('SELECT title FROM spare_part_type WHERE id=?').get(o.type).title;
  ins.run(id, 'T' + String(n).padStart(3, '0'), t + ' ' + (o.label || 'VW Golf 7'), o.type, VW, o.model ?? G7a, o.cat ?? null, o.cat2 ?? null, o.status || 'UNSOLD',
    o.ccm ?? null, o.kw ?? null, o.eng ?? null, o.gbc ?? null, o.gears ?? null, o.color ?? null, o.side ?? null, `2026-12-${String(10 + (n % 9)).padStart(2, '0')} 10:00:00`); return id; };
const A = part({ type: tFar, cat: '7P5941591A' });
const A2 = part({ type: tFar, cat: '7P5941591AH', cat2: '7P5941591A' }); // drugi broj je tačno traženi → nalazi se
part({ type: tFar, cat: '7P5941591AD' }); part({ type: tFar, cat: '7P5941591AJ' });
const S = part({ type: tFar, cat: '7P5941591A', status: 'SOLD' });
const B = part({ type: tAlt, cat: '1K6 941 005 S', ccm: 1598, kw: 77, eng: 'CAYC', gbc: 'LHW', gears: 5, color: 'LC9X' });
const C = part({ type: tAlt, cat: '0124425059', model: G6, label: 'VW Golf 6', ccm: 1.6, kw: 77, eng: 'CAYC', gears: 6, color: 'LY-9B' });
const V = part({ type: tVolan, model: G7b, label: 'VW Golf 7 (17-20)' });
const SP = part({ type: tSpula });
const BR = part({ type: tBranik, model: PB, label: 'VW Passat' });
d.prepare("UPDATE spare_part SET note='Oštećen nosač, ĐON' WHERE id=?").run(B); // indeks riječi se ažurira sam (okidač)
d.close();

// 2) program s granom
p = await start(); await api('/api/auth/quick');
const ids = r => r.rows.map(x => x.id).sort().join();
const same = (r, list) => ids(r) === [...list].sort().join();
const P = q => api('/api/parts?' + new URLSearchParams(q));
let r;
r = await P({ catalog: '7P5941591A' });
ok('kat. broj 7P5941591A: samo tačno taj (i drugi broj), bez AD/AH/AJ', same(r, [A, A2]), JSON.stringify(r.rows.map(x => x.catalog_number)));
r = await P({ catalog: '7p5-941.591 a' });
ok('kat. broj s crticama/tačkama/malim slovima = isti broj', same(r, [A, A2]));
r = await P({ catalog: '7P5941591A', status: 'ALL' });
ok('kat. broj + Svi: i prodati dio', same(r, [A, A2, S]));
r = await P({ catalog: '7P5941591' });
ok('tačnog broja nema: 0 rezultata', r.total === 0);
ok('tačnog broja nema: slični brojevi koji njime počinju', JSON.stringify(r.similar?.map(x => x.n)) === JSON.stringify(['7P5941591A', '7P5941591AD', '7P5941591AH', '7P5941591AJ']), JSON.stringify(r.similar));
ok('slični: broj komada (7P5941591A = 2 na stanju)', r.similar?.[0]?.c === 2, JSON.stringify(r.similar));
r = await P({ q: '7P5941591A' });
ok('Pretraga: jedan kataloški broj = tačno taj', same(r, [A, A2]) && r.catalog === '7P5941591A');
r = await P({ q: '1K6 941 005 S' });
ok('Pretraga: broj s razmacima = tačno taj (upisan s razmacima u bazi)', same(r, [B]));
r = await P({ q: '0 124 425 059' });
ok('Pretraga: „0 124 425 059“ nalazi 0124425059', same(r, [C]));
r = await P({ q: 'far golf' });
ok('Pretraga: obične riječi i dalje rade', r.total === 4, String(r.total));
r = await P({ q: 'ostecen' });
ok('Pretraga riječima bez kvačica: „ostecen“ nalazi „Oštećen“ u napomeni', same(r, [B]), String(r.total));
r = await P({ q: 'OŠTEĆEN nosac' });
ok('Pretraga riječima: velika/mala slova i kvačice svejedno, više riječi', same(r, [B]));
r = await P({ q: 'djon' });
ok('Pretraga riječima: đ = dj', same(r, [B]));
r = await P({ q: '941 005' });
ok('Pretraga riječima: dio kataloškog broja (spojen)', same(r, [B]));
r = await P({ q: 'cayc' });
ok('Pretraga riječima: kod motora', same(r, [B, C]));
r = await P({ q: 'T001' });
ok('Pretraga: interna šifra', same(r, [A]));
r = await P({ tip: 'volan' });
ok('tip „volan“: samo Volan (glavna riječ), bez Špule volana', same(r, [V]));
ok('tip „volan“: Špula volana u „Tražite možda“', r.related?.some(x => x.id === tSpula && x.n === 1), JSON.stringify(r.related));
r = await P({ tip: 'farovi' });
ok('tip „farovi“ (množina) = FAR', r.rows.length && r.rows.every(x => x.title.startsWith('FAR ')), r.rows.map(x => x.title).join('|'));
r = await P({ tip: 'altrnator' });
ok('tip sa slovnom greškom „altrnator“ = Alternator + napomena', same(r, [B, C]) && r.note?.to === 'alternator', JSON.stringify(r.note));
r = await P({ type_id: tFar, tip: 'nešto drugo' });
ok('izabran tip ima prednost nad otkucanim tekstom', r.total === 4);
r = await P({ vm: 'golf 7' });
ok('model „golf 7“: obje generacije Golfa 7, bez Golfa 6', r.rows.length === 7 && !r.rows.some(x => x.id === C), r.rows.map(x => x.title).join('|'));
r = await P({ vm: 'pasat' });
ok('model „pasat“ (greška) = Passat', same(r, [BR]));
r = await P({ vm: 'golf', make_id: VW });
ok('model „golf“ uz marku: svi Golfovi na stanju', r.total === 8 && !r.rows.some(x => x.id === BR), String(r.total));
r = await P({ vm: 'nepostojeci model' });
ok('nepoznat model: 0 rezultata', r.total === 0);
r = await P({ ccm: '1.6' });
ok('kubikaža 1.6 = 1598 ccm i 1.6 l', same(r, [B, C]));
r = await P({ kw: '77', gearbox_speed: '5' });
ok('snaga kW + broj brzina', same(r, [B]));
r = await P({ engine_code: 'cay' });
ok('kod motora (dio koda, mala slova)', same(r, [B, C]));
r = await P({ gearbox_code: 'LHW' });
ok('kod mjenjača', same(r, [B]));
r = await P({ color: 'ly 9b' });
ok('kod boje bez razmaka/crtica', same(r, [C]));
r = await P({ model_id: G6 });
ok('stari link s model_id: naziv modela u odgovoru', r.model_label?.includes('Golf 6'), r.model_label);
// prijedlozi
let a = await api('/api/parts/ac/catalog?q=7p59');
ok('prijedlozi kat. broja: počinju unesenim, tačan prvi, uz komade', a[0]?.v === '7P5941591A' && a[0].l.includes('2 kom') && a.length === 4, JSON.stringify(a));
a = await api('/api/parts/ac/catalog?q=941005');
ok('prijedlozi kat. broja: i broj koji sadrži uneseno', a.some(x => x.v === '1K6941005S'), JSON.stringify(a));
a = await api('/api/parts/ac/models?q=golf%207');
ok('prijedlozi modela: Golf 7 (12-17) i (17-20), s brojem na stanju', a.length >= 2 && a.every(x => x.l.includes('Golf 7')) && a.some(x => x.sub.includes('na stanju')), JSON.stringify(a));
a = await api('/api/parts/ac/colors?q=lc');
ok('prijedlozi koda boje', a[0]?.v === 'LC9X', JSON.stringify(a));
a = await api('/api/parts/ac/options');
ok('izbor kubikaže i brzina', JSON.stringify(a.ccm) === '["1.6"]' && JSON.stringify(a.gears) === '[5,6]', JSON.stringify(a));
// globalna pretraga gore
a = await api('/api/search?q=7P5941591A');
ok('pretraga gore: kat. broj tačno taj', a.filter(x => x.kind === 'part').map(x => x.id).sort().join() === [A, A2].sort().join(), JSON.stringify(a));
// stablo grupa s otkucanim tipom
a = await api('/api/parts/facets?tip=volan');
ok('stablo grupa poštuje otkucan tip', a.length === 1 && a[0].type_id === tVolan, JSON.stringify(a));
await stop(p);
// indeks za kataloški broj
{ const db = new DatabaseSync(DB);
  // puno dijelova + statistika, kao na pravoj bazi (na 10 dijelova SQLite s pravom bira čitanje cijele tabele)
  const fill = db.prepare("INSERT INTO spare_part(id, catalog_number, catalog_number_manufacturer, status, active) VALUES (?,?,?,'UNSOLD',1)");
  db.exec('BEGIN'); for (let i = 0; i < 20000; i++) fill.run('f' + i, 'F' + i, i % 3 ? null : 'M' + i); db.exec('COMMIT'); db.exec('ANALYZE');
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT count(*) FROM spare_part p WHERE p.active=1 AND (upper(replace(replace(replace(replace(catalog_number,' ',''),'-',''),'.',''),'/',''))=? OR upper(replace(replace(replace(replace(catalog_number_manufacturer,' ',''),'-',''),'.',''),'/',''))=?)").all('X', 'X').map(x => x.detail).join(' | ');
  ok('upit za kat. broj ide preko indeksa', plan.includes('ix_sp_cat_norm') && plan.includes('ix_sp_cat2_norm'), plan);
  // indeks riječi prati izmjene i brisanje dijelova
  const fts = w => db.prepare('SELECT count(*) n FROM app_sp_fts WHERE app_sp_fts MATCH ?').get('"' + w + '"').n;
  db.prepare("UPDATE spare_part SET note='kvrgavi tekst' WHERE id=?").run(V);
  ok('indeks riječi: izmjena napomene se vidi odmah', fts('kvrgavi') === 1);
  db.prepare('DELETE FROM spare_part WHERE id=?').run(V);
  ok('indeks riječi: obrisan dio nestaje iz indeksa', fts('kvrgavi') === 0);
  ok('indeks riječi: isti broj redova kao dijelova', db.prepare('SELECT count(*) n FROM app_sp_fts').get().n === db.prepare('SELECT count(*) n FROM spare_part').get().n);
  db.close(); }
for (const [s, name, info] of results) console.log(s, name, info ? '— ' + info : '');
const fail = results.filter(x => x[0] === 'FAIL').length;
console.log(`\n${results.length - fail}/${results.length} prošlo`);
if (process.env.KEEP_DB) fs.copyFileSync(DB, process.env.KEEP_DB); // probna baza za ručni pregled
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
