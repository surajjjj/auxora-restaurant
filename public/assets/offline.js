/* Auxora Restaurant OS — billing that keeps working without internet.
   Reads are cached on this device. When the network drops, bills are made locally, queued, and sent to the server later. */
const AxOffline = (() => {
  const K = 'ax_restro_off';
  const POS = ['setup_status', 'me', 'menu', 'floor', 'settings', 'order_open', 'order_get', 'order_add_item', 'order_item_qty', 'order_charges', 'order_kot', 'order_pay', 'bill'];
  const READ = ['setup_status', 'me', 'menu', 'floor', 'settings'];
  let S; try { S = JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { S = {}; }
  S = Object.assign({ cache: {}, snap: {}, orders: {}, map: {}, queue: [], n: 0 }, S);
  let off = false; const subs = new Set();
  const save = () => { try { localStorage.setItem(K, JSON.stringify(S)); } catch (e) { alert('This device is out of storage. Offline bills may not be saved.'); } };
  const tell = () => subs.forEach(f => f());
  const setOff = v => { if (off !== v) { off = v; tell(); } };
  const r2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
  const uid = () => 'off-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const isLoc = id => String(id).startsWith('off-');
  const now = () => new Date(Date.now() + 19800000).toISOString().slice(0, 19) + '+05:30'; // same India time as the server
  const orgId = () => ((S.cache.me || {}).org || {}).id || 0;
  const copy = o => JSON.parse(JSON.stringify(o));

  function calc(o) {
    const sub = o.items.reduce((s, l) => s + +l.amount, 0), tx = ((S.cache.menu || {}).taxes || [])[0];
    const base = Math.max(0, sub - +o.discount);
    o.subtotal = r2(sub); o.tax = r2(base * (tx ? +tx.rate : 0) / 100); o.total = r2(base + o.tax + +o.packaging + +o.delivery);
    save(); tell(); return copy(o);
  }
  function blank(type, table) {
    S.n++; const id = uid();
    return S.orders[id] = { id, code: 'OFFLINE-' + S.n, type: type || 'dinein', table_id: +table || 0, customer_id: 0, status: 'open', subtotal: 0, tax: 0, discount: 0, packaging: 0, delivery: 0, total: 0, items: [], payments: [], created_at: now(), server_id: 0, org: orgId() };
  }
  function adopt(serverId) { // bring a bill that was started online onto this device
    if (S.map[serverId]) return S.orders[S.map[serverId]];
    const s = S.snap[serverId]; if (!s || s.status !== 'open') return null;
    const o = Object.assign(copy(s), { id: uid(), server_id: +serverId, org: orgId(), discount_reason: s.discount_reason || '' });
    S.orders[o.id] = o; S.map[serverId] = o.id; save(); return o;
  }
  const find = id => isLoc(id) ? S.orders[id] : (S.map[id] ? S.orders[S.map[id]] : null);
  const need = id => { const o = find(id) || adopt(id); if (!o) throw new Error('No internet, and this bill is not on this device.'); return o; };
  const ownerOfRow = rid => Object.values(S.orders).find(o => o.items.some(l => l.id === rid));

  const L = {
    order_open(b) {
      const t = +b.table_id || 0;
      if (t) {
        const have = Object.values(S.orders).find(o => o.table_id === t && o.status === 'open'); if (have) return { order: copy(have) };
        const f = ((S.cache.floor || {}).tables || []).find(x => x.id === t);
        if (f && f.open_order) return { order: copy(need(f.open_order)) };
      }
      const o = blank(b.type, t); save(); return { order: copy(o) };
    },
    order_get: b => ({ order: copy(need(b.id)) }),
    order_add_item(b) {
      const o = need(b.order_id), it = ((S.cache.menu || {}).items || []).find(i => i.id === +b.item_id); if (!it) throw new Error('Item not found on this device');
      let price = +it.price; const v = (it.variations || []).find(x => x.name === b.variation); if (v) price = +v.price;
      const ad = b.addons || []; ad.forEach(a => { price += +a.price || 0; });
      const q = Math.max(1, +b.qty || 1);
      o.items.push({ id: uid(), item_id: it.id, name: it.name, variation: b.variation || '', qty: q, price, amount: r2(price * q), note: ad.length ? '+ ' + ad.map(a => a.name).join(', ') : '', status: 'new', kot_id: 0 });
      return { order: calc(o) };
    },
    order_item_qty(b) {
      let o = ownerOfRow(b.item_row_id);
      if (!o) { const s = Object.values(S.snap).find(x => x.status === 'open' && (x.items || []).some(l => l.id === b.item_row_id)); o = s && adopt(s.id); }
      if (!o) throw new Error('No internet, and this bill is not on this device.');
      const i = o.items.findIndex(l => l.id === b.item_row_id);
      if (+b.qty <= 0) o.items.splice(i, 1); else { o.items[i].qty = +b.qty; o.items[i].amount = r2(o.items[i].price * b.qty); }
      return { order: calc(o) };
    },
    order_charges(b) { const o = need(b.order_id); ['discount', 'packaging', 'delivery'].forEach(k => { if (b[k] != null) o[k] = Math.max(0, +b[k] || 0); }); o.manual_disc = o.discount; o.discount_reason = b.discount_reason || ''; return { order: calc(o) }; },
    order_kot(b) { const o = need(b.order_id); o.kots = (o.kots || 0) + 1; o.items.forEach(l => { if (l.status === 'new') l.status = 'cooking'; }); save(); return { kot: o.code + '/' + o.kots }; },
    order_pay(b) {
      const o = need(b.order_id); calc(o); o.status = 'paid'; o.closed_at = now(); o.payments = [{ mode: b.mode || 'cash', amount: o.total }];
      S.queue.push({ uuid: o.id, org: o.org, code: o.code, server_order_id: o.server_id, type: o.type, table_id: o.table_id, items: o.items.map(l => ({ item_id: l.item_id, name: l.name, variation: l.variation, qty: +l.qty, price: +l.price, note: l.note, kot_id: isLoc(l.id) ? 0 : +l.kot_id })), discount: o.discount, packaging: o.packaging, delivery: o.delivery, mode: b.mode || 'cash', total: o.total, created_at: o.created_at, closed_at: o.closed_at });
      save(); tell(); setTimeout(sync, 1500); return { order: copy(o) };
    },
    bill(b) {
      const o = need(b.id), st = S.cache.settings || {}, sv = {}; (st.settings || []).forEach(x => { try { sv[x.skey] = JSON.parse(x.val); } catch (e) {} });
      const t = ((S.cache.floor || {}).tables || []).find(x => x.id === o.table_id), tx = ((S.cache.menu || {}).taxes || [])[0], half = r2(o.tax / 2);
      return { org: st.org || {}, gstin: sv.gstin || '', print_footer: sv.print_footer || 'Thank you! Visit again.', order: copy(o), table: t ? t.name : '', tax_rate: tx ? +tx.rate : 0, cgst: half, sgst: r2(o.tax - half) };
    }
  };
  function overlay(f) { // show bills held on this device on the floor plan
    f = copy(f); f.tables.forEach(t => { const o = Object.values(S.orders).find(x => x.table_id === t.id && x.status === 'open'); if (o) { t.status = 'running'; t.running = o.total; t.open_order = o.id; } else if (S.queue.some(q => q.server_order_id && q.server_order_id === t.open_order)) { t.status = 'free'; t.open_order = null; } });
    return f;
  }
  function keep(name, res) {
    if (READ.includes(name)) S.cache[name] = res;
    if (res.order && res.order.id && !isLoc(res.order.id)) { const id = res.order.id; S.snap[id] = Object.assign({}, S.snap[id], res.order); if (res.order.status !== 'open') delete S.snap[id]; const ks = Object.keys(S.snap); if (ks.length > 80) delete S.snap[ks[0]]; }
    if (READ.includes(name) || res.order) save();
  }
  async function call(name, body, net) {
    if (!POS.includes(name)) { try { const r = await net(); if (r.order) keep(name, r); setOff(false); return r; } catch (e) { if (e instanceof TypeError) { setOff(true); throw new Error('This needs internet. Billing still works offline.'); } throw e; } }
    const oid = body.order_id || ((name === 'order_get' || name === 'bill') ? body.id : 0);
    if (name === 'order_item_qty' ? ownerOfRow(body.item_row_id) : (oid && find(oid))) return L[name](body);
    try {
      const r = await Promise.race([net(), new Promise((_, no) => setTimeout(() => no(new TypeError('timeout')), 10000))]);
      keep(name, r); setOff(false);
      if (r.order && S.map[r.order.id] && S.orders[S.map[r.order.id]] && S.orders[S.map[r.order.id]].status === 'open') return { order: copy(S.orders[S.map[r.order.id]]) };
      return name === 'floor' ? overlay(r) : r;
    } catch (e) {
      if (!(e instanceof TypeError)) throw e;
      setOff(true);
      if (READ.includes(name)) { const c = S.cache[name]; if (!c || (name === 'me' && !TOKEN)) throw new Error('No internet. Open the app once online on this device first.'); return name === 'floor' ? overlay(c) : c; }
      if (!TOKEN) throw new Error('Sign in needs internet');
      return L[name](body);
    }
  }
  let busy = false;
  async function sync() {
    const send = S.queue.filter(q => q.org === orgId() && !q.error); if (busy || !send.length || !TOKEN) return;
    busy = true;
    try {
      const r = await netApi('offline_sync', { bills: send.slice(0, 50) }); setOff(false);
      r.results.forEach(x => {
        const i = S.queue.findIndex(q => q.uuid === x.uuid); if (i < 0) return; const q = S.queue[i];
        if (x.ok) { S.queue.splice(i, 1); delete S.orders[q.uuid]; if (q.server_order_id) { delete S.map[q.server_order_id]; delete S.snap[q.server_order_id]; } } else q.error = x.error;
      });
      save(); tell();
    } catch (e) { if (e instanceof TypeError) setOff(true); }
    busy = false;
  }
  addEventListener('online', sync); addEventListener('offline', () => setOff(true));
  setInterval(sync, 20000);
  return {
    call, sync, isOff: () => off, pending: () => S.queue.length, queue: () => S.queue, open: () => Object.values(S.orders).filter(o => o.status === 'open' && o.items.length),
    sub: f => { subs.add(f); return () => subs.delete(f); },
    retry(uuid, separate) { const q = S.queue.find(x => x.uuid === uuid); if (!q) return; delete q.error; if (separate) q.server_order_id = 0; save(); tell(); return sync(); },
    drop(uuid) { S.queue = S.queue.filter(q => q.uuid !== uuid); const o = S.orders[uuid]; if (o && o.server_id) { delete S.map[o.server_id]; delete S.snap[o.server_id]; } delete S.orders[uuid]; save(); tell(); },
    clear() { S.cache = { setup_status: S.cache.setup_status }; S.snap = {}; save(); }
  };
})();
window.AxOffline = AxOffline;
