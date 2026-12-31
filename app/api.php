<?php
// Auxora Restaurant OS — Phase 1 API

function org_id(): int { $u = current_user(); return (int)($u['org_id'] ?? 1); }

// ---------- health / auth ----------
function c_ping() { ok(['app' => 'Auxora Restaurant OS', 'version' => '1.0.0', 'demo' => is_demo(), 'time' => date('c')]); }

function c_setup_status() { $n = one('SELECT COUNT(*) c FROM users'); ok(['setup' => ((int)($n['c'] ?? 0)) > 0]); }

function c_setup() {
  $n = one('SELECT COUNT(*) c FROM users');
  if (((int)($n['c'] ?? 0)) > 0) err('Already set up');
  $name = trim((string)inp('name')); $email = strtolower(trim((string)inp('email'))); $pass = (string)inp('pass');
  $biz = trim((string)inp('business', 'My Restaurant'));
  if (!$name || !$email || strlen($pass) < 4) err('Name, email and a 4+ char password required');
  $org = insert('orgs', ['name' => $biz, 'slug' => preg_replace('/[^a-z0-9]+/', '-', strtolower($biz)), 'email' => $email, 'theme' => 'spice', 'currency' => 'INR', 'created_at' => date('c')]);
  $uid = insert('users', ['org_id' => $org, 'name' => $name, 'email' => $email, 'pass' => password_hash($pass, PASSWORD_DEFAULT), 'role' => 'owner', 'access' => json_encode(['*']), 'active' => 1, 'created_at' => date('c')]);
  insert('taxes', ['org_id' => $org, 'name' => 'GST 5%', 'rate' => 5, 'created_at' => date('c')]);
  ok(['token' => make_token($uid)]);
}

function c_login() {
  $email = strtolower(trim((string)inp('email'))); $pass = (string)inp('pass');
  $u = one('SELECT * FROM users WHERE email=? AND active=1', [$email]);
  if (!$u || !password_verify($pass, $u['pass'])) err('Wrong email or password', 401);
  audit('login');
  ok(['token' => make_token((int)$u['id']), 'user' => ['name' => $u['name'], 'role' => $u['role']]]);
}
function c_logout() { $t = bearer(); if ($t) q('DELETE FROM sessions WHERE token=?', [$t]); ok(); }
function c_me() { $ed = defined('SELL_EDITION') ? 'sell' : 'hosted'; $u = current_user(); if (!$u) ok(['user' => null, 'demo' => is_demo(), 'edition' => $ed]); $org = one('SELECT * FROM orgs WHERE id=?', [$u['org_id']]); ok(['user' => $u, 'org' => $org, 'demo' => is_demo(), 'edition' => $ed, 'licence' => function_exists('licence_box') ? licence_box() : null]); }
function c_forgot() { err('Password reset by email is not set up. Ask the owner to set a new password in Team & Roles.'); }
function c_reset() { err('Password reset by email is not set up.'); }
function c_signup() { ok(['note' => 'Hosted signup handled by cloud.php in Phase 4']); }

// ---------- dashboard ----------
function c_dashboard() {
  $o = org_id(); $today = date('Y-m-d');
  $sales = one("SELECT COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE org_id=? AND status='paid' AND substr(created_at,1,10)=?", [$o, $today]);
  $open = one("SELECT COUNT(*) c FROM orders WHERE org_id=? AND status='open'", [$o]);
  $items = all("SELECT oi.name, SUM(oi.qty) q FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.org_id=? AND o.status='paid' AND substr(o.created_at,1,10)=? GROUP BY oi.name ORDER BY q DESC LIMIT 5", [$o, $today]);
  $recent = all("SELECT code,type,total,status,created_at FROM orders WHERE org_id=? ORDER BY id DESC LIMIT 8", [$o]);
  ok(['today_sales' => (float)$sales['s'], 'today_orders' => (int)$sales['c'], 'open_orders' => (int)$open['c'], 'top_items' => $items, 'recent' => $recent]);
}

// ---------- menu ----------
function c_menu() {
  $o = org_id();
  $cats = all('SELECT * FROM categories WHERE org_id=? ORDER BY sort,name', [$o]);
  $items = all('SELECT * FROM menu_items WHERE org_id=? ORDER BY sort,name', [$o]);
  $vars = all('SELECT iv.* FROM item_variations iv JOIN menu_items mi ON mi.id=iv.item_id WHERE mi.org_id=?', [$o]);
  $byItem = [];
  foreach ($vars as $v) { $byItem[$v['item_id']][] = $v; }
  $iag = all('SELECT iag.item_id, iag.group_id FROM item_addon_groups iag JOIN menu_items mi ON mi.id=iag.item_id WHERE mi.org_id=?', [$o]);
  $agByItem = []; foreach ($iag as $g) $agByItem[$g['item_id']][] = (int)$g['group_id'];
  foreach ($items as &$it) { $it['variations'] = $byItem[$it['id']] ?? []; $it['addon_groups'] = $agByItem[$it['id']] ?? []; }
  $groups = all('SELECT * FROM addon_groups WHERE org_id=? ORDER BY name', [$o]);
  foreach ($groups as &$g) { $g['addons'] = all('SELECT * FROM addons WHERE group_id=? ORDER BY id', [$g['id']]); }
  ok(['categories' => $cats, 'items' => $items, 'taxes' => all('SELECT * FROM taxes WHERE org_id=?', [$o]), 'addon_groups' => $groups]);
}
function c_public_menu() {
  $o = (int)inp('org', 1);
  $cats = all('SELECT id,name FROM categories WHERE org_id=? AND active=1 ORDER BY sort,name', [$o]);
  $items = all('SELECT id,cat_id,name,price,veg FROM menu_items WHERE org_id=? AND available=1 ORDER BY sort,name', [$o]);
  ok(['categories' => $cats, 'items' => $items]);
}
function c_cat_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['name' => trim((string)inp('name')), 'sort' => (int)inp('sort', 0), 'active' => (int)inp('active', 1)];
  if (!$d['name']) err('Name required');
  if ($id) { update('categories', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); }
  else { $d['org_id'] = $o; $id = insert('categories', $d); }
  audit('cat_save', ['id' => $id]); ok(['id' => $id]);
}
function c_cat_delete() { require_write(); $o = org_id(); $id = (int)inp('id'); q('DELETE FROM categories WHERE id=? AND org_id=?', [$id, $o]); ok(); }

function c_item_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['cat_id' => (int)inp('cat_id'), 'name' => trim((string)inp('name')), 'price' => (float)inp('price', 0),
        'tax_id' => (int)inp('tax_id', 0), 'veg' => (int)inp('veg', 1), 'available' => (int)inp('available', 1),
        'sort' => (int)inp('sort', 0), 'code' => trim((string)inp('code', ''))];
  if (!$d['name']) err('Name required');
  if ($id) update('menu_items', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]);
  else { $d['org_id'] = $o; $id = insert('menu_items', $d); }
  // variations
  $vars = inp('variations', []);
  if (is_array($vars)) {
    q('DELETE FROM item_variations WHERE item_id=?', [$id]);
    foreach ($vars as $v) { if (!empty($v['name'])) insert('item_variations', ['item_id' => $id, 'name' => $v['name'], 'price' => (float)($v['price'] ?? 0)]); }
  }
  // addon group links
  $ag = inp('addon_groups', null);
  if (is_array($ag)) { q('DELETE FROM item_addon_groups WHERE item_id=?', [$id]); foreach ($ag as $gid) if ((int)$gid) insert('item_addon_groups', ['item_id' => $id, 'group_id' => (int)$gid]); }
  audit('item_save', ['id' => $id]); ok(['id' => $id]);
}
function c_item_toggle() { require_write(); $o = org_id(); $id = (int)inp('id'); $it = one('SELECT available FROM menu_items WHERE id=? AND org_id=?', [$id, $o]); if (!$it) err('Not found'); update('menu_items', ['available' => $it['available'] ? 0 : 1], 'id=:id', ['id' => $id]); ok(); }
function c_item_delete() { require_write(); $o = org_id(); $id = (int)inp('id'); q('DELETE FROM item_variations WHERE item_id=?', [$id]); q('DELETE FROM menu_items WHERE id=? AND org_id=?', [$id, $o]); audit('item_delete', ['id' => $id]); ok(); }

// ---------- floor / tables ----------
function c_floor() {
  $o = org_id();
  $areas = all('SELECT * FROM areas WHERE org_id=? ORDER BY sort,name', [$o]);
  $tables = all('SELECT t.*, (SELECT id FROM orders WHERE table_id=t.id AND status=\'open\' ORDER BY id DESC LIMIT 1) open_order, (SELECT SUM(total) FROM orders WHERE table_id=t.id AND status=\'open\') running, (SELECT COUNT(*) FROM orders WHERE table_id=t.id AND status=\'open\') bills FROM dining_tables t WHERE t.org_id=? ORDER BY t.sort,t.name', [$o]);
  ok(['areas' => $areas, 'tables' => $tables]);
}
function c_area_save() { require_write(); $o = org_id(); $id = (int)inp('id'); $d = ['name' => trim((string)inp('name')), 'sort' => (int)inp('sort', 0)]; if (!$d['name']) err('Name required'); if ($id) update('areas', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $id = insert('areas', $d); } ok(['id' => $id]); }
function c_table_save() { require_write(); $o = org_id(); $id = (int)inp('id'); $d = ['area_id' => (int)inp('area_id'), 'name' => trim((string)inp('name')), 'seats' => (int)inp('seats', 4), 'sort' => (int)inp('sort', 0)]; if (!$d['name']) err('Name required'); if ($id) update('dining_tables', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $d['status'] = 'free'; $id = insert('dining_tables', $d); } ok(['id' => $id]); }
function c_table_delete() { require_write(); $o = org_id(); $id = (int)inp('id'); q('DELETE FROM dining_tables WHERE id=? AND org_id=?', [$id, $o]); ok(); }

// ---------- orders / POS ----------
function recompute(int $order_id): array {
  $o = one('SELECT * FROM orders WHERE id=?', [$order_id]);
  $items = all('SELECT * FROM order_items WHERE order_id=?', [$order_id]);
  $sub = 0; foreach ($items as $it) $sub += (float)$it['amount'];
  // simple single tax rate from org default tax
  $taxRate = 0; $tx = one('SELECT rate FROM taxes WHERE org_id=? ORDER BY id LIMIT 1', [$o['org_id']]); if ($tx) $taxRate = (float)$tx['rate'];
  $disc = apply_offers($o, $sub); $pack = (float)$o['packaging']; $del = (float)$o['delivery'];
  $taxable = max(0, $sub - $disc);
  $tax = round($taxable * $taxRate / 100, 2);
  $total = round($taxable + $tax + $pack + $del, 2);
  update('orders', ['subtotal' => $sub, 'tax' => $tax, 'total' => $total], 'id=:id', ['id' => $order_id]);
  return one('SELECT * FROM orders WHERE id=?', [$order_id]);
}
function order_full(int $id): array {
  $o = one('SELECT * FROM orders WHERE id=?', [$id]);
  if (!$o) err('Order not found', 404);
  $o['items'] = all('SELECT * FROM order_items WHERE order_id=? ORDER BY id', [$id]);
  $o['payments'] = all('SELECT * FROM payments WHERE order_id=? ORDER BY id', [$id]);
  return $o;
}
function c_order_open() {
  require_write(); $o = org_id();
  $type = (string)inp('type', 'dinein'); $table = (int)inp('table_id', 0); $cust = (int)inp('customer_id', 0);
  // reuse open order for the table
  if ($table) { $ex = one("SELECT id FROM orders WHERE org_id=? AND table_id=? AND status='open'", [$o, $table]); if ($ex) ok(['order' => order_full((int)$ex['id'])]); }
  $code = 'ORD-'.date('ymd').'-'.str_pad((string)((int)(one('SELECT COUNT(*) c FROM orders WHERE org_id=?', [$o])['c']) + 1), 4, '0', STR_PAD_LEFT);
  $id = insert('orders', ['org_id' => $o, 'code' => $code, 'type' => $type, 'table_id' => $table, 'customer_id' => $cust, 'status' => 'open', 'created_by' => current_user()['id'] ?? 0, 'created_at' => date('c')]);
  if ($table) update('dining_tables', ['status' => 'running'], 'id=:id', ['id' => $table]);
  ok(['order' => order_full($id)]);
}
function c_order_add_item() {
  require_write(); $oid = (int)inp('order_id'); $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$oid, org_id()]); if (!$ord || $ord['status'] !== 'open') err('Order not open');
  $item = one('SELECT * FROM menu_items WHERE id=? AND org_id=?', [(int)inp('item_id'), org_id()]); if (!$item) err('Item not found');
  $qty = max(1, (int)inp('qty', 1)); $var = trim((string)inp('variation', '')); $price = (float)$item['price'];
  if ($var) { $v = one('SELECT price FROM item_variations WHERE item_id=? AND name=?', [$item['id'], $var]); if ($v) $price = (float)$v['price']; }
  $addons = (array)inp('addons', []); $anames = [];
  foreach ($addons as $a) { if (!empty($a['name'])) { $price += (float)($a['price'] ?? 0); $anames[] = $a['name']; } }
  $note = trim((string)inp('note', '')); if ($anames) $note = trim('+ '.implode(', ', $anames).($note ? ' | '.$note : ''));
  insert('order_items', ['order_id' => $oid, 'item_id' => $item['id'], 'name' => $item['name'], 'variation' => $var, 'qty' => $qty, 'price' => $price, 'amount' => round($price * $qty, 2), 'note' => $note, 'status' => 'new']);
  ok(['order' => recompute($oid) + ['items' => all('SELECT * FROM order_items WHERE order_id=?', [$oid])]]);
}
function c_order_item_qty() {
  require_write(); $iid = (int)inp('item_row_id'); $oi = one('SELECT * FROM order_items WHERE id=?', [$iid]); if (!$oi) err('Row not found'); my_order((int)$oi['order_id']);
  $qty = (int)inp('qty', 1);
  if ($qty <= 0) q('DELETE FROM order_items WHERE id=?', [$iid]);
  else update('order_items', ['qty' => $qty, 'amount' => round((float)$oi['price'] * $qty, 2)], 'id=:id', ['id' => $iid]);
  recompute((int)$oi['order_id']); ok(['order' => order_full((int)$oi['order_id'])]);
}
function c_order_charges() {
  require_write(); $oid = (int)inp('order_id'); $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$oid, org_id()]); if (!$ord) err('Order not found');
  if ($ord['status'] !== 'open') err('This bill is already closed');
  $manual = max(0, (float)inp('discount', $ord['manual_disc'] ?? $ord['discount']));
  update('orders', ['manual_disc' => $manual, 'discount' => $manual + (float)$ord['coupon_amt'] + (float)$ord['points_amt'], 'discount_reason' => (string)inp('discount_reason', $ord['discount_reason']), 'packaging' => (float)inp('packaging', $ord['packaging']), 'delivery' => (float)inp('delivery', $ord['delivery'])], 'id=:id', ['id' => $oid]);
  ok(['order' => recompute($oid) + ['items' => all('SELECT * FROM order_items WHERE order_id=?', [$oid])]]);
}
function c_order_kot() {
  require_write(); $oid = (int)inp('order_id'); $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$oid, org_id()]); if (!$ord) err('Order not found');
  $num = (int)(one('SELECT COUNT(*) c FROM kots WHERE org_id=?', [org_id()])['c']) + 1;
  $kid = insert('kots', ['org_id' => org_id(), 'order_id' => $oid, 'number' => $num, 'station' => (string)inp('station', 'Kitchen'), 'status' => 'new', 'created_at' => date('c')]);
  q("UPDATE order_items SET kot_id=?, status='cooking' WHERE order_id=? AND status='new'", [$kid, $oid]);
  audit('kot', ['order' => $ord['code'], 'kot' => $num]); ok(['kot' => $num]);
}
function c_order_pay() {
  require_write(); $oid = (int)inp('order_id'); $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$oid, org_id()]); if (!$ord || $ord['status'] !== 'open') err('Order not open');
  $ord = recompute($oid);
  if ((int)$ord['points_used'] && (int)$ord['points_used'] > (int)(one('SELECT points FROM customers WHERE id=?', [$ord['customer_id']])['points'] ?? 0)) err('The customer no longer has enough points. Remove the points and try again.');
  $mode = (string)inp('mode', 'cash'); $amount = (float)inp('amount', $ord['total']);
  insert('payments', ['org_id' => org_id(), 'order_id' => $oid, 'mode' => $mode, 'amount' => $amount, 'user_id' => current_user()['id'] ?? 0, 'created_at' => date('c')]);
  update('orders', ['status' => 'paid', 'closed_at' => date('c')], 'id=:id', ['id' => $oid]);
  if (function_exists('deduct_stock_for_order')) { try { deduct_stock_for_order($oid); } catch (Throwable $e) {} }
  free_table((int)$ord['table_id']);
  settle_offers($oid);
  audit('pay', ['order' => $ord['code'], 'total' => $ord['total'], 'mode' => $mode]); ok(['order' => order_full($oid)]);
}
function c_order_void() {
  $u = require_role(['owner', 'manager']); $oid = (int)inp('order_id'); $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$oid, org_id()]); if (!$ord) err('Order not found'); if ($ord['status'] === 'void') err('This bill is already cancelled');
  update('orders', ['status' => 'void', 'discount_reason' => (string)inp('reason', 'void'), 'closed_at' => date('c')], 'id=:id', ['id' => $oid]);
  free_table((int)$ord['table_id']);
  if ($ord['status'] === 'paid' && $ord['customer_id']) q('UPDATE customers SET points=points+?-? WHERE id=?', [(int)$ord['points_used'], (int)$ord['points_earned'], $ord['customer_id']]);
  audit('void', ['order' => $ord['code']]); ok();
}
function c_order_get() { ok(['order' => order_full((int)my_order((int)inp('id'), false)['id'])]); }
function c_orders() {
  $o = org_id(); $status = (string)inp('status', ''); $date = (string)inp('date', date('Y-m-d'));
  $sql = "SELECT * FROM orders WHERE org_id=? AND substr(created_at,1,10)=?"; $a = [$o, $date];
  if ($status) { $sql .= ' AND status=?'; $a[] = $status; }
  $sql .= ' ORDER BY id DESC';
  ok(['orders' => all($sql, $a)]);
}

// ---------- KDS ----------
function c_kds() {
  $o = org_id();
  $kots = all("SELECT k.*, ord.code order_code, ord.type FROM kots k JOIN orders ord ON ord.id=k.order_id WHERE k.org_id=? AND k.status!='done' AND substr(k.created_at,1,10)=? ORDER BY k.id", [$o, date('Y-m-d')]);
  foreach ($kots as &$k) { $k['items'] = all('SELECT id,name,variation,qty,note,status FROM order_items WHERE kot_id=?', [$k['id']]); }
  ok(['kots' => $kots]);
}
function c_kds_item() { require_write(); $iid = (int)inp('item_row_id'); $st = (string)inp('status', 'ready'); q('UPDATE order_items SET status=? WHERE id=? AND order_id IN (SELECT id FROM orders WHERE org_id=?)', [$st, $iid, org_id()]); ok(); }
function c_kds_done() { require_write(); $kid = (int)inp('kot_id'); update('kots', ['status' => 'done'], 'id=:id AND org_id=:o', ['id' => $kid, 'o' => org_id()]); q("UPDATE order_items SET status='ready' WHERE kot_id=? AND status='cooking'", [$kid]); ok(); }

// ---------- reports ----------
function c_reports() {
  $o = org_id(); $from = (string)inp('from', date('Y-m-d')); $to = (string)inp('to', date('Y-m-d'));
  $w = "org_id=? AND status='paid' AND substr(created_at,1,10)>=? AND substr(created_at,1,10)<=?"; $a = [$o, $from, $to];
  $wj = "ord.org_id=? AND ord.status='paid' AND substr(ord.created_at,1,10)>=? AND substr(ord.created_at,1,10)<=?";
  $sum = one("SELECT COALESCE(SUM(total),0) sales, COALESCE(SUM(tax),0) tax, COALESCE(SUM(discount),0) disc, COUNT(*) orders FROM orders WHERE $w", $a);
  $byType = all("SELECT type, COUNT(*) c, COALESCE(SUM(total),0) s FROM orders WHERE $w GROUP BY type", $a);
  $byMode = all("SELECT p.mode, COALESCE(SUM(p.amount),0) s FROM payments p JOIN orders ord ON ord.id=p.order_id WHERE $wj GROUP BY p.mode", $a);
  $top = all("SELECT oi.name, SUM(oi.qty) qty, SUM(oi.amount) amt FROM order_items oi JOIN orders ord ON ord.id=oi.order_id WHERE $wj GROUP BY oi.name ORDER BY qty DESC LIMIT 10", $a);
  $daily = all("SELECT substr(created_at,1,10) d, COALESCE(SUM(total),0) s FROM orders WHERE $w GROUP BY d ORDER BY d", $a);
  ok(['summary' => $sum, 'by_type' => $byType, 'by_mode' => $byMode, 'top_items' => $top, 'daily' => $daily]);
}

// ---------- customers ----------
function c_customers() { ok(['customers' => all('SELECT * FROM customers WHERE org_id=? ORDER BY id DESC LIMIT 200', [org_id()])]); }
function c_customer_save() { require_write(); $o = org_id(); $id = (int)inp('id'); $d = ['name' => trim((string)inp('name')), 'phone' => trim((string)inp('phone')), 'email' => trim((string)inp('email'))]; if (!$d['name']) err('Name required'); if ($id) update('customers', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $d['points'] = 0; $d['created_at'] = date('c'); $id = insert('customers', $d); } ok(['id' => $id]); }

// ---------- settings ----------
function c_settings() {
  $o = org_id(); $org = one('SELECT * FROM orgs WHERE id=?', [$o]);
  ok(['org' => $org, 'taxes' => all('SELECT * FROM taxes WHERE org_id=?', [$o]), 'settings' => visible_settings($o)]);
}
// staff see only what billing needs; Razorpay secrets never leave the server
function visible_settings(int $o): array {
  $boss = in_array(current_user()['role'] ?? '', ['owner', 'manager'], true); $out = [];
  foreach (all('SELECT skey,val FROM settings WHERE org_id=?', [$o]) as $r) {
    if (in_array($r['skey'], SECRET_SETTINGS, true)) { $r = ['skey' => $r['skey'].'_set', 'val' => json_encode((bool)json_decode($r['val'], true))]; }
    elseif (!$boss && !in_array($r['skey'], ['upi_id', 'payee_name', 'gstin', 'print_footer'], true)) continue;
    $out[] = $r;
  }
  return $out;
}
function c_settings_save() {
  require_write(); require_role(['owner', 'manager']); $o = org_id();
  $d = ['name' => (string)inp('name'), 'phone' => (string)inp('phone'), 'email' => (string)inp('email'), 'address' => (string)inp('address'), 'theme' => (string)inp('theme', 'spice'), 'currency' => (string)inp('currency', 'INR')];
  update('orgs', array_filter($d, fn($v) => $v !== ''), 'id=:id', ['id' => $o]);
  // service keys (customer enters own keys — stored per rule)
  foreach (['whatsapp_key', 'sms_key', 'maps_key', 'razorpay_key', 'mail_from', 'upi_id', 'payee_name', 'gstin', 'print_footer', 'claude_api_key'] as $k) { $v = inp($k, null); if ($v !== null) set_setting($k, $v); }
  foreach (SECRET_SETTINGS as $k) { $v = trim((string)inp($k, '')); if ($v !== '') set_setting($k, $v === '-' ? '' : $v); }
  audit('settings_save'); ok();
}
function c_tax_save() { require_write(); $o = org_id(); $id = (int)inp('id'); $d = ['name' => trim((string)inp('name')), 'rate' => (float)inp('rate', 0)]; if ($id) update('taxes', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $d['created_at'] = date('c'); $id = insert('taxes', $d); } ok(['id' => $id]); }
