// Gume: spisak sa filterima, unos, detalj (slike, premještanje, prodaja, povrat, etiketa)
import { h, clear, route, GET, POST, PUT, DEL, qs, go, can, img, fmtDT, fmtMoney, field, input, textarea, select, locationInput, formData, confirmBox, run, gallery, kv, badge, statusBadge, pager, tabs, loading, empty, setQuery, printLabels, refresh, toolbarN, fab, modal, toast } from '../lib.js';

const range = (a, b, s) => Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, i) => String(a + i * s));
const WIDTHS = [...range(135, 325, 10), 'Ostalo'];
const PROFILES = [...range(25, 90, 5), 'Ostalo'];
const DIAMS = range(13, 22, 1);
const SEASONS = { SUMMER: 'Ljetne', WINTER: 'Zimske', ALL: 'Cjelogodišnje (all season)', OTHER: 'Ostalo' };
const KINDS = { ONE: 'Jedna', PAIR: 'Par', SET: 'Komplet' };
const MAKERS = ['Michelin', 'Bridgestone', 'Continental', 'Goodyear', 'Pirelli', 'Dunlop', 'Yokohama', 'Hankook', 'Kumho', 'Nokian', 'Sava', 'Tigar', 'Kormoran', 'Barum', 'Ostalo'];
const asOpts = l => l.map(x => ({ value: x, label: x }));
const diamOpts = DIAMS.map(x => ({ value: x, label: x + '"' }));
const tread = mm => (mm == null ? '' : String(mm).replace('.', ',') + ' mm');

route('/gume', async (params, query, main) => {
  const q = { status: 'UNSOLD', offset: 0, ...query }; q.offset = Number(q.offset) || 0;
  const res = h('div');
  const load = async () => {
    setQuery(Object.fromEntries(Object.entries(q).filter(([k, v]) => v && !(k === 'status' && v === 'UNSOLD') && !(k === 'offset' && !Number(v)))));
    clear(res, loading());
    const d = await GET('/api/tires?' + qs({ ...q, limit: 50 }));
    clear(res,
      h('div.card.p0',
        h('div.resbar', h('b', d.total === 1 ? '1 guma' : `${d.total} guma`)),
        h('div.list', d.rows.length ? d.rows.map(t => h('a.item', { href: '#/gume/' + t.id },
          h('img.th', { src: img(t.image_id), loading: 'lazy', alt: '' }),
          h('div.bd', h('div.t', `${t.width}/${t.profile} R${t.diameter}`, t.manufacturer ? ' · ' + t.manufacturer : ''),
            h('div.s', h('span.code', t.internal_code), h('span', t.season_label), h('span', t.kind_label), t.tread_depth != null ? h('span', 'gazni ' + tread(t.tread_depth)) : null,
              t.dot ? h('span', 'DOT ' + t.dot) : null, t.location_code ? h('b', t.location_code) : null, t.vehicle_code ? h('span', 'vozilo ' + t.vehicle_code) : null)),
          h('div.rt', t.price ? h('span.price', fmtMoney(t.price)) : h('span.muted', 'bez cijene'), t.status === 'SOLD' ? statusBadge('SOLD') : null)))
          : empty(Object.keys(q).some(k => !['status', 'offset'].includes(k) && q[k]) ? 'Nijedna guma ne odgovara filterima. Promijenite ili obrišite filtere.' : 'Još nema unesenih guma. Dodajte prvu dugmetom „Nova guma”.'))),
      pager(d.total, q.offset, 50, o => { q.offset = o; load(); }));
  };
  const set = (k, v) => { q[k] = v; q.offset = 0; load(); };
  const sel = (k, list, ph) => { const s = select(k, q[k], list, { placeholder: ph }); s.onchange = () => set(k, s.value); return s; };
  const s = input('q', q.q, { type: 'search', placeholder: 'Šifra (G12), DOT, napomena' }); let t; s.oninput = () => { clearTimeout(t); t = setTimeout(() => set('q', s.value.trim()), 400); };
  clear(main, h('div',
    h('div.head', h('h1', 'Gume'), can('ROLE_RIMS_C') ? fab('Nova guma', () => go('/gume/nova')) : null),
    h('div.card', h('div.filters', { style: { marginTop: 0 } },
      field('Širina', sel('width', asOpts(WIDTHS), 'Sve')), field('Profil', sel('profile', asOpts(PROFILES), 'Svi')), field('Prečnik', sel('diameter', diamOpts, 'Svi')),
      field('Sezona', sel('season', SEASONS, 'Sve')), field('Tip', sel('kind', KINDS, 'Svi')), field('Gazni sloj najmanje', sel('min_tread', { 3: '3 mm', 4: '4 mm', 5: '5 mm', 6: '6 mm', 7: '7 mm' }, 'Bilo koji')),
      field('Status', sel('status', { UNSOLD: 'Na stanju', SOLD: 'Prodate', ALL: 'Sve' }, 'Status')), field('Pretraga', s))),
    res));
  load();
});

route('/gume/:id', async ({ id }, query) => {
  if (id === 'nova') return tireForm(null, query);
  const t = await GET('/api/tires/' + id);
  const sold = t.status === 'SOLD';
  const act = async fn => { if (await fn()) refresh(); };
  const dims = `${t.width}/${t.profile} R${t.diameter}`;
  const ACT = { IN: 'Stavljena na', OUT: 'Skinuta sa', SOLD: 'Prodata', RETURN: 'Vraćena' };
  const sellDlg = () => {
    const price = input('price', t.price ?? '', { type: 'number', step: '0.01', inputmode: 'decimal' });
    const note = textarea('note', '', { placeholder: 'Kupac, način plaćanja…' });
    return modal('Prodaja gume ' + t.internal_code, [h('p.muted', dims + ' · ' + t.season_label + ' · ' + t.kind_label), field('Cijena (KM)', price), field('Napomena', note)], [{ label: 'Odustani' },
      { label: 'Prodaj', primary: true, onClick: async () => { await POST(`/api/tires/${id}/sell`, { price: price.value, note: note.value }); toast('Prodato'); } }]);
  };
  const returnDlg = () => {
    const price = input('price', t.sold_price ?? '', { type: 'number', step: '0.01' });
    const loc = locationInput(); const note = textarea('note', '', { placeholder: 'Razlog povrata' });
    return modal('Povrat gume ' + t.internal_code, [field('Vraćeni iznos (KM)', price), field('Lokacija (prazno = pult/povrat)', loc), note], [{ label: 'Odustani' },
      { label: 'Vrati na stanje', primary: true, onClick: async () => { await POST(`/api/tires/${id}/return`, { price: price.value, note: note.value, location_code: loc.querySelector('input').value || undefined }); toast('Vraćeno na stanje'); } }]);
  };
  const moveDlg = () => {
    const loc = locationInput();
    return modal('Premjesti gumu', [field('Nova lokacija', loc)], [{ label: 'Odustani' },
      { label: 'Premjesti', primary: true, onClick: async () => { const r = await POST(`/api/tires/${id}/move`, { location_code: loc.querySelector('input').value }); toast('Premješteno: ' + r.location_label); } }]);
  };
  return h('div',
    h('div.art-head', h('button.icon', { onclick: () => history.back(), 'aria-label': 'Nazad' }, '←'), h('span.code', t.internal_code),
      h('div.ttl', h('h1', dims + (t.manufacturer ? ' · ' + t.manufacturer : '')), h('div.muted', [t.season_label, t.kind_label, t.tread_depth != null ? 'gazni sloj ' + tread(t.tread_depth) : null].filter(Boolean).join(', '))),
      h('div', { style: { textAlign: 'right' } }, t.price ? h('div.price', fmtMoney(t.price, t.currency_id)) : h('div.muted', 'Cijena nije unesena'), statusBadge(t.status))),
    toolbarN(4,
      !sold && can('ROLE_SP_SALE', 'ROLE_RIMS_U') ? h('button.primary', { onclick: () => act(sellDlg) }, 'Prodaj') : null,
      sold && can('ROLE_SP_SALE', 'ROLE_RIMS_U') ? h('button.primary', { onclick: () => act(returnDlg) }, 'Povrat') : null,
      !sold && can('ROLE_RIMS_U', 'ROLE_WHS_CLERK', 'ROLE_SP_LOC_U') ? h('button', { onclick: () => act(moveDlg) }, 'Premjesti') : null,
      can('ROLE_RIMS_U') ? h('button', { onclick: () => go(`/gume/${id}/uredi`) }, 'Uredi') : null,
      h('button', { onclick: () => printLabels([{ code: t.internal_code, title: dims + ' ' + (t.manufacturer || ''), sub: t.location_code }]) }, 'Štampaj etiketu'),
      can('ROLE_RIMS_U', 'ROLE_RIMS_D') ? h('button.danger', { onclick: async () => { if (await confirmBox('Obrisati gumu ' + t.internal_code + '?')) { await run(() => DEL('/api/tires/' + id), 'Obrisano'); go('/gume'); } } }, 'Obriši gumu') : null),
    h('div.grid2',
      h('div.card', gallery(t.images, { type: 'TIRE', objectId: id, canEdit: can('ROLE_RIMS_U', 'ROLE_RIMS_C', 'ROLE_USR_LIB_UP'), onChange: refresh })),
      h('div.card', kv([['Šifra', h('span.code', t.internal_code)], ['Status', statusBadge(t.status)],
        ['Dimenzija', dims], ['Sezona', t.season_label], ['Tip', t.kind_label], ['Gazni sloj', tread(t.tread_depth)], ['Proizvođač', t.manufacturer], ['DOT', t.dot],
        ['Lokacija', t.location_id ? h('a', { href: '#/magacin/lokacija/' + t.location_id }, t.location_label) : '—'],
        ['Vozilo', t.vehicle_id ? h('a', { href: '#/vozila/' + t.vehicle_id }, t.vehicle_code + (t.model_label ? ' · ' + t.model_label : '')) : null],
        ['Prodata za', sold ? fmtMoney(t.sold_price) + ' · ' + fmtDT(t.sold_date) : null],
        ['Napomena', t.note], ['Unio', (t.created_by_name || '') + ' · ' + fmtDT(t.created_date)]]))),
    h('div.card', h('h2', 'Istorija'), t.history.length ? h('table.tbl', h('tbody', t.history.map(x => h('tr', h('td', fmtDT(x.created_date)), h('td', ACT[x.action] || x.action, x.code ? ' ' + x.code : ''),
      h('td.n', x.price != null ? fmtMoney(x.price) : ''), h('td.muted', x.user_name || ''), h('td.muted', x.note || ''))))) : empty('Nema promjena')));
});
route('/gume/:id/uredi', async ({ id }) => tireForm(await GET('/api/tires/' + id), {}));

function tireForm(t, query) {
  const isNew = !t; t = t || { season: query.season, vehicle_code: query.vehicle };
  const form = h('form.card', { onsubmit: e => e.preventDefault() });
  const save = async (next) => {
    const x = await run(() => (isNew ? POST('/api/tires', formData(form)) : PUT('/api/tires/' + t.id, formData(form))), 'Sačuvano');
    if (!x) return;
    if (next) { const u = '/gume/nova?' + qs({ season: x.season, vehicle: x.vehicle_code }); if (location.hash === '#' + u) refresh(); else go(u); } else go('/gume/' + x.id);
  };
  clear(form, h('div.grid',
    h('div.field.full', h('span', 'Dimenzija', h('b.req', ' *')),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto 1fr auto 1fr', gap: '8px', alignItems: 'center' } },
        select('width', t.width, asOpts(WIDTHS), { placeholder: 'Širina', 'aria-label': 'Širina' }), h('span.muted', '/'),
        select('profile', t.profile, asOpts(PROFILES), { placeholder: 'Profil', 'aria-label': 'Profil' }), h('span.muted', 'R'),
        select('diameter', t.diameter, diamOpts, { placeholder: 'Prečnik', 'aria-label': 'Prečnik' }))),
    field('Sezona', select('season', t.season, SEASONS, { placeholder: 'Izaberi' }), { req: true }),
    field('Tip', select('kind', t.kind, KINDS, { placeholder: 'Izaberi' }), { req: true }),
    field('Dubina gazne površine (mm)', input('tread_depth', t.tread_depth, { type: 'number', step: '0.5', min: 0, max: 20, inputmode: 'decimal' }), { req: true }),
    field('Proizvođač', select('manufacturer', t.manufacturer, asOpts(MAKERS.includes(t.manufacturer) || !t.manufacturer ? MAKERS : [t.manufacturer, ...MAKERS]), { placeholder: 'Izaberi' })),
    field('DOT', input('dot', t.dot, { maxlength: 12, placeholder: 'npr. 2319', inputmode: 'numeric' })),
    field('Interna šifra vozila', input('vehicle_code', t.vehicle_code, { placeholder: 'npr. 409', inputmode: 'numeric' })),
    field('Cijena (KM)', input('price', t.price, { type: 'number', step: '0.01', inputmode: 'decimal' })),
    isNew ? field('Lokacija', locationInput(), { req: true }) : field('Premjesti na lokaciju', locationInput()),
    field('Napomena', textarea('note', t.note), { full: true })),
    h('div.sticky-actions', h('button', { type: 'button', onclick: () => history.back() }, 'Odustani'),
      isNew ? h('button', { type: 'button', onclick: () => save(true) }, 'Sačuvaj i unesi sljedeću') : null,
      h('button.primary', { type: 'button', onclick: () => save(false) }, 'Sačuvaj')));
  return h('div', h('div.head', h('button.icon', { onclick: () => history.back(), 'aria-label': 'Nazad' }, '←'), h('h1', isNew ? 'Nova guma' : 'Izmjena gume ' + t.internal_code)), form);
}
