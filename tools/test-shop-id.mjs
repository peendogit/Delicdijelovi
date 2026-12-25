// Provjera javne šifre (shop-api) za nove dijelove: stari kod pa novi kod na istoj probnoj bazi.
// Upotreba: node --no-warnings tools/test-shop-id.mjs <folder sa main granom> <folder sa novom granom> <postojeći privremeni direktorij>
// Baza je probna (schema + seed), ne dira produkciju. Treba Node 22.13+ (node:sqlite).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const [MAIN, NEW, parent] = process.argv.slice(2);
import path from 'node:path';
const TMP = fs.mkdtempSync(path.resolve(parent, 'shop-test-'));
const DB = TMP + '/test.db', PORT = 3997, KEY = 'testkey';
const env = { ...process.env, DB_PATH: DB, PORT: String(PORT), SHOP_API_KEY: KEY, APP_PUBLIC_URL: 'https://program.test/', SESSION_SECRET: 'x', SCHEDULER: '0', QUICK_ADMIN: 'tester', UPLOADS_DIR: TMP + '/up', BACKUP_DIR: TMP + '/bk', TZ: 'Europe/Sarajevo' };
const results = []; const ok = (name, cond, info = '') => { results.push([cond ? 'OK ' : 'FAIL', name, info]); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Probni server je dostupan samo na lokalnom računaru.
const local = path.join(TMP, 'local.cjs');
fs.writeFileSync(local, `const server = require('node:http').Server.prototype;
const listen = server.listen;
server.listen = function(port, cb) { return listen.call(this, port, '127.0.0.1', cb); };`);
async function start(dir) {
  const p = spawn(process.execPath, ['--no-warnings', '--require', local, 'server/index.js'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d);
  for (let i = 0; i < 100; i++) { await sleep(150); if (log.includes('radi na')) return p; if (p.exitCode != null) break; }
  throw new Error('server nije krenuo:\n' + log);
}
const stop = p => new Promise(r => { p.on('exit', r); p.kill('SIGTERM'); });
let cookie = '';
async function api(method, path, body, shop) {
  const h = { 'content-type': 'application/json' }; if (shop) h['x-api-key'] = KEY; else h.cookie = cookie;
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); if (r.status >= 400) throw new Error(`${method} ${path} ${r.status} ${t}`); return JSON.parse(t);
}
const stableId = u => parseInt(String(u).replace(/-/g, '').slice(0, 12), 16);
async function exportAll(limit) { const ids = []; let after = 0; for (;;) { const r = await api('GET', `/shop-api/parts?after=${after}&limit=${limit}`, null, true); ids.push(...r.items.map(i => i.id)); if (r.next == null) break; after = r.next; } return ids; }

// 1) stari kod: baza + korisnik + stari dio A, šifru dobija preko /health (kao do sada)
let p = await start(MAIN); await stop(p);
{ const d = new DatabaseSync(DB); d.prepare("INSERT INTO core_user(id, username, full_name, active, licence) VALUES ('u-test','tester','Tester',1,'autodelic')").run();
  d.prepare("INSERT INTO core_role(id, name, the_type, user_id, licence, active) VALUES (9999,'t','USER','u-test','autodelic',1)").run();
  d.prepare("INSERT INTO core_role_auth(role_id, authority) VALUES (9999,'ROLE_SUPERADMIN')").run(); d.close(); }
const d0 = new DatabaseSync(DB);
const mo = d0.prepare("SELECT m.id model_id, m.make_id FROM car_model m JOIN car_make k ON k.id=m.make_id LIMIT 1").get();
const ty = d0.prepare("SELECT id FROM spare_part_type WHERE active=1 AND coalesce(catalog_number_required,0)=0 LIMIT 1").get(); d0.close();
const part = extra => ({ type_id: ty.id, make_id: mo.make_id, model_id: mo.model_id, price: 50, catalog_number: 'T1', ...extra });
p = await start(MAIN); await api('POST', '/api/auth/quick');
const A = (await api('POST', '/api/parts', part({ note: 'A' }))).id;
await api('GET', '/shop-api/health', null, true);
const dbq = sql => { const d = new DatabaseSync(DB); const r = d.prepare(sql).all(); d.close(); return r; };
const numA0 = dbq(`SELECT num FROM app_shop_id WHERE part_id='${A}'`)[0]?.num;
ok('stari kod: dio A ima šifru poslije /health', numA0 === stableId(A), String(numA0));
await stop(p);

// 2) novi kod, ista baza
p = await start(NEW); await api('POST', '/api/auth/quick');
const numA1 = dbq(`SELECT num FROM app_shop_id WHERE part_id='${A}'`)[0]?.num;
ok('postojeća šifra dijela A nepromijenjena', numA1 === numA0, `${numA0} -> ${numA1}`);
const mapBefore = dbq('SELECT count(*) n FROM app_shop_id')[0].n;
// unos B (sa pod-dijelom) i kopija — bez restarta i bez /health ili /changes
const B = (await api('POST', '/api/parts', part({ note: 'B', children: [{ type_id: ty.id, price: 10 }] }))).id;
const kids = dbq(`SELECT id FROM spare_part WHERE parent_id='${B}'`).map(r => r.id);
const C = (await api('POST', `/api/parts/${A}/copy`, {})).id ?? null;
const mapRows = dbq(`SELECT part_id, num FROM app_shop_id WHERE part_id IN ('${[B, ...kids, C].filter(Boolean).join("','")}')`);
ok('šifra dodijeljena odmah pri unosu (B, pod-dio, kopija)', mapRows.length === [B, ...kids, C].filter(Boolean).length && mapRows.every(r => r.num === stableId(r.part_id)), JSON.stringify(mapRows.map(r => r.num)));
const first = await api('GET', '/shop-api/parts?after=0&limit=1000', null, true);
ok('B je u prvoj stranici izvoza bez dodatnih poziva', first.items.some(i => i.id === stableId(B)));
ok('pod-dio je u prvoj stranici izvoza', kids.every(k => first.items.some(i => i.id === stableId(k))));
// ponovljeni izvoz u malim stranicama
const e1 = await exportAll(1), e2 = await exportAll(2), e3 = await exportAll(1000);
ok('ponovljeni izvoz bez duplikata', new Set(e1).size === e1.length && new Set(e2).size === e2.length, `${e1.length}/${e2.length}/${e3.length}`);
ok('ponovljeni izvoz daje iste dijelove', JSON.stringify([...e1].sort()) === JSON.stringify([...e3].sort()) && JSON.stringify([...e2].sort()) === JSON.stringify([...e3].sort()));
ok('broj redova u mapi = broj dijelova', dbq('SELECT count(*) n FROM app_shop_id')[0].n === dbq('SELECT count(*) n FROM spare_part')[0].n, `${mapBefore} -> ${dbq('SELECT count(*) n FROM app_shop_id')[0].n}`);
// prodaja
const ch0 = (await api('GET', '/shop-api/changes?since=0', null, true)).seq;
await api('POST', `/api/parts/${B}/sell`, { price: 50 });
const afterSale = await exportAll(1000); const chS = await api('GET', `/shop-api/changes?since=${ch0}`, null, true);
ok('prodat dio B nije u izvozu', !afterSale.includes(stableId(B)));
ok('prodaja B je u /changes', chS.ids.includes(stableId(B)));
ok('pojedinačno: B nije dostupan', (await api('GET', `/shop-api/parts/${stableId(B)}`, null, true)).available === false);
// povrat
await api('POST', `/api/parts/${B}/return`, {});
const afterRet = await exportAll(1000); const chR = await api('GET', `/shop-api/changes?since=${chS.seq}`, null, true);
ok('vraćen dio B je opet u izvozu sa istom šifrom', afterRet.includes(stableId(B)) && dbq(`SELECT num FROM app_shop_id WHERE part_id='${B}'`)[0].num === stableId(B));
ok('povrat B je u /changes', chR.ids.includes(stableId(B)));
ok('poslije povrata bez duplikata', new Set(afterRet).size === afterRet.length);
// ugovor: oblik odgovora ostaje isti
const one = first.items[0];
ok('ugovor: polja dijela ista', JSON.stringify(Object.keys(one)) === JSON.stringify(['id','available','qty','internal','type','group','make','model','vehicle','catalog','side','fuel','displacement','power','engineCode','gearboxCode','gearbox','gears','body','drive','note','price','images','vehicleId','donor']));
// konkretno vozilo uz dio (25. 12.): dva vozila istog modela, dva dijela s prvog, jedan s drugog, jedan bez veze
{ const d = new DatabaseSync(DB); const iv = d.prepare("INSERT INTO vehicle(id, internal_code, make_id, model_id, model_year, mileage, chassis_number, engine_code, fuel_type, power, gearbox_type, note, price, status, active, licence) VALUES (?,?,?,?,?,?,'TAJNASASIJA','CAYC','DIESEL',77,'MANUAL','tajna napomena',4321,'PARTS',1,'autodelic')");
  iv.run('veh-1', '901', mo.make_id, mo.model_id, 2010, 185000); iv.run('veh-2', '902', mo.make_id, mo.model_id, 2011, 90000);
  const ia = d.prepare("INSERT INTO lib_attachment(id, type, object_id, main_picture, active, created_date) VALUES (?, 'VEHICLE', 'veh-1', ?, 1, ?)"); ia.run('sl-a', 0, '2026-01-01'); ia.run('sl-b', 1, '2026-01-02'); d.close();
  const mk = async v => (await api('POST', '/api/parts', part({ vehicle_id: v }))).id;
  const v1 = await mk('veh-1'), v1b = await mk('veh-1'), v2 = await mk('veh-2'), v0 = await mk(undefined);
  const lista = async () => new Map((await api('GET', '/shop-api/parts?after=0&limit=1000', null, true)).items.map(i => [i.id, i]));
  let m = await lista(); const g = id => m.get(stableId(id));
  ok('vozilo: dva ista modela odvojena', g(v1).vehicleId === 'veh-1' && g(v1b).vehicleId === 'veh-1' && g(v2).vehicleId === 'veh-2');
  const dn = g(v1).donor;
  ok('vozilo: podaci', !!dn.make && !!dn.model && dn.year === 2010 && dn.engineCode === 'CAYC' && dn.fuel === 'Dizel' && dn.power === 77 && dn.mileage === 185000 && dn.gearbox === 'Manuelni', JSON.stringify(dn));
  ok('vozilo: glavna slika, puna adresa', dn.image === 'https://program.test/img/sl-b.jpg' && g(v2).donor.image === null);
  ok('vozilo: dio bez vozila = null, null', g(v0).vehicleId === null && g(v0).donor === null);
  ok('vozilo: bez napomene i nabavne cijene vozila', !JSON.stringify([...m.values()].map(x => x.donor)).match(/TAJNASASIJA|tajna napomena|4321/));
  ok('vozilo: pojedinačni dio isti kao u spisku', JSON.stringify(await api('GET', `/shop-api/parts/${stableId(v1)}`, null, true)) === JSON.stringify(g(v1)));
  await api('POST', `/api/parts/${v2}/sell`, { price: 50 }); m = await lista();
  ok('vozilo: prodat zadnji dio, vozila nema u izvozu', ![...m.values()].some(x => x.vehicleId === 'veh-2')); }
await stop(p);
// formula u okidaču = stableId (nasumični i veliki znakovi)
{ const d = new DatabaseSync(':memory:'); d.exec('CREATE TABLE spare_part(id TEXT); CREATE TABLE app_shop_id(num INTEGER PRIMARY KEY, part_id TEXT UNIQUE);');
  const src = fs.readFileSync(NEW + '/server/routes/shopapi.js', 'utf8');
  const HEX12 = "lower(substr(replace(NEW.id,'-',''),1,12))";
  const HEX_NUM = Array.from({ length: 12 }, (_, i) => `(instr('0123456789abcdef', substr(${HEX12},${i + 1},1))-1)*${16 ** (11 - i)}`).join('+');
  d.exec(`CREATE TRIGGER t AFTER INSERT ON spare_part WHEN ${HEX12} GLOB '${'[0-9a-f]'.repeat(12)}' BEGIN INSERT OR IGNORE INTO app_shop_id(num, part_id) VALUES (${HEX_NUM}, NEW.id); END;`);
  const ids = []; for (let i = 0; i < 20000; i++) { let u = crypto.randomUUID(); if (i % 3 === 0) u = u.toUpperCase(); ids.push(u); }
  ids.push('ffffffff-ffff-4fff-bfff-ffffffffffff', '00000000-0000-4000-8000-000000000000');
  const st = d.prepare('INSERT INTO spare_part VALUES (?)'); for (const u of ids) st.run(u);
  st.run('nije-hex-id');
  const m = new Map(d.prepare('SELECT part_id, num FROM app_shop_id').all().map(r => [r.part_id, r.num]));
  ok('okidač = stableId za 20.002 UUID-a', ids.every(u => m.get(u) === stableId(u)));
  ok('id koji nije hex: okidač ga preskače', !m.has('nije-hex-id'));
  ok('ista formula kao u shopapi.js', src.includes(`const HEX12 = "${HEX12}"`)); d.close(); }
for (const r of results) console.log(r.join('  '));
console.log(results.every(r => r[0] === 'OK ') ? 'SVI TESTOVI PROŠLI' : 'IMA GREŠAKA'); process.exitCode = results.some(r => r[0] === 'FAIL') ? 1 : 0;
