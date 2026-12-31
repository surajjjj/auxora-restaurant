/* Auxora Restaurant OS — React (CDN + htm, no bundler) */
const { useState, useEffect, useRef, useCallback } = React;
const html = htm.bind(React.createElement);
const $root = ReactDOM.createRoot(document.getElementById('root'));

let TOKEN = localStorage.getItem('ax_restro_tok') || '';
const setToken = t => { TOKEN = t || ''; t ? localStorage.setItem('ax_restro_tok', t) : localStorage.removeItem('ax_restro_tok'); };

async function api(name, body) {
  if (window.AxOffline) return AxOffline.call(name, body || {}, () => netApi(name, body));
  return netApi(name, body);
}
async function netApi(name, body) {
  const r = await fetch('/api/' + name, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(TOKEN ? { Authorization: 'Bearer ' + TOKEN } : {}) },
    body: JSON.stringify(body || {})
  });
  let j = {}; try { j = await r.json(); } catch (e) {}
  if (!r.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
const money = n => { const v = Math.round((+n || 0) * 100) / 100; return (v < 0 ? '-₹' : '₹') + Math.abs(v).toLocaleString('en-IN', Number.isInteger(v) ? {} : { minimumFractionDigits: 2 }); };
const NAV = [
  ['dashboard', 'Dashboard', '▦'], ['pos', 'POS / Billing', '🧾'], ['floor', 'Floor & Tables', '🍽'],
  ['kds', 'Kitchen (KDS)', '👨‍🍳'], ['online', 'Online Orders', '🛵'], ['reservations', 'Bookings', '📅'], ['menu', 'Menu', '📋'],
  ['inventory', 'Inventory', '📦'], ['purchase', 'Purchase', '🚚'], ['finance', 'Finance', '💰'],
  ['orders', 'Orders', '🧮'], ['dayclose', 'Day Close & Shift', '🌙'], ['gst', 'GST Report', '🏛'], ['reports', 'Reports', '📈'], ['marketing', 'Marketing', '📣'],
  ['customers', 'Customers', '👥'], ['offers', 'Points & Coupons', '🎁'], ['ai', 'AI Insights', '✨'], ['team', 'Team & Roles', '👤'], ['settings', 'Settings', '⚙']
];

/* ---------- roles / access ---------- */
const ROLE_PAGES = {
  owner: ['*'], manager: ['*'],
  cashier: ['dashboard', 'pos', 'floor', 'orders', 'online', 'customers', 'reservations', 'dayclose'],
  captain: ['pos', 'floor', 'reservations'],
  kitchen: ['kds'],
  store: ['inventory', 'purchase']
};
const ROLE_LABELS = { owner: 'Owner', manager: 'Manager', cashier: 'Cashier', captain: 'Captain', kitchen: 'Kitchen', store: 'Store' };
function allowedPages(user) {
  const ALL = NAV.map(n => n[0]);
  if (!user) return ALL;
  let acc = user.access; if (typeof acc === 'string') { try { acc = JSON.parse(acc); } catch (e) { acc = null; } }
  if (!acc || !acc.length) acc = ROLE_PAGES[user.role] || ['*'];
  if (acc.includes('*')) return ALL;
  const set = acc.slice(); if (set.includes('floor')) set.push('reservations'); if (user.role === 'cashier') set.push('dayclose');
  if (!set.includes('settings') && (user.role === 'owner' || user.role === 'manager')) set.push('settings');
  return set;
}

/* ---------- printing (80mm thermal, via hidden iframe) ---------- */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
function printDoc(inner) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"><style>'
    + '@page{size:80mm auto;margin:0}*{margin:0;padding:0;box-sizing:border-box}'
    + 'body{width:80mm;font-family:"Courier New",monospace;color:#000;padding:4mm 3mm;font-size:12px;line-height:1.35}'
    + '.c{text-align:center}.b{font-weight:700}.lg{font-size:15px}.sm{font-size:11px}'
    + 'hr{border:0;border-top:1px dashed #000;margin:5px 0}'
    + 'table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:1px 0}.rowr{text-align:right}'
    + '</style></head><body>' + inner + '</body></html>');
  d.close();
  const w = f.contentWindow;
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) {} setTimeout(() => f.remove(), 2000); }, 400);
}
function billHTML(b) {
  const o = b.order, it = o.items || [];
  const rows = it.map(l => `<tr><td>${esc(l.name)}${l.variation ? ' · ' + esc(l.variation) : ''}<br><span class="sm">${l.qty} × ${money(l.price)}</span></td><td class="rowr">${money(l.amount)}</td></tr>`).join('');
  const pay = (o.payments || []).map(p => `<tr><td>${esc((p.mode || '').toUpperCase())}</td><td class="rowr">${money(p.amount)}</td></tr>`).join('');
  return `<div class="c b lg">${esc(b.org.name || 'Restaurant')}</div>`
    + (b.org.address ? `<div class="c sm">${esc(b.org.address)}</div>` : '')
    + (b.org.phone ? `<div class="c sm">Ph: ${esc(b.org.phone)}</div>` : '')
    + (b.gstin ? `<div class="c sm">GSTIN: ${esc(b.gstin)}</div>` : '')
    + `<hr><div class="sm">Bill: ${esc(o.code)}${b.table ? ' · ' + esc(b.table) : ''} · ${esc(o.type)}<br>${esc((o.created_at || '').slice(0, 16).replace('T', ' '))}</div><hr>`
    + `<table>${rows}</table><hr>`
    + `<table><tr><td>Subtotal</td><td class="rowr">${money(o.subtotal)}</td></tr>`
    + (+o.discount > 0 ? `<tr><td>Discount</td><td class="rowr">-${money(o.discount)}</td></tr>` : '')
    + (+o.packaging > 0 ? `<tr><td>Packaging</td><td class="rowr">${money(o.packaging)}</td></tr>` : '')
    + (+o.delivery > 0 ? `<tr><td>Delivery</td><td class="rowr">${money(o.delivery)}</td></tr>` : '')
    + (+b.cgst > 0 ? `<tr><td>CGST ${b.tax_rate / 2}%</td><td class="rowr">${money(b.cgst)}</td></tr><tr><td>SGST ${b.tax_rate / 2}%</td><td class="rowr">${money(b.sgst)}</td></tr>` : '')
    + `</table><hr><table><tr><td class="b lg">TOTAL</td><td class="rowr b lg">${money(o.total)}</td></tr></table>`
    + (pay ? `<hr><table>${pay}</table>` : '')
    + (+o.points_earned > 0 ? `<div class="c sm">Points earned: ${o.points_earned}</div>` : '')
    + `<hr><div class="c sm">${esc(b.print_footer || 'Thank you!')}</div>`;
}
async function printBill(orderId) { try { const b = await api('bill', { id: orderId }); await printOut('bill', () => billHTML(b), () => escBill(b)); } catch (e) { alert('Print failed: ' + e.message); } }
function kotHTML(order, items, kotNo, tableName) {
  const rows = (items || []).map(l => `<tr><td class="b">${l.qty}×</td><td class="b">${esc(l.name)}${l.variation ? ' · ' + esc(l.variation) : ''}${l.note ? '<br><span class="sm">' + esc(l.note) + '</span>' : ''}</td></tr>`).join('');
  return `<div class="c b lg">KITCHEN — KOT${kotNo ? ' #' + kotNo : ''}</div>`
    + `<div class="c sm">${esc(order.code)} · ${esc(order.type)}${tableName ? ' · ' + esc(tableName) : ''}</div>`
    + `<div class="c sm">${new Date().toLocaleTimeString()}</div><hr><table>${rows}</table><hr><div class="c">** send to kitchen **</div>`;
}

/* ---------- UPI QR ---------- */
function upiLink(pa, pn, am, tn) { return 'upi://pay?pa=' + encodeURIComponent(pa) + '&pn=' + encodeURIComponent(pn || '') + '&am=' + encodeURIComponent(am) + '&cu=INR' + (tn ? '&tn=' + encodeURIComponent(tn) : ''); }
function QR({ text, size }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return; ref.current.innerHTML = '';
    try { const qr = qrcode(0, 'M'); qr.addData(text); qr.make(); ref.current.innerHTML = qr.createImgTag(4, 0); const img = ref.current.querySelector('img'); if (img) { img.style.width = (size || 210) + 'px'; img.style.height = (size || 210) + 'px'; } }
    catch (e) { ref.current.textContent = 'QR unavailable'; }
  }, [text, size]);
  return html`<div ref=${ref} style="display:flex;justify-content:center"></div>`;
}

/* ---------- small UI ---------- */
function Modal({ title, onClose, children, footer }) {
  return html`<div class="ov" onClick=${onClose}><div class="modal" onClick=${e => e.stopPropagation()}>
    <div class="mh"><h3>${title}</h3><button class="btn sm ghost" onClick=${onClose}>✕</button></div>
    <div class="mb">${children}</div>${footer && html`<div class="mf">${footer}</div>`}
  </div></div>`;
}
function Field({ label, ...p }) { return html`<div class="field"><label>${label}</label><input ...${p}/></div>`; }
function Spin() { return html`<div class="spin"></div>`; }
function Empty({ icon, text }) { return html`<div class="empty"><div class="ic">${icon}</div>${text}</div>`; }

/* ---------- Auth ---------- */
function Setup({ onDone }) {
  const [f, setF] = useState({ business: '', name: '', email: '', pass: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(''); try { const r = await api('setup', f); setToken(r.token); onDone(); } catch (e) { setErr(e.message); setBusy(false); } };
  return html`<div class="auth"><div class="box">
    <div class="brand"><span class="side-dot" style="width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--saffron),var(--amber));display:grid;place-items:center;color:#2c1620">A</span> Auxora Restaurant OS</div>
    <div class="sub">Set up your restaurant — create the owner account.</div>
    ${err && html`<div style="color:var(--bad);font-size:13px;margin-bottom:10px">${err}</div>`}
    <${Field} label="Restaurant name" value=${f.business} onInput=${e => setF({ ...f, business: e.target.value })}/>
    <${Field} label="Your name" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/>
    <${Field} label="Email" type="email" value=${f.email} onInput=${e => setF({ ...f, email: e.target.value })}/>
    <${Field} label="Password" type="password" value=${f.pass} onInput=${e => setF({ ...f, pass: e.target.value })}/>
    <button class="btn primary" style="width:100%;justify-content:center;margin-top:6px" disabled=${busy} onClick=${go}>${busy ? 'Creating…' : 'Create & Enter'}</button>
  </div></div>`;
}
function Login({ onDone, onDemo }) {
  const [f, setF] = useState({ email: '', pass: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(''); try { const r = await api('login', f); setToken(r.token); onDone(); } catch (e) { setErr(e.message); setBusy(false); } };
  return html`<div class="auth"><div class="box">
    <div class="brand"><span style="width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--saffron),var(--amber));display:grid;place-items:center;color:#2c1620">A</span> Auxora Restaurant OS</div>
    <div class="sub">Sign in to your dashboard.</div>
    ${err && html`<div style="color:var(--bad);font-size:13px;margin-bottom:10px">${err}</div>`}
    <${Field} label="Email" type="email" value=${f.email} onInput=${e => setF({ ...f, email: e.target.value })} onKeyDown=${e => e.key === 'Enter' && go()}/>
    <${Field} label="Password" type="password" value=${f.pass} onInput=${e => setF({ ...f, pass: e.target.value })} onKeyDown=${e => e.key === 'Enter' && go()}/>
    <button class="btn primary" style="width:100%;justify-content:center" disabled=${busy} onClick=${go}>${busy ? 'Signing in…' : 'Sign in'}</button>
    ${onDemo && html`<button class="btn ghost" style="width:100%;justify-content:center;margin-top:10px" onClick=${onDemo}>Explore demo</button>`}
  </div></div>`;
}

/* ---------- Dashboard ---------- */
function Dashboard() {
  const [d, setD] = useState(null);
  useEffect(() => { api('dashboard').then(setD).catch(() => {}); }, []);
  if (!d) return html`<${Spin}/>`;
  const S = [
    ['Today sales', money(d.today_sales), d.today_orders + ' orders', '#eafaf0', '💰'],
    ['Open orders', d.open_orders, 'running now', '#fff4e5', '🧾'],
    ['Orders today', d.today_orders, 'paid', '#eef2ff', '📦'],
    ['Avg bill', money(d.today_orders ? d.today_sales / d.today_orders : 0), 'per order', '#f5f0ff', '📊']
  ];
  return html`<div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
      ${S.map(s => html`<div class="card stat"><div class="ic" style="background:${s[3]}">${s[4]}</div><div class="lbl">${s[0]}</div><div class="val">${s[1]}</div><div class="sub">${s[2]}</div></div>`)}
    </div>
    <div class="grid" style="grid-template-columns:1.4fr 1fr;margin-top:16px">
      <div class="card"><div class="pad"><div class="sectionttl">Recent orders</div></div>
        <table><thead><tr><th>Code</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>
          ${(d.recent || []).map(o => html`<tr><td style="font-weight:600">${o.code}</td><td>${o.type}</td><td>${money(o.total)}</td><td><span class="tag ${o.status}">${o.status}</span></td></tr>`)}
          ${!d.recent.length && html`<tr><td colspan="4"><${Empty} icon="📭" text="No orders yet"/></td></tr>`}
        </tbody></table></div>
      <div class="card"><div class="pad"><div class="sectionttl">Top items today</div>
        ${(d.top_items || []).map(t => html`<div style="display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #f3ece4"><span style="font-weight:600">${t.name}</span><span style="color:var(--muted)">${t.q} sold</span></div>`)}
        ${!d.top_items.length && html`<${Empty} icon="🍲" text="No sales yet"/>`}
      </div></div>
    </div>
  </div>`;
}

/* ---------- POS ---------- */
function POS({ ctx }) {
  const [menu, setMenu] = useState(null);
  const [cat, setCat] = useState(0);
  const [order, setOrder] = useState(null);
  const [type, setType] = useState('dinein');
  const [tables, setTables] = useState([]);
  const [tableId, setTableId] = useState(ctx.posTable || 0);
  const [payOpen, setPayOpen] = useState(false);
  const [paySub, setPaySub] = useState(null);
  const [chOpen, setChOpen] = useState(false);
  const [picker, setPicker] = useState(null);
  const [more, setMore] = useState(''); const [cust, setCust] = useState(null); const [cartUp, setCartUp] = useState(false);
  const [upiInfo, setUpiInfo] = useState({ upi_id: '', payee: '' });

  const load = useCallback(async () => {
    const m = await api('menu'); setMenu(m); if (m.categories[0]) setCat(c => c || m.categories[0].id);
    const f = await api('floor'); setTables(f.tables);
    try { const s = await api('settings'); const sv = {}; (s.settings || []).forEach(x => { try { sv[x.skey] = JSON.parse(x.val); } catch (e) {} }); setUpiInfo({ upi_id: sv.upi_id || '', payee: sv.payee_name || (s.org && s.org.name) || '' }); } catch (e) {}
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (ctx.posTable) { setType('dinein'); openFor(ctx.posTable).catch(e => alert(e.message)); ctx.posTable = 0; } else if (ctx.posOrder) { api('order_get', { id: ctx.posOrder }).then(r => { setOrder(r.order); setTableId(+r.order.table_id || 0); setType(['takeaway', 'delivery'].includes(r.order.type) ? r.order.type : 'dinein'); }).catch(e => alert(e.message)); ctx.posOrder = 0; } }, []);

  const cur = useRef(null); cur.current = order; const line = useRef(Promise.resolve()); // quick taps go one after another
  async function ensureOrder() {
    const order = cur.current; if (order && order.status === 'open') return order;
    const r = await api('order_open', { type, table_id: type === 'dinein' ? tableId : 0 });
    cur.current = r.order; setOrder(r.order); return r.order;
  }
  async function openFor(tid) { setCust(null); setTableId(tid); const r = await api('order_open', { type: 'dinein', table_id: tid }); setOrder(r.order); }
  const addDirect = (...a) => { line.current = line.current.then(() => addNow(...a)); };
  async function addNow(item, variation, addons) {
    try { const o = await ensureOrder(); const r = await api('order_add_item', { order_id: o.id, item_id: item.id, variation: variation || '', addons: addons || [] }); setOrder(x => ({ ...x, ...r.order })); }
    catch (e) { alert(e.message); }
  }
  function add(item) {
    const hasVar = (item.variations || []).length;
    const hasAdd = (item.addon_groups || []).length;
    if (hasVar || hasAdd) setPicker(item); else addDirect(item);
  }
  async function qty(row, nq) { try { const r = await api('order_item_qty', { item_row_id: row.id, qty: nq }); setOrder(r.order); } catch (e) { alert(e.message); } }
  const tblName = () => (tables.find(t => t.id === (order && order.table_id)) || {}).name || '';
  async function kot() {
    try {
      const newItems = ((order && order.items) || []).filter(l => l.status === 'new');
      const r = await api('order_kot', { order_id: order.id });
      if (newItems.length) printOut('kot', () => kotHTML(order, newItems, r.kot, tblName()), () => escKot(order, newItems, r.kot, tblName()));
      const g = await api('order_get', { id: order.id }); setOrder(g.order);
    } catch (e) { alert(e.message); }
  }
  async function finalizePay(mode) {
    try { const oid = order.id; await api('order_pay', { order_id: oid, mode }); const tid = order.table_id; setPayOpen(false); setPaySub(null); setOrder(null); setCust(null); setCartUp(false); setTimeout(() => printBill(oid), 300); await load(); const f = await api('floor'); const t = f.tables.find(x => x.id === tid); if (t && t.open_order) { const g = await api('order_get', { id: t.open_order }); setOrder(g.order); } }
    catch (e) { alert(e.message); }
  }
  function pay(mode) { if (mode === 'upi') setPaySub('upi'); else finalizePay(mode); }

  if (!menu) return html`<${Spin}/>`;
  const items = menu.items.filter(i => !cat || i.cat_id === cat);
  const lines = order ? order.items || [] : [];
  return html`<div class="pos">
    <div class="menu">
      <div style="display:flex;gap:10px;margin-bottom:14px;align-items:center">
        ${['dinein', 'takeaway', 'delivery'].map(t => html`<button class="btn sm ${type === t ? 'plum' : ''}" onClick=${() => { if (t !== type) { setType(t); setTableId(0); setOrder(null); setCust(null); } }}>${t === 'dinein' ? 'Dine-in' : t === 'takeaway' ? 'Takeaway' : 'Delivery'}</button>`)}
        ${type === 'dinein' && html`<select class="btn sm" value=${tableId} onChange=${e => { const v = +e.target.value; if (v) openFor(v).catch(x => alert(x.message)); else { setTableId(0); setOrder(null); } }} style="min-width:120px">
          <option value="0">Pick table…</option>${tables.map(t => html`<option value=${t.id}>${t.name}</option>`)}</select>`}
      </div>
      <div class="cats">
        <button class=${!cat ? 'on' : ''} onClick=${() => setCat(0)}>All</button>
        ${menu.categories.map(c => html`<button class=${cat === c.id ? 'on' : ''} onClick=${() => setCat(c.id)}>${c.name}</button>`)}
      </div>
      <div class="items">
        ${items.map(i => html`<div class="mitem ${i.veg ? '' : 'nv'}" onClick=${() => add(i)}>
          <div class="vd"><b></b></div><div class="nm">${i.name}</div><div class="pr">${money(i.price)}</div></div>`)}
        ${!items.length && html`<${Empty} icon="📋" text="No items — add some in Menu"/>`}
      </div>
    </div>
    <button class="cartbar" onClick=${() => setCartUp(true)}><span>${lines.reduce((s, l) => s + +l.qty, 0)} item(s)</span><b>${money(order ? order.total : 0)} · View bill</b></button>
    <div class=${'cart' + (cartUp ? ' up' : '')}>
      <div class="ch"><button class="btn sm ghost cartclose" onClick=${() => setCartUp(false)}>‹ Menu</button><b style="font-size:15px">${order ? order.code : 'New order'}</b><span class="sp" style="flex:1"></span><span class="chip">${type}</span></div>
      <div class="lines">
        ${!lines.length && html`<${Empty} icon="🛒" text="Tap items to add"/>`}
        ${lines.map(l => html`<div class="cline"><div class="nm">${l.name}${l.variation ? ' · ' + l.variation : ''}<div style="font-size:12px;color:var(--muted)">${money(l.price)}</div></div>
          <div class="qty"><button onClick=${() => qty(l, l.qty - 1)}>−</button><span>${l.qty}</span><button onClick=${() => qty(l, l.qty + 1)}>+</button></div>
          <div style="width:64px;text-align:right;font-weight:700">${money(l.amount)}</div></div>`)}
      </div>
      ${order && html`<div class="sum">
        <div class="r"><span>Subtotal</span><span>${money(order.subtotal)}</span></div>
        ${+order.discount > 0 && html`<div class="r"><span>Discount${order.coupon_code ? ' · ' + order.coupon_code : ''}${+order.points_used ? ' · ' + order.points_used + ' pts' : ''}</span><span>−${money(order.discount)}</span></div>`}
        ${+order.packaging > 0 && html`<div class="r"><span>Packaging</span><span>${money(order.packaging)}</span></div>`}
        ${+order.delivery > 0 && html`<div class="r"><span>Delivery</span><span>${money(order.delivery)}</span></div>`}
        <div class="r"><span>Tax</span><span>${money(order.tax)}</span></div>
        <div class="r tot"><span>Total</span><span>${money(order.total)}</span></div>
      </div>`}
      ${order && lines.length > 0 && html`<div class="tools">
        <button onClick=${() => setMore('cust')}>👤 ${cust ? cust.name + ' · ' + cust.points + ' pts' : 'Customer & offers'}</button>
        <button onClick=${() => setMore('split')}>✂ Split</button>
        <button onClick=${() => setMore('move')}>⇄ Table</button></div>`}
      <div class="acts">
        <button class="btn" disabled=${!order || !lines.length} onClick=${() => setChOpen(true)}>Charges</button>
        <button class="btn plum" disabled=${!order || !lines.length} onClick=${kot}>KOT</button>
        <button class="btn primary" disabled=${!order || !lines.length} onClick=${() => setPayOpen(true)}>Pay</button>
      </div>
    </div>
    ${payOpen && html`<${Modal} title=${(paySub === 'upi' ? 'UPI / QR — ' : 'Take payment — ') + money(order.total)} onClose=${() => { setPayOpen(false); setPaySub(null); }}>
      ${paySub === 'upi' ? html`<div style="text-align:center">
        ${upiInfo.upi_id ? html`<${QR} text=${upiLink(upiInfo.upi_id, upiInfo.payee, order.total, order.code)}/>
          <div style="margin-top:8px;font-weight:700">${upiInfo.payee || ''}</div>
          <div style="color:var(--muted);font-size:13px">${upiInfo.upi_id}</div>
          <div style="color:var(--muted);font-size:13px;margin:6px 0 14px">Scan with any UPI app · ${money(order.total)}</div>`
        : html`<div style="color:var(--bad);margin:10px 0 16px">Add your UPI ID in Settings → Payments to show a QR. You can still mark it paid.</div>`}
        <div style="display:flex;gap:10px">
          <button class="btn" style="flex:1;justify-content:center" onClick=${() => setPaySub(null)}>Back</button>
          <button class="btn primary" style="flex:2;justify-content:center" onClick=${() => finalizePay('upi')}>Payment received ✓</button>
        </div></div>`
      : html`<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        ${['cash', 'upi', 'card', 'wallet'].map(m => html`<button class="btn primary" style="padding:18px;justify-content:center;font-size:15px" onClick=${() => pay(m)}>${m === 'upi' ? 'UPI / QR' : m.toUpperCase()}</button>`)}
      </div>`}
    </${Modal}>`}
    ${more === 'cust' && html`<${OfferBox} order=${order} cust=${cust} setCust=${setCust} onOrder=${setOrder} onClose=${() => setMore('')}/>`}
    ${more === 'split' && html`<${SplitBox} order=${order} onDone=${o => { setOrder(o); setMore(''); }} onClose=${() => setMore('')}/>`}
    ${more === 'move' && html`<${MoveBox} order=${order} onDone=${o => { setOrder(o); setTableId(o.table_id); setType('dinein'); setMore(''); load(); }} onClose=${() => setMore('')}/>`}
    ${chOpen && html`<${Charges} order=${order} onClose=${() => setChOpen(false)} onSaved=${o => { setOrder(o); setChOpen(false); }}/>`}
    ${picker && html`<${PosPicker} item=${picker} groups=${(menu.addon_groups || []).filter(g => (picker.addon_groups || []).includes(g.id))} onClose=${() => setPicker(null)} onAdd=${(v, a) => { addDirect(picker, v, a); setPicker(null); }}/>`}
  </div>`;
}
function PosPicker({ item, groups, onClose, onAdd }) {
  const [v, setV] = useState((item.variations || [])[0] ? item.variations[0].name : '');
  const [sel, setSel] = useState({});
  const toggle = (g, a) => { const cur = sel[g.id] || []; const has = cur.find(x => x.name === a.name); let nx; if (has) nx = cur.filter(x => x.name !== a.name); else nx = (g.max_pick === 1 ? [a] : [...cur, a]); setSel({ ...sel, [g.id]: nx }); };
  const addons = Object.values(sel).flat();
  const base = v && item.variations.find(x => x.name === v) ? +item.variations.find(x => x.name === v).price : +item.price;
  const total = base + addons.reduce((s, a) => s + (+a.price || 0), 0);
  return html`<${Modal} title=${item.name} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${() => onAdd(v, addons)}>Add · ${money(total)}</button>`}>
    ${(item.variations || []).length ? html`<div class="sectionttl">Variation</div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">${item.variations.map(x => html`<button class="btn sm ${v === x.name ? 'plum' : ''}" onClick=${() => setV(x.name)}>${x.name} · ${money(x.price)}</button>`)}</div>` : ''}
    ${groups.map(g => html`<div><div class="sectionttl">${g.name}</div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">${(g.addons || []).map(a => html`<button class="btn sm ${(sel[g.id] || []).find(x => x.name === a.name) ? 'plum' : ''}" onClick=${() => toggle(g, a)}>${a.name}${+a.price ? ' +' + money(a.price) : ''}</button>`)}</div></div>`)}
  </${Modal}>`;
}
function Charges({ order, onClose, onSaved }) {
  const [f, setF] = useState({ discount: order.manual_disc == null ? order.discount : order.manual_disc, discount_reason: order.discount_reason || '', packaging: order.packaging, delivery: order.delivery });
  const save = async () => { try { const r = await api('order_charges', { order_id: order.id, ...f }); onSaved({ ...order, ...r.order }); } catch (e) { alert(e.message); } };
  return html`<${Modal} title="Charges & discount" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Apply</button>`}>
    <div class="row"><${Field} label="Discount ₹" type="number" value=${f.discount} onInput=${e => setF({ ...f, discount: e.target.value })}/><${Field} label="Reason" value=${f.discount_reason} onInput=${e => setF({ ...f, discount_reason: e.target.value })}/></div>
    <div class="row"><${Field} label="Packaging ₹" type="number" value=${f.packaging} onInput=${e => setF({ ...f, packaging: e.target.value })}/><${Field} label="Delivery ₹" type="number" value=${f.delivery} onInput=${e => setF({ ...f, delivery: e.target.value })}/></div>
  </${Modal}>`;
}

/* ---------- Floor ---------- */
function Floor({ go }) {
  const [d, setD] = useState(null);
  const load = () => api('floor').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return html`<${Spin}/>`;
  const byArea = {}; d.tables.forEach(t => { (byArea[t.area_id] = byArea[t.area_id] || []).push(t); });
  return html`<div>
    ${!d.tables.length && html`<${Empty} icon="🍽" text="No tables yet — add areas & tables in Settings"/>`}
    ${d.areas.map(a => html`<div style="margin-bottom:22px"><div class="sectionttl">${a.name}</div>
      <div class="tables">${(byArea[a.id] || []).map(t => html`<div class="tbl ${t.status}" onClick=${() => go('pos', { posTable: t.id })}>
        <div class="nm">${t.name}</div><div class="st">${t.status === 'running' ? money(t.running || 0) + (t.bills > 1 ? ' · ' + t.bills + ' bills' : '') : t.seats + ' seats · free'}</div></div>`)}</div></div>`)}
  </div>`;
}

/* ---------- KDS ---------- */
function KDS() {
  const [d, setD] = useState(null);
  const load = () => api('kds').then(setD).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);
  if (!d) return html`<${Spin}/>`;
  const doneItem = async (row) => { await api('kds_item', { item_row_id: row.id, status: row.status === 'ready' ? 'cooking' : 'ready' }); load(); };
  const doneKot = async (k) => { await api('kds_done', { kot_id: k.id }); load(); };
  if (!d.kots.length) return html`<${Empty} icon="👨‍🍳" text="No active kitchen tickets"/>`;
  return html`<div class="kds">${d.kots.map(k => html`<div class="ticket">
    <div class="th"><span>KOT #${k.number} · ${k.order_code}</span><span style="font-size:12px;opacity:.85">${k.type}</span></div>
    ${(k.items || []).map(it => html`<div class="ti ${it.status === 'ready' ? 'ready' : ''}" onClick=${() => doneItem(it)}>
      <span>${it.qty}× ${it.name}${it.variation ? ' · ' + it.variation : ''}${it.note ? html`<div style="font-size:12px;color:var(--muted)">${it.note}</div>` : ''}</span>
      <span>${it.status === 'ready' ? '✓' : '○'}</span></div>`)}
    <div class="tf"><button class="btn primary sm" style="width:100%;justify-content:center" onClick=${() => doneKot(k)}>Mark all ready</button></div>
  </div>`)}</div>`;
}

/* ---------- Menu ---------- */
function Menu({ org }) {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null); const [catEdit, setCatEdit] = useState(null); const [addonMgr, setAddonMgr] = useState(false);
  const load = () => api('menu').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return html`<${Spin}/>`;
  const del = async (i) => { if (confirm('Delete ' + i.name + '?')) { try { await api('item_delete', { id: i.id }); load(); } catch (e) { alert(e.message); } } };
  const toggle = async (i) => { try { await api('item_toggle', { id: i.id }); load(); } catch (e) { alert(e.message); } };
  return html`<div>
    <div style="display:flex;gap:10px;margin-bottom:16px"><button class="btn" onClick=${() => setCatEdit({})}>+ Category</button><button class="btn" onClick=${() => setAddonMgr(true)}>Add-on groups</button><button class="btn ghost" onClick=${() => window.open('/menu.html', '_blank')}>📱 QR menu</button><span style="flex:1"></span><button class="btn primary" onClick=${() => setEdit({ veg: 1, available: 1 })}>+ Add Item</button></div>
    ${d.categories.map(c => html`<div style="margin-bottom:20px"><div class="sectionttl">${c.name}</div><div class="card"><table>
      <thead><tr><th>Item</th><th>Price</th><th>Type</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead><tbody>
      ${d.items.filter(i => i.cat_id === c.id).map(i => html`<tr>
        <td style="font-weight:600">${i.name}</td><td>${money(i.price)}</td>
        <td><span class="tag ${i.veg ? 'veg' : 'nonveg'}">${i.veg ? 'Veg' : 'Non-veg'}</span></td>
        <td><span class="tag ${i.available ? 'paid' : 'void'}">${i.available ? 'Available' : 'Off'}</span></td>
        <td style="text-align:right"><button class="btn sm ghost" onClick=${() => toggle(i)}>${i.available ? 'Turn off' : 'Turn on'}</button> <button class="btn sm ghost" onClick=${() => setEdit(i)}>Edit</button> <button class="btn sm danger" onClick=${() => del(i)}>Delete</button></td></tr>`)}
      ${!d.items.filter(i => i.cat_id === c.id).length && html`<tr><td colspan="5" style="color:var(--muted)">No items</td></tr>`}
      </tbody></table></div></div>`)}
    ${!d.categories.length && html`<${Empty} icon="📋" text="Add a category to start your menu"/>`}
    ${edit && html`<${ItemForm} item=${edit} cats=${d.categories} taxes=${d.taxes} groups=${d.addon_groups} onClose=${() => setEdit(null)} onSaved=${() => { setEdit(null); load(); }}/>`}
    ${catEdit && html`<${CatForm} cat=${catEdit} onClose=${() => setCatEdit(null)} onSaved=${() => { setCatEdit(null); load(); }}/>`}
    ${addonMgr && html`<${AddonManager} groups=${d.addon_groups} onClose=${() => setAddonMgr(false)} onSaved=${load}/>`}
  </div>`;
}
function AddonManager({ groups, onClose, onSaved }) {
  const [edit, setEdit] = useState(null);
  const save = async () => { try { await api('addon_group_save', { id: edit.id || 0, name: edit.name, min_pick: edit.min_pick || 0, max_pick: edit.max_pick || 1, addons: (edit.addons || []).filter(a => a.name) }); setEdit(null); onSaved(); } catch (e) { alert(e.message); } };
  const del = async (g) => { if (confirm('Delete ' + g.name + '?')) { await api('addon_group_delete', { id: g.id }); onSaved(); } };
  if (edit) {
    const setA = (i, k, v) => { const L = [...(edit.addons || [])]; L[i][k] = v; setEdit({ ...edit, addons: L }); };
    return html`<${Modal} title=${edit.id ? 'Edit add-on group' : 'New add-on group'} onClose=${() => setEdit(null)} footer=${html`<button class="btn" onClick=${() => setEdit(null)}>Back</button><button class="btn primary" onClick=${save}>Save</button>`}>
      <${Field} label="Group name (e.g. Toppings)" value=${edit.name || ''} onInput=${e => setEdit({ ...edit, name: e.target.value })}/>
      <div class="row"><${Field} label="Min pick" type="number" value=${edit.min_pick || 0} onInput=${e => setEdit({ ...edit, min_pick: +e.target.value })}/><${Field} label="Max pick" type="number" value=${edit.max_pick || 1} onInput=${e => setEdit({ ...edit, max_pick: +e.target.value })}/></div>
      <div class="sectionttl">Options</div>
      ${(edit.addons || []).map((a, i) => html`<div style="display:flex;gap:6px;margin-bottom:6px"><input style="flex:2;padding:8px;border:1px solid var(--line);border-radius:8px" placeholder="name" value=${a.name} onInput=${e => setA(i, 'name', e.target.value)}/><input style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px" type="number" placeholder="price" value=${a.price} onInput=${e => setA(i, 'price', e.target.value)}/></div>`)}
      <button class="btn sm ghost" onClick=${() => setEdit({ ...edit, addons: [...(edit.addons || []), { name: '', price: '' }] })}>+ Option</button>
    </${Modal}>`;
  }
  return html`<${Modal} title="Add-on groups" onClose=${onClose} footer=${html`<button class="btn primary" onClick=${() => setEdit({ addons: [{ name: '', price: '' }] })}>+ New group</button>`}>
    ${(groups || []).map(g => html`<div style="display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid #f3ece4"><div style="flex:1"><b>${g.name}</b> <span style="color:var(--muted);font-size:12px">${(g.addons || []).map(a => a.name).join(', ')}</span></div><button class="btn sm ghost" onClick=${() => setEdit({ ...g })}>Edit</button><button class="btn sm danger" onClick=${() => del(g)}>Del</button></div>`)}
    ${!(groups || []).length && html`<div style="color:var(--muted)">No add-on groups yet.</div>`}
  </${Modal}>`;
}
function CatForm({ cat, onClose, onSaved }) {
  const [name, setName] = useState(cat.name || '');
  const save = async () => { try { await api('cat_save', { id: cat.id || 0, name }); onSaved(); } catch (e) { alert(e.message); } };
  return html`<${Modal} title=${cat.id ? 'Edit category' : 'New category'} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Save</button>`}>
    <${Field} label="Category name" value=${name} onInput=${e => setName(e.target.value)}/></${Modal}>`;
}
function ItemForm({ item, cats, taxes, groups, onClose, onSaved }) {
  const [f, setF] = useState({ cat_id: item.cat_id || (cats[0] && cats[0].id) || 0, name: item.name || '', price: item.price || '', veg: item.veg ?? 1, available: item.available ?? 1 });
  const [vars, setVars] = useState(item.variations || []);
  const [ag, setAg] = useState(item.addon_groups || []);
  const [recipe, setRecipe] = useState([]); const [stock, setStock] = useState([]);
  useEffect(() => { api('inventory').then(r => setStock(r.items)).catch(() => {}); if (item.id) api('recipe_get', { item_id: item.id }).then(r => setRecipe(r.recipe.map(x => ({ stock_id: x.stock_id, qty: x.qty })))).catch(() => {}); }, []);
  const save = async () => {
    if (!f.name) return alert('Name required');
    try {
      const r = await api('item_save', { id: item.id || 0, ...f, variations: vars.filter(v => v.name), addon_groups: ag });
      await api('recipe_save', { item_id: r.id, lines: recipe.filter(l => l.stock_id && l.qty) });
      onSaved();
    } catch (e) { alert(e.message); }
  };
  const setV = (i, k, v) => { const L = [...vars]; L[i][k] = v; setVars(L); };
  const setR = (i, k, v) => { const L = [...recipe]; L[i][k] = v; setRecipe(L); };
  return html`<${Modal} title=${item.id ? 'Edit item' : 'Add item'} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Save</button>`}>
    <${Field} label="Item name" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/>
    <div class="row"><div class="field"><label>Category</label><select value=${f.cat_id} onInput=${e => setF({ ...f, cat_id: +e.target.value })}>${cats.map(c => html`<option value=${c.id}>${c.name}</option>`)}</select></div>
    <${Field} label="Base price ₹" type="number" value=${f.price} onInput=${e => setF({ ...f, price: e.target.value })}/></div>
    <div class="row"><div class="field"><label>Food type</label><select value=${f.veg} onInput=${e => setF({ ...f, veg: +e.target.value })}><option value="1">Veg</option><option value="0">Non-veg</option></select></div>
    <div class="field"><label>Availability</label><select value=${f.available} onInput=${e => setF({ ...f, available: +e.target.value })}><option value="1">Available</option><option value="0">Off</option></select></div></div>
    <div class="sectionttl">Variations (half/full, sizes)</div>
    ${vars.map((v, i) => html`<div style="display:flex;gap:6px;margin-bottom:6px"><input style="flex:2;padding:8px;border:1px solid var(--line);border-radius:8px" placeholder="name" value=${v.name} onInput=${e => setV(i, 'name', e.target.value)}/><input style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px" type="number" placeholder="price" value=${v.price} onInput=${e => setV(i, 'price', e.target.value)}/><button class="btn sm ghost" onClick=${() => setVars(vars.filter((_, x) => x !== i))}>✕</button></div>`)}
    <button class="btn sm ghost" onClick=${() => setVars([...vars, { name: '', price: '' }])}>+ Variation</button>
    ${groups && groups.length ? html`<div class="sectionttl" style="margin-top:16px">Add-on groups</div><div style="display:flex;flex-wrap:wrap;gap:8px">${groups.map(g => html`<label style="display:flex;align-items:center;gap:6px;font-size:13px;border:1px solid var(--line);padding:6px 10px;border-radius:8px;cursor:pointer"><input type="checkbox" checked=${ag.includes(g.id)} onChange=${e => setAg(e.target.checked ? [...ag, g.id] : ag.filter(x => x !== g.id))}/>${g.name}</label>`)}</div>` : ''}
    <div class="sectionttl" style="margin-top:16px">Recipe (auto-deducts stock on sale)</div>
    ${recipe.map((l, i) => html`<div style="display:flex;gap:6px;margin-bottom:6px"><select style="flex:2;padding:8px;border:1px solid var(--line);border-radius:8px" value=${l.stock_id} onInput=${e => setR(i, 'stock_id', +e.target.value)}><option value="">Ingredient…</option>${stock.map(s => html`<option value=${s.id}>${s.name} (${s.unit})</option>`)}</select><input style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px" type="number" placeholder="qty" value=${l.qty} onInput=${e => setR(i, 'qty', e.target.value)}/><button class="btn sm ghost" onClick=${() => setRecipe(recipe.filter((_, x) => x !== i))}>✕</button></div>`)}
    <button class="btn sm ghost" onClick=${() => setRecipe([...recipe, { stock_id: '', qty: '' }])}>+ Ingredient</button>
  </${Modal}>`;
}

/* ---------- Orders ---------- */
function Orders({ go }) {
  const [d, setD] = useState(null); const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [view, setView] = useState(null);
  const load = () => api('orders', { date }).then(setD).catch(() => {});
  useEffect(() => { load(); }, [date]);
  return html`<div>
    <div style="display:flex;gap:10px;margin-bottom:14px;align-items:center"><input class="btn" type="date" value=${date} onInput=${e => setDate(e.target.value)}/></div>
    <div class="card"><table><thead><tr><th>Code</th><th>Type</th><th>Total</th><th>Status</th><th>Time</th><th></th></tr></thead><tbody>
      ${d && d.orders.map(o => html`<tr><td style="font-weight:600">${o.code}</td><td>${o.type}</td><td>${money(o.total)}</td><td><span class="tag ${o.status}">${o.status}</span></td><td style="color:var(--muted)">${(o.created_at || '').slice(11, 16)}</td><td style="text-align:right">${o.status === 'open' ? html`<button class="btn sm primary" onClick=${() => go('pos', { posOrder: o.id })}>Open bill</button> ` : ''}<button class="btn sm ghost" onClick=${() => api('order_get', { id: o.id }).then(r => setView(r.order))}>View</button></td></tr>`)}
      ${d && !d.orders.length && html`<tr><td colspan="6"><${Empty} icon="📦" text="No orders this day"/></td></tr>`}
    </tbody></table></div>
    ${view && html`<${Modal} title=${view.code} onClose=${() => setView(null)}>
      <div style="color:var(--muted);font-size:13px;margin-bottom:10px">${view.type} · ${view.status} · ${(view.created_at || '').slice(0, 16).replace('T', ' ')}</div>
      ${(view.items || []).map(l => html`<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #f3ece4"><span>${l.qty}× ${l.name}</span><span>${money(l.amount)}</span></div>`)}
      <div style="display:flex;justify-content:space-between;padding:10px 0;font-weight:800;font-size:17px"><span>Total</span><span>${money(view.total)}</span></div>
      <button class="btn primary" style="width:100%;justify-content:center;margin-top:6px" onClick=${() => printBill(view.id)}>🖨 Print bill</button>
    </${Modal}>`}
  </div>`;
}

/* ---------- Reports ---------- */
function Reports() {
  const today = new Date().toISOString().slice(0, 10);
  const [r, setR] = useState(null); const [from, setFrom] = useState(today); const [to, setTo] = useState(today);
  const load = () => api('reports', { from, to }).then(setR).catch(() => {});
  useEffect(() => { load(); }, [from, to]);
  if (!r) return html`<${Spin}/>`;
  const s = r.summary;
  return html`<div>
    <div style="display:flex;gap:10px;margin-bottom:16px;align-items:center">
      <input class="btn" type="date" value=${from} onInput=${e => setFrom(e.target.value)}/><span style="color:var(--muted)">to</span><input class="btn" type="date" value=${to} onInput=${e => setTo(e.target.value)}/></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
      <div class="card stat"><div class="lbl">Net sales</div><div class="val">${money(s.sales)}</div></div>
      <div class="card stat"><div class="lbl">Orders</div><div class="val">${s.orders}</div></div>
      <div class="card stat"><div class="lbl">Tax collected</div><div class="val">${money(s.tax)}</div></div>
      <div class="card stat"><div class="lbl">Discounts</div><div class="val">${money(s.disc)}</div></div>
    </div>
    <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:16px">
      <div class="card pad"><div class="sectionttl">Sales by type</div>${r.by_type.map(t => html`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f3ece4"><span style="text-transform:capitalize">${t.type}</span><span>${money(t.s)} · ${t.c}</span></div>`)}${!r.by_type.length && html`<div style="color:var(--muted)">No data</div>`}</div>
      <div class="card pad"><div class="sectionttl">Payments</div>${r.by_mode.map(t => html`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f3ece4"><span style="text-transform:uppercase">${t.mode}</span><span>${money(t.s)}</span></div>`)}${!r.by_mode.length && html`<div style="color:var(--muted)">No data</div>`}</div>
    </div>
    <div class="card pad" style="margin-top:16px"><div class="sectionttl">Top items</div><table><thead><tr><th>Item</th><th>Qty</th><th style="text-align:right">Amount</th></tr></thead><tbody>${r.top_items.map(t => html`<tr><td>${t.name}</td><td>${t.qty}</td><td style="text-align:right">${money(t.amt)}</td></tr>`)}</tbody></table></div>
  </div>`;
}

/* ---------- Customers ---------- */
function Customers() {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null);
  const load = () => api('customers').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return html`<${Spin}/>`;
  return html`<div>
    <div style="margin-bottom:14px"><button class="btn primary" onClick=${() => setEdit({})}>+ Add customer</button></div>
    <div class="card"><table><thead><tr><th>Name</th><th>Phone</th><th>Points</th></tr></thead><tbody>
      ${d.customers.map(c => html`<tr><td style="font-weight:600">${c.name}</td><td>${c.phone || '—'}</td><td>${c.points}</td></tr>`)}
      ${!d.customers.length && html`<tr><td colspan="3"><${Empty} icon="👥" text="No customers yet"/></td></tr>`}
    </tbody></table></div>
    ${edit && html`<${Modal} title="Add customer" onClose=${() => setEdit(null)} footer=${html`<button class="btn" onClick=${() => setEdit(null)}>Cancel</button><button class="btn primary" onClick=${async () => { try { await api('customer_save', edit); setEdit(null); load(); } catch (e) { alert(e.message); } }}>Save</button>`}>
      <${Field} label="Name" onInput=${e => edit.name = e.target.value}/><${Field} label="Phone" onInput=${e => edit.phone = e.target.value}/><${Field} label="Email" onInput=${e => edit.email = e.target.value}/>
    </${Modal}>`}
  </div>`;
}

/* ---------- Settings ---------- */
function Settings() {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  useEffect(() => {
    api('settings').then(r => {
      setD(r); const o = r.org; const sv = {};
      (r.settings || []).forEach(s => { try { sv[s.skey] = JSON.parse(s.val); } catch (e) {} });
      setF({ name: o.name, phone: o.phone || '', email: o.email || '', address: o.address || '', theme: o.theme || 'spice', whatsapp_key: sv.whatsapp_key || '', maps_key: sv.maps_key || '', razorpay_key: sv.razorpay_key || '', razorpay_secret: '', razorpay_webhook_secret: '', rzpSet: !!sv.razorpay_secret_set, rzpHook: !!sv.razorpay_webhook_secret_set, mail_from: sv.mail_from || '', upi_id: sv.upi_id || '', payee_name: sv.payee_name || o.name || '', gstin: sv.gstin || '', print_footer: sv.print_footer || 'Thank you! Visit again.' });
    }).catch(() => {});
  }, []);
  if (!d || !f) return html`<${Spin}/>`;
  const o = d.org;
  const save = async () => { try { await api('settings_save', f); alert('Saved ✓'); } catch (e) { alert(e.message); } };
  return html`<div class="grid" style="grid-template-columns:1fr 1fr;max-width:860px">
    <div class="card pad"><div class="sectionttl">Restaurant profile</div>
      <${Field} label="Name" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/>
      <div class="row"><${Field} label="Phone" value=${f.phone} onInput=${e => setF({ ...f, phone: e.target.value })}/><${Field} label="Email" value=${f.email} onInput=${e => setF({ ...f, email: e.target.value })}/></div>
      <${Field} label="Address" value=${f.address} onInput=${e => setF({ ...f, address: e.target.value })}/>
      <div class="field"><label>Theme</label><select value=${f.theme} onInput=${e => setF({ ...f, theme: e.target.value })}><option value="spice">Spice</option><option value="midnight">Midnight</option><option value="fresh">Fresh</option></select></div>
    </div>
    <div class="card pad"><div class="sectionttl">Service keys (your own)</div>
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:12px">WhatsApp and email sending are not connected yet. You can save the keys here for later.</div>
      <${Field} label="WhatsApp API key" value=${f.whatsapp_key} onInput=${e => setF({ ...f, whatsapp_key: e.target.value })}/>
      <${Field} label="Google Maps key" value=${f.maps_key} onInput=${e => setF({ ...f, maps_key: e.target.value })}/>
      <${Field} label="Send mail from" value=${f.mail_from} onInput=${e => setF({ ...f, mail_from: e.target.value })}/>
    </div>
    <div class="card pad"><div class="sectionttl">Payments & printing</div>
      <${Field} label="UPI ID (for QR on bill)" value=${f.upi_id} onInput=${e => setF({ ...f, upi_id: e.target.value })}/>
      <div class="row"><${Field} label="Payee name" value=${f.payee_name} onInput=${e => setF({ ...f, payee_name: e.target.value })}/><${Field} label="GSTIN (on bill)" value=${f.gstin} onInput=${e => setF({ ...f, gstin: e.target.value })}/></div>
      <${Field} label="Razorpay Key ID (online orders)" placeholder="rzp_live_…" value=${f.razorpay_key} onInput=${e => setF({ ...f, razorpay_key: e.target.value })}/>
      <${Field} label=${'Razorpay Key Secret' + (f.rzpSet ? ' — saved ✓' : '')} type="password" autocomplete="new-password" placeholder=${f.rzpSet ? 'Leave blank to keep' : ''} value=${f.razorpay_secret} onInput=${e => setF({ ...f, razorpay_secret: e.target.value })}/>
      <${Field} label=${'Razorpay webhook secret' + (f.rzpHook ? ' — saved ✓' : ' (recommended)')} type="password" autocomplete="new-password" value=${f.razorpay_webhook_secret} onInput=${e => setF({ ...f, razorpay_webhook_secret: e.target.value })}/>
      <div class="hint">Webhook URL: ${location.origin}/api/razorpay_webhook · event: payment.captured</div>
      <${Field} label="Bill footer line" value=${f.print_footer} onInput=${e => setF({ ...f, print_footer: e.target.value })}/>
    </div>
    <div style="grid-column:1/-1"><button class="btn primary" onClick=${save}>Save settings</button></div>
    <${PrinterCard}/>
    <div style="grid-column:1/-1"><${ChannelsCard}/></div>
    ${window.__edition === 'sell' && html`<div style="grid-column:1/-1"><${LicenceCard}/></div>`}
  </div>`;
}
function LicenceCard() {
  const [lic, setLic] = useState(null); const [key, setKey] = useState('');
  const load = () => api('licence').then(r => setLic(r.licence)).catch(() => setLic({ active: false }));
  useEffect(() => { load(); }, []);
  const save = async () => { try { const r = await api('save_licence', { key }); setLic(r.licence); setKey(''); alert('Licence activated ✓'); } catch (e) { alert(e.message); } };
  if (!lic) return '';
  return html`<div class="card pad"><div class="sectionttl">Licence (this domain)</div>
    ${lic.active ? html`<div style="color:var(--ok);font-weight:700;margin-bottom:8px">✓ Active on ${lic.domain}${lic.expires ? ' · until ' + lic.expires.slice(0, 10) : ''}</div>`
      : html`<div style="color:var(--bad);font-weight:700;margin-bottom:8px">Not activated — editing is locked until you add your key</div>`}
    <div class="row"><${Field} label="Licence key" value=${key} onInput=${e => setKey(e.target.value)}/><div style="flex:0;display:flex;align-items:flex-end;margin-bottom:14px"><button class="btn primary" onClick=${save}>Activate</button></div></div>
  </div>`;
}

/* ---------- Delivery channels card ---------- */
function ChannelsCard() {
  const [c, setC] = useState(null);
  const load = () => api('channel_config').then(setC).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!c) return html`<div class="card pad"><div class="sectionttl">Delivery channels</div><${Spin}/></div>`;
  const toggle = async (ch, v) => { const chs = { ...c.channels, [ch]: v }; try { await api('channel_save', { channels: chs }); setC({ ...c, channels: chs }); } catch (e) { alert(e.message); } };
  const rotate = async () => { if (!confirm('Generate a new secret? Old webhook URLs will stop working.')) return; try { await api('channel_save', { channels: c.channels, rotate: 1 }); load(); } catch (e) { alert(e.message); } };
  const copy = (t) => { try { navigator.clipboard.writeText(t); alert('Copied'); } catch (e) {} };
  return html`<div class="card pad"><div class="sectionttl">Delivery channels (Zomato / Swiggy)</div>
    <div style="font-size:12.5px;color:var(--muted);margin-bottom:12px">Give the webhook URL to Zomato/Swiggy partner support or your integrator — orders then arrive in Online Orders automatically. Until then, add them manually in Online Orders.</div>
    ${['zomato', 'swiggy'].map(ch => html`<div style="border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:10px">
      <label style="display:flex;align-items:center;gap:8px;font-weight:700;text-transform:capitalize"><input type="checkbox" checked=${!!c.channels[ch]} onChange=${e => toggle(ch, e.target.checked)}/> ${ch}</label>
      <div style="display:flex;gap:6px;margin-top:8px"><input readonly value=${c.webhook_urls[ch]} style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px;font-size:12px"/><button class="btn sm ghost" onClick=${() => copy(c.webhook_urls[ch])}>Copy</button></div>
    </div>`)}
    <div style="display:flex;align-items:center;gap:10px"><span style="color:var(--muted);font-size:12.5px">Secret: <code>${(c.secret || '').slice(0, 8)}…</code></span><button class="btn sm ghost" onClick=${rotate}>Rotate secret</button></div>
  </div>`;
}

/* ---------- Team & roles ---------- */
function Team({ boot }) {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null);
  const load = () => api('staff').then(setD).catch(e => setD({ error: e.message }));
  useEffect(() => { load(); }, []);
  if (!d) return html`<${Spin}/>`;
  if (d.error) return html`<${Empty} icon="🔒" text=${d.error}/>`;
  const del = async (s) => { if (confirm('Remove ' + s.name + '?')) { try { await api('staff_delete', { id: s.id }); load(); } catch (e) { alert(e.message); } } };
  return html`<div>
    <div style="margin-bottom:14px"><button class="btn primary" onClick=${() => setEdit({ role: 'cashier', active: 1 })}>+ Add staff</button></div>
    <div class="card"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Sees</th><th style="text-align:right">Actions</th></tr></thead><tbody>
      ${d.staff.map(s => html`<tr><td style="font-weight:600">${s.name}</td><td>${s.email}</td><td><span class="tag paid">${ROLE_LABELS[s.role] || s.role}</span></td>
        <td style="color:var(--muted);font-size:12.5px">${(s.access && s.access.includes('*')) ? 'Everything' : (s.access || ROLE_PAGES[s.role] || []).join(', ')}</td>
        <td style="text-align:right"><button class="btn sm ghost" onClick=${() => setEdit({ ...s, pass: '' })}>Edit</button> <button class="btn sm danger" onClick=${() => del(s)}>Remove</button></td></tr>`)}
      ${!d.staff.length && html`<tr><td colspan="5"><${Empty} icon="👤" text="No staff yet"/></td></tr>`}
    </tbody></table></div>
    <div style="color:var(--muted);font-size:12.5px;margin-top:10px">Each role sees only its screens — Cashier: billing + orders, Captain: POS + tables, Kitchen: only KDS, Store: inventory + purchase. Owner & Manager see everything.</div>
    ${edit && html`<${StaffForm} s=${edit} rolePages=${d.role_pages} meRole=${boot && boot.user ? boot.user.role : 'owner'} onClose=${() => setEdit(null)} onSaved=${() => { setEdit(null); load(); }}/>`}
  </div>`;
}
function StaffForm({ s, rolePages, meRole, onClose, onSaved }) {
  const [f, setF] = useState({ id: s.id || 0, name: s.name || '', email: s.email || '', role: s.role || 'cashier', pass: '', active: s.active ?? 1 });
  const roles = Object.keys(rolePages || ROLE_PAGES).filter(r => r !== 'owner' || meRole === 'owner');
  const save = async () => { if (!f.name || !f.email) return alert('Name and email required'); try { await api('staff_save', f); onSaved(); } catch (e) { alert(e.message); } };
  return html`<${Modal} title=${s.id ? 'Edit staff' : 'Add staff'} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Save</button>`}>
    <${Field} label="Name" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/>
    <${Field} label="Email (login)" type="email" value=${f.email} onInput=${e => setF({ ...f, email: e.target.value })}/>
    <div class="field"><label>Role</label><select value=${f.role} onInput=${e => setF({ ...f, role: e.target.value })}>${roles.map(r => html`<option value=${r}>${ROLE_LABELS[r] || r}</option>`)}</select></div>
    <div style="font-size:12.5px;color:var(--muted);margin:-4px 0 12px">Sees: ${(rolePages[f.role] || ROLE_PAGES[f.role] || []).includes('*') ? 'Everything' : (rolePages[f.role] || ROLE_PAGES[f.role] || []).join(', ')}</div>
    <${Field} label=${s.id ? 'New password (blank = keep)' : 'Password'} type="password" value=${f.pass} onInput=${e => setF({ ...f, pass: e.target.value })}/>
  </${Modal}>`;
}

/* ---------- Inventory ---------- */
function Inventory() {
  const [d, setD] = useState(null); const [edit, setEdit] = useState(null); const [adj, setAdj] = useState(null);
  const load = () => api('inventory').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return html`<${Spin}/>`;
  return html`<div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr));margin-bottom:16px">
      <div class="card stat"><div class="lbl">Stock items</div><div class="val">${d.items.length}</div></div>
      <div class="card stat"><div class="lbl">Low stock</div><div class="val" style="color:${d.low.length ? 'var(--bad)' : 'var(--ok)'}">${d.low.length}</div></div>
      <div class="card stat"><div class="lbl">Stock value</div><div class="val">${money(d.valuation)}</div></div>
    </div>
    <div style="margin-bottom:12px"><button class="btn primary" onClick=${() => setEdit({ unit: 'kg' })}>+ Stock item</button></div>
    <div class="card"><table><thead><tr><th>Item</th><th>In stock</th><th>Min</th><th>Cost</th><th style="text-align:right">Actions</th></tr></thead><tbody>
      ${d.items.map(s => html`<tr><td style="font-weight:600">${s.name}${+s.qty <= +s.min_qty && +s.min_qty > 0 ? html`<span class="tag void" style="margin-left:6px">Low</span>` : ''}</td>
        <td>${(+s.qty).toFixed(2)} ${s.unit}</td><td>${(+s.min_qty).toFixed(2)}</td><td>${money(s.cost)}/${s.unit}</td>
        <td style="text-align:right"><button class="btn sm ghost" onClick=${() => setAdj(s)}>Adjust</button> <button class="btn sm ghost" onClick=${() => setEdit(s)}>Edit</button></td></tr>`)}
      ${!d.items.length && html`<tr><td colspan="5"><${Empty} icon="📦" text="No stock items yet"/></td></tr>`}
    </tbody></table></div>
    ${edit && html`<${Modal} title=${edit.id ? 'Edit stock item' : 'New stock item'} onClose=${() => setEdit(null)} footer=${html`<button class="btn" onClick=${() => setEdit(null)}>Cancel</button><button class="btn primary" onClick=${async () => { try { await api('stock_save', edit); setEdit(null); load(); } catch (e) { alert(e.message); } }}>Save</button>`}>
      <${Field} label="Name" value=${edit.name || ''} onInput=${e => edit.name = e.target.value}/>
      <div class="row"><div class="field"><label>Unit</label><select onChange=${e => edit.unit = e.target.value} value=${edit.unit}>${['kg', 'g', 'ltr', 'ml', 'pcs', 'pkt', 'box'].map(u => html`<option>${u}</option>`)}</select></div>
      ${!edit.id && html`<${Field} label="Opening qty" type="number" onInput=${e => edit.qty = e.target.value}/>`}</div>
      <div class="row"><${Field} label="Min qty (alert)" type="number" value=${edit.min_qty || ''} onInput=${e => edit.min_qty = e.target.value}/><${Field} label="Cost per unit ₹" type="number" value=${edit.cost || ''} onInput=${e => edit.cost = e.target.value}/></div>
    </${Modal}>`}
    ${adj && html`<${Modal} title=${'Adjust — ' + adj.name} onClose=${() => setAdj(null)}>
      <div style="color:var(--muted);font-size:13px;margin-bottom:12px">Current: ${(+adj.qty).toFixed(2)} ${adj.unit}</div>
      ${['in', 'out', 'set'].map(k => html`<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center"><div style="width:60px;text-transform:capitalize;font-weight:600">${k}</div><input class="field" style="flex:1;margin:0;padding:10px;border:1px solid var(--line);border-radius:10px" type="number" placeholder="qty" id=${'adj_' + k}/><button class="btn primary sm" onClick=${async () => { const v = document.getElementById('adj_' + k).value; if (!v) return; try { await api('stock_adjust', { stock_id: adj.id, kind: k, qty: v }); setAdj(null); load(); } catch (e) { alert(e.message); } }}>Apply</button></div>`)}
    </${Modal}>`}
  </div>`;
}

/* ---------- Purchase ---------- */
function Purchase() {
  const [tab, setTab] = useState('pos'); const [pos, setPos] = useState(null); const [sups, setSups] = useState([]); const [stock, setStock] = useState([]);
  const [poEdit, setPoEdit] = useState(null); const [supEdit, setSupEdit] = useState(null);
  const load = async () => { setPos((await api('purchases')).pos); setSups((await api('suppliers')).suppliers); setStock((await api('inventory')).items); };
  useEffect(() => { load(); }, []);
  if (!pos) return html`<${Spin}/>`;
  const receive = async (p) => { if (confirm('Receive ' + p.code + '? Stock will be added.')) { try { await api('po_receive', { id: p.id }); load(); } catch (e) { alert(e.message); } } };
  return html`<div>
    <div style="display:flex;gap:8px;margin-bottom:16px">
      <button class="btn sm ${tab === 'pos' ? 'plum' : ''}" onClick=${() => setTab('pos')}>Purchase Orders</button>
      <button class="btn sm ${tab === 'sup' ? 'plum' : ''}" onClick=${() => setTab('sup')}>Suppliers</button>
      <span style="flex:1"></span>
      ${tab === 'pos' ? html`<button class="btn primary" onClick=${() => setPoEdit({ lines: [{}] })}>+ New PO</button>` : html`<button class="btn primary" onClick=${() => setSupEdit({})}>+ Supplier</button>`}
    </div>
    ${tab === 'pos' ? html`<div class="card"><table><thead><tr><th>PO</th><th>Supplier</th><th>Total</th><th>Status</th><th style="text-align:right">Action</th></tr></thead><tbody>
      ${pos.map(p => html`<tr><td style="font-weight:600">${p.code}</td><td>${p.supplier || '—'}</td><td>${money(p.total)}</td><td><span class="tag ${p.status === 'received' ? 'paid' : 'open'}">${p.status}</span></td>
        <td style="text-align:right">${p.status !== 'received' ? html`<button class="btn sm primary" onClick=${() => receive(p)}>Receive</button>` : '✓'}</td></tr>`)}
      ${!pos.length && html`<tr><td colspan="5"><${Empty} icon="🚚" text="No purchase orders"/></td></tr>`}
    </tbody></table></div>`
    : html`<div class="card"><table><thead><tr><th>Supplier</th><th>Phone</th><th>GSTIN</th><th>Balance</th></tr></thead><tbody>
      ${sups.map(s => html`<tr><td style="font-weight:600">${s.name}</td><td>${s.phone || '—'}</td><td>${s.gstin || '—'}</td><td>${money(s.balance)}</td></tr>`)}
      ${!sups.length && html`<tr><td colspan="4"><${Empty} icon="🧑‍🌾" text="No suppliers"/></td></tr>`}
    </tbody></table></div>`}
    ${poEdit && html`<${POForm} sups=${sups} stock=${stock} onClose=${() => setPoEdit(null)} onSaved=${() => { setPoEdit(null); load(); }}/>`}
    ${supEdit && html`<${Modal} title="New supplier" onClose=${() => setSupEdit(null)} footer=${html`<button class="btn" onClick=${() => setSupEdit(null)}>Cancel</button><button class="btn primary" onClick=${async () => { try { await api('supplier_save', supEdit); setSupEdit(null); load(); } catch (e) { alert(e.message); } }}>Save</button>`}>
      <${Field} label="Name" onInput=${e => supEdit.name = e.target.value}/><div class="row"><${Field} label="Phone" onInput=${e => supEdit.phone = e.target.value}/><${Field} label="GSTIN" onInput=${e => supEdit.gstin = e.target.value}/></div>
    </${Modal}>`}
  </div>`;
}
function POForm({ sups, stock, onClose, onSaved }) {
  const [supplier, setSupplier] = useState(sups[0] ? sups[0].id : 0);
  const [lines, setLines] = useState([{ stock_id: '', qty: '', rate: '' }]);
  const set = (i, k, v) => { const L = [...lines]; L[i][k] = v; setLines(L); };
  const total = lines.reduce((s, l) => s + (+l.qty || 0) * (+l.rate || 0), 0);
  const save = async () => { try { await api('po_save', { supplier_id: supplier, lines: lines.filter(l => l.stock_id && l.qty) }); onSaved(); } catch (e) { alert(e.message); } };
  return html`<${Modal} title="New purchase order" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Save PO (${money(total)})</button>`}>
    <div class="field"><label>Supplier</label><select value=${supplier} onInput=${e => setSupplier(+e.target.value)}>${sups.map(s => html`<option value=${s.id}>${s.name}</option>`)}${!sups.length && html`<option>Add a supplier first</option>`}</select></div>
    <div class="sectionttl">Items</div>
    ${lines.map((l, i) => html`<div style="display:flex;gap:6px;margin-bottom:6px">
      <select style="flex:2;padding:9px;border:1px solid var(--line);border-radius:9px" value=${l.stock_id} onInput=${e => set(i, 'stock_id', +e.target.value)}><option value="">Item…</option>${stock.map(s => html`<option value=${s.id}>${s.name}</option>`)}</select>
      <input style="flex:1;padding:9px;border:1px solid var(--line);border-radius:9px" type="number" placeholder="qty" value=${l.qty} onInput=${e => set(i, 'qty', e.target.value)}/>
      <input style="flex:1;padding:9px;border:1px solid var(--line);border-radius:9px" type="number" placeholder="rate" value=${l.rate} onInput=${e => set(i, 'rate', e.target.value)}/></div>`)}
    <button class="btn sm ghost" onClick=${() => setLines([...lines, { stock_id: '', qty: '', rate: '' }])}>+ Add line</button>
  </${Modal}>`;
}

/* ---------- Online Orders ---------- */
function Online() {
  const [d, setD] = useState(null); const [riderMgr, setRiderMgr] = useState(false); const [manual, setManual] = useState(null);
  const load = () => api('online_orders').then(setD).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  if (!d) return html`<${Spin}/>`;
  const flow = { new: 'accepted', accepted: 'preparing', preparing: 'ready', ready: 'out', out: 'delivered' };
  const next = async (o) => { try { await api('online_status', { id: o.id, status: flow[o.status] || 'delivered' }); load(); } catch (e) { alert(e.message); } };
  const assign = async (o, rid) => { try { await api('online_assign', { id: o.id, rider_id: rid }); load(); } catch (e) { alert(e.message); } };
  return html`<div>
    <div style="display:flex;gap:10px;margin-bottom:14px"><button class="btn primary" onClick=${() => setManual({ channel: 'zomato', customer_name: '', phone: '', items: [{ name: '', qty: 1, price: '' }] })}>+ Add order</button><button class="btn ghost" onClick=${() => window.open('/order.html', '_blank')}>🔗 Customer ordering page</button><button class="btn" onClick=${() => setRiderMgr(true)}>Riders</button></div>
    <div class="kds">
      ${d.orders.map(o => html`<div class="ticket">
        <div class="th"><span>${o.customer_name} · ${o.channel}</span><span class="tag" style="margin-left:auto;margin-right:6px;background:${o.pay_status === 'paid' ? '#16a34a' : 'rgba(255,255,255,.2)'};color:#fff">${o.pay_status === 'paid' ? 'PAID' : 'Collect'}</span><span class="tag ${o.status === 'new' ? 'open' : 'paid'}" style="background:rgba(255,255,255,.2);color:#fff">${o.status}</span></div>
        <div style="padding:10px 14px">
          ${(o.items || []).map(it => html`<div style="display:flex;justify-content:space-between;font-size:13.5px;padding:3px 0"><span>${it.qty}× ${it.name}</span><span>${money(it.price * it.qty)}</span></div>`)}
          <div style="display:flex;justify-content:space-between;font-weight:800;padding-top:8px;border-top:1px solid #f3ece4;margin-top:6px"><span>Total</span><span>${money(o.amount)}</span></div>
          ${o.phone && html`<div style="font-size:12.5px;color:var(--muted);margin-top:6px">📞 ${o.phone}${o.address ? ' · ' + o.address : ''}</div>`}
        </div>
        <div class="tf" style="display:flex;gap:8px;align-items:center">
          ${o.status === 'ready' || o.status === 'out' ? html`<select class="btn sm" style="flex:1" onChange=${e => assign(o, +e.target.value)}><option>Assign rider…</option>${d.riders.map(r => html`<option value=${r.id} selected=${o.rider_id == r.id}>${r.name}</option>`)}</select>` : ''}
          ${o.status === 'new' && html`<button class="btn sm danger" onClick=${async () => { if (confirm(o.pay_status === 'paid' ? 'This order is already paid. Refund it from your Razorpay dashboard. Reject it?' : 'Reject this order?')) { try { await api('online_status', { id: o.id, status: 'cancelled' }); load(); } catch (e) { alert(e.message); } } }}>Reject</button>`}
          <button class="btn primary sm" style="flex:1;justify-content:center" onClick=${() => next(o)}>${o.status === 'new' ? 'Accept' : o.status === 'out' ? 'Delivered' : 'Next: ' + (flow[o.status] || 'done')}</button>
        </div>
      </div>`)}
      ${!d.orders.length && html`<${Empty} icon="🛵" text="No active online orders"/>`}
    </div>
    ${riderMgr && html`<${RiderMgr} onClose=${() => setRiderMgr(false)}/>`}
    ${manual && html`<${ManualOrder} init=${manual} onClose=${() => setManual(null)} onSaved=${() => { setManual(null); load(); }}/>`}
  </div>`;
}
function ManualOrder({ init, onClose, onSaved }) {
  const [f, setF] = useState(init);
  const set = (i, k, v) => { const L = [...f.items]; L[i][k] = v; setF({ ...f, items: L }); };
  const total = f.items.reduce((s, l) => s + (+l.qty || 0) * (+l.price || 0), 0);
  const save = async () => { const items = f.items.filter(l => l.name && l.price); if (!items.length) return alert('Add at least one item'); try { await api('online_manual', { channel: f.channel, customer_name: f.customer_name || (f.channel + ' order'), phone: f.phone, items }); onSaved(); } catch (e) { alert(e.message); } };
  return html`<${Modal} title="Add channel order" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" onClick=${save}>Add (${money(total)})</button>`}>
    <div class="row"><div class="field"><label>Channel</label><select value=${f.channel} onInput=${e => setF({ ...f, channel: e.target.value })}><option value="zomato">Zomato</option><option value="swiggy">Swiggy</option><option value="own">Own / phone</option></select></div><${Field} label="Customer / ref" value=${f.customer_name} onInput=${e => setF({ ...f, customer_name: e.target.value })}/></div>
    <${Field} label="Phone (optional)" value=${f.phone} onInput=${e => setF({ ...f, phone: e.target.value })}/>
    <div class="sectionttl">Items</div>
    ${f.items.map((l, i) => html`<div style="display:flex;gap:6px;margin-bottom:6px"><input style="flex:2;padding:8px;border:1px solid var(--line);border-radius:8px" placeholder="item" value=${l.name} onInput=${e => set(i, 'name', e.target.value)}/><input style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px" type="number" placeholder="qty" value=${l.qty} onInput=${e => set(i, 'qty', e.target.value)}/><input style="flex:1;padding:8px;border:1px solid var(--line);border-radius:8px" type="number" placeholder="price" value=${l.price} onInput=${e => set(i, 'price', e.target.value)}/><button class="btn sm ghost" onClick=${() => setF({ ...f, items: f.items.filter((_, x) => x !== i) })}>✕</button></div>`)}
    <button class="btn sm ghost" onClick=${() => setF({ ...f, items: [...f.items, { name: '', qty: 1, price: '' }] })}>+ Item</button>
  </${Modal}>`;
}
function RiderMgr({ onClose }) {
  const [list, setList] = useState([]); const [f, setF] = useState({ name: '', phone: '' });
  const load = () => api('riders').then(r => setList(r.riders)); useEffect(() => { load(); }, []);
  const add = async () => { if (!f.name) return; await api('rider_save', f); setF({ name: '', phone: '' }); load(); };
  return html`<${Modal} title="Delivery riders" onClose=${onClose}>
    ${list.map(r => html`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f3ece4"><b>${r.name}</b><span style="color:var(--muted)">${r.phone || '—'}</span></div>`)}
    <div style="display:flex;gap:8px;margin-top:12px"><input style="flex:2;padding:9px;border:1px solid var(--line);border-radius:9px" placeholder="Name" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/><input style="flex:1;padding:9px;border:1px solid var(--line);border-radius:9px" placeholder="Phone" value=${f.phone} onInput=${e => setF({ ...f, phone: e.target.value })}/><button class="btn primary sm" onClick=${add}>Add</button></div>
  </${Modal}>`;
}

/* ---------- Finance ---------- */
function Finance() {
  const [d, setD] = useState(null); const [exp, setExp] = useState(null); const [add, setAdd] = useState(null);
  const from = new Date().toISOString().slice(0, 8) + '01'; const to = new Date().toISOString().slice(0, 10);
  const load = () => { api('finance', { from, to }).then(setD); api('expenses').then(r => setExp(r.expenses)); };
  useEffect(() => { load(); }, []);
  if (!d || !exp) return html`<${Spin}/>`;
  return html`<div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">
      <div class="card stat"><div class="lbl">Sales (MTD)</div><div class="val" style="color:var(--ok)">${money(d.sales)}</div></div>
      <div class="card stat"><div class="lbl">Purchases</div><div class="val">${money(d.purchases)}</div></div>
      <div class="card stat"><div class="lbl">Expenses</div><div class="val" style="color:var(--bad)">${money(d.expenses)}</div></div>
      <div class="card stat"><div class="lbl">Net</div><div class="val" style="color:${d.net >= 0 ? 'var(--ok)' : 'var(--bad)'}">${money(d.net)}</div></div>
    </div>
    <div style="margin:16px 0 12px"><button class="btn primary" onClick=${() => setAdd({ category: 'General' })}>+ Add expense</button></div>
    <div class="card"><table><thead><tr><th>Title</th><th>Category</th><th>Amount</th><th>Date</th></tr></thead><tbody>
      ${exp.map(e => html`<tr><td style="font-weight:600">${e.title}</td><td>${e.category}</td><td>${money(e.amount)}</td><td style="color:var(--muted)">${(e.created_at || '').slice(0, 10)}</td></tr>`)}
      ${!exp.length && html`<tr><td colspan="4"><${Empty} icon="💰" text="No expenses logged"/></td></tr>`}
    </tbody></table></div>
    ${add && html`<${Modal} title="Add expense" onClose=${() => setAdd(null)} footer=${html`<button class="btn" onClick=${() => setAdd(null)}>Cancel</button><button class="btn primary" onClick=${async () => { try { await api('expense_save', add); setAdd(null); load(); } catch (e) { alert(e.message); } }}>Save</button>`}>
      <${Field} label="Title" onInput=${e => add.title = e.target.value}/><div class="row"><${Field} label="Category" value=${add.category} onInput=${e => add.category = e.target.value}/><${Field} label="Amount ₹" type="number" onInput=${e => add.amount = e.target.value}/></div>
    </${Modal}>`}
  </div>`;
}

/* ---------- Marketing / CRM ---------- */
function Marketing() {
  const [tab, setTab] = useState('camp'); const [camps, setCamps] = useState([]); const [fb, setFb] = useState(null); const [add, setAdd] = useState(null);
  const load = () => { api('campaigns').then(r => setCamps(r.campaigns)); api('feedback').then(setFb); };
  useEffect(() => { load(); }, []);
  const send = async (c) => { try { const r = await api('campaign_send', { id: c.id }); alert(r.note); load(); } catch (e) { alert(e.message); } };
  return html`<div>
    <div style="display:flex;gap:8px;margin-bottom:16px"><button class="btn sm ${tab === 'camp' ? 'plum' : ''}" onClick=${() => setTab('camp')}>Campaigns</button><button class="btn sm ${tab === 'fb' ? 'plum' : ''}" onClick=${() => setTab('fb')}>Feedback</button><span style="flex:1"></span>${tab === 'camp' && html`<button class="btn primary" onClick=${() => setAdd({ channel: 'whatsapp', audience: 'all' })}>+ Campaign</button>`}</div>
    ${tab === 'camp' ? html`<div class="card"><table><thead><tr><th>Title</th><th>Channel</th><th>Sent</th><th style="text-align:right">Action</th></tr></thead><tbody>
      ${camps.map(c => html`<tr><td style="font-weight:600">${c.title}</td><td style="text-transform:uppercase">${c.channel}</td><td>${c.sent}</td><td style="text-align:right"><button class="btn sm primary" onClick=${() => send(c)}>Send</button></td></tr>`)}
      ${!camps.length && html`<tr><td colspan="4"><${Empty} icon="📣" text="No campaigns yet"/></td></tr>`}
    </tbody></table></div>`
    : html`<div>${fb && html`<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));margin-bottom:14px"><div class="card stat"><div class="lbl">Avg rating</div><div class="val">${fb.avg} ★</div></div><div class="card stat"><div class="lbl">Reviews</div><div class="val">${fb.count}</div></div></div>`}
      <div class="card"><table><thead><tr><th>Customer</th><th>Rating</th><th>Comment</th></tr></thead><tbody>
      ${fb && fb.feedback.map(f => html`<tr><td style="font-weight:600">${f.customer_name}</td><td>${'★'.repeat(f.rating)}</td><td style="color:var(--muted)">${f.comment || '—'}</td></tr>`)}
      ${fb && !fb.feedback.length && html`<tr><td colspan="3"><${Empty} icon="⭐" text="No feedback yet"/></td></tr>`}
    </tbody></table></div></div>`}
    ${add && html`<${Modal} title="New campaign" onClose=${() => setAdd(null)} footer=${html`<button class="btn" onClick=${() => setAdd(null)}>Cancel</button><button class="btn primary" onClick=${async () => { try { await api('campaign_save', add); setAdd(null); load(); } catch (e) { alert(e.message); } }}>Save</button>`}>
      <${Field} label="Title" onInput=${e => add.title = e.target.value}/>
      <div class="field"><label>Channel</label><select onChange=${e => add.channel = e.target.value}><option value="whatsapp">WhatsApp</option><option value="sms">SMS</option></select></div>
      <div class="field"><label>Message</label><textarea rows="3" onInput=${e => add.message = e.target.value}></textarea></div>
    </${Modal}>`}
  </div>`;
}

/* ---------- AI Insights ---------- */
function AIInsights() {
  const [brief, setBrief] = useState(null); const [fc, setFc] = useState(null); const [me, setMe] = useState(null); const [rv, setRv] = useState(null);
  useEffect(() => { api('ai_brief').then(setBrief).catch(() => {}); api('ai_forecast').then(setFc).catch(() => {}); api('ai_menu').then(setMe).catch(() => {}); api('ai_reviews').then(setRv).catch(() => {}); }, []);
  const cl = { 'Star': 'var(--ok)', 'Plowhorse (popular, low value)': '#b4660f', 'Puzzle (high value, push it)': '#6d28d9', 'Dog (consider dropping)': 'var(--bad)' };
  return html`<div>
    <div class="card pad" style="margin-bottom:16px;background:linear-gradient(135deg,#fff,#fdf6ff);border-color:#ead9f5">
      <div class="sectionttl">✨ Owner's daily brief ${brief && brief.ai ? '(AI)' : ''}</div>
      ${brief ? html`<div style="white-space:pre-line;font-size:15px;line-height:1.6">${brief.brief}</div>` : html`<${Spin}/>`}
    </div>
    <div class="grid" style="grid-template-columns:1fr 1fr">
      <div class="card pad"><div class="sectionttl">7-day sales forecast</div>
        ${fc ? fc.forecast.map(f => html`<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f3ece4"><span>${f.day} ${f.date.slice(5)}</span><span style="font-weight:700">${money(f.estimate)}</span></div>`) : html`<${Spin}/>`}
        ${fc && html`<div style="color:var(--muted);font-size:12.5px;margin-top:8px">Avg/day ${money(fc.avg_daily)} · from ${fc.history_days} days</div>`}
      </div>
      <div class="card pad"><div class="sectionttl">Review analysis</div>
        ${rv ? html`<div style="font-size:30px;font-weight:800;font-family:'Sora'">${rv.avg} ★</div><div style="color:var(--muted);font-size:13px;margin-bottom:10px">${rv.count} reviews · ${rv.positive} positive · ${rv.negative} negative</div>
          ${Object.keys(rv.themes || {}).length ? html`<div class="sectionttl">Common themes</div>${Object.entries(rv.themes).map(([k, v]) => html`<span class="tag" style="margin:2px;display:inline-block;text-transform:capitalize">${k} (${v})</span>`)}` : html`<div style="color:var(--muted)">No themes yet</div>`}` : html`<${Spin}/>`}
      </div>
    </div>
    <div class="card pad" style="margin-top:16px"><div class="sectionttl">Menu engineering</div>
      <table><thead><tr><th>Item</th><th>Sold</th><th>Revenue</th><th>Class</th></tr></thead><tbody>
        ${me && me.classes.map(c => html`<tr><td style="font-weight:600">${c.name}</td><td>${c.qty}</td><td>${money(c.amount)}</td><td><span style="color:${cl[c.class] || 'var(--ink)'};font-weight:700;font-size:13px">${c.class}</span></td></tr>`)}
        ${me && !me.classes.length && html`<tr><td colspan="4" style="color:var(--muted)">${me.note || 'No data'}</td></tr>`}
      </tbody></table>
    </div>
  </div>`;
}

/* ---------- Shell ---------- */
const PAGES = { dashboard: Dashboard, pos: POS, floor: Floor, kds: KDS, online: Online, menu: Menu, inventory: Inventory, purchase: Purchase, finance: Finance, orders: Orders, reports: Reports, marketing: Marketing, customers: Customers, ai: AIInsights, team: Team, settings: Settings, reservations: Reservations, dayclose: DayClose, gst: GstReport, offers: Offers };
function App() {
  const [boot, setBoot] = useState(null); // {setup, user, demo, org}
  const [page, setPage] = useState('dashboard');
  const [showLogin, setShowLogin] = useState(false);
  const ctxRef = useRef({}); const [menuOpen, setMenuOpen] = useState(false);
  const reload = useCallback(async () => {
    const st = await api('setup_status');
    if (!st.setup) { setBoot({ setup: false }); return; }
    const me = await api('me'); window.__edition = me.edition; setBoot({ setup: true, user: me.user, demo: me.demo, org: me.org, edition: me.edition });
  }, []);
  useEffect(() => { reload().catch(() => setBoot({ setup: true, user: null, offline: true })); }, [reload]);
  if (!boot) return html`<${Spin}/>`;
  if (!boot.setup) return html`<${Setup} onDone=${reload}/>`;
  if (!boot.user && !boot.demo && !showLogin) return html`<${Login} onDone=${reload} onDemo=${boot.demo ? () => setShowLogin(false) : null}/>`;
  if (!boot.user && showLogin) return html`<${Login} onDone=${reload}/>`;
  const go = (p, ctx) => { if (ctx) ctxRef.current = { ...ctxRef.current, ...ctx }; setPage(p); setMenuOpen(false); };
  const allowed = allowedPages(boot.user);
  const navItems = NAV.filter(n => allowed.includes(n[0]));
  const curPage = allowed.includes(page) ? page : (allowed[0] || 'dashboard');
  const Page = PAGES[curPage] || Dashboard;
  const title = (NAV.find(n => n[0] === curPage) || [, 'Dashboard'])[1];
  const logout = async () => { if (AxOffline.pending() && !confirm('Some offline bills are not saved to the server yet. Sign out anyway? They stay on this device.')) return; try { await api('logout'); } catch (e) {} setToken(''); AxOffline.clear(); reload(); };
  return html`<div class="app">
    ${menuOpen && html`<div class="shade" onClick=${() => setMenuOpen(false)}></div>`}
    <aside class=${'side' + (menuOpen ? ' show' : '')}>
      <div class="logo"><span class="dot">A</span> Restaurant OS</div>
      <nav class="nav">${navItems.map(n => html`<a class=${curPage === n[0] ? 'on' : ''} onClick=${() => go(n[0])}><span class="ic">${n[2]}</span>${n[1]}</a>`)}</nav>
      <div class="foot">${boot.org ? boot.org.name : 'Auxora'} · by Auxora</div>
    </aside>
    <div class="main">
      <header class="top">
        <button class="btn sm ghost burger" aria-label="Menu" onClick=${() => setMenuOpen(true)}>☰</button><h2>${title}</h2><span class="sp" style="flex:1"></span>
        <${NetChip} go=${go}/>
        ${boot.demo ? html`<span class="chip demo">Demo mode</span>` : html`<span class="chip live">Live</span>`}
        ${boot.user ? html`<span class="chip">${boot.user.name} · ${boot.user.role}</span><button class="btn sm ghost" onClick=${logout}>Sign out</button>`
          : html`<button class="btn sm primary" onClick=${() => setShowLogin(true)}>Sign in</button>`}
      </header>
      <div class="content">${React.createElement(Page, { ctx: ctxRef.current, go, boot })}</div>
    </div>
  </div>`;
}
$root.render(html`<${App}/>`);
