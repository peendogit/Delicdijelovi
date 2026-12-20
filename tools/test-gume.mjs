// Provjera: prodaja guma ide na otpremnicu i ulazi u Analitiku i „Danas“ (probna baza, ne dira produkciju).
// Upotreba: node --no-warnings tools/test-gume.mjs <folder s granom> <postojeći privremeni direktorij>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const [DIR, parent] = process.argv.slice(2);
const TMP = fs.mkdtempSync(path.resolve(parent, 'gume-test-'));
const DB = TMP + '/test.db', PORT = 3995;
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
async function api(url, body, method) {
  const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method: method || (body || url === '/api/auth/quick' ? 'POST' : 'GET'), headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); if (r.status >= 400) throw new Error(`${url} ${r.status} ${t}`); return JSON.parse(t);
}

// probna baza: korisnik, jedan dio i dvije gume
let p = await start(); await stop(p);
const d = new DatabaseSync(DB);
d.prepare("INSERT INTO core_user(id, username, full_name, active, licence) VALUES ('u-test','tester','Tester',1,'autodelic')").run();
d.prepare("INSERT INTO core_role(id, name, the_type, user_id, licence, active) VALUES (9999,'t','USER','u-test','autodelic',1)").run();
d.prepare("INSERT INTO core_role_auth(role_id, authority) VALUES (9999,'ROLE_SUPERADMIN')").run();
const t0 = "datetime('now','localtime','-1 hour')";
d.prepare(`INSERT INTO spare_part(id, internal_code, title, status, active, licence, price, created_date) VALUES ('p1','T001','FAR VW Golf 7','UNSOLD',1,'autodelic',100,${t0})`).run();
const tire = (id, code, price) => d.prepare(`INSERT INTO app_tire(id, internal_code, width, profile, diameter, season, kind, tread_depth, manufacturer, price, status, active, created_date)
  VALUES (?,?,'205','55','16','WINTER','PAIR',6,'Michelin',?,'UNSOLD',1,${t0})`).run(id, code, price);
tire('g1', 'G1', 120); tire('g2', 'G2', 80);
d.close();

p = await start(); await api('/api/auth/quick');
const before = await api('/api/analytics');
const s = await api('/api/sales', { items: [{ kind: 'part', id: 'p1', price: 100 }, { kind: 'tire', id: 'g1', price: 110 }], customer: { name: 'Kupac Test', phone: '066111222' }, payment: 'CASH' });
ok('otpremnica s dijelom i gumom: ukupno 210', s.total === 210, JSON.stringify(s));
ok('otpremnica: šifre stavki P i G', s.items.join() === 'T001,G1', JSON.stringify(s.items));
const doc = await api('/api/docs/' + s.doc_id);
const gi = doc.items.find(i => i.tire_id === 'g1');
ok('stavka gume na otpremnici: naziv, cijena, veza na gumu', gi && gi.title.includes('205/55 R16') && gi.title.includes('par') && gi.price === 110, JSON.stringify(gi));
const g1 = await api('/api/tires/g1');
ok('guma je prodata za 110', g1.status === 'SOLD' && g1.sold_price === 110, JSON.stringify({ s: g1.status, p: g1.sold_price }));
let w = await api('/api/sales/last/tire/g1');
ok('garancija za gumu vidi otpremnicu i kupca', w.sale?.the_price === 110 && w.in_warranty && w.doc?.customer_name === 'Kupac Test', JSON.stringify(w));
await api('/api/tires/g2/sell', { price: 80 }); // stara brza prodaja i dalje radi
let a = await api('/api/analytics');
ok('Analitika: prodatih guma 2, promet guma 190', a.summary.tires_sold === 2 && a.summary.tires_revenue === 190, JSON.stringify(a.summary));
ok('Analitika: promet ukupno = dio 100 + gume 190', a.summary.revenue - before.summary.revenue === 290, `${before.summary.revenue} → ${a.summary.revenue}`);
ok('Analitika: prodato ukupno 3 (dio + 2 gume)', a.summary.sold === 3, String(a.summary.sold));
ok('Analitika: GUME u najprodavanijim vrstama', a.top_types.some(x => x.title === 'GUME' && x.n === 2), JSON.stringify(a.top_types));
ok('Analitika: promet po danima uključuje gume', a.series.reduce((x, r) => x + r.revenue, 0) === 290, JSON.stringify(a.series));
ok('Analitika: radnik ima 3 prodaje', a.users.find(u => u.id === 'u-test')?.sold === 3, JSON.stringify(a.users));
const o = await api('/api/analytics/overview');
ok('Pregled: promet i prodato s gumama', o.cur.revenue === 290 && o.cur.sold === 3, JSON.stringify(o.cur));
let dash = await api('/api/dashboard');
ok('Danas: prodato 3 za 290 KM', dash.today?.sold_n === 3 && dash.today?.sold_sum === 290, JSON.stringify(dash.today));
await api('/api/tires/g1/return', { price: 110 });
a = await api('/api/analytics');
ok('povrat gume umanjuje promet', a.summary.tires_revenue === 80 && a.summary.revenue === 180 && a.summary.returned === 1, JSON.stringify(a.summary));
const doc2 = await api('/api/docs/' + s.doc_id);
ok('otpremnica pokazuje da je guma vraćena', !!doc2.items.find(i => i.tire_id === 'g1')?.returned);
await stop(p);
for (const [st, name, info] of results) console.log(st, name, info ? '— ' + info : '');
const fail = results.filter(x => x[0] === 'FAIL').length;
console.log(`\n${results.length - fail}/${results.length} prošlo`);
fs.rmSync(TMP, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
