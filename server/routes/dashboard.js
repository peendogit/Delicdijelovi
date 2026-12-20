// Početna — widgeti kao u starom programu (zadnji dijelovi, prodati, vraćeni, aktivni nalozi, sadržaj polica)
import { app } from '../router.js';
import { get, all } from '../db.js';
import { can } from '../auth.js';
import { configStr } from '../util.js';
import { assetLabel } from '../whsutil.js';
import { katOne, katFromQ, CAT_EQ } from '../partsearch.js';
import { SALES } from './tires.js';

const IMG = `(SELECT a.id FROM lib_attachment a WHERE a.object_id=p.id AND a.active=1 ORDER BY a.main_picture DESC LIMIT 1) image_id`;

// Teški brojevi (cijela baza) se računaju najviše jednom u minuti
const memo = new Map();
const cached = (key, ms, fn) => { const c = memo.get(key); if (c && Date.now() - c.t < ms) return c.v; const v = fn(); memo.set(key, { t: Date.now(), v }); return v; };
app.get('/api/dashboard', ctx => {
  const u = ctx.user; const out = { widgets: [] };
  if (can(u, 'ROLE_SP_R', 'ROLE_SP')) {
    out.widgets.push({ key: 'last_parts', title: 'Zadnji uneseni dijelovi', rows: all(`SELECT p.id, p.internal_code, p.title, p.price, p.created_date d, cu.full_name user_name, ${IMG}
      FROM spare_part p LEFT JOIN core_user cu ON cu.id=p.created_by_id WHERE +p.active=1 ORDER BY p.created_date DESC LIMIT 10`) });
    out.widgets.push({ key: 'last_sold', title: 'Zadnji prodati dijelovi', rows: all(`SELECT p.id, p.internal_code, p.title, h.the_price price, h.created_date d, cu.full_name user_name, ${IMG}
      FROM spare_part_sale_history h JOIN spare_part p ON p.id=h.part_id LEFT JOIN core_user cu ON cu.id=h.created_by_id WHERE h.status='SOLD' ORDER BY h.created_date DESC LIMIT 10`) });
    out.widgets.push({ key: 'last_returned', title: 'Zadnji vraćeni dijelovi', rows: all(`SELECT p.id, p.internal_code, p.title, h.the_price price, h.created_date d, cu.full_name user_name, ${IMG}
      FROM spare_part_sale_history h JOIN spare_part p ON p.id=h.part_id LEFT JOIN core_user cu ON cu.id=h.created_by_id WHERE h.status='UNSOLD' ORDER BY h.created_date DESC LIMIT 10`) });
  }
  if (can(u, 'ROLE_REQ', 'ROLE_REQ_R', 'ROLE_WHS_CLERK')) {
    out.widgets.push({ key: 'active_req', title: 'Aktivni nalozi', rows: all(`SELECT r.id, r.the_number, r.status, r.urgent, r.shipment, r.created_date d, p.id part_id, p.internal_code, p.title, l.code_extended location_code, cu.full_name user_name
      FROM req r LEFT JOIN spare_part p ON p.id=r.part_id LEFT JOIN whs_ast l ON l.id=coalesce(p.location_id, r.location_id) LEFT JOIN core_user cu ON cu.id=r.created_by_id
      WHERE r.active=1 AND r.status IN ('NEW','PREPARED') ORDER BY r.urgent DESC, r.created_date LIMIT 30`) });
  }
  if (can(u, 'ROLE_WHS_R', 'ROLE_WHS', 'ROLE_WHS_CLERK', 'ROLE_SP_R')) {
    const ids = all("SELECT DISTINCT c.custom_string_1 id, c.title FROM dsh_wdg w JOIN dsh_wdg_conf c ON c.id=w.config_id WHERE w.widget_class LIKE '%WidgetAssets'");
    const fallback = [configStr('WAREHOUSE_DEFAULT_ASSET'), configStr('WAREHOUSE_RETURN_ASSET')].filter(Boolean).map(id => ({ id }));
    for (const a of (ids.length ? ids : fallback)) {
      if (!a.id || !get('SELECT 1 x FROM whs_ast WHERE id=? AND active=1', a.id)) continue;
      const rows = all(`SELECT p.id, p.internal_code, p.title, p.price, p.modified_date d, ${IMG} FROM spare_part p WHERE p.location_id=? AND p.active=1 AND p.status='UNSOLD' ORDER BY p.modified_date DESC LIMIT 50`, a.id);
      const n = get("SELECT count(*) n FROM spare_part WHERE location_id=? AND active=1 AND status='UNSOLD'", a.id).n;
      out.widgets.push({ key: 'asset', asset_id: a.id, title: 'Na lokaciji ' + assetLabel(a.id), count: n, rows });
    }
  }
  // Danas (od ponoći)
  const day = "date('now','localtime')";
  const sold = get(`SELECT count(*) n, coalesce(sum(the_price),0) s FROM ${SALES} WHERE status='SOLD' AND created_date >= ${day}`); // i felne i gume
  const soldY = get(`SELECT coalesce(sum(the_price),0) s FROM ${SALES} WHERE status='SOLD' AND created_date >= date('now','localtime','-1 day') AND created_date < ${day}`);
  out.today = {
    sold_n: sold.n, sold_sum: sold.s, sold_yesterday: soldY.s,
    entered: get(`SELECT count(*) n FROM spare_part WHERE active=1 AND created_date >= ${day}`).n,
    returned: get(`SELECT count(*) n FROM ${SALES} WHERE status='UNSOLD' AND created_date >= ${day}`).n,
    req_new: get("SELECT count(*) n FROM req WHERE active=1 AND status='NEW'").n,
    req_urgent: get("SELECT count(*) n FROM req WHERE active=1 AND status IN ('NEW','PREPARED') AND urgent=1").n,
    quotes: get(`SELECT count(*) n FROM app_part_quote WHERE created_date >= ${day}`).n,
    no_price: cached('no_price', 300000, () => get("SELECT count(*) n FROM spare_part WHERE active=1 AND status='UNSOLD' AND (price IS NULL OR price=0)").n),
  };
  out.counts = cached('counts', 60000, () => ({
    parts: get("SELECT count(*) n FROM spare_part WHERE active=1 AND status='UNSOLD'").n,
    vehicles: get('SELECT count(*) n FROM vehicle WHERE active=1').n,
    rims: get("SELECT count(*) n FROM rims WHERE active=1 AND status='UNSOLD'").n,
    req: get("SELECT count(*) n FROM req WHERE active=1 AND status IN ('NEW','PREPARED')").n,
  }));
  return out;
});

// Globalna pretraga (šifra dijela, felne, vozila, lokacije, broj naloga)
app.get('/api/search', ctx => {
  const q = String(ctx.query.q || '').trim();
  if (!q) return [];
  const U = q.toUpperCase(); const res = [];
  const p = get('SELECT id, internal_code, title, status FROM spare_part WHERE internal_code=? AND active=1', U);
  if (p) res.push({ kind: 'part', id: p.id, label: `${p.internal_code} · ${p.title}`, sub: p.status === 'SOLD' ? 'Prodat' : 'Na stanju' });
  const r = get('SELECT id, internal_code FROM rims WHERE upper(internal_code)=? AND active=1', U);
  if (r) res.push({ kind: 'rims', id: r.id, label: `Felna ${r.internal_code}` });
  const g = /^G\d+$/.test(U) ? get('SELECT id, internal_code, status FROM app_tire WHERE upper(internal_code)=? AND active=1', U) : null;
  if (g) res.push({ kind: 'tire', id: g.id, label: `Guma ${g.internal_code}`, sub: g.status === 'SOLD' ? 'Prodata' : 'Na stanju' });
  if (/^\d+$/.test(q)) {
    const v = get('SELECT id, internal_code, model_id, model_year FROM vehicle WHERE internal_code=? AND active=1', q);
    if (v) res.push({ kind: 'vehicle', id: v.id, label: `Vozilo ${v.internal_code}`, sub: String(v.model_year) });
    const n = get('SELECT id, the_number FROM req WHERE the_number=? AND active=1', q);
    if (n) res.push({ kind: 'req', id: n.id, label: `Nalog #${n.the_number}` });
  }
  for (const a of all(`SELECT a.id, a.code_extended FROM whs_ast a JOIN whs_ast_type t ON t.id=a.ast_type_id WHERE upper(a.code_extended)=? AND a.active=1 LIMIT 5`, U))
    res.push({ kind: 'asset', id: a.id, label: `Lokacija ${a.code_extended}`, sub: assetLabel(a.id) });
  if (can(ctx.user, 'ROLE_SP_R', 'ROLE_SP')) {
    // kataloški broj = tačno taj broj (kao na webshopu): 7P5941591A ne nudi 7P5941591AD/AH/AJ
    const n = katOne(q) || katFromQ(q);
    const l = '%' + q + '%';
    for (const x of n ? all(`SELECT id, internal_code, title FROM spare_part WHERE active=1 AND status='UNSOLD' AND (${CAT_EQ}) ORDER BY created_date DESC LIMIT 8`, n, n)
      : all(`SELECT id, internal_code, title FROM spare_part WHERE active=1 AND status='UNSOLD' AND title LIKE ? ORDER BY created_date DESC LIMIT 8`, l))
      if (!res.find(y => y.id === x.id)) res.push({ kind: 'part', id: x.id, label: `${x.internal_code} · ${x.title}` });
  }
  return res;
});
