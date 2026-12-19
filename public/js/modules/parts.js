import {
  h, clear, route, GET, POST, PUT, DEL, qs, go, can, state, lookups, models, E, img, fmtDT, fmtDate, fmtMoney, field, input, textarea, select, check, combo,
  locationInput, formData, modal, confirmBox, toast, run, gallery, kv, badge, statusBadge, reqBadge, pager, tabs, loading, empty, setQuery, printLabels, uploadImages, refresh, toolbar, fab, readCatalogFromPhoto, ccm, acInput } from '../lib.js';

export const typeItems = L => L.types.filter(t => t.active).map(t => ({ value: t.id, label: t.title, sub: L.groups.find(g => g.id === t.group_id)?.title }));
export const makeItems = L => L.makes.filter(m => m.active).map(m => ({ value: m.id, label: m.name }));
export const modelItems = list => list.map(m => ({ value: m.id, label: m.label }));
export const userItems = L => L.users.map(u => ({ value: u.id, label: u.full_name }));

// ---------- Pretraga dijelova kao na webshopu ----------
// Ista polja i isto ponašanje kao pretraga na webshopu (shop.delicauto.com/dijelovi): Kataloški broj (tačno taj broj, prijedlozi dok se kuca),
// Tip dijela (kucanjem, prvi prijedlog označen), Model (kucanjem, i bez marke), Interna šifra; ispod „Detaljna pretraga“.
// Polja programa koja webshop nema (status, lokacija, cijena…) su na dnu detaljne pretrage, pod „U programu“.
const fold = x => String(x || '').toLowerCase().replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const DETAIL_KEYS = ['make_id', 'vehicle_type', 'drive_train', 'side', 'fuel_type', 'ccm', 'kw', 'engine_code', 'gearbox_code', 'color', 'gearbox_type', 'gearbox_speed',
  'status', 'year', 'location_id', 'has_price', 'no_images', 'olx', 'created_by_id', 'date_from', 'date_to'];
export const SEARCH_KEYS = ['catalog', 'tip', 'type_id', 'vm', 'model_id', 'code', 'q', ...DETAIL_KEYS];
let optP = null; // kubikaže i broj brzina (učita se jednom)
export function typeSuggest(L, text) {
  const toks = fold(text).split(/[^a-z0-9]+/).filter(Boolean);
  if (!toks.length) return [];
  const ft = toks.join(' ');
  return L.types.filter(t => t.active).map(t => ({ t, f: fold(t.title).replace(/[^a-z0-9]+/g, ' ').trim() }))
    .filter(x => toks.every(k => x.f.split(' ').some(w => w.startsWith(k))))
    .sort((a, b) => (b.f === ft) - (a.f === ft) || (b.f.startsWith(toks[0]) - a.f.startsWith(toks[0])) || a.t.title.localeCompare(b.t.title, 'bs'))
    .slice(0, 40).map(x => ({ v: x.t.id, label: x.t.title, sub: L.groups.find(g => g.id === x.t.group_id)?.title }));
}
export async function partSearchForm(q0, { onSubmit, panel = false, title, count } = {}) {
  const L = await lookups();
  const q = { ...q0 };
  const submit = e => { e?.preventDefault(); onSubmit(values()); };
  // Kataloški broj: prijedlozi brojeva na stanju; izbor prijedloga odmah traži
  const catA = acInput('catalog', q.catalog, t => GET('/api/parts/ac/catalog?q=' + encodeURIComponent(t)).then(r => r.map(x => ({ v: x.v, sub: x.l }))),
    { placeholder: 'npr. 5G1941005A', upper: true, min: 2, onPick: () => submit() });
  // Tip dijela: kucanjem; izbor s liste = tačno taj tip, otkucan tekst = tip po glavnoj riječi (kao na webshopu)
  let typeId = q.type_id || '';
  const tipA = acInput('tip', q.type_id ? (L.types.find(t => t.id === q.type_id)?.title || q.tip) : q.tip, t => typeSuggest(L, t),
    { placeholder: 'npr. far, alternator', first: true, onPick: it => { typeId = it.v; fitSides(); }, onInput: () => { typeId = ''; fitSides(); } });
  // Model: kucanjem, i bez izbora marke („golf 7“ → sve generacije); izbor s liste = tačno taj model
  let modelId = q.model_id || '', modelMake = '';
  const vmA = acInput('vm', q.vm, t => GET('/api/parts/ac/models?' + qs({ q: t, make_id: makeC.value })).then(r => r.map(x => ({ v: x.v, label: x.l, sub: x.sub, make_id: x.make_id }))),
    { placeholder: 'npr. golf 7', onPick: it => { modelId = it.v; modelMake = it.make_id; }, onInput: () => { modelId = ''; modelMake = ''; } });
  const codeI = input('code', q.code, { placeholder: 'npr. 9N32', style: { textTransform: 'uppercase' } });
  // detaljna pretraga (redom kao na webshopu)
  const makeC = combo('make_id', q.make_id, makeItems(L), { placeholder: 'Sve' });
  makeC.addEventListener('change', () => { if (modelId && modelMake && makeC.value && makeC.value !== modelMake) { modelId = ''; vmA.input.value = ''; } });
  const sel = (k, opts, ph = 'Sve') => select(k, q[k], opts, { placeholder: ph });
  const det = {
    vehicle_type: sel('vehicle_type', E.body), drive_train: sel('drive_train', E.drive), side: sel('side', E.side), fuel_type: sel('fuel_type', E.fuel),
    ccm: sel('ccm', q.ccm ? { [q.ccm]: q.ccm } : {}), kw: input('kw', q.kw, { inputmode: 'numeric' }),
    engine_code: input('engine_code', q.engine_code, { style: { textTransform: 'uppercase' } }), gearbox_code: input('gearbox_code', q.gearbox_code, { style: { textTransform: 'uppercase' } }),
    gearbox_type: sel('gearbox_type', E.gearbox), gearbox_speed: sel('gearbox_speed', q.gearbox_speed ? { [q.gearbox_speed]: q.gearbox_speed } : {}),
  };
  const colorA = acInput('color', q.color, t => GET('/api/parts/ac/colors?q=' + encodeURIComponent(t)).then(r => r.map(x => ({ v: x.v, sub: x.l }))), { placeholder: 'npr. LC9X', upper: true });
  (optP ||= GET('/api/parts/ac/options').catch(() => ({ ccm: [], gears: [] }))).then(o => {
    for (const [s, list] of [[det.ccm, o.ccm], [det.gearbox_speed, o.gears]]) { const cur = s.value; clear(s, h('option', { value: '' }, 'Sve'), list.map(v => h('option', { value: v }, String(v)))); s.value = cur; }
  });
  // strana prema tipu dijela: samo strane koje taj tip ima
  const fitSides = () => {
    const t = L.types.find(x => x.id === typeId), sides = t?.sides ? t.sides.split(';') : null, cur = det.side.value;
    clear(det.side, h('option', { value: '' }, 'Sve'), Object.entries(E.side).filter(([k]) => !sides || sides.includes(k)).map(([k, l]) => h('option', { value: k }, l)));
    det.side.value = !sides || sides.includes(cur) ? cur : '';
  };
  fitSides();
  // u programu (webshop nema)
  const intl = {
    status: select('status', q.status || 'UNSOLD', { UNSOLD: 'Na stanju', SOLD: 'Prodati', ALL: 'Svi' }, { empty: false }),
    year: input('year', q.year, { type: 'number', inputmode: 'numeric', placeholder: 'npr. 2010' }),
    has_price: sel('has_price', { 1: 'Sa cijenom', 0: 'Bez cijene' }), no_images: sel('no_images', { 1: 'Bez slika' }),
    olx: L.olx_enabled ? sel('olx', { 1: 'Na OLX-u', 0: 'Nije na OLX-u' }) : null,
    date_from: input('date_from', q.date_from, { type: 'date' }), date_to: input('date_to', q.date_to, { type: 'date' }),
  };
  const userC = combo('created_by_id', q.created_by_id, userItems(L), { placeholder: 'Svi' });
  let locId = q.location_id || '';
  const locI = input('loc', q.loc, { placeholder: 'npr. P123', style: { textTransform: 'uppercase' } });
  locI.addEventListener('input', () => { locId = ''; });
  const values = () => {
    const v = { catalog: catA.input.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''), tip: typeId ? '' : tipA.input.value.trim(), type_id: typeId,
      vm: vmA.input.value.trim(), model_id: modelId, make_id: makeC.value || (modelId ? modelMake || q.make_id || '' : ''), code: codeI.value.trim().toUpperCase(), q: q.q || '',
      color: colorA.input.value.trim(), created_by_id: userC.value, location_id: locId, loc: locI.value.trim().toUpperCase() };
    for (const [k, el] of Object.entries({ ...det, ...intl })) if (el) v[k] = el.value.trim ? el.value.trim() : el.value;
    if (v.status === 'UNSOLD') delete v.status;
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x));
  };
  const reset = () => {
    for (const a of [catA, tipA, vmA, colorA]) a.input.value = '';
    typeId = ''; modelId = ''; modelMake = ''; q.q = ''; codeI.value = ''; makeC.value = ''; userC.value = ''; locI.value = ''; locId = '';
    for (const el of Object.values(det)) el.value = '';
    for (const el of Object.values(intl)) if (el) el.value = el.name === 'status' ? 'UNSOLD' : '';
    fitSides();
  };
  const nDet = DETAIL_KEYS.filter(k => q[k] && !(k === 'status' && q[k] === 'UNSOLD')).length + (q.loc && !q.location_id ? 1 : 0);
  const F = (l, el) => field(l, el);
  const form = h('form.psf', { onsubmit: async e => {
    e.preventDefault();
    if (codeI.value.trim()) { // interna šifra: otvori taj artikal
      const code = codeI.value.trim().toUpperCase();
      const r = await GET('/api/search?q=' + encodeURIComponent(code)).catch(() => []);
      const hit = r.find(x => x.kind === 'part') || r.find(x => x.kind === 'rims') || r.find(x => x.kind === 'tire');
      if (hit) return go({ part: '/dijelovi/', rims: '/felne/', tire: '/gume/' }[hit.kind] + hit.id);
      return toast('Šifra ' + code + ' ne postoji', 'err');
    }
    if (locI.value.trim() && !locId) { // lokacija po kodu (P123)
      const r = await GET('/api/assets/find?code=' + encodeURIComponent(locI.value.trim())).catch(() => []);
      const ex = r.find(x => x.code_extended.toUpperCase() === locI.value.trim().toUpperCase());
      if (!ex) return toast('Lokacija nije pronađena', 'err');
      locId = ex.id;
    }
    submit();
  } },
    title || count ? h('div.hs-top', title ? h('h1', title) : null, count || null) : null,
    h('div.psf-main', F('Kataloški broj', catA), F('Tip dijela', tipA), F('Model', vmA), F('Interna šifra', codeI)),
    h('details.psf-adv', { open: nDet > 0 || null }, h('summary', 'Detaljna pretraga', nDet ? h('em', `${nDet} aktivno`) : null),
      h('div.psf-grid', F('Marka', makeC), F('Tip karoserije', det.vehicle_type), F('Pogon', det.drive_train), F('Strana', det.side), F('Gorivo', det.fuel_type),
        F('Kubikaža', det.ccm), F('Snaga (kW)', det.kw), F('Kod motora', det.engine_code), F('Kod mjenjača', det.gearbox_code), F('Kod boje', colorA),
        F('Mjenjač', det.gearbox_type), F('Broj brzina', det.gearbox_speed)),
      h('div.psf-sub', 'U programu'),
      h('div.psf-grid', F('Status', intl.status), F('Godište', intl.year), F('Lokacija', locI), F('Cijena', intl.has_price), F('Slike', intl.no_images),
        intl.olx ? F('OLX', intl.olx) : null, F('Unio korisnik', userC), F('Unesen od', intl.date_from), F('Unesen do', intl.date_to))),
    h('div.psf-actions', h('button.primary', { type: 'submit' }, 'Traži'), h('a.psf-reset', { href: '#', onclick: e => { e.preventDefault(); reset(); } }, 'Poništi sve')));
  if (!panel) return form;
  // na ekranu Katalog dijelova: panel je otvoren dok nema pretrage, a sklopljen (s brojem aktivnih) kad ima — rezultati se odmah vide
  const active = SEARCH_KEYS.filter(k => q[k] && !(k === 'status' && q[k] === 'UNSOLD') && !(k === 'tip' && q.type_id) && !(k === 'vm' && q.model_id)).length;
  return h('details.psf-panel', { open: !active || null }, h('summary', 'Pretraga dijelova', active ? h('em', `${active} aktivno`) : null), form);
}

// Lista dijelova (koristi se i na drugim ekranima)
export function partItem(p, opts = {}) {
  return h('a.item', { href: '#/dijelovi/' + p.id },
    opts.check || null,
    h('img.th', { src: img(p.image_id), loading: 'lazy' }),
    h('div.bd',
      h('div.t', p.title),
      h('div.s', h('span.code', p.internal_code), p.catalog_number ? h('span', p.catalog_number) : null, p.side ? h('span', E.side[p.side] || p.side) : null,
        p.location_code ? h('b', p.location_code) : null, p.vehicle_code ? h('span', 'vozilo ' + p.vehicle_code) : null, p.created_date ? h('span', fmtDate(p.created_date)) : null, p.quote_amount != null ? h('span.said', 'rečeno ' + fmtMoney(p.quote_amount)) : null)),
    h('div.rt', p.price ? h('span.price', fmtMoney(p.price, p.currency_id)) : null, p.status === 'SOLD' ? statusBadge('SOLD') : null, p.part_set ? badge('komplet') : null, p.parent_id ? badge('dio kompleta') : null));
}

// Tabelarni red (katalog) za širi ekran
function partRow(p, check) {
  return h('tr.click', { onclick: e => { if (!e.target.closest('input')) go('/dijelovi/' + p.id); } },
    h('td', { style: { width: '30px' } }, check || ''),
    h('td', { style: { width: '58px' } }, h('img.th', { src: img(p.image_id), loading: 'lazy' })),
    h('td', h('span.code', p.internal_code)),
    h('td', h('div.t', p.title), p.note ? h('div.muted', p.note) : null),
    h('td', p.catalog_number || (p.catalog_number_damaged ? h('span.muted', 'nečitljiv') : '')),
    h('td', E.side[p.side] || ''),
    h('td', p.location_code ? h('b', p.location_code) : ''),
    h('td', { style: { whiteSpace: 'nowrap' } }, p.vehicle_code || ''),
    h('td.n', p.price ? h('span.price', fmtMoney(p.price, p.currency_id)) : '', p.quote_amount != null ? h('div.said', 'rečeno ' + fmtMoney(p.quote_amount)) : null, p.status === 'SOLD' ? h('div', statusBadge('SOLD')) : null));
}

route('/dijelovi', async (params, query, main) => {
  const L = await lookups();
  const q = { status: 'UNSOLD', sort: 'new', offset: 0, ...query };
  q.offset = Number(q.offset) || 0;
  const LIMIT = 50;
  const results = h('div.card.p0');
  const treeBox = h('div.tree' + (window.innerWidth <= 960 && !q.group_id && !q.type_id ? '.collapsed' : ''));
  const selected = new Set();
  const openGroups = new Set(q.group_id ? [q.group_id] : []);
  const bulk = h('div.card', { style: { display: 'none', position: 'sticky', top: '60px', zIndex: 10, borderLeft: '4px solid var(--or)' } });
  const updBulk = () => {
    bulk.style.display = selected.size ? 'block' : 'none';
    clear(bulk, h('div.row', h('b.grow', `Izabrano: ${selected.size}`),
      can('ROLE_SP_SALE') ? h('button.primary', { onclick: async () => {
        const rows = await Promise.all([...selected].map(id => GET('/api/parts/' + id)));
        const { saleDialog } = await import('./sales.js');
        if (await saleDialog(rows.map(p => ({ kind: 'part', id: p.id, code: p.internal_code, title: p.title, price: p.price ?? '' })))) { selected.clear(); updBulk(); load(); }
      } }, 'Prodaj izabrane') : null,
      can('ROLE_REQ_C') ? h('button', { onclick: () => reqDialog([...selected]).then(ok => { if (ok) { selected.clear(); updBulk(); load(); } }) }, 'Nalog') : null,
      h('button', { onclick: async () => { const rows = await Promise.all([...selected].map(id => GET('/api/parts/' + id))); printLabels(rows.map(p => ({ code: p.internal_code, title: p.title, sub: p.location_code }))); } }, 'Etikete'),
      h('button', { onclick: () => { selected.clear(); updBulk(); load(); } }, 'Poništi')));
  };
  const cb = p => (can('ROLE_REQ_C', 'ROLE_SP_SALE') && p.status === 'UNSOLD' ? h('input', { type: 'checkbox', checked: selected.has(p.id), onclick: e => e.stopPropagation(), onchange: e => { e.target.checked ? selected.add(p.id) : selected.delete(p.id); updBulk(); } }) : null);

  // Stablo: grupe → vrste, sa brojem dijelova za trenutni izbor vozila/filtere
  const drawTree = facets => {
    const cnt = Object.fromEntries(facets.map(f => [f.type_id, f.n]));
    const groups = L.groups.map(g => ({ g, types: L.types.filter(t => t.group_id === g.id && cnt[t.id]).sort((a, b) => a.title.localeCompare(b.title)) }))
      .map(x => ({ ...x, n: x.types.reduce((s, t) => s + cnt[t.id], 0) })).filter(x => x.n).sort((a, b) => a.g.title.localeCompare(b.g.title));
    const other = L.types.filter(t => cnt[t.id] && !L.groups.some(g => g.id === t.group_id));
    const total = facets.reduce((s, f) => s + f.n, 0);
    clear(treeBox,
      h('div.th2', { onclick: e => { if (!e.target.closest('a') && window.innerWidth <= 960) treeBox.classList.toggle('collapsed'); } }, h('span', 'Grupe dijelova', h('span.only-narrow', { style: { display: 'inline' } }, treeBox.classList.contains('collapsed') ? ' ▾' : ' ▴')), q.group_id || q.type_id ? h('a', { onclick: () => { q.group_id = ''; q.type_id = ''; q.offset = 0; load(); } }, 'sve ✕') : h('span', total.toLocaleString('bs-BA'))),
      groups.map(({ g, types, n }) => {
        const open = openGroups.has(g.id);
        return [
          h('div.g' + (open ? '.open' : '') + (q.group_id === g.id && !q.type_id ? '.act' : ''), { onclick: () => { open ? openGroups.delete(g.id) : openGroups.add(g.id); q.group_id = g.id; q.type_id = ''; q.offset = 0; load(); } },
            h('span', h('span.ar', '▸'), ' ', g.title), h('span.cnt', n.toLocaleString('bs-BA'))),
          open ? types.map(t => h('div.t2' + (q.type_id === t.id ? '.act' : ''), { onclick: () => { q.type_id = t.id; q.group_id = ''; q.offset = 0; load(); } }, h('span', t.title), h('span.cnt', cnt[t.id].toLocaleString('bs-BA')))) : null,
        ];
      }),
      other.length ? other.map(t => h('div.t2' + (q.type_id === t.id ? '.act' : ''), { onclick: () => { q.type_id = t.id; q.offset = 0; load(); } }, h('span', t.title), h('span.cnt', cnt[t.id]))) : null);
  };

  let facetKey = '';
  const typeName = id => L.types.find(t => t.id === id)?.title || '';
  const load = async () => {
    setQuery(Object.fromEntries(Object.entries(q).filter(([k, v]) => v && !(k === 'status' && v === 'UNSOLD') && !(k === 'sort' && v === 'new') && !(k === 'offset' && !v))));
    clear(results, loading());
    const fq = { ...q }; delete fq.type_id; delete fq.group_id; delete fq.offset; delete fq.sort;
    const fk = qs(fq);
    const [d] = await Promise.all([
      GET('/api/parts?' + qs({ ...q, limit: LIMIT })),
      fk !== facetKey ? GET('/api/parts/facets?' + fk).then(f => { facetKey = fk; lastFacets = f; }) : null,
    ]);
    drawTree(lastFacets);
    const typeT = q.type_id ? typeName(q.type_id) : q.group_id ? L.groups.find(g => g.id === q.group_id)?.title : q.tip ? '„' + q.tip + '“' : null;
    if (d.model_label && !q.vm) { q.vm = d.model_label; const vi = main.querySelector('input[name=vm]'); if (vi && !vi.value) vi.value = d.model_label; }
    const vehT = q.vm || (q.make_id ? L.makes.find(m => m.id === q.make_id)?.name : '');
    const rm = (...ks) => h('button.x', { title: 'Ukloni', onclick: () => { for (const k of ks) q[k] = ''; q.offset = 0; rerender(); } }, '×');
    // kataloški broj: tačno taj nemamo → slični brojevi na stanju (kao na webshopu)
    const simBox = d.similar?.length ? h('div.psf-note.warn', h('b', 'Tačno taj broj nemamo.'), ' Slični brojevi:',
      h('div.chips', d.similar.map(x => h('a.chip', { href: '#/dijelovi?' + qs({ catalog: x.n, status: q.status === 'UNSOLD' ? '' : q.status }) }, x.n, h('small', ` ${x.c} kom`))))) : null;
    const relBox = d.related?.length ? h('div.psf-note', 'Tražite možda:', h('div.chips', d.related.map(x => h('a.chip', { onclick: () => { q.type_id = x.id; q.tip = ''; q.offset = 0; rerender(); } }, typeName(x.id), h('small', ` ${x.n}`))))) : null;
    const noteBox = d.note ? h('div.psf-note', `Prikazujem rezultate za „${d.note.to}“ (otkucano „${d.note.from}“).`) : null;
    clear(results,
      h('div.resbar', h('b', `${d.total.toLocaleString('bs-BA')}${d.total_more ? '+' : ''} artikala`),
        d.catalog ? h('span.badge.orange', 'Kat. br. ' + d.catalog, rm('catalog', 'q')) : null,
        typeT ? h('span.badge.orange', typeT, rm('type_id', 'group_id', 'tip')) : null,
        vehT ? h('span.badge.blue', vehT, rm('vm', 'model_id', 'make_id')) : null,
        q.q && !d.catalog ? h('span.badge', '„' + q.q + '“', rm('q')) : null,
        h('div.grow'), statusChips(), sortS),
      noteBox, simBox, relBox,
      d.rows.length ? [
        h('div.only-wide.scroll-x', h('table.tbl', h('thead', h('tr', h('th', ''), h('th', 'Slika'), h('th', 'Šifra'), h('th', 'Naziv artikla'), h('th', 'Kataloški br.'), h('th', 'Strana'), h('th', 'Lokacija'), h('th', 'Donor'), h('th.n', 'Cijena'))),
          h('tbody', d.rows.map(p => partRow(p, cb(p)))))),
        h('div.only-narrow', h('div.list', d.rows.map(p => partItem(p, { check: cb(p) })))),
      ] : h('div', empty('Nema dijelova za zadate uslove'), h('div', { style: { textAlign: 'center', paddingBottom: '16px' } }, h('button', { onclick: async () => { const { demandDialog } = await import('./demand.js'); demandDialog({ make_id: q.make_id, model_id: q.model_id, type_id: q.type_id, catalog_number: q.catalog || q.q }); } }, 'Kupac je tražio — zapiši'))),
      pager(d.total, q.offset, LIMIT, off => { q.offset = off; load(); window.scrollTo(0, 0); }));
  };
  let lastFacets = [];
  const set = (k, v) => { q[k] = v; q.offset = 0; load(); };
  // nova pretraga iz forme (ili uklonjen uslov): ekran se iscrta ponovo s novim uslovima
  const rerender = () => { setQuery(Object.fromEntries(Object.entries(q).filter(([k, v]) => v && !(k === 'status' && v === 'UNSOLD') && !(k === 'sort' && v === 'new') && !(k === 'offset')))); refresh(); };
  const sel = (k, opts, ph) => { const s = select(k, q[k], opts, { placeholder: ph }); s.onchange = () => set(k, s.value); return s; };
  const statusChips = () => h('div.chips', [['UNSOLD', 'Na stanju'], ['SOLD', 'Prodati'], ['ALL', 'Svi']].map(([k, l]) => h('button.chip' + (q.status === k ? '.act' : ''), { onclick: () => { q.status = k; q.offset = 0; rerender(); } }, l)));
  const sortS = sel('sort', { new: 'Najnoviji', old: 'Najstariji', mod: 'Zadnje mijenjani', price_desc: 'Cijena ↓', price_asc: 'Cijena ↑', title: 'Naziv A-Ž' }, 'Sortiranje');
  sortS.style.width = 'auto'; sortS.style.minHeight = '30px'; sortS.style.padding = '3px 8px';

  // pretraga kao na webshopu (iste rubrike); uslovi iz stabla grupa i sortiranje ostaju
  const form = await partSearchForm(q, { panel: true, onSubmit: v => {
    for (const k of SEARCH_KEYS) delete q[k];
    delete q.loc; delete q.group_id; delete q.vehicle_id; q.status = 'UNSOLD';
    Object.assign(q, v); q.offset = 0; rerender();
  } });
  clear(main, h('div',
    h('div.head', h('h1', 'Katalog dijelova'), h('button', { onclick: () => go('/lista') }, 'Pretraga liste'), can('ROLE_SP_C') ? fab('Novi dio', () => go('/dijelovi/novi')) : null),
    form,
    bulk,
    h('div.cat', treeBox, results)));
  load();
});

// ---------- Dijalozi ----------
export async function reqDialog(partIds, rimsIds = []) {
  const urgent = check('urgent', false, 'Hitno');
  const ship = check('shipment', false, 'Za slanje (brza pošta)');
  const desc = textarea('description', '', { placeholder: 'Napomena za magacin (npr. odnesi u servis, skini nosač…)' });
  return modal(`Nalog magacinu (${partIds.length + rimsIds.length})`, [urgent, ship, desc], [{ label: 'Odustani' }, {
    label: 'Pošalji nalog', primary: true,
    onClick: async () => { await POST('/api/req', { part_ids: partIds, rims_ids: rimsIds, urgent: urgent.querySelector('input').checked, shipment: ship.querySelector('input').checked, description: desc.value }); toast('Nalog poslat'); },
  }]);
}
export async function moveDialog(kind, id) {
  const loc = locationInput();
  return modal('Premjesti na lokaciju', [field('Nova lokacija', loc)], [{ label: 'Odustani' }, {
    label: 'Premjesti', primary: true,
    onClick: async () => { const r = await POST(`/api/${kind}/${id}/move`, { location_code: loc.querySelector('input').value }); toast('Premješteno' + (r.location_label ? ': ' + r.location_label : '')); },
  }]);
}
export async function sellDialog(kind, it) {
  const { saleDialog } = await import('./sales.js');
  const k = kind === 'rims' ? 'rims' : 'part';
  const items = [{ kind: k, id: it.id, code: it.internal_code, title: it.title, price: it.price ?? '' }];
  if (k === 'part') for (const c of it.children || []) if (c.status === 'UNSOLD' && !c.parent_detached) items.push({ kind: 'part', id: c.id, code: c.internal_code, title: c.title + ' (iz kompleta)', price: 0 });
  return saleDialog(items);
}
export async function returnDialog(kind, it) {
  const last = it.sale_history?.find(s => s.status === 'SOLD');
  const price = input('price', last?.the_price ?? '', { type: 'number', step: '0.01' });
  const note = textarea('note', '', { placeholder: 'Razlog povrata' });
  const loc = locationInput();
  const { warrantyInfo } = await import('./sales.js');
  const war = await warrantyInfo(kind === 'rims' ? 'rims' : 'part', it.id);
  return modal('Povrat: ' + it.internal_code, [war, field('Vraćeni iznos (KM)', price), field('Lokacija (prazno = pult/povrat)', loc), note], [{ label: 'Odustani' }, {
    label: '↩ Vrati na stanje', primary: true,
    onClick: async () => { await POST(`/api/${kind}/${it.id}/return`, { price: price.value, note: note.value, location_code: loc.querySelector('input').value || undefined }); toast('Vraćeno na stanje'); },
  }]);
}
async function adTextDialog(kind, id) {
  const d = await GET(`/api/olx/describe/${kind}/${id}`);
  const ta = textarea('t', d.html.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim(), { rows: 12 });
  return modal('Tekst oglasa', [field('Naslov', input('title', d.title)), field('Kratki opis', input('s', d.short)), field('Opis', ta)], [
    { label: 'Zatvori' }, { label: 'Kopiraj opis', primary: true, onClick: async () => { await navigator.clipboard.writeText(ta.value); toast('Kopirano'); return false; } }]);
}

// ---------- Detalj ----------
route('/dijelovi/:id', async ({ id }, query, main) => {
  if (id === 'novi') return partForm(null, query, main);
  const p = await GET('/api/parts/' + id);
  const reload = () => refresh();
  const sold = p.status === 'SOLD';
  const act = async (fn) => { const r = await fn(); if (r) reload(); };
  const priceDialog = async () => {
    const pr = input('price', p.price ?? '', { type: 'number', step: '0.01', inputmode: 'decimal' });
    if (await modal('Cijena: ' + p.internal_code, [field('Nova cijena (KM)', pr), p.planned_price != null ? h('p.muted', `Cjenovnik vozila: ${fmtMoney(p.planned_price)}`) : null],
      [{ label: 'Odustani' }, { label: 'Sačuvaj', primary: true, onClick: () => PUT('/api/parts/' + id, { price: pr.value === '' ? null : Number(pr.value), currency_id: p.currency_id || 'BAM' }) }])) reload();
  };
  const B = {
    move: !sold && can('ROLE_SP_LOC_U', 'ROLE_WHS_CLERK') ? h('button', { onclick: () => act(() => moveDialog('parts', id)) }, 'Premjesti') : null,
    req: !sold && can('ROLE_REQ_C') ? h('button', { onclick: () => act(() => reqDialog([id])) }, 'Nalog') : null,
    sell: !sold && can('ROLE_SP_SALE') ? h('button.primary', { onclick: () => act(() => sellDialog('parts', p)) }, 'Prodaj') : null,
    ret: sold && can('ROLE_SP_SALE') ? h('button.primary', { onclick: () => act(() => returnDialog('parts', p)) }, 'Povrat') : null,
  };
  const more = [
    can('ROLE_SP_U') ? h('button', { onclick: () => go(`/dijelovi/${id}/uredi`) }, 'Uredi podatke') : null,
    can('ROLE_SP_U') && !sold ? h('button', { onclick: priceDialog }, 'Promijeni cijenu') : null,
    !sold ? h('button', { onclick: async () => { const { shareDialog } = await import('./share.js'); shareDialog(p); } }, 'Pošalji kupcu (Viber/WhatsApp)') : null,
    h('button', { onclick: () => printLabels([{ code: p.internal_code, title: p.title, sub: [p.catalog_number, p.location_code].filter(Boolean).join(' · ') }]) }, 'Štampaj etiketu'),
    can('ROLE_SP_C') ? h('button', { onclick: async () => {
      const side = select('side', p.side, E.side, { placeholder: 'Ista strana' });
      await modal('Kopiraj dio', [h('p.muted', 'Napravi novi dio sa istim podacima (nova šifra).'), field('Strana', side)], [{ label: 'Odustani' }, { label: 'Kopiraj', primary: true, onClick: async () => { const r = await POST(`/api/parts/${id}/copy`, side.value ? { side: side.value } : {}); go('/dijelovi/' + r.id); } }]);
    } }, 'Kopiraj (npr. druga strana)') : null,
    h('button', { onclick: () => adTextDialog('part', id) }, 'Tekst oglasa'),
    can('ROLE_SP_U') && !sold ? h('button', { onclick: async () => { const { suggestionDialog } = await import('./pricing.js'); if (await suggestionDialog(id, p.price)) reload(); } }, 'Prijedlog cijene iz prodaja') : null,
    state.lookups.olx_enabled && can('ROLE_SP_ADM') && !p.external_olx_id && !sold ? h('button', { onclick: () => run(() => POST(`/api/olx/publish/part/${id}`), 'Objavljeno na OLX').then(reload) }, 'Objavi na OLX') : null,
    state.lookups.olx_enabled && can('ROLE_SP_ADM') && p.external_olx_id ? h('button', { onclick: () => run(() => POST(`/api/olx/remove/part/${id}`), 'Uklonjeno sa OLX').then(reload) }, 'Ukloni sa OLX') : null,
    can('ROLE_SP_D') ? h('button.danger', { onclick: async () => { if (await confirmBox('Obrisati dio ' + p.internal_code + '?')) { await run(() => DEL('/api/parts/' + id), 'Obrisano'); go('/dijelovi'); } } }, 'Obriši dio') : null,
  ];
  const actions = toolbar([B.sell || B.ret, B.req, B.move], more);

  // „Rekao sam” — brzi upis cijene koju je neko rekao kupcu
  const qList = h('div');
  const drawQuotes = qs2 => clear(qList, qs2.length ? h('div.quotes', qs2.map(q => h('div.quote',
    h('b.price', fmtMoney(q.amount)), h('span', q.user_name || ''), h('span.muted', fmtDT(q.created_date)), q.note ? h('span.muted', q.note) : null,
    (q.created_by_id === state.user.id || can('ROLE_SP_U')) ? h('button.icon', { title: 'Obriši', 'aria-label': 'Obriši upis', onclick: async () => { if (await confirmBox('Obrisati upis ' + fmtMoney(q.amount) + '?')) drawQuotes((await DEL(`/api/parts/${id}/quotes/${q.id}`)).quotes); } }, '×') : null)))
    : null);
  drawQuotes(p.quotes || []);
  const qAmt = input('amount', '', { type: 'number', step: '1', inputmode: 'numeric', placeholder: 'KM', 'aria-label': 'Iznos koji ste rekli' });
  const qNote = input('note', '', { placeholder: 'Kome / napomena (nije obavezno)', 'aria-label': 'Napomena' });
  const qSave = async () => {
    if (qAmt.value === '') { qAmt.focus(); return; }
    const r = await run(() => POST(`/api/parts/${id}/quotes`, { amount: qAmt.value, note: qNote.value }), 'Upisano');
    if (r) { qAmt.value = ''; qNote.value = ''; drawQuotes(r.quotes); }
  };
  for (const el of [qAmt, qNote]) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); qSave(); } });
  const quoteBox = h('div.qbox', h('div.qlabel', 'Rekao sam kupcu'),
    h('div.qform', qAmt, qNote, h('button', { onclick: qSave }, 'Upiši')), qList);

  const planNote = !sold && p.planned_price != null && Number(p.price) !== Number(p.planned_price)
    ? h('div.card.note', h('span', 'Po cjenovniku vozila ovaj dio košta ', h('b', fmtMoney(p.planned_price)), p.price ? `, a upisano je ${fmtMoney(p.price)}.` : ', a cijena nije upisana.'),
      can('ROLE_SP_U') ? h('button.sm', { onclick: () => run(() => PUT('/api/parts/' + id, { price: p.planned_price, currency_id: p.currency_id || 'BAM' }), 'Cijena postavljena').then(reload) }, 'Postavi ' + fmtMoney(p.planned_price)) : null)
    : null;

  const info = kv([
    ['Lokacija', p.location_id ? h('a', { href: '#/magacin/lokacija/' + p.location_id }, p.location_label) : '—'],
    ['Vrsta', p.type_title + (p.group_title ? ' (' + p.group_title + ')' : '')],
    ['Vozilo', p.model_label],
    ['Donor', p.vehicle_id ? h('a', { href: '#/vozila/' + p.vehicle_id }, 'vozilo ' + p.vehicle_code) : null],
    ['Godište', p.model_year],
    ['Kataloški broj', p.catalog_number ? p.catalog_number : (p.catalog_number_damaged ? h('i.muted', 'nečitljiv/oštećen') : null)],
    ['Kat. br. proizvođača', p.catalog_number_manufacturer],
    ['Strana', E.side[p.side] || p.side],
    ['Gorivo', E.fuel[p.fuel_type] || p.fuel_type],
    ['Motor', [ccm(p.cylinder_capacity), p.power ? p.power + ' kW' : '', p.engine_code].filter(Boolean).join(' · ')],
    ['Broj motora', p.engine_number],
    ['Mjenjač', [E.gearbox[p.gearbox_type], p.gearbox_speed ? p.gearbox_speed + ' br.' : '', p.gearbox_code].filter(Boolean).join(' · ')],
    ['Pogon', E.drive[p.drive_train]], ['Karoserija', E.body[p.vehicle_type]], ['Boja', p.color],
    ['Kilometraža', p.mileage ? p.mileage.toLocaleString('bs-BA') + ' km' : null], ['Broj šasije', p.chassis_number],
    ['Komplet', p.part_set ? 'Da' : null], ['Oštećen', p.damaged ? 'Da' : null], ['Napomena', p.note],
    ['Dio kompleta', p.parent ? h('a', { href: '#/dijelovi/' + p.parent.id }, p.parent.internal_code + ' ' + p.parent.title + (p.parent_detached ? ' (odvojen)' : '')) : null],
    ['OLX', p.external_olx_id ? h('a', { href: 'https://olx.ba/artikal/' + p.external_olx_id, target: '_blank' }, p.external_olx_id) : null],
    ['Unio', (p.created_by_name || '') + ' · ' + fmtDT(p.created_date)],
    ['Izmijenio', p.modified_date !== p.created_date ? (p.modified_by_name || '') + ' · ' + fmtDT(p.modified_date) : null],
  ]);

  let tab = 'loc';
  const tabBody = h('div');
  const renderTab = () => {
    const T = {
      loc: () => p.location_history.length ? h('table.tbl', h('tbody', p.location_history.map(r => h('tr', h('td', fmtDT(r.created_date)), h('td', r.action === 'IN' ? 'U' : '⬅ Iz'), h('td', h('a', { href: '#/magacin/lokacija/' + r.location_id }, r.code)), h('td.muted', r.user_name))))) : empty(),
      sale: () => p.sale_history.length ? h('table.tbl', h('tbody', p.sale_history.map(r => h('tr', h('td', fmtDT(r.created_date)), h('td', r.status === 'SOLD' ? badge('Prodaja', 'green') : badge('Povrat', 'red')), h('td.n', fmtMoney(r.the_price, r.currency_id)), h('td.muted', r.user_name), h('td.muted', r.note || ''))))) : empty(),
      req: () => p.requests.length ? h('table.tbl', h('tbody', p.requests.map(r => h('tr.click', { onclick: () => go('/nalozi/' + r.id) }, h('td', '#' + r.the_number), h('td', reqBadge(r.status)), h('td', fmtDT(r.created_date)), h('td.muted', r.created_by_name), h('td.muted', r.description || ''))))) : empty(),
      set: () => h('div',
        p.children.length ? h('table.tbl', h('tbody', p.children.map(c => h('tr.click', { onclick: () => go('/dijelovi/' + c.id) }, h('td', h('span.code', c.internal_code)), h('td', c.title), h('td', statusBadge(c.status)), h('td', c.parent_detached ? badge('odvojen') : ''))))) : empty('Nema pod-dijelova'),
        p.type_children.length && can('ROLE_SP_C') ? h('div', { style: { marginTop: '10px' } }, h('div.muted', 'Dodaj pod-dio kompleta:'), h('div.actions', p.type_children.map(t => h('button.sm', {
          onclick: async () => { const r = await run(() => POST('/api/parts', { vehicle_id: p.vehicle_id, make_id: p.make_id, model_id: p.model_id, model_year: p.model_year, type_id: t.id, side: p.side, parent_id: id, catalog_number_damaged: true, location_id: p.location_id }), 'Pod-dio dodat'); go('/dijelovi/' + r.id); },
        }, '+ ' + t.title)))) : null,
        p.parent && can('ROLE_SP_U') ? h('button', { style: { marginTop: '10px' }, onclick: () => run(() => POST(`/api/parts/${id}/detach`, { detached: !p.parent_detached }), 'Sačuvano').then(reload) }, p.parent_detached ? 'Vrati u komplet' : 'Odvoji od kompleta') : null),
    };
    clear(tabBody, tabs([['loc', 'Lokacije'], ['sale', `Prodaja (${p.sale_history.length})`], ['req', `Nalozi (${p.requests.length})`], ['set', `Komplet (${p.children.length})`]], tab, k => { tab = k; renderTab(); }), T[tab]());
  };
  renderTab();

  const demandBox = h('div'), resBox = h('div');
  if (!sold) GET(`/api/parts/${id}/shop-reservation`).then(r => {
    if (r && r.order_ref) resBox.append(h('div.card', { style: { borderLeft: '5px solid var(--or)', background: 'var(--orl)' } }, h('b', 'Rezervisan narudžbom sa webshopa: ' + r.order_ref), h('div.muted', 'Narudžba je u adminu webshopa. Prodajte ga tom kupcu ili otkažite narudžbu u webshopu.')));
  }).catch(() => {});
  if (!sold) GET('/api/demand/for-part/' + id).then(ds => {
    if (!ds.length) return;
    clear(demandBox, h('div.card', { style: { borderLeft: '5px solid var(--ok)', background: 'var(--okl)' } },
      h('b', `Ovaj dio su tražili kupci (${ds.length}) — nazovite ih:`),
      ds.map(d => h('div', { style: { marginTop: '4px' } }, h('b', d.customer_name || 'kupac'), ' ', d.phone ? h('a', { href: 'tel:' + d.phone.replace(/[^\d+]/g, '') }, '📞 ' + d.phone) : '', h('span.muted', ' · ' + fmtDate(d.created_date) + (d.note ? ' · ' + d.note : '')),
        h('button.sm', { style: { marginLeft: '8px' }, onclick: () => run(() => PUT('/api/demand/' + d.id, { status: 'NOTIFIED', matched_part_id: id }), 'Označeno').then(reload) }, 'Javio sam')))));
  }).catch(() => {});
  return h('div',
    resBox, demandBox,
    h('div.art-head', h('button.icon', { onclick: () => history.back(), 'aria-label': 'Nazad' }, '←'), h('span.code', p.internal_code),
      h('div.ttl', h('h1', p.title), h('div.muted', [p.model_label, p.catalog_number ? 'kat. br. ' + p.catalog_number : '', p.location_code].filter(Boolean).join(' · '))),
      h('div', { style: { textAlign: 'right' } }, p.price ? h('div.price', { style: can('ROLE_SP_U') && !sold ? { cursor: 'pointer' } : null, title: 'Promijeni cijenu', onclick: can('ROLE_SP_U') && !sold ? priceDialog : null }, fmtMoney(p.price, p.currency_id))
        : (can('ROLE_SP_U') && !sold ? h('button.sm', { onclick: priceDialog }, 'Upiši cijenu') : h('div.muted', 'bez cijene')), statusBadge(p.status))),
    planNote,
    actions,
    h('div.art-body',
      h('div.art-gal', gallery(p.images, { type: 'SPARE_PART', objectId: id, canEdit: can('ROLE_SP_U', 'ROLE_SP_C', 'ROLE_USR_LIB_UP'), onChange: reload })),
      h('div.art-info', h('div.card', quoteBox, info),
        h('details.card.more', h('summary', 'Istorija (lokacije, prodaja, nalozi)'), h('div', { style: { marginTop: '12px' } }, tabBody)))));
});

route('/dijelovi/:id/uredi', async ({ id }, query, main) => partForm(await GET('/api/parts/' + id), query, main));

// ---------- Forma (novi / izmjena) ----------
let vehiclesCache = null, vehiclesAt = 0;
async function vehicleItems() {
  if (!vehiclesCache || Date.now() - vehiclesAt > 60000) { vehiclesCache = (await GET('/api/vehicles?limit=500')).rows; vehiclesAt = Date.now(); }
  return vehiclesCache.map(v => ({ value: v.id, label: `${v.internal_code} · ${v.model_label} ${v.model_year}`, sub: [E.fuel[v.fuel_type], v.engine_code, v.chassis_number].filter(Boolean).join(' · '), v }));
}

async function partForm(p, query, main) {
  const L = await lookups();
  const isNew = !p;
  p = p || { make_id: query.make_id, model_id: query.model_id, vehicle_id: query.vehicle_id, currency_id: L.currency };
  let lastCreated = null;
  const form = h('form.card', { onsubmit: e => e.preventDefault() });
  const vItems = await vehicleItems();
  const vehC = combo('vehicle_id', p.vehicle_id, vItems, { placeholder: 'Izaberi vozilo-donora (šifra, model, VIN)…' });
  const makeC = combo('make_id', p.make_id, makeItems(L), { placeholder: 'Marka' });
  const modelC = combo('model_id', p.model_id, p.make_id ? modelItems(await models(p.make_id)) : [], { placeholder: 'Model' });
  const typeC = combo('type_id', p.type_id, typeItems(L), { placeholder: 'npr. FAR, ALTERNATOR, VRATA…' });
  const sideS = select('side', p.side, E.side);
  const children = h('div.full', { style: { gridColumn: '1 / -1' } });
  const F = {};
  const mk = (name, el) => (F[name] = el);
  const engineFields = [
    field('Gorivo', mk('fuel_type', select('fuel_type', p.fuel_type, E.fuel))),
    field('Kubikaža', mk('cylinder_capacity', input('cylinder_capacity', p.cylinder_capacity, { type: 'number', step: 'any', inputmode: 'decimal' }))),
    field('Snaga (kW)', mk('power', input('power', p.power, { type: 'number', inputmode: 'numeric' }))),
    field('Oznaka motora', mk('engine_code', input('engine_code', p.engine_code, { maxlength: 10, style: { textTransform: 'uppercase' } }))),
    h('div.field', { 'data-eng-no': 1 }, h('span', 'Broj motora'), mk('engine_number', input('engine_number', p.engine_number, { maxlength: 20 }))),
    field('Mjenjač', mk('gearbox_type', select('gearbox_type', p.gearbox_type, E.gearbox))),
    field('Broj brzina', mk('gearbox_speed', input('gearbox_speed', p.gearbox_speed, { type: 'number' }))),
    field('Oznaka mjenjača', mk('gearbox_code', input('gearbox_code', p.gearbox_code, { maxlength: 10, style: { textTransform: 'uppercase' } }))),
    field('Pogon', mk('drive_train', select('drive_train', p.drive_train, E.drive))),
    field('Karoserija', mk('vehicle_type', select('vehicle_type', p.vehicle_type, E.body))),
    field('Boja', mk('color', input('color', p.color, { maxlength: 20 }))),
    field('Kilometraža', mk('mileage', input('mileage', p.mileage, { type: 'number' }))),
    field('Broj šasije (VIN)', mk('chassis_number', input('chassis_number', p.chassis_number, { maxlength: 17, style: { textTransform: 'uppercase' } }))),
  ];
  const yearI = input('model_year', p.model_year, { type: 'number', inputmode: 'numeric', min: 1950, max: 2100 });
  const catI = input('catalog_number', p.catalog_number, { maxlength: 50, style: { textTransform: 'uppercase' } });
  const catReq = h('b.req', ' *');
  const partSet = check('part_set', p.part_set, 'Komplet (set)');
  const priceI = input('price', p.price, { type: 'number', step: '0.01', inputmode: 'decimal' });
  const priceHint = h('small.muted', { style: { minHeight: '16px' } });
  let ph, plan = [], planFor = null;
  priceI.addEventListener('input', () => { priceI.dataset.plan = ''; });
  const updHint = () => { clearTimeout(ph); ph = setTimeout(async () => {
    const tId = typeC.value, mId = modelC.value; if (!tId) { priceHint.textContent = ''; return; }
    if (vehC.value) {
      if (planFor !== vehC.value) { planFor = vehC.value; plan = (await GET(`/api/vehicles/${vehC.value}/prices`)).rows; }
      const pl = plan.find(x => x.type_id === tId);
      if (pl) {
        if (isNew && (priceI.value === '' || priceI.dataset.plan === '1')) { priceI.value = pl.price; priceI.dataset.plan = '1'; }
        clear(priceHint, h('span', { style: { color: 'var(--ok)', fontWeight: 600 } }, `cjenovnik vozila: ${pl.price} KM`)); return;
      }
      if (priceI.dataset.plan === '1') { priceI.value = ''; priceI.dataset.plan = ''; }
    }
    const s = await GET('/api/pricing/preview?' + qs({ type_id: tId, model_id: mId, make_id: makeC.value, catalog_number: catI.value, model_year: yearI.value, damaged: form.querySelector('[name=damaged]')?.checked ? 1 : '' }));
    clear(priceHint, s.price ? h('a', { href: '#', onclick: e => { e.preventDefault(); priceI.value = s.price; } }, `prijedlog ${s.price} KM`, h('span', ` (${s.n} prod., ${s.basis}) — klikni za upis`)) : '');
  }, 400); };
  const loc = isNew ? locationInput('location_code', { placeholder: L.default_location ? 'prazno = ' + L.default_location.label.split(' / ').pop() : 'P123' }) : null;

  const fillVehicle = v => {
    if (!v) return;
    makeC.value = v.make_id;
    models(v.make_id).then(ms => { modelC.setItems(modelItems(ms)); modelC.value = v.model_id; });
    yearI.value = v.model_year || '';
    for (const k of ['fuel_type', 'cylinder_capacity', 'power', 'engine_code', 'gearbox_type', 'drive_train', 'chassis_number']) if (F[k] && v[k] != null && !F[k].value) F[k].value = v[k];
    if (F.vehicle_type && !F.vehicle_type.value && v.the_type) F.vehicle_type.value = v.the_type;
  };
  vehC.addEventListener('change', async e => {
    const it = e.detail; if (!it) return;
    const full = await GET('/api/vehicles/' + it.value);
    fillVehicle(full);
  });
  makeC.addEventListener('change', async () => modelC.setItems(modelItems(await models(makeC.value))));
  const applyType = () => {
    const t = L.types.find(x => x.id === typeC.value);
    const sides = t?.sides ? t.sides.split(';') : null;
    const cur = sideS.value;
    clear(sideS, h('option', { value: '' }, '—'), Object.entries(E.side).filter(([k]) => !sides || sides.includes(k)).map(([k, l]) => h('option', { value: k }, l)));
    sideS.value = cur;
    sideS.closest('.field').style.display = sides || cur ? '' : 'none';
    const g = L.groups.find(x => x.id === t?.group_id);
    catReq.style.display = (t?.catalog_number_required ?? g?.catalog_number_required) ? '' : 'none';
    partSet.style.display = t?.part_set_visible || p.part_set ? '' : 'none';
    const engNo = form.querySelector('[data-eng-no]'); if (engNo) engNo.style.display = t?.engine_number_visible || p.engine_number ? '' : 'none';
    clear(children);
    if (isNew && t?.children?.length) {
      children.append(h('div.sect', 'Pod-dijelovi kompleta (kreiraju se zajedno)'), h('div.chips', t.children.map(cid => {
        const ct = L.types.find(x => x.id === cid); if (!ct) return null;
        return h('label.check', h('input', { type: 'checkbox', 'data-child': cid, 'data-skip': '1' }), ct.title);
      })));
    }
    // podaci sa vozila po pravilima vrste
    if (vehC.value && t) {
      const v = vItems.find(x => x.value === vehC.value)?.v;
      if (v && (t.share_gearbox_data || g?.share_gearbox_data) && !F.gearbox_type.value) F.gearbox_type.value = v.gearbox_type || '';
    }
  };
  typeC.addEventListener('change', applyType);
  for (const el of [typeC, modelC, makeC, catI, yearI, vehC]) el.addEventListener('change', updHint);

  const save = async (next) => {
    const d = formData(form);
    if (d.engine_code) d.engine_code = d.engine_code.toUpperCase();
    if (d.gearbox_code) d.gearbox_code = d.gearbox_code.toUpperCase();
    if (d.catalog_number) d.catalog_number = d.catalog_number.toUpperCase().trim();
    if (d.chassis_number) d.chassis_number = d.chassis_number.toUpperCase();
    if (!d.catalog_number_damaged) d.catalog_number_damaged = false;
    if (isNew) d.children = [...form.querySelectorAll('[data-child]:checked')].map(c => ({ type_id: c.dataset.child }));
    if (isNew) {
      const r = await run(() => POST('/api/parts', d));
      GET('/api/demand/for-part/' + r.id).then(ds => { if (ds.length) toast(`Ovaj dio je tražilo ${ds.length} kupaca — pogledajte na dijelu!`); }).catch(() => {});
      if (next) {
        const np = await GET('/api/parts/' + r.id);
        lastCreated = np;
        toast('Sačuvano: ' + np.internal_code);
        // zadrži vozilo/marku/model/motor, očisti podatke o dijelu
        for (const k of ['catalog_number', 'catalog_number_manufacturer', 'price', 'note']) { const el = form.querySelector(`[name=${k}]`); if (el) el.value = ''; }
        form.querySelector('[name=catalog_number_damaged]').checked = false;
        sideS.value = ''; typeC.value = ''; applyType();
        renderLast();
        typeC.input.focus();
        window.scrollTo(0, 0);
      } else go('/dijelovi/' + r.id);
    } else {
      await run(() => PUT('/api/parts/' + p.id, d), 'Sačuvano');
      go('/dijelovi/' + p.id);
    }
  };
  const lastBox = h('div');
  const renderLast = () => {
    if (!lastCreated) return clear(lastBox);
    const fi = h('input', { type: 'file', accept: 'image/*', capture: 'environment', multiple: true, style: { display: 'none' } });
    fi.onchange = () => run(() => uploadImages('SPARE_PART', lastCreated.id, [...fi.files]), 'Slike dodate');
    clear(lastBox, h('div.card', { style: { background: 'var(--gl)' } }, h('div.row',
      h('div.grow', 'Zadnji sačuvan: ', h('a', { href: '#/dijelovi/' + lastCreated.id }, h('span.code', lastCreated.internal_code), ' ', lastCreated.title)),
      h('button', { onclick: () => fi.click() }, 'Slikaj'), h('button', { onclick: () => printLabels([{ code: lastCreated.internal_code, title: lastCreated.title, sub: lastCreated.location_code }]) }, 'Etiketa'), fi)));
  };

  clear(form,
    h('div.grid',
      h('div.sect', 'Vozilo'),
      field('Vozilo-donor', vehC, { wide: true }),
      field('Marka', makeC, { req: true }), field('Model', modelC, { req: true, wide: true }), field('Godište', yearI),
      h('div.sect', 'Dio'),
      field('Vrsta dijela', typeC, { req: true, wide: true }), field('Strana', sideS),
      h('div.field', h('span', 'Kataloški broj', catReq), h('div.row', { style: { flexWrap: 'nowrap', gap: '4px' } }, catI,
        h('button', { type: 'button', title: 'Pročitaj sa slike naljepnice', onclick: async () => { const n = await readCatalogFromPhoto(); if (n) { catI.value = n.toUpperCase(); catI.dispatchEvent(new Event('change')); toast('Upisano: ' + n); } } }, '📷'))),
      h('div.field', h('span', ' '), check('catalog_number_damaged', p.catalog_number_damaged, 'Kat. broj nečitljiv/oštećen')),
      field('Kat. broj proizvođača', input('catalog_number_manufacturer', p.catalog_number_manufacturer, { maxlength: 100 })),
      h('label.field', h('span', 'Cijena'), priceI, priceHint), field('Valuta', select('currency_id', p.currency_id || L.currency, L.currencies.map(c => ({ value: c, label: c === 'BAM' ? 'KM (BAM)' : c })), { empty: false })),
      h('div.field', h('span', ' '), h('div.row', partSet, check('damaged', p.damaged, 'Oštećen'))),
      field('Napomena', textarea('note', p.note, { rows: 2 }), { full: true }),
      children,
      loc ? h('div.sect', 'Lokacija') : null,
      loc ? field('Lokacija', loc) : null,
      h('div.sect', 'Motor, mjenjač i ostalo'),
      engineFields),
    h('div.sticky-actions',
      h('button', { type: 'button', onclick: () => history.back() }, 'Odustani'),
      isNew ? h('button', { type: 'button', onclick: () => save(true) }, 'Sačuvaj + sljedeći') : null,
      h('button.primary', { type: 'button', onclick: () => save(false) }, 'Sačuvaj')));
  applyType(); updHint();
  return h('div', h('div.head', h('button.icon', { onclick: () => history.back() }, '←'), h('h1', isNew ? 'Novi dio' : 'Izmjena: ' + p.internal_code)), lastBox, form);
}
