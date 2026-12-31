/* Auxora Restaurant OS — bookings, day close, GST, offers, split/merge, printer */
const tody = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10); // India date, same as the server
const KV = ({ k, v, b, bad }) => html`<div class=${'kv' + (b ? ' b' : '')}><span>${k}</span><span style=${bad ? 'color:var(--bad)' : ''}>${v}</span></div>`;
function csv(name, rows) {
  const t = rows.map(r => r.map(c => { let s = String(c == null ? '' : c); if (/^[=+\-@]/.test(s) && isNaN(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- printing: browser, or direct through the print helper on this PC ---------- */
const printerCfg = () => { try { return Object.assign({ mode: 'browser', drawer: false }, JSON.parse(localStorage.getItem('ax_printer') || '{}')); } catch (e) { return { mode: 'browser' }; } };
const BRIDGE = 'http://127.0.0.1:9110';
// Bills are drawn as an image so Hindi / Marathi names and ₹ print on any ESC/POS printer.
function escImage(lines) {
  const W = 576, F = b => (b.big ? 'bold 34px ' : b.b ? 'bold 25px ' : '24px ') + '"Noto Sans","Nirmala UI",Arial,sans-serif', c = document.createElement('canvas'); let g = c.getContext('2d');
  const wrap = (t, w) => { const out = []; let cur = ''; String(t).split(' ').forEach(x => { const n = cur ? cur + ' ' + x : x; if (cur && g.measureText(n).width > w) { out.push(cur); cur = x; } else cur = n; }); out.push(cur); return out; };
  const draw = []; let y = 6;
  lines.forEach(l => {
    if (l.hr) { draw.push({ hr: y + 9 }); y += 20; return; }
    g.font = F(l); const h = l.big ? 44 : 33, rw = l.r ? g.measureText(l.r).width + 16 : 0;
    wrap(l.t, W - rw - 8).forEach((t, i) => { draw.push({ l, t, r: i ? '' : l.r, y: y + h - 9 }); y += h; });
  });
  c.width = W; c.height = y + 10; g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.fillStyle = '#000';
  draw.forEach(d => { if (d.hr) { for (let x = 0; x < W; x += 12) g.fillRect(x, d.hr, 7, 2); return; } g.font = F(d.l); g.textAlign = d.l.c ? 'center' : 'left'; g.fillText(d.t, d.l.c ? W / 2 : 4, d.y); if (d.r) { g.textAlign = 'right'; g.fillText(d.r, W - 4, d.y); } });
  const px = g.getImageData(0, 0, W, c.height).data, out = [27, 64], bw = W / 8;
  for (let top = 0; top < c.height; top += 200) {
    const h = Math.min(200, c.height - top); out.push(29, 118, 48, 0, bw, 0, h & 255, h >> 8);
    for (let r = 0; r < h; r++) for (let b = 0; b < bw; b++) { let v = 0; for (let k = 0; k < 8; k++) if (px[((top + r) * W + b * 8 + k) * 4] < 150) v |= 128 >> k; out.push(v); }
  }
  out.push(10, 10, 29, 86, 66, 0); return out; // feed and cut
}
function escBill(b) {
  const o = b.order, L = [], hr = { hr: 1 }, c = (t, x) => t && L.push(Object.assign({ t, c: 1 }, x)), kv = (t, r, x) => L.push(Object.assign({ t, r }, x));
  c(b.org.name || 'Restaurant', { big: 1 }); c(b.org.address); c(b.org.phone && 'Ph: ' + b.org.phone); c(b.gstin && 'GSTIN: ' + b.gstin); L.push(hr);
  L.push({ t: 'Bill: ' + o.code + (b.table ? ' · ' + b.table : '') + ' · ' + o.type }, { t: (o.created_at || '').slice(0, 16).replace('T', ' ') }, hr);
  (o.items || []).forEach(l => kv(l.qty + ' x ' + l.name + (l.variation ? ' (' + l.variation + ')' : ''), money(l.amount))); L.push(hr);
  kv('Subtotal', money(o.subtotal)); if (+o.discount) kv('Discount', '-' + money(o.discount)); if (+o.packaging) kv('Packaging', money(o.packaging)); if (+o.delivery) kv('Delivery', money(o.delivery));
  if (+b.cgst) { kv('CGST ' + b.tax_rate / 2 + '%', money(b.cgst)); kv('SGST ' + b.tax_rate / 2 + '%', money(b.sgst)); }
  L.push(hr); kv('TOTAL', money(o.total), { big: 1 }); (o.payments || []).forEach(p => kv((p.mode || '').toUpperCase(), money(p.amount))); if (+o.points_earned) c('Points earned: ' + o.points_earned);
  L.push(hr); c(b.print_footer || 'Thank you!');
  const d = escImage(L); return printerCfg().drawer && (o.payments || []).some(p => p.mode === 'cash') ? [27, 112, 0, 50, 250].concat(d) : d;
}
function escKot(o, items, no, table) {
  const L = [{ t: 'KITCHEN - KOT' + (no ? ' #' + no : ''), c: 1, big: 1 }, { t: o.code + ' · ' + o.type + (table ? ' · ' + table : ''), c: 1, b: 1 }, { t: new Date().toLocaleTimeString(), c: 1 }, { hr: 1 }];
  items.forEach(l => { L.push({ t: l.qty + ' x ' + l.name + (l.variation ? ' (' + l.variation + ')' : ''), big: 1 }); if (l.note) L.push({ t: '   ' + l.note }); }); L.push({ hr: 1 }); return escImage(L);
}
async function toBridge(kind, bytes) {
  let s = ''; for (let i = 0; i < bytes.length; i += 8000) s += String.fromCharCode.apply(null, bytes.slice(i, i + 8000));
  const r = await fetch(BRIDGE + '/print', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, data: btoa(s) }) }); const j = await r.json(); if (!j.ok) throw new Error(j.error || 'Printer error');
}
async function printOut(kind, htmlFn, escFn) {
  if (printerCfg().mode === 'bridge') { try { await toBridge(kind, escFn()); return; } catch (e) { alert('Direct print failed: ' + (e instanceof TypeError ? 'the print helper is not running on this computer' : e.message) + '. Opening the normal print window.'); } }
  printDoc(htmlFn());
}
function PrinterCard() {
  const [c, setC] = useState(printerCfg()); const [msg, setMsg] = useState('');
  const set = x => { const n = { ...c, ...x }; setC(n); localStorage.setItem('ax_printer', JSON.stringify(n)); };
  const test = async () => { setMsg('Printing…'); try { await toBridge('bill', escImage([{ t: 'Test print', c: 1, big: 1 }, { t: 'टेस्ट प्रिंट ₹100', c: 1 }, { hr: 1 }, { t: 'Paper should cut below this line', c: 1 }])); setMsg('Sent ✓ Check that the paper was cut.'); } catch (e) { setMsg(e instanceof TypeError ? 'Print helper not found. Start it on this computer and try again.' : e.message); } };
  return html`<div class="card pad"><div class="sectionttl">Printer on this computer</div>
    <div class="field"><label>How to print</label><select value=${c.mode} onChange=${e => set({ mode: e.target.value })}><option value="browser">Browser print window</option><option value="bridge">Direct, with auto-cut (print helper)</option></select></div>
    ${c.mode === 'bridge' && html`<div><label class="ck"><input type="checkbox" checked=${c.drawer} onChange=${e => set({ drawer: e.target.checked })}/> Open cash drawer on cash bills</label>
      <div class="hint">1. Download the helper on the counter PC. 2. Unzip and double-click "Start print helper". 3. Press Test.</div>
      <div style="display:flex;gap:8px"><a class="btn sm" href="/download/auxora-print-helper.zip">Download helper (Windows)</a><button class="btn sm primary" onClick=${test}>Test print</button></div></div>`}
    <div class="hint" style="margin-top:8px">${msg || 'Saved only on this computer.'}</div></div>`;
}

/* ---------- offline status ---------- */
function NetChip({ go }) {
  const [, up] = useState(0); const [show, setShow] = useState(false);
  useEffect(() => AxOffline.sub(() => up(n => n + 1)), []);
  const off = AxOffline.isOff(), q = AxOffline.queue(), op = AxOffline.open(), bad = q.some(x => x.error);
  if (!off && !q.length && !op.length) return '';
  return html`<button class="chip" style=${'border:none;background:' + (bad ? '#fbeaea;color:var(--bad)' : '#fff4e5;color:#b4660f')} onClick=${() => setShow(true)}>${off ? '● Offline' : 'Online'}${q.length ? ' · ' + q.length + ' to sync' : ''}${bad ? ' · check' : ''}</button>
    ${show && html`<${Modal} title="Offline bills" onClose=${() => setShow(false)} footer=${html`<button class="btn primary" onClick=${() => AxOffline.sync()}>Sync now</button>`}>
      <div class="hint">Bills made without internet are kept on this device and sent to the server when it is back. Do not clear browser data before they sync.</div>
      ${op.map(o => html`<div class="kv"><span>${o.code} · unpaid · ${money(o.total)}</span><button class="btn sm" onClick=${() => { setShow(false); go('dashboard'); setTimeout(() => go('pos', { posOrder: o.id }), 0); }}>Open</button></div>`)}
      ${q.map(x => html`<div style="padding:9px 0;border-bottom:1px solid #f3ece4"><b>${x.code}</b> · ${money(x.total)} · ${x.mode}<div style=${x.error ? 'color:var(--bad);font-size:13px' : 'color:var(--muted);font-size:13px'}>${x.error || 'Waiting to sync'}</div>
        ${x.error && html`<div style="display:flex;gap:6px;margin-top:6px"><button class="btn sm" onClick=${() => AxOffline.retry(x.uuid)}>Try again</button><button class="btn sm" onClick=${() => AxOffline.retry(x.uuid, true)}>Save as separate bill</button><button class="btn sm danger" onClick=${() => { if (confirm('Delete this bill from the device? It will not reach your reports.')) AxOffline.drop(x.uuid); }}>Delete</button></div>`}</div>`)}
      ${!q.length && !op.length && html`<div class="hint">No bills waiting.</div>`}
    </${Modal}>`}`;
}

/* ---------- POS: customer & offers, split, table ---------- */
function OfferBox({ order, cust, setCust, onOrder, onClose }) {
  const [f, setF] = useState({ phone: '', name: '', code: order.coupon_code || '', pts: order.points_used || '' }); const [l, setL] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('offers').then(r => setL(r.loyalty)).catch(() => {}); if (order.customer_id && !cust) api('customers').then(r => { const c = r.customers.find(x => x.id === order.customer_id); if (c) setCust(c); }).catch(() => {}); }, []);
  const run = async (n, b, done) => { setMsg(''); try { const r = await api(n, { order_id: order.id, ...b }); if (r.customer) setCust(r.customer); onOrder(r.order); setMsg(done); } catch (e) { setMsg(e.message); } };
  return html`<${Modal} title="Customer & offers" onClose=${onClose} footer=${html`<button class="btn primary" onClick=${onClose}>Done · ${money(order.total)}</button>`}>
    ${cust && html`<div class="card pad" style="margin-bottom:14px"><b>${cust.name}</b> · ${cust.phone}<div class="hint" style="margin:4px 0 0">${cust.points} points${l && l.value ? ' = ' + money(cust.points * l.value) : ''}</div></div>`}
    <div class="row"><${Field} label="Customer phone" inputmode="numeric" value=${f.phone} onInput=${e => setF({ ...f, phone: e.target.value })}/><${Field} label="Name (new customer)" value=${f.name} onInput=${e => setF({ ...f, name: e.target.value })}/></div>
    <button class="btn sm" style="margin-bottom:16px" onClick=${() => run('order_customer', { phone: f.phone, name: f.name }, 'Customer added ✓')}>${cust ? 'Change customer' : 'Add customer'}</button>
    <div class="inl"><${Field} label="Coupon code" value=${f.code} onInput=${e => setF({ ...f, code: e.target.value.toUpperCase() })}/><button class="btn" onClick=${() => run('order_coupon', { code: f.code }, f.code ? 'Coupon applied ✓' : 'Coupon removed')}>Apply</button></div>
    ${l && l.on ? html`<div class="inl"><${Field} label=${'Use points (at least ' + l.min + ')'} type="number" value=${f.pts} onInput=${e => setF({ ...f, pts: e.target.value })}/><button class="btn" onClick=${() => run('order_points', { points: f.pts }, +f.pts ? 'Points applied ✓' : 'Points removed')}>Apply</button></div>` : ''}
    ${msg && html`<div style=${'font-weight:600;color:' + (/✓|removed/.test(msg) ? 'var(--ok)' : 'var(--bad)')}>${msg}</div>`}
  </${Modal}>`;
}
function SplitBox({ order, onDone, onClose }) {
  const [q, setQ] = useState({}); const amt = order.items.reduce((s, l) => s + (q[l.id] || 0) * l.price, 0);
  const go = async () => { try { const r = await api('order_split', { order_id: order.id, rows: Object.entries(q).map(([id, qty]) => ({ id: +id, qty })) }); onDone(r.order); } catch (e) { alert(e.message); } };
  return html`<${Modal} title="Split bill" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Cancel</button><button class="btn primary" disabled=${!amt} onClick=${go}>Make second bill · ${money(amt)}</button>`}>
    <div class="hint">Choose what goes on the second bill. The first bill stays open on the table.</div>
    ${order.items.map(l => html`<div class="cline"><div class="nm">${l.name}<div class="hint" style="margin:0">${l.qty} on bill · ${money(l.price)}</div></div><div class="qty"><button onClick=${() => setQ({ ...q, [l.id]: Math.max(0, (q[l.id] || 0) - 1) })}>−</button><span>${q[l.id] || 0}</span><button onClick=${() => setQ({ ...q, [l.id]: Math.min(+l.qty, (q[l.id] || 0) + 1) })}>+</button></div></div>`)}
  </${Modal}>`;
}
function MoveBox({ order, onDone, onClose }) {
  const [t, setT] = useState(null); useEffect(() => { api('floor').then(r => setT(r.tables)).catch(e => alert(e.message)); }, []);
  const go = async x => { if (x.open_order && !confirm('Join this bill with the bill on ' + x.name + '?')) return; try { onDone((await api('order_move', { order_id: order.id, table_id: x.id })).order); } catch (e) { alert(e.message); } };
  return html`<${Modal} title="Move or join table" onClose=${onClose}><div class="hint">Free table: the bill moves there. Running table: both bills become one.</div>
    ${t ? html`<div class="tables" style="grid-template-columns:repeat(auto-fill,minmax(90px,1fr))">${t.filter(x => x.id !== order.table_id).map(x => html`<div class="tbl ${x.status}" onClick=${() => go(x)}><div class="nm">${x.name}</div><div class="st">${x.open_order ? 'Join' : 'Free'}</div></div>`)}</div>` : html`<${Spin}/>`}</${Modal}>`;
}

/* ---------- Bookings ---------- */
function Reservations({ go }) {
  const [day, setDay] = useState(tody()); const [d, setD] = useState(null); const [e, setE] = useState(null); const [seat, setSeat] = useState(null);
  const load = () => api('reservations', { day }).then(setD).catch(x => alert(x.message)); useEffect(() => { load(); }, [day]);
  const st = async (r, status, table_id) => { try { const x = await api('reservation_status', { id: r.id, status, ...(table_id ? { table_id } : {}) }); setSeat(null); if (status === 'seated') go('pos', { posTable: x.table_id }); else load(); } catch (x) { alert(x.message); } };
  const save = async () => { try { await api('reservation_save', { ...e, day: e.day || day }); setE(null); load(); } catch (x) { alert(x.message); } };
  const LB = { booked: 'Booked', waiting: 'Waiting', seated: 'Seated', cancelled: 'Cancelled', noshow: 'No show' };
  if (!d) return html`<${Spin}/>`;
  const list = (ttl, rows) => html`<div style="margin-bottom:20px"><div class="sectionttl">${ttl} (${rows.length})</div><div class="card scroll"><table><thead><tr><th>Time</th><th>Guest</th><th>People</th><th>Table</th><th>Status</th><th></th></tr></thead><tbody>
    ${rows.map(r => html`<tr><td><b>${r.at_time}</b></td><td>${r.name}<div class="hint" style="margin:0">${r.phone}${r.note ? ' · ' + r.note : ''}</div></td><td>${r.guests}</td><td>${r.table_name || '—'}</td><td><span class=${'tag ' + (r.status === 'seated' ? 'paid' : ['booked', 'waiting'].includes(r.status) ? 'open' : 'void')}>${LB[r.status]}</span></td>
      <td style="text-align:right;white-space:nowrap">${['booked', 'waiting'].includes(r.status) && html`<button class="btn sm primary" onClick=${() => r.table_id ? st(r, 'seated') : setSeat(r)}>Seat</button> <button class="btn sm ghost" onClick=${() => setE(r)}>Edit</button> <button class="btn sm ghost" onClick=${() => st(r, 'noshow')}>No show</button> <button class="btn sm danger" onClick=${() => st(r, 'cancelled')}>Cancel</button>`}</td></tr>`)}
    ${!rows.length && html`<tr><td colspan="6" style="color:var(--muted)">None</td></tr>`}</tbody></table></div></div>`;
  const nowT = new Date().toTimeString().slice(0, 5);
  return html`<div><div class="bar"><input class="btn" type="date" value=${day} onInput=${x => setDay(x.target.value)}/><span class="gap"></span><button class="btn" onClick=${() => setE({ status: 'waiting', guests: 2, at_time: nowT })}>+ Waitlist</button><button class="btn primary" onClick=${() => setE({ status: 'booked', guests: 2, at_time: '20:00' })}>+ Booking</button></div>
    ${list('Waiting now', d.rows.filter(r => r.status === 'waiting'))}${list('Bookings', d.rows.filter(r => r.status !== 'waiting'))}
    ${e && html`<${Modal} title=${(e.id ? 'Edit ' : 'New ') + (e.status === 'waiting' ? 'waitlist entry' : 'booking')} onClose=${() => setE(null)} footer=${html`<button class="btn" onClick=${() => setE(null)}>Cancel</button><button class="btn primary" onClick=${save}>Save</button>`}>
      <div class="row"><${Field} label="Guest name" value=${e.name || ''} onInput=${x => setE({ ...e, name: x.target.value })}/><${Field} label="Phone" value=${e.phone || ''} onInput=${x => setE({ ...e, phone: x.target.value })}/></div>
      <div class="row"><${Field} label="Date" type="date" value=${e.day || day} onInput=${x => setE({ ...e, day: x.target.value })}/><${Field} label="Time" type="time" value=${e.at_time} onInput=${x => setE({ ...e, at_time: x.target.value })}/><${Field} label="People" type="number" value=${e.guests} onInput=${x => setE({ ...e, guests: x.target.value })}/></div>
      <div class="field"><label>Table (optional)</label><select value=${e.table_id || 0} onChange=${x => setE({ ...e, table_id: +x.target.value })}><option value="0">Decide later</option>${d.tables.map(t => html`<option value=${t.id}>${t.name} · ${t.seats} seats</option>`)}</select></div>
      <${Field} label="Note" value=${e.note || ''} onInput=${x => setE({ ...e, note: x.target.value })}/></${Modal}>`}
    ${seat && html`<${Modal} title=${'Seat ' + seat.name} onClose=${() => setSeat(null)}><div class="tables" style="grid-template-columns:repeat(auto-fill,minmax(90px,1fr))">${d.tables.filter(t => t.status !== 'running').map(t => html`<div class="tbl" onClick=${() => st(seat, 'seated', t.id)}><div class="nm">${t.name}</div><div class="st">${t.seats} seats</div></div>`)}</div></${Modal}>`}
  </div>`;
}

/* ---------- Day close & shift ---------- */
function zHTML(d) {
  const n = d.close ? d.close.snapshot : d.live, c = d.close, r = (a, b) => `<tr><td>${esc(a)}</td><td class="rowr">${esc(b)}</td></tr>`;
  return `<div class="c b lg">${esc(d.org.name)}</div>${d.gstin ? `<div class="c sm">GSTIN: ${esc(d.gstin)}</div>` : ''}<div class="c b">DAY REPORT (Z)</div><div class="c sm">${d.day}${c ? '' : ' · NOT CLOSED'}</div><hr><table>${r('Bills', n.bills)}${r('Item sales', money(n.gross))}${r('Discount', '-' + money(n.discount))}${r('GST', money(n.tax))}${r('Packaging + delivery', money(+n.packaging + +n.delivery))}</table><hr><table><tr><td class="b lg">TOTAL</td><td class="rowr b lg">${money(n.sales)}</td></tr></table><hr><table>${n.by_mode.map(m => r(m.mode.toUpperCase() + ' (' + m.c + ')', money(m.s))).join('')}</table><hr><table>${r('Cancelled bills (' + n.voids.c + ')', money(n.voids.s))}${c ? r('Opening cash', money(c.opening)) + r('Cash paid out', money(c.cash_out)) + r('Cash expected', money(c.expected)) + r('Cash counted', money(c.counted)) + r('Difference', money(c.counted - c.expected)) : ''}</table>`;
}
function DayClose({ boot }) {
  const [day, setDay] = useState(tody()); const [d, setD] = useState(null); const [f, setF] = useState({ opening: '', counted: '', cash_out: '', note: '' }); const [sh, setSh] = useState(null); const [amt, setAmt] = useState('');
  const load = () => { api('day_report', { day }).then(r => { setD(r); const c = r.close; setF({ opening: c ? c.opening : '', counted: c ? c.counted : '', cash_out: c ? c.cash_out : (r.live.expenses || ''), note: c ? c.note || '' : '' }); }).catch(e => alert(e.message)); api('shift').then(setSh).catch(() => {}); };
  useEffect(() => { load(); }, [day]); if (!d) return html`<${Spin}/>`;
  const n = d.live, exp = (+f.opening || 0) + n.cash - (+f.cash_out || 0), diff = (+f.counted || 0) - exp, late = d.close && Math.abs(d.close.sales - n.sales) > 0.009;
  const close = async () => { if (f.counted === '') return alert('Count the cash and enter it first'); if (n.open_bills && !confirm(n.open_bills + ' bills are still unpaid. Close the day anyway?')) return; try { await api('day_close', { day, ...f }); load(); } catch (e) { alert(e.message); } };
  const shift = async open => { try { const r = await api(open ? 'shift_open' : 'shift_close', open ? { opening: amt } : { counted: amt }); if (!open) alert('Shift closed. Difference: ' + money(r.difference)); setAmt(''); load(); } catch (e) { alert(e.message); } };
  return html`<div><div class="bar"><input class="btn" type="date" max=${tody()} value=${day} onInput=${e => setDay(e.target.value)}/><span class="chip ${d.close ? 'live' : 'demo'}">${d.close ? 'Closed by ' + (d.close.closed_name || '') + ' at ' + d.close.closed_at.slice(11, 16) : 'Not closed'}</span><span class="gap"></span><button class="btn" onClick=${() => printDoc(zHTML(d))}>🖨 Print Z-report</button></div>
    ${late && html`<div class="warn">Sales changed after this day was closed: ${money(d.close.sales)} at closing, ${money(n.sales)} now. Close it again to update.</div>`}
    <div class="grid g3"><div class="card stat"><div class="lbl">Total sales</div><div class="val">${money(n.sales)}</div><div class="sub">${n.bills} bills</div></div><div class="card stat"><div class="lbl">GST</div><div class="val">${money(n.tax)}</div><div class="sub">Discount ${money(n.discount)}</div></div><div class="card stat"><div class="lbl">Cash sales</div><div class="val">${money(n.cash)}</div><div class="sub">${n.open_bills} unpaid bills</div></div></div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card pad"><div class="sectionttl">Close the day</div><div class="row"><${Field} label="Opening cash ₹" type="number" value=${f.opening} onInput=${e => setF({ ...f, opening: e.target.value })}/><${Field} label="Cash paid out ₹" type="number" value=${f.cash_out} onInput=${e => setF({ ...f, cash_out: e.target.value })}/></div><${Field} label="Cash counted in drawer ₹" type="number" value=${f.counted} onInput=${e => setF({ ...f, counted: e.target.value })}/><${Field} label="Note" value=${f.note} onInput=${e => setF({ ...f, note: e.target.value })}/>
        <${KV} k="Cash expected" v=${money(exp)}/><${KV} k="Difference" b=1 bad=${f.counted !== '' && Math.abs(diff) > 0.009} v=${f.counted === '' ? '—' : money(diff)}/><button class="btn primary" style="width:100%;justify-content:center;margin-top:12px" onClick=${close}>${d.close ? 'Close again' : 'Close day'}</button></div>
      <div class="card pad"><div class="sectionttl">Payments</div>${n.by_mode.map(m => html`<${KV} k=${m.mode.toUpperCase() + ' · ' + m.c} v=${money(m.s)}/>`)}${!n.by_mode.length && html`<div class="hint">No payments</div>`}<div class="sectionttl" style="margin-top:16px">Order type</div>${n.by_type.map(m => html`<${KV} k=${m.type + ' · ' + m.c} v=${money(m.s)}/>`)}<${KV} k=${'Cancelled · ' + n.voids.c} v=${money(n.voids.s)}/></div>
    </div>
    ${sh && html`<div class="card pad" style="margin-top:16px"><div class="sectionttl">My shift</div>${sh.current ? html`<div class="hint">Open since ${sh.current.opened_at.slice(0, 16).replace('T', ' ')} · cash expected ${money(sh.current.expected)}</div>` : html`<div class="hint">No open shift</div>`}<div class="inl" style="max-width:380px"><${Field} label=${sh.current ? 'Cash counted ₹' : 'Opening cash ₹'} type="number" value=${amt} onInput=${e => setAmt(e.target.value)}/><button class="btn primary" onClick=${() => shift(!sh.current)}>${sh.current ? 'Close shift' : 'Open shift'}</button></div>
      <div class="scroll"><table><thead><tr><th>Staff</th><th>Opened</th><th>Closed</th><th>Expected</th><th>Counted</th><th>Difference</th></tr></thead><tbody>${sh.shifts.filter(s => s.status === 'closed').slice(0, 10).map(s => html`<tr><td>${s.name}</td><td>${s.opened_at.slice(5, 16).replace('T', ' ')}</td><td>${s.closed_at.slice(5, 16).replace('T', ' ')}</td><td>${money(s.expected)}</td><td>${money(s.counted)}</td><td>${money(s.counted - s.expected)}</td></tr>`)}</tbody></table></div></div>`}
    <div class="card pad" style="margin-top:16px"><div class="sectionttl">Items sold</div><div class="scroll"><table><tbody>${n.items.map(i => html`<tr><td>${i.name}</td><td>${i.qty}</td><td style="text-align:right">${money(i.amt)}</td></tr>`)}</tbody></table></div></div>
  </div>`;
}

/* ---------- GST ---------- */
const GST_STATE = { '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim', 12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam', 19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat', 26: 'Dadra & Nagar Haveli & Daman & Diu', 27: 'Maharashtra', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshdweep', 32: 'Kerala', 33: 'Tamil Nadu', 34: 'Puducherry', 35: 'Andaman & Nicobar Islands', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh' };
function GstReport() {
  const t = tody(); const [from, setFrom] = useState(t.slice(0, 8) + '01'); const [to, setTo] = useState(t); const [r, setR] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { api('gst_report', { from, to }).then(x => { setR(x); setErr(''); }).catch(e => setErr(e.message)); }, [from, to]);
  if (err) return html`<${Empty} icon="🔒" text=${err}/>`; if (!r) return html`<${Spin}/>`;
  const x = r.total, half = v => (Math.round(v * 50) / 100), f = from + '_' + to;
  const sum = () => csv('gst-summary_' + f + '.csv', [['GSTIN', r.gstin], ['From', from, 'To', to], [], ['Rate %', 'Bills', 'Taxable value', 'CGST', 'SGST', 'Total GST'], ...r.by_rate.map(b => [b.rate, b.bills, b.taxable, half(b.tax), Math.round((b.tax - half(b.tax)) * 100) / 100, b.tax]), [], ['Packaging and delivery charged without GST', x.other], [], ['Zomato / Swiggy bills (GST paid by the platform)', r.aggregator.bills, r.aggregator.taxable, '', '', r.aggregator.tax], [], ['Date', 'Bills', 'Taxable value', 'GST', 'Bill total'], ...r.daily.map(d => [d.day, d.bills, d.taxable, d.tax, d.total])]);
  const b2 = () => csv('gstr1-b2cs_' + f + '.csv', [['Type', 'Place Of Supply', 'Rate', 'Applicable % of Tax Rate', 'Taxable Value', 'Cess Amount', 'E-Commerce GSTIN'], ...r.by_rate.filter(b => +b.rate > 0).map(b => ['OE', GST_STATE[r.state] ? r.state + '-' + GST_STATE[r.state] : '', b.rate, '', b.taxable, 0, ''])]);
  const bl = () => csv('bills_' + f + '.csv', [['Bill no', 'Date', 'Type', 'Taxable value', 'GST %', 'CGST', 'SGST', 'Packaging + delivery', 'Bill total'], ...r.bills.map(b => [b.code, b.date, b.type, b.taxable, b.rate, b.cgst, b.sgst, b.other, b.total])]);
  const it = () => csv('items_' + f + '.csv', [['Item', 'SAC', 'Quantity', 'Taxable value'], ...r.items.map(i => [i.name, '996331', i.qty, i.taxable])]);
  return html`<div><div class="bar"><input class="btn" type="date" value=${from} onInput=${e => setFrom(e.target.value)}/><span>to</span><input class="btn" type="date" value=${to} onInput=${e => setTo(e.target.value)}/><span class="gap"></span><button class="btn primary" onClick=${sum}>⬇ GST summary</button><button class="btn" onClick=${b2}>GSTR-1 (B2C)</button><button class="btn" onClick=${bl}>Bills</button><button class="btn" onClick=${it}>Items</button></div>
    ${!r.gstin && html`<div class="warn">Add your GSTIN in Settings → Payments & printing so it appears on bills and in these files.</div>`}
    <div class="grid g3"><div class="card stat"><div class="lbl">Taxable value</div><div class="val">${money(x.taxable)}</div><div class="sub">${x.bills} bills</div></div><div class="card stat"><div class="lbl">CGST</div><div class="val">${money(half(x.tax))}</div></div><div class="card stat"><div class="lbl">SGST</div><div class="val">${money(x.tax - half(x.tax))}</div></div></div>
    ${r.aggregator.bills > 0 && html`<div class="card pad" style="margin-top:16px"><b>Zomato / Swiggy: ${r.aggregator.bills} bills, ${money(r.aggregator.taxable)}</b><div class="hint" style="margin:4px 0 0">Kept apart, because the platform pays the GST on these orders.</div></div>`}
    <div class="grid g2" style="margin-top:16px"><div class="card pad"><div class="sectionttl">Day by day</div>${r.daily.map(d => html`<${KV} k=${d.day + ' · ' + d.bills + ' bills'} v=${money(d.taxable) + ' + ' + money(d.tax)}/>`)}${!r.daily.length && html`<div class="hint">No paid bills in these dates</div>`}</div>
      <div class="card pad"><div class="sectionttl">Item-wise taxable sales</div>${r.items.slice(0, 30).map(i => html`<${KV} k=${i.name + ' × ' + i.qty} v=${money(i.taxable)}/>`)}</div></div>
    <div class="hint" style="margin-top:14px">Ask your CA to check these figures before filing.</div></div>`;
}

/* ---------- Points & coupons ---------- */
function Offers() {
  const [d, setD] = useState(null); const [l, setL] = useState(null); const [e, setE] = useState(null);
  const load = () => api('offers').then(r => { setD(r); setL(r.loyalty); }).catch(x => alert(x.message)); useEffect(() => { load(); }, []); if (!d) return html`<${Spin}/>`;
  const run = async (n, b) => { try { await api(n, b); setE(null); load(); if (n === 'loyalty_save') alert('Saved ✓'); } catch (x) { alert(x.message); } };
  return html`<div class="grid g2"><div class="card pad"><div class="sectionttl">Loyalty points</div><label class="ck"><input type="checkbox" checked=${!!l.on} onChange=${x => setL({ ...l, on: x.target.checked ? 1 : 0 })}/> Give points to customers</label>
      <${Field} label="1 point for every ₹ spent" type="number" value=${l.per} onInput=${x => setL({ ...l, per: x.target.value })}/><${Field} label="1 point is worth ₹" type="number" step="0.1" value=${l.value} onInput=${x => setL({ ...l, value: x.target.value })}/><${Field} label="Smallest number of points to use" type="number" value=${l.min} onInput=${x => setL({ ...l, min: x.target.value })}/>
      <div class="hint">A ₹1,000 bill earns ${Math.floor(1000 / (+l.per || 100))} points, worth ${money(Math.floor(1000 / (+l.per || 100)) * l.value)}.</div><button class="btn primary" onClick=${() => run('loyalty_save', l)}>Save</button></div>
    <div class="card pad"><div class="bar"><div class="sectionttl" style="margin:0">Coupons</div><span class="gap"></span><button class="btn sm primary" onClick=${() => setE({ kind: 'percent', active: 1 })}>+ Coupon</button></div>
      ${d.coupons.map(c => html`<div class="kv"><span><b>${c.code}</b> · ${c.kind === 'flat' ? money(c.value) : +c.value + '%'} off<div class="hint" style="margin:0">Min bill ${money(c.min_bill)} · used ${c.used}${+c.use_limit ? ' of ' + c.use_limit : ''}${c.valid_to ? ' · till ' + c.valid_to : ''}${+c.active ? '' : ' · off'}</div></span><button class="btn sm ghost" onClick=${() => setE(c)}>Edit</button></div>`)}${!d.coupons.length && html`<${Empty} icon="🎟" text="No coupons yet"/>`}</div>
    ${e && html`<${Modal} title=${e.id ? 'Edit coupon' : 'New coupon'} onClose=${() => setE(null)} footer=${html`<button class="btn primary" onClick=${() => run('coupon_save', e)}>Save</button>`}>
      <${Field} label="Code" value=${e.code || ''} onInput=${x => setE({ ...e, code: x.target.value.toUpperCase() })}/><div class="row"><div class="field"><label>Type</label><select value=${e.kind} onChange=${x => setE({ ...e, kind: x.target.value })}><option value="percent">% off</option><option value="flat">₹ off</option></select></div><${Field} label="Value" type="number" value=${e.value || ''} onInput=${x => setE({ ...e, value: x.target.value })}/></div>
      <div class="row"><${Field} label="Minimum bill ₹" type="number" value=${e.min_bill || ''} onInput=${x => setE({ ...e, min_bill: x.target.value })}/><${Field} label="Maximum discount ₹" type="number" value=${e.max_disc || ''} onInput=${x => setE({ ...e, max_disc: x.target.value })}/></div>
      <div class="row"><${Field} label="Total uses (0 = no limit)" type="number" value=${e.use_limit || 0} onInput=${x => setE({ ...e, use_limit: x.target.value })}/><${Field} label="Valid till" type="date" value=${e.valid_to || ''} onInput=${x => setE({ ...e, valid_to: x.target.value })}/></div>
      <label class="ck"><input type="checkbox" checked=${!!+e.active} onChange=${x => setE({ ...e, active: x.target.checked ? 1 : 0 })}/> Active</label></${Modal}>`}</div>`;
}
