import { h, $, clear, state, GET, POST, api, go, currentRoute, can, lookups, toast, route, modal, field, input, run, canScan, scanBarcode, setRenderer } from './lib.js';
import './modules/dashboard.js';
import './modules/parts.js';
import './modules/vehicles.js';
import './modules/rims.js';
import './modules/tires.js';
import './modules/whs.js';
import './modules/req.js';
import './modules/users.js';
import './modules/admin.js';
import './modules/analytics.js';
import './modules/pricing.js';
import './modules/bulk.js';
import './modules/calc.js';
import './modules/demand.js';
import './modules/sales.js';

const app = $('#app');

// Ikonice (tanke linije, 20px)
const S = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  '/': S('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'),
  '/dijelovi': S('<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-2.4 2.4-2.6-.4-.4-2.6z"/>'),
  '/trazeno': S('<path d="M4 5h16M4 10h10M4 15h7"/><circle cx="17" cy="16" r="3"/><path d="M19.2 18.2L21 20"/>'),
  '/lista': S('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".8"/><circle cx="4" cy="12" r=".8"/><circle cx="4" cy="18" r=".8"/>'),
  '/cijene': S('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>'),
  '/prodaja': S('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  '/posiljke': S('<path d="M2 7h11v9H2z"/><path d="M13 10h4l4 4v2h-8z"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>'),
  '/kupci': S('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  '/nalozi': S('<path d="M8 4h8v3H8z"/><path d="M6 5H5v16h14V5h-1"/><path d="M9 12l2 2 4-4"/>'),
  '/vozila': S('<path d="M3 16v-4l2-5h14l2 5v4z"/><path d="M3 12h18"/><circle cx="7" cy="16.5" r="1.8"/><circle cx="17" cy="16.5" r="1.8"/>'),
  '/kalkulator': S('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h1M12 12h1M16 12h0M8 16h1M12 16h1M16 16h0"/>'),
  '/felne': S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.5M12 14.5V21M3 12h6.5M14.5 12H21"/>'),
  '/gume': S('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>'),
  '/magacin': S('<path d="M3 21V9l9-5 9 5v12"/><path d="M7 21v-8h10v8M7 17h10"/>'),
  '/premjestanje': S('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
  '/inventura': S('<path d="M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3"/><path d="M8 12l3 3 5-6"/>'),
  '/analitika': S('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  '/korisnici': S('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.3-5 6.5-5s5.7 1.5 6.5 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.5 5"/>'),
  '/admin': S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  '/profil': S('<circle cx="12" cy="9" r="3.5"/><circle cx="12" cy="12" r="9"/><path d="M6.5 19c1.2-2.3 3.1-3.5 5.5-3.5s4.3 1.2 5.5 3.5"/>'),
  install: S('<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M12 7v7M9 11l3 3 3-3"/>'),
  logout: S('<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4M6 12h10"/>'),
  menu: S('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  scan: S('<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><path d="M8 9v6M11 9v6M14 9v6M17 9v6"/>'),
};
const ic = k => h('span', { html: IC[k] || '' });


const NAV = [
  ['/', '', 'Početna', () => true],
  ['/dijelovi', '', 'Dijelovi', () => can('ROLE_SP_R', 'ROLE_SP')],
  ['/vozila', '', 'Vozila', () => can('ROLE_VEH_R', 'ROLE_VEH')],
  ['/felne', '', 'Felne', () => can('ROLE_RIMS_R', 'ROLE_RIMS')],
  ['/gume', '', 'Gume', () => can('ROLE_RIMS_R', 'ROLE_RIMS')],
  ['sec', 'Prodaja'],
  ['/nalozi', '', 'Nalozi', () => can('ROLE_REQ', 'ROLE_REQ_R', 'ROLE_REQ_C', 'ROLE_REQ_ST', 'ROLE_WHS_CLERK')],
  ['/prodaja', '', 'Otpremnice', () => can('ROLE_SP_SALE', 'ROLE_SP_R')],
  ['/posiljke', '', 'Pošiljke i pouzeće', () => can('ROLE_SP_SALE', 'ROLE_WHS_CLERK')],
  ['/kupci', '', 'Kupci', () => can('ROLE_SP_SALE', 'ROLE_SP_R')],
  ['/trazeno', '', 'Tražili, nismo imali', () => can('ROLE_SP_R', 'ROLE_SP', 'ROLE_REQ_C')],
  ['sec', 'Magacin'],
  ['/magacin', '', 'Lokacije', () => can('ROLE_WHS_R', 'ROLE_WHS', 'ROLE_WHS_CLERK', 'ROLE_SP_LOC_U')],
  ['/premjestanje', '', 'Premještanje', () => can('ROLE_SP_LOC_U', 'ROLE_WHS_CLERK')],
  ['/inventura', '', 'Inventura', () => can('ROLE_SP_LOC_U', 'ROLE_WHS_CLERK', 'ROLE_WHS_R')],
  ['sec', 'Alati'],
  ['/lista', '', 'Pretraga liste brojeva', () => can('ROLE_SP_R', 'ROLE_SP')],
  ['/cijene', '', 'Prijedlozi cijena', () => can('ROLE_SP_U')],
  ['/kalkulator', '', 'Kalkulator otkupa', () => can('ROLE_ANL', 'ROLE_VEH_C', 'ROLE_VEH_U')],
  ['/analitika', '', 'Analitika', () => can('ROLE_ANL')],
  ['sec', 'Podešavanja'],
  ['/korisnici', '', 'Korisnici', () => can('ROLE_USR_R', 'ROLE_USR')],
  ['/admin', '', 'Administracija', () => can('ROLE_SP_ADM', 'ROLE_VEH_ADM', 'ROLE_RIMS_U', 'ROLE_WHS_U', 'ROLE_SUPERADMIN')],
  ['/profil', '', 'Moj profil', () => true],
];
const BNAV = ['/', '/dijelovi', '/vozila', '/nalozi'];

function loginView() {
  const u = input('username', '', { placeholder: 'Korisničko ime / email', autocapitalize: 'none' });
  const p = input('password', '', { type: 'password', placeholder: 'Lozinka' });
  const err = h('div.muted', { style: { color: 'var(--red)', minHeight: '20px' } });
  const quick = h('div');
  GET('/api/auth/quick').then(r => { if (r.enabled) quick.append(h('button', { type: 'button', style: { width: '100%', justifyContent: 'center' },
    onclick: async () => { try { await POST('/api/auth/quick'); await boot(); go('/'); render(); } catch (x) { err.textContent = x.message; } } }, 'Admin')); }).catch(() => {});
  const submit = async e => {
    e.preventDefault(); err.textContent = '';
    try { await POST('/api/auth/login', { username: u.value, password: p.value }); await boot(); go('/'); }
    catch (x) { err.textContent = x.message; }
  };
  clear(app, h('div.login', h('form.card', { onsubmit: submit },
    h('div.brand', h('b', 'Delić'), h('div.muted', { style: { marginTop: '6px' } }, 'Prijava u program za otpad')),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, u, p, err, h('button.primary', { type: 'submit', style: { justifyContent: 'center' } }, 'Prijava'), quick))));
  setTimeout(() => u.focus(), 50);
}

let shell = null;
function buildShell() {
  const side = h('nav.side');
  const bnav = h('nav.bnav');
  const main = h('main.main');
  const res = h('div.combo-list');
  const sInp = h('input', { placeholder: 'Šifra dijela, kataloški broj, P123, broj naloga…', autocomplete: 'off' });
  let t, results = [];
  const openRes = r => { res.style.display = 'none'; sInp.value = ''; sInp.blur(); go({ part: '/dijelovi/', rims: '/felne/', tire: '/gume/', vehicle: '/vozila/', req: '/nalozi/', asset: '/magacin/lokacija/' }[r.kind] + r.id); };
  sInp.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = sInp.value.trim();
      if (q.length < 2) { res.style.display = 'none'; return; }
      results = await GET('/api/search?q=' + encodeURIComponent(q));
      clear(res, results.length ? results.map(r => h('div.combo-item', { onmousedown: e => { e.preventDefault(); openRes(r); } }, r.label, r.sub ? h('small', r.sub) : null))
        : h('div.combo-item', { onmousedown: e => { e.preventDefault(); res.style.display = 'none'; go('/dijelovi?q=' + encodeURIComponent(q)); } }, `Traži „${q}” u dijelovima…`));
      res.style.display = 'block';
    }, 250);
  });
  sInp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); if (results.length === 1) openRes(results[0]); else { res.style.display = 'none'; go('/dijelovi?q=' + encodeURIComponent(sInp.value.trim())); sInp.value = ''; } }
  });
  sInp.addEventListener('blur', () => setTimeout(() => (res.style.display = 'none'), 150));
  const burger = h('button.burger', { 'aria-label': 'Meni', onclick: () => toggleMenu(), html: IC.menu });
  const scanBtn = canScan() ? h('button.burger', { style: { display: 'block' }, title: 'Skeniraj', 'aria-label': 'Skeniraj', html: IC.scan, onclick: async () => {
    const c = await scanBarcode(); if (!c) return;
    const r = await GET('/api/search?q=' + encodeURIComponent(c));
    if (r.length) openRes(r[0]); else toast('Nije pronađeno: ' + c, 'err');
  } }) : null;
  const top = h('header.top', burger, h('a.logo', { href: '#/' }, h('b', 'D'), 'Delić'), h('div.srch', sInp, res), scanBtn,
    h('span.me', { 'data-ini': (state.user.full_name || '?').split(' ').map(w => w[0]).slice(0, 2).join(''), onclick: () => go('/profil') }, state.user.full_name));
  clear(app, top, h('div.layout', side, h('div.side-bg', { onclick: () => closeMenu() }), main), bnav);
  side.addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a) return;
    const href = a.getAttribute('href');
    if (menuEntry && href && href !== '#' && !e.defaultPrevented) { e.preventDefault(); closeMenu(href); } else closeMenu();
  });
  shell = { side, bnav, main };
  renderNav();
}
// Meni (telefon): otvaranje dodaje korak u istoriju, pa dugme Nazad zatvara meni umjesto da ide na prethodni ekran
let menuEntry = false, menuGo = null;
function openMenu() {
  if (!shell || shell.side.classList.contains('open')) return;
  shell.side.classList.add('open');
  history.pushState({ menu: 1 }, ''); menuEntry = true;
}
// zatvori meni; href = ekran na koji se ide (poslije uklanjanja koraka menija iz istorije)
function closeMenu(href) {
  if (!shell) return;
  shell.side.classList.remove('open');
  if (menuEntry) { menuEntry = false; menuGo = href || null; history.back(); }
  else if (href) location.hash = href;
}
function toggleMenu() { if (shell?.side.classList.contains('open')) closeMenu(); else openMenu(); }
window.addEventListener('popstate', () => {
  if (menuEntry) { menuEntry = false; shell?.side.classList.remove('open'); } // Nazad dok je meni otvoren
  if (menuGo) { const g = menuGo; menuGo = null; location.hash = g; }
});
// Prečice na tastaturi: / pretraga, n novi dio, v novo vozilo, Esc zatvara meni
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !shell) return;
  const t = e.target; if (t.closest && t.closest('input, textarea, select, [contenteditable]')) return;
  if (document.querySelector('.modal-bg')) return;
  if (e.key === '/') { e.preventDefault(); document.querySelector('.top .srch input')?.focus(); }
  else if (e.key === 'n' && can('ROLE_SP_C')) go('/dijelovi/novi');
  else if (e.key === 'v' && can('ROLE_VEH_C')) go('/vozila/novo');
  else if (e.key === 'Escape') closeMenu();
});
function renderNav() {
  const path = '/' + ((location.hash.slice(2) || '').split(/[/?]/)[0] || '');
  const items = NAV.filter((n, i) => n[0] === 'sec' ? NAV.slice(i + 1).findIndex(x => x[0] === 'sec') !== 0 && NAV.slice(i + 1).some((x, j, arr) => x[0] !== 'sec' && arr.slice(0, j).every(y => y[0] !== 'sec') && x[3]()) : n[3]());
  clear(shell.side, items.map(n => n[0] === 'sec' ? h('div.navsec', n[1]) : h('a' + (n[0] === path ? '.act' : ''), { href: '#' + n[0] }, ic(n[0]), n[2])),
    !isStandalone() ? h('a', { href: '#', onclick: e => { e.preventDefault(); installApp(); } }, ic('install'), 'Instaliraj aplikaciju') : null,
    h('div.sep'), h('a', { href: '#', onclick: async e => { e.preventDefault(); await POST('/api/auth/logout'); state.user = null; loginView(); } }, ic('logout'), 'Odjava'));
  clear(shell.bnav, BNAV.map(p => NAV.find(n => n[0] === p)).filter(n => n && n[3]()).map(n => h('a' + (n[0] === path ? '.act' : ''), { href: '#' + n[0] }, ic(n[0]), n[2].split(' ')[0])),
    h('a', { href: '#', onclick: e => { e.preventDefault(); toggleMenu(); } }, ic('menu'), 'Meni'));
}

async function render(opts = {}) {
  if (!state.user && state.offline) {
    return clear(app, h('div.login', h('div.card', h('div.brand', h('b', 'DELIĆ')), h('p', { style: { textAlign: 'center' } }, '📶 Nema interneta.'),
      h('p.muted', { style: { textAlign: 'center' } }, 'Program radi sa podacima na serveru, pa treba veza. Provjerite WiFi ili mobilne podatke.'),
      h('button.primary', { style: { width: '100%' }, onclick: async () => { await boot(); render(); } }, 'Pokušaj ponovo'))));
  }
  if (!state.user) return loginView();
  if (!shell) buildShell();
  renderNav();
  const m = currentRoute();
  const main = shell.main;
  if (!m) { clear(main, h('div.empty', 'Stranica ne postoji')); return; }
  try {
    if (!opts.keepScroll) document.querySelectorAll('.modal-bg').forEach(m => m.remove()); // prelazak na drugi ekran zatvara otvorene prozore
    const y = window.scrollY;
    if (!opts.keepScroll) clear(main, h('div.loading', 'Učitavam…'));
    const out = await m.r.render(m.params, m.query, main);
    if (out instanceof Node) clear(main, out);
    window.scrollTo(0, opts.keepScroll ? y : 0);
  } catch (e) {
    clear(main, h('div.card', h('h2', 'Greška'), h('p', e.message)));
  }
}

// Moj profil
route('/profil', () => {
  const u = state.user;
  const op = input('old_password', '', { type: 'password' }), np = input('new_password', '', { type: 'password' });
  return h('div',
    h('div.head', h('h1', 'Moj profil')),
    h('div.card', h('h2', u.full_name), h('p.muted', u.username), h('p', 'Profili: ', h('span.muted', (u.profiles || []).join(', ') || '—')), u.superadmin ? h('p', h('span.badge.green', 'Superadmin — sva prava')) : null),
    h('div.card', h('h2', 'Promjena lozinke'), h('div.grid', field('Stara lozinka', op), field('Nova lozinka', np)),
      h('div', { style: { marginTop: '10px' } }, h('button.primary', { onclick: () => run(() => POST('/api/auth/password', { old_password: op.value, new_password: np.value }), 'Lozinka promijenjena') }, 'Sačuvaj'))));
});

async function boot() {
  state.offline = false;
  try { state.user = await GET('/api/auth/me'); } catch (e) { state.user = null; state.offline = !navigator.onLine || /interneta/.test(e.message); }
  if (state.user) await lookups();
  shell = null;
}

window.addEventListener('hashchange', () => render());

// ---------- Instalacija na telefon (PWA) ----------
let installEvt = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  // nova verzija programa je stigla u pozadini → ponudi osvježavanje
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.type !== 'update' || document.getElementById('upd')) return;
    document.body.append(h('div.toast.show', { id: 'upd', style: { cursor: 'pointer' }, onclick: () => location.reload() }, '🔄 Nova verzija programa — dodirnite za osvježavanje'));
  });
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (shell) renderNav(); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('Aplikacija je instalirana'); if (shell) renderNav(); });
window.addEventListener('offline', () => toast('Nema interneta', 'err'));
window.addEventListener('online', () => toast('Internet je ponovo tu'));
export async function installApp() {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; renderNav(); return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  modal('Instalacija na telefon', [
    !isSecureContext ? h('p', { style: { color: 'var(--red)' } }, 'Aplikacija se može instalirati samo preko https adrese (npr. https://dijelovi2.delicauto.com), ne preko IP adrese.') : null,
    ios ? h('p', 'iPhone: u Safariju dodirnite dugme Dijeli (□↑) pa „Dodaj na početni ekran”.')
      : h('p', 'Android: u Chromeu otvorite meni ⋮ pa „Instaliraj aplikaciju” (ili „Dodaj na početni ekran”).'),
  ], [{ label: 'Zatvori' }]);
}
setRenderer(render);
await boot();
if (state.user && location.hash === '#/prijava') location.hash = '#/';
render();
