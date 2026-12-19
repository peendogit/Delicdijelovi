import { h, clear, route, GET, img, fmtDT, fmtMoney, go, reqBadge, can, badge, lookups, models, combo, input, select, field, qs, E, toast, ccm } from '../lib.js';
import { typeItems, makeItems, modelItems } from './parts.js';

route('/', async () => {
  // Stranica se prikaže odmah (pretraga), a brojke i spiskovi se dopune čim stignu
  const dashP = GET('/api/dashboard');
  const demP = can('ROLE_SP_R', 'ROLE_SP', 'ROLE_REQ_C') ? GET('/api/demand?status=AVAILABLE').catch(() => null) : Promise.resolve(null);
  const stat = (n, l, path) => h('div.stat', { onclick: () => go(path), style: { cursor: 'pointer' } }, h('b', n.toLocaleString('bs-BA')), h('span', l));
  const quick = h('div.actions', { style: { marginBottom: '12px' } },
    can('ROLE_SP_C') ? h('button.primary', { onclick: () => go('/dijelovi/novi') }, '+ Novi dio') : null,
    can('ROLE_VEH_C') ? h('button', { onclick: () => go('/vozila/novo') }, '+ Novo vozilo') : null,
    can('ROLE_RIMS_C') ? h('button', { onclick: () => go('/felne/nova') }, '+ Nove felne') : null,
    can('ROLE_SP_LOC_U', 'ROLE_WHS_CLERK') ? h('button', { onclick: () => go('/premjestanje') }, 'Premještanje') : null);
  const mkWidgets = d => d.widgets.map(wd => {
    if (wd.key === 'active_req') {
      return h('div.card.p0', h('div', { style: { padding: '12px 14px 4px' } }, h('h2', wd.title, ' ', badge(wd.rows.length))),
        h('div.list', wd.rows.length ? wd.rows.map(r => h('a.item' + (r.urgent ? '.urgent' : ''), { href: '#/nalozi/' + r.id },
          h('div.bd', h('div.t', '#' + r.the_number + ' · ' + (r.title || '')), h('div.s', h('span.code', r.internal_code || ''), r.location_code ? h('b', r.location_code) : null, r.shipment ? badge('Slanje', 'blue') : null, h('span', r.user_name), h('span', fmtDT(r.d)))),
          h('div.rt', reqBadge(r.status)))) : h('div.empty', 'Nema aktivnih naloga')));
    }
    return h('div.card.p0', h('div', { style: { padding: '12px 14px 4px' } }, h('h2', wd.title, wd.count != null ? ' ' : null, wd.count != null ? badge(wd.count) : null)),
      h('div.list', wd.rows.length ? wd.rows.map(r => h('a.item', { href: '#/dijelovi/' + r.id },
        h('img.th', { src: img(r.image_id), loading: 'lazy' }),
        h('div.bd', h('div.t', r.title), h('div.s', h('span.code', r.internal_code), r.user_name ? h('span', r.user_name) : null, h('span', fmtDT(r.d)))),
        h('div.rt', r.price ? h('span.price', fmtMoney(r.price)) : null))) : h('div.empty', 'Prazno')));
  });
  // Pretraga kao na webshopu: kataloški broj, tip dijela, model, interna šifra + detaljna pretraga
  const L = await lookups();
  const catI = input('catalog', '', { placeholder: 'npr. 5G1941005A', 'aria-label': 'Kataloški broj' });
  const typeC = combo('type_id', '', typeItems(L), { placeholder: 'npr. far, alternator' });
  const makeC = combo('make_id', '', makeItems(L), { placeholder: 'Marka' });
  const modelC = combo('model_id', '', [], { placeholder: 'Model' });
  makeC.addEventListener('change', async () => modelC.setItems(makeC.value ? modelItems(await models(makeC.value)) : []));
  const codeI = input('code', '', { placeholder: 'npr. 9N32', 'aria-label': 'Interna šifra', style: { textTransform: 'uppercase' } });
  const det = {
    side: select('side', '', E.side, { placeholder: 'Sve' }), fuel_type: select('fuel_type', '', E.fuel, { placeholder: 'Sve' }),
    gearbox_type: select('gearbox_type', '', E.gearbox, { placeholder: 'Sve' }), drive_train: select('drive_train', '', E.drive, { placeholder: 'Sve' }),
    vehicle_type: select('vehicle_type', '', E.body, { placeholder: 'Sve' }), year: input('year', '', { type: 'number', inputmode: 'numeric', placeholder: 'npr. 2010' }),
    status: select('status', 'UNSOLD', { UNSOLD: 'Na stanju', SOLD: 'Prodati', ALL: 'Svi' }, { empty: false }),
  };
  const search = async e => {
    e?.preventDefault();
    const code = codeI.value.trim().toUpperCase();
    if (code) {
      const r = await GET('/api/search?q=' + encodeURIComponent(code)).catch(() => []);
      const hit = r.find(x => x.kind === 'part') || r.find(x => x.kind === 'rims') || r.find(x => x.kind === 'tire');
      if (hit) return go({ part: '/dijelovi/', rims: '/felne/', tire: '/gume/' }[hit.kind] + hit.id);
      return toast('Šifra ' + code + ' ne postoji', 'err');
    }
    const q = { catalog: catI.value.trim(), type_id: typeC.value, make_id: makeC.value, model_id: modelC.value };
    for (const [k, el] of Object.entries(det)) q[k] = el.value;
    if (q.status === 'UNSOLD') delete q.status;
    go('/dijelovi?' + qs(q));
  };
  const reset = () => { catI.value = ''; codeI.value = ''; typeC.value = ''; makeC.value = ''; modelC.setItems([]); for (const el of Object.values(det)) el.value = el.name === 'status' ? 'UNSOLD' : ''; };
  const countEl = h('div.muted', ' ');
  const form = h('form.card.hsearch', { onsubmit: search },
    h('div.hs-top', h('h1', 'Katalog dijelova'), countEl),
    h('div.hs-grid', field('Kataloški broj', catI), field('Tip dijela', typeC), h('label.field', h('span', 'Model'), h('div.hs-mm', makeC, modelC)), field('Interna šifra', codeI)),
    h('details.hs-more', h('summary', 'Detaljna pretraga'),
      h('div.hs-grid', field('Strana', det.side), field('Gorivo', det.fuel_type), field('Mjenjač', det.gearbox_type), field('Pogon', det.drive_train),
        field('Karoserija', det.vehicle_type), field('Godište', det.year), field('Status', det.status))),
    h('div.row', { style: { marginTop: '14px' } }, h('button.primary', { type: 'submit' }, 'Traži'), h('button', { type: 'button', onclick: reset }, 'Poništi sve')));
  for (const el of [catI, codeI]) el.addEventListener('keydown', e => { if (e.key === 'Enter') search(e); });

  // Vozila za dijelove (traka kao na webshopu)
  const vBox = h('div.vstrip');
  GET('/api/vehicles?limit=15').then(d => d.rows.forEach(v => vBox.append(h('a.vcard', { href: '#/vozila/' + v.id },
    h('img', { src: img(v.image_id), loading: 'lazy', alt: '' }),
    h('div.vc-b', h('b', v.model_label), h('span.muted', [v.model_year, E.fuel[v.fuel_type], ccm(v.cylinder_capacity), v.power ? v.power + ' kW' : ''].filter(Boolean).join(' · ')),
      h('span.vc-s', `${v.parts_unsold || 0} dijelova na stanju`)))))).catch(() => {});

  const mkToday = d => { const T = d.today || {};
  const tile = (n, l, sub, path, cls) => h('a.dtile' + (cls ? '.' + cls : ''), { href: '#' + path }, h('b', String(n ?? 0)), h('span', l), sub ? h('small', sub) : null);
  const diff = T.sold_sum - T.sold_yesterday;
  const todayBox = can('ROLE_SP_R', 'ROLE_SP') ? h('section.today',
    h('div.today-h', h('h2', 'Danas'), h('span.muted', (dd => ['nedjelja', 'ponedjeljak', 'utorak', 'srijeda', 'četvrtak', 'petak', 'subota'][dd.getDay()] + ', ' + dd.getDate() + '. ' + ['januar', 'februar', 'mart', 'april', 'maj', 'juni', 'juli', 'august', 'septembar', 'oktobar', 'novembar', 'decembar'][dd.getMonth()])(new Date()))),
    h('div.dtiles',
      tile(fmtMoney(T.sold_sum), `prodato (${T.sold_n} kom)`, T.sold_yesterday || T.sold_sum ? (diff >= 0 ? '+' : '−') + fmtMoney(Math.abs(diff)) + ' od jučer' : null, '/analitika'),
      tile(T.entered, 'uneseno dijelova', null, '/dijelovi?sort=new'),
      tile(T.req_new, 'novih naloga', T.req_urgent ? T.req_urgent + ' hitno' : null, '/nalozi', T.req_urgent ? 'warn' : ''),
      tile(T.returned, 'vraćeno', null, '/analitika'),
      tile(T.no_price, 'na stanju bez cijene', null, '/cijene'))) : null;
    return todayBox; };
  const todayEl = h('div', can('ROLE_SP_R', 'ROLE_SP') ? h('section.today', h('div.today-h', h('h2', 'Danas')), h('div.dtiles.skel', [0, 1, 2, 3, 4].map(() => h('div.dtile', h('b', ' '), h('span', ' '))))) : null);
  const demEl = h('div'); const wEl = h('div.grid2');
  dashP.then(d => {
    clear(todayEl, mkToday(d));
    clear(countEl, h('b', d.counts.parts.toLocaleString('bs-BA')), ' dijelova na stanju');
    clear(wEl, mkWidgets(d));
  }).catch(e => clear(wEl, h('div.card.empty', e.message)));
  demP.then(dem => { if (dem && dem.rows.length) clear(demEl, h('div.card.note', { style: { cursor: 'pointer' }, onclick: () => go('/trazeno?status=AVAILABLE') },
    h('span', h('b', `Kupci su tražili, a sada imamo: ${dem.rows.length}.`), ' Dodirnite da vidite koga treba nazvati.'))); });
  return h('div',
    todayEl,
    form,
    demEl,
    can('ROLE_VEH_R', 'ROLE_VEH') ? h('section.hsec', h('div.hsec-h', h('h2', 'Vozila za dijelove'), h('a.chip', { href: '#/vozila' }, 'Sva vozila')), vBox) : null,
    wEl);
});
