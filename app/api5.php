<?php
// Auxora Restaurant OS — Phase 5 API: day close, shifts, GST, reservations, loyalty, coupons,
// split / merge, Razorpay checkout, offline bill sync

const OPEN_API5 = ['pay_verify', 'razorpay_webhook'];
const SECRET_SETTINGS = ['razorpay_secret', 'razorpay_webhook_secret'];

/* ---------------- schema (additive, runs once) ---------------- */
function migrate5(): void {
  $v = 1;
  $r = one('SELECT val FROM settings WHERE org_id=0 AND skey=?', ['schema5']);
  if ($r && (int)$r['val'] >= $v) return;
  $pdo = db(); $my = is_mysql();
  $PK = $my ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  $ENG = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
  $tables = [
    'day_closes' => "id $PK, org_id INT, day VARCHAR(10), opening DECIMAL(12,2) DEFAULT 0, cash_out DECIMAL(12,2) DEFAULT 0, counted DECIMAL(12,2) DEFAULT 0, expected DECIMAL(12,2) DEFAULT 0, sales DECIMAL(12,2) DEFAULT 0, bills INT DEFAULT 0, snapshot TEXT, note VARCHAR(250), closed_by INT DEFAULT 0, closed_at VARCHAR(40)",
    'shifts' => "id $PK, org_id INT, user_id INT, opening DECIMAL(12,2) DEFAULT 0, counted DECIMAL(12,2) DEFAULT 0, expected DECIMAL(12,2) DEFAULT 0, status VARCHAR(12) DEFAULT 'open', opened_at VARCHAR(40), closed_at VARCHAR(40)",
    'reservations' => "id $PK, org_id INT, name VARCHAR(160), phone VARCHAR(40), day VARCHAR(10), at_time VARCHAR(5), guests INT DEFAULT 2, table_id INT DEFAULT 0, status VARCHAR(12) DEFAULT 'booked', note VARCHAR(250), created_at VARCHAR(40)",
    'coupons' => "id $PK, org_id INT, code VARCHAR(40), kind VARCHAR(10) DEFAULT 'percent', value DECIMAL(10,2) DEFAULT 0, min_bill DECIMAL(10,2) DEFAULT 0, max_disc DECIMAL(10,2) DEFAULT 0, use_limit INT DEFAULT 0, used INT DEFAULT 0, valid_to VARCHAR(10) DEFAULT '', active INT DEFAULT 1",
  ];
  foreach ($tables as $t => $c) $pdo->exec("CREATE TABLE IF NOT EXISTS $t ($c)$ENG");
  $cols = [
    'orders' => ['manual_disc DECIMAL(10,2)', 'coupon_id INT DEFAULT 0', 'coupon_code VARCHAR(40)', 'coupon_amt DECIMAL(10,2) DEFAULT 0', 'points_used INT DEFAULT 0', 'points_amt DECIMAL(10,2) DEFAULT 0', 'points_earned INT DEFAULT 0', 'ext_uuid VARCHAR(60)'],
    'payments' => ['user_id INT DEFAULT 0', 'ref VARCHAR(80)'],
    'online_orders' => ["pay_status VARCHAR(12) DEFAULT 'cod'", 'rzp_order_id VARCHAR(60)', 'pay_ref VARCHAR(80)', 'tax DECIMAL(10,2) DEFAULT 0'],
  ];
  foreach ($cols as $t => $list) foreach ($list as $def) {
    $name = strtok($def, ' ');
    try { $pdo->query("SELECT $name FROM $t LIMIT 1"); } catch (Throwable $e) { $pdo->exec("ALTER TABLE $t ADD COLUMN $def"); }
  }
  if ($r) q('UPDATE settings SET val=? WHERE org_id=0 AND skey=?', [(string)$v, 'schema5']);
  else insert('settings', ['org_id' => 0, 'skey' => 'schema5', 'val' => (string)$v]);
}

/* ---------------- helpers ---------------- */
function osetting(int $org, string $key, $default = null) {
  $r = one('SELECT val FROM settings WHERE org_id=? AND skey=?', [$org, $key]);
  return $r ? json_decode($r['val'], true) : $default;
}
function tax_rate_of(int $org): float { $t = one('SELECT rate FROM taxes WHERE org_id=? ORDER BY id LIMIT 1', [$org]); return $t ? (float)$t['rate'] : 0.0; }
function day_ok($d): string { $d = (string)$d; return preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) ? $d : date('Y-m-d'); }
function my_order(int $id, bool $open = true): array {
  $o = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$id, org_id()]);
  if (!$o) err('Order not found', 404);
  if ($open && $o['status'] !== 'open') err('This bill is already closed');
  return $o;
}
function free_table(int $tid): void {
  if (!$tid) return;
  $n = (int)one("SELECT COUNT(*) c FROM orders WHERE table_id=? AND status='open'", [$tid])['c'];
  update('dining_tables', ['status' => $n ? 'running' : 'free'], 'id=:id', ['id' => $tid]);
}
function next_code(int $org, string $prefix = 'ORD'): string {
  $n = (int)one('SELECT COUNT(*) c FROM orders WHERE org_id=?', [$org])['c'] + 1;
  return $prefix.'-'.date('ymd').'-'.str_pad((string)$n, 4, '0', STR_PAD_LEFT);
}
function loyalty_cfg(int $org): array {
  return ['on' => (int)osetting($org, 'loyalty_on', 1), 'per' => max(1, (float)osetting($org, 'loyalty_per', 100)), 'value' => max(0, (float)osetting($org, 'loyalty_value', 1)), 'min' => max(0, (int)osetting($org, 'loyalty_min', 50))];
}
// keeps discount = manual discount + coupon + points; called from recompute()
function apply_offers(array $o, float $sub): float {
  if (!$o['coupon_id'] && !(int)$o['points_used']) return (float)$o['discount'];
  $manual = min($sub, (float)$o['manual_disc']); $left = $sub - $manual; $c = 0.0; $p = 0.0;
  if ($o['coupon_id'] && ($cp = one('SELECT * FROM coupons WHERE id=?', [$o['coupon_id']])) && $sub >= (float)$cp['min_bill']) {
    $c = $cp['kind'] === 'flat' ? (float)$cp['value'] : round($sub * (float)$cp['value'] / 100, 2);
    if ((float)$cp['max_disc'] > 0) $c = min($c, (float)$cp['max_disc']);
    $c = min($c, $left); $left -= $c;
  }
  $pts = (int)$o['points_used']; $val = loyalty_cfg((int)$o['org_id'])['value'];
  if ($pts && $val > 0) { $pts = min($pts, (int)floor($left / $val + 1e-9)); $p = round($pts * $val, 2); } else $pts = 0;
  $disc = round($manual + $c + $p, 2);
  update('orders', ['discount' => $disc, 'coupon_amt' => $c, 'points_used' => $pts, 'points_amt' => $p], 'id=:id', ['id' => $o['id']]);
  return $disc;
}
// after a bill is paid: spend points, count coupon, earn points
function settle_offers(int $oid): void {
  $o = one('SELECT * FROM orders WHERE id=?', [$oid]);
  if ($o['coupon_id'] && (float)$o['coupon_amt'] > 0) q('UPDATE coupons SET used=used+1 WHERE id=?', [$o['coupon_id']]);
  if (!$o['customer_id']) return;
  $l = loyalty_cfg((int)$o['org_id']); $earn = $l['on'] ? (int)floor((float)$o['total'] / $l['per']) : 0;
  q('UPDATE customers SET points=points-?+? WHERE id=?', [(int)$o['points_used'], $earn, $o['customer_id']]);
  update('orders', ['points_earned' => $earn], 'id=:id', ['id' => $oid]);
}

/* ---------------- day close / Z-report ---------------- */
function day_numbers(int $o, string $day): array {
  $w = "org_id=? AND status='paid' AND substr(closed_at,1,10)=?"; $a = [$o, $day];
  $wj = "ord.org_id=? AND ord.status='paid' AND substr(ord.closed_at,1,10)=?";
  $s = one("SELECT COUNT(*) bills, COALESCE(SUM(subtotal),0) gross, COALESCE(SUM(discount),0) discount, COALESCE(SUM(tax),0) tax, COALESCE(SUM(packaging),0) packaging, COALESCE(SUM(delivery),0) delivery, COALESCE(SUM(total),0) sales, MIN(code) first_code, MAX(code) last_code FROM orders WHERE $w", $a);
  $modes = all("SELECT p.mode, COUNT(*) c, COALESCE(SUM(p.amount),0) s FROM payments p JOIN orders ord ON ord.id=p.order_id WHERE $wj GROUP BY p.mode ORDER BY s DESC", $a);
  $cash = 0.0; foreach ($modes as $m) if ($m['mode'] === 'cash') $cash = (float)$m['s'];
  return $s + [
    'by_mode' => $modes, 'cash' => $cash,
    'by_type' => all("SELECT type, COUNT(*) c, COALESCE(SUM(total),0) s FROM orders WHERE $w GROUP BY type ORDER BY s DESC", $a),
    'items' => all("SELECT oi.name, SUM(oi.qty) qty, SUM(oi.amount) amt FROM order_items oi JOIN orders ord ON ord.id=oi.order_id WHERE $wj GROUP BY oi.name ORDER BY amt DESC", $a),
    'voids' => one("SELECT COUNT(*) c, COALESCE(SUM(total),0) s FROM orders WHERE org_id=? AND status='void' AND substr(closed_at,1,10)=?", $a),
    'expenses' => (float)one('SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE org_id=? AND substr(created_at,1,10)=?', $a)['s'],
    'open_bills' => (int)one("SELECT COUNT(*) c FROM orders o WHERE org_id=? AND status='open' AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id)", [$o])['c'],
  ];
}
function c_day_report() {
  require_role(['owner', 'manager', 'cashier']); $o = org_id(); $day = day_ok(inp('day'));
  $close = one('SELECT d.*, u.name closed_name FROM day_closes d LEFT JOIN users u ON u.id=d.closed_by WHERE d.org_id=? AND d.day=?', [$o, $day]);
  if ($close) $close['snapshot'] = json_decode($close['snapshot'], true);
  $org = one('SELECT name,address,phone FROM orgs WHERE id=?', [$o]);
  ok(['day' => $day, 'live' => day_numbers($o, $day), 'close' => $close, 'org' => $org, 'gstin' => osetting($o, 'gstin', ''),
      'history' => all('SELECT day,sales,bills,expected,counted,closed_at FROM day_closes WHERE org_id=? ORDER BY day DESC LIMIT 31', [$o])]);
}
function c_day_close() {
  require_write(); $u = require_role(['owner', 'manager', 'cashier']); $o = org_id(); $day = day_ok(inp('day'));
  if ($day > date('Y-m-d')) err('This day has not started yet');
  $ex = one('SELECT id FROM day_closes WHERE org_id=? AND day=?', [$o, $day]);
  if ($ex && $u['role'] === 'cashier') err('This day is already closed. Ask the owner or manager to close it again.', 403);
  $n = day_numbers($o, $day); $opening = round((float)inp('opening', 0), 2); $out = round((float)inp('cash_out', 0), 2); $counted = round((float)inp('counted', 0), 2);
  $d = ['opening' => $opening, 'cash_out' => $out, 'counted' => $counted, 'expected' => round($opening + $n['cash'] - $out, 2), 'sales' => $n['sales'], 'bills' => $n['bills'], 'snapshot' => json_encode($n), 'note' => substr((string)inp('note', ''), 0, 250), 'closed_by' => $u['id'], 'closed_at' => date('c')];
  if ($ex) update('day_closes', $d, 'id=:id', ['id' => $ex['id']]); else insert('day_closes', $d + ['org_id' => $o, 'day' => $day]);
  audit('day_close', ['day' => $day, 'expected' => $d['expected'], 'counted' => $counted]);
  ok(['expected' => $d['expected'], 'difference' => round($counted - $d['expected'], 2)]);
}

/* ---------------- cashier shift ---------------- */
function shift_cash(array $s): float {
  return (float)one("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE org_id=? AND user_id=? AND mode='cash' AND created_at>=? AND created_at<=?", [$s['org_id'], $s['user_id'], $s['opened_at'], $s['closed_at'] ?: date('c')])['s'];
}
function c_shift() {
  $u = require_role(['owner', 'manager', 'cashier']); $o = org_id();
  $cur = one("SELECT * FROM shifts WHERE org_id=? AND user_id=? AND status='open' ORDER BY id DESC", [$o, $u['id']]);
  if ($cur) { $cur['cash'] = shift_cash($cur); $cur['expected'] = round((float)$cur['opening'] + $cur['cash'], 2); }
  $all = in_array($u['role'], ['owner', 'manager'], true);
  ok(['current' => $cur, 'shifts' => all('SELECT s.*, u.name FROM shifts s LEFT JOIN users u ON u.id=s.user_id WHERE s.org_id=? '.($all ? '' : 'AND s.user_id='.(int)$u['id']).' ORDER BY s.id DESC LIMIT 30', [$o])]);
}
function c_shift_open() {
  require_write(); $u = require_role(['owner', 'manager', 'cashier']); $o = org_id();
  if (one("SELECT id FROM shifts WHERE org_id=? AND user_id=? AND status='open'", [$o, $u['id']])) err('Your shift is already open');
  ok(['id' => insert('shifts', ['org_id' => $o, 'user_id' => $u['id'], 'opening' => (float)inp('opening', 0), 'status' => 'open', 'opened_at' => date('c')])]);
}
function c_shift_close() {
  require_write(); $u = require_role(['owner', 'manager', 'cashier']);
  $s = one("SELECT * FROM shifts WHERE org_id=? AND user_id=? AND status='open' ORDER BY id DESC", [org_id(), $u['id']]); if (!$s) err('No open shift');
  $exp = round((float)$s['opening'] + shift_cash($s), 2); $cnt = (float)inp('counted', 0);
  update('shifts', ['counted' => $cnt, 'expected' => $exp, 'status' => 'closed', 'closed_at' => date('c')], 'id=:id', ['id' => $s['id']]);
  audit('shift_close', ['expected' => $exp, 'counted' => $cnt]); ok(['expected' => $exp, 'difference' => round($cnt - $exp, 2)]);
}

/* ---------------- GST report ---------------- */
function c_gst_report() {
  require_role(['owner', 'manager']); $o = org_id(); $from = day_ok(inp('from')); $to = day_ok(inp('to'));
  $a = [$o, $from, $to]; $w = "org_id=? AND status='paid' AND substr(closed_at,1,10)>=? AND substr(closed_at,1,10)<=?";
  $rate = []; $daily = []; $agg = ['bills' => 0, 'taxable' => 0.0, 'tax' => 0.0, 'total' => 0.0]; $tot = ['bills' => 0, 'taxable' => 0.0, 'tax' => 0.0, 'other' => 0.0, 'total' => 0.0]; $bills = []; $share = [];
  foreach (all("SELECT * FROM orders WHERE $w ORDER BY id", $a) as $r) {
    $tv = round(max(0, (float)$r['subtotal'] - (float)$r['discount']), 2); $tx = (float)$r['tax']; $other = (float)$r['packaging'] + (float)$r['delivery'];
    // food delivered through Zomato / Swiggy: the platform pays this GST (section 9(5)), so it is kept apart
    if (in_array($r['type'], ['zomato', 'swiggy'], true)) { $agg['bills']++; $agg['taxable'] += $tv; $agg['tax'] += $tx; $agg['total'] += (float)$r['total']; continue; }
    $rt = $tv > 0 ? (string)round($tx * 100 / $tv) : '0'; $d = substr($r['closed_at'], 0, 10);
    $share[$r['id']] = (float)$r['subtotal'] > 0 ? $tv / (float)$r['subtotal'] : 0;
    foreach ([[&$rate, $rt], [&$daily, $d]] as [&$bucket, $k]) { $bucket[$k] ??= ['bills' => 0, 'taxable' => 0.0, 'tax' => 0.0, 'total' => 0.0]; $bucket[$k]['bills']++; $bucket[$k]['taxable'] += $tv; $bucket[$k]['tax'] += $tx; $bucket[$k]['total'] += (float)$r['total']; }
    unset($bucket);
    $tot['bills']++; $tot['taxable'] += $tv; $tot['tax'] += $tx; $tot['other'] += $other; $tot['total'] += (float)$r['total'];
    $bills[] = ['code' => $r['code'], 'date' => $d, 'type' => $r['type'], 'taxable' => $tv, 'rate' => (int)$rt, 'cgst' => round($tx / 2, 2), 'sgst' => round($tx - round($tx / 2, 2), 2), 'other' => $other, 'total' => (float)$r['total']];
  }
  $items = [];
  foreach (all("SELECT oi.order_id, oi.name, oi.qty, oi.amount FROM order_items oi JOIN orders ord ON ord.id=oi.order_id WHERE ord.org_id=? AND ord.status='paid' AND substr(ord.closed_at,1,10)>=? AND substr(ord.closed_at,1,10)<=?", $a) as $i) {
    if (!isset($share[$i['order_id']])) continue;
    $items[$i['name']] ??= ['name' => $i['name'], 'qty' => 0, 'taxable' => 0.0]; $items[$i['name']]['qty'] += (int)$i['qty']; $items[$i['name']]['taxable'] += (float)$i['amount'] * $share[$i['order_id']];
  }
  $r2 = fn($x) => array_map(fn($v) => is_float($v) ? round($v, 2) : $v, $x);
  $items = array_map($r2, array_values($items)); usort($items, fn($x, $y) => $y['taxable'] <=> $x['taxable']);
  $fl = function ($m, $k) use ($r2) { $out = []; foreach ($m as $kk => $v) $out[] = [$k => $kk] + $r2($v); return $out; };
  ksort($rate); ksort($daily); $gst = (string)osetting($o, 'gstin', '');
  ok(['from' => $from, 'to' => $to, 'gstin' => $gst, 'state' => substr($gst, 0, 2), 'total' => $r2($tot), 'by_rate' => $fl($rate, 'rate'), 'daily' => $fl($daily, 'day'), 'items' => $items, 'aggregator' => $r2($agg), 'bills' => $bills]);
}

/* ---------------- reservations & waitlist ---------------- */
function c_reservations() {
  $o = org_id(); $day = day_ok(inp('day'));
  ok(['rows' => all('SELECT r.*, t.name table_name FROM reservations r LEFT JOIN dining_tables t ON t.id=r.table_id WHERE r.org_id=? AND r.day=? ORDER BY r.at_time, r.id', [$o, $day]), 'tables' => all('SELECT id,name,seats,status FROM dining_tables WHERE org_id=? ORDER BY sort,name', [$o])]);
}
function mins(string $t): int { return (int)substr($t, 0, 2) * 60 + (int)substr($t, 3, 2); }
function c_reservation_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['name' => trim((string)inp('name')), 'phone' => trim((string)inp('phone', '')), 'day' => day_ok(inp('day')), 'at_time' => (string)inp('at_time', date('H:i')), 'guests' => max(1, (int)inp('guests', 2)), 'table_id' => (int)inp('table_id', 0), 'status' => inp('status') === 'waiting' ? 'waiting' : 'booked', 'note' => substr((string)inp('note', ''), 0, 250)];
  if (!$d['name']) err('Guest name required'); if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $d['at_time'])) err('Choose a valid time');
  if ($d['table_id']) {
    if (!one('SELECT id FROM dining_tables WHERE id=? AND org_id=?', [$d['table_id'], $o])) err('Table not found');
    foreach (all("SELECT * FROM reservations WHERE org_id=? AND day=? AND table_id=? AND status='booked' AND id!=?", [$o, $d['day'], $d['table_id'], $id]) as $x)
      if (abs(mins($x['at_time']) - mins($d['at_time'])) < 90) err('This table is already booked at '.$x['at_time'].' for '.$x['name']);
  }
  if ($id) update('reservations', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else $id = insert('reservations', $d + ['org_id' => $o, 'created_at' => date('c')]);
  ok(['id' => $id]);
}
function c_reservation_status() {
  require_write(); $o = org_id(); $id = (int)inp('id'); $st = (string)inp('status');
  if (!in_array($st, ['booked', 'waiting', 'seated', 'cancelled', 'noshow'], true)) err('Unknown status');
  $r = one('SELECT * FROM reservations WHERE id=? AND org_id=?', [$id, $o]); if (!$r) err('Booking not found');
  $tid = (int)inp('table_id', $r['table_id']);
  if ($st === 'seated') {
    if (!$tid) err('Choose a table first');
    if (!one('SELECT id FROM dining_tables WHERE id=? AND org_id=?', [$tid, $o])) err('Table not found');
    if (one("SELECT id FROM orders WHERE table_id=? AND status='open'", [$tid])) err('This table still has an open bill');
  }
  update('reservations', ['status' => $st, 'table_id' => $tid], 'id=:id', ['id' => $id]); ok(['table_id' => $tid]);
}

/* ---------------- loyalty & coupons ---------------- */
function c_offers() { $o = org_id(); ok(['loyalty' => loyalty_cfg($o), 'coupons' => all('SELECT * FROM coupons WHERE org_id=? ORDER BY id DESC', [$o])]); }
function c_loyalty_save() {
  require_write(); require_role(['owner', 'manager']);
  set_setting('loyalty_on', (int)!!inp('on')); set_setting('loyalty_per', max(1, (float)inp('per', 100))); set_setting('loyalty_value', max(0, (float)inp('value', 1))); set_setting('loyalty_min', max(0, (int)inp('min', 50))); ok();
}
function c_coupon_save() {
  require_write(); require_role(['owner', 'manager']); $o = org_id(); $id = (int)inp('id');
  $d = ['code' => strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)inp('code'))), 'kind' => inp('kind') === 'flat' ? 'flat' : 'percent', 'value' => (float)inp('value', 0), 'min_bill' => (float)inp('min_bill', 0), 'max_disc' => (float)inp('max_disc', 0), 'use_limit' => (int)inp('use_limit', 0), 'valid_to' => (string)inp('valid_to', ''), 'active' => (int)inp('active', 1)];
  if (!$d['code']) err('Coupon code required'); if ($d['value'] <= 0 || ($d['kind'] === 'percent' && $d['value'] > 100)) err('Enter a valid discount');
  if (one('SELECT id FROM coupons WHERE org_id=? AND code=? AND id!=?', [$o, $d['code'], $id])) err('This code already exists');
  if ($id) update('coupons', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else $id = insert('coupons', $d + ['org_id' => $o]); ok(['id' => $id]);
}
function c_order_customer() { // attach a customer by phone; creates one when new
  require_write(); $o = org_id(); $ord = my_order((int)inp('order_id')); $phone = preg_replace('/\D/', '', (string)inp('phone')); $name = trim((string)inp('name', ''));
  if (strlen($phone) < 10) err('Enter a 10 digit phone number'); $phone = substr($phone, -10);
  $c = one('SELECT * FROM customers WHERE org_id=? AND phone LIKE ? ORDER BY id LIMIT 1', [$o, '%'.$phone]);
  if (!$c) { $id = insert('customers', ['org_id' => $o, 'name' => $name ?: 'Guest '.substr($phone, -4), 'phone' => $phone, 'points' => 0, 'created_at' => date('c')]); $c = one('SELECT * FROM customers WHERE id=?', [$id]); }
  $reset = (int)$ord['customer_id'] !== (int)$c['id'] && (int)$ord['points_used'];
  if ($reset) $ord = clear_offer($ord, 'points');
  update('orders', ['customer_id' => $c['id']], 'id=:id', ['id' => $ord['id']]); recompute((int)$ord['id']);
  ok(['customer' => $c, 'order' => order_full((int)$ord['id'])]);
}
function clear_offer(array $ord, string $what): array {
  $m = $ord['manual_disc'] ?? null; $m = $m === null ? (float)$ord['discount'] : (float)$m;
  $d = $what === 'coupon' ? ['coupon_id' => 0, 'coupon_code' => '', 'coupon_amt' => 0] : ['points_used' => 0, 'points_amt' => 0];
  $n = array_merge($ord, $d, ['manual_disc' => $m]); $d['manual_disc'] = $m;
  $d['discount'] = round($m + (float)$n['coupon_amt'] + (float)$n['points_amt'], 2);
  update('orders', $d, 'id=:id', ['id' => $ord['id']]); return one('SELECT * FROM orders WHERE id=?', [$ord['id']]);
}
function c_order_coupon() {
  require_write(); $ord = clear_offer(my_order((int)inp('order_id')), 'coupon'); $code = strtoupper(trim((string)inp('code', '')));
  if ($code !== '') {
    $c = one('SELECT * FROM coupons WHERE org_id=? AND code=? AND active=1', [org_id(), $code]); $why = '';
    if (!$c) $why = 'Coupon not found'; elseif ($c['valid_to'] && $c['valid_to'] < date('Y-m-d')) $why = 'This coupon has expired';
    elseif ((int)$c['use_limit'] && (int)$c['used'] >= (int)$c['use_limit']) $why = 'This coupon is fully used';
    elseif ((float)$ord['subtotal'] < (float)$c['min_bill']) $why = 'Bill must be at least Rs '.(float)$c['min_bill'];
    if ($why) { recompute((int)$ord['id']); err($why); }
    update('orders', ['coupon_id' => $c['id'], 'coupon_code' => $code], 'id=:id', ['id' => $ord['id']]);
  }
  recompute((int)$ord['id']); ok(['order' => order_full((int)$ord['id'])]);
}
function c_order_points() {
  require_write(); $ord = clear_offer(my_order((int)inp('order_id')), 'points'); $pts = max(0, (int)inp('points', 0));
  if ($pts) {
    $l = loyalty_cfg(org_id()); $c = one('SELECT points FROM customers WHERE id=? AND org_id=?', [$ord['customer_id'], org_id()]); $why = '';
    if (!$l['on']) $why = 'Loyalty is off'; elseif (!$c) $why = 'Add the customer first'; elseif ($pts > (int)$c['points']) $why = 'Customer has only '.$c['points'].' points'; elseif ($pts < $l['min']) $why = 'Use at least '.$l['min'].' points';
    if ($why) { recompute((int)$ord['id']); err($why); }
    update('orders', ['points_used' => $pts], 'id=:id', ['id' => $ord['id']]);
  }
  recompute((int)$ord['id']); ok(['order' => order_full((int)$ord['id'])]);
}

/* ---------------- split / transfer / merge ---------------- */
function c_order_split() {
  require_write(); $o = org_id(); $ord = my_order((int)inp('order_id')); $take = [];
  $rows = []; foreach (all('SELECT * FROM order_items WHERE order_id=?', [$ord['id']]) as $r) $rows[$r['id']] = $r;
  foreach ((array)inp('rows', []) as $x) { $id = (int)($x['id'] ?? 0); $n = (int)($x['qty'] ?? 0); if ($n > 0 && isset($rows[$id])) $take[$id] = min($n, (int)$rows[$id]['qty']); }
  if (!$take) err('Choose the items for the second bill');
  $left = 0; foreach ($rows as $id => $r) $left += (int)$r['qty'] - ($take[$id] ?? 0); if ($left <= 0) err('Leave at least one item on the first bill');
  db()->beginTransaction();
  $new = insert('orders', ['org_id' => $o, 'code' => next_code($o), 'type' => $ord['type'], 'table_id' => $ord['table_id'], 'customer_id' => 0, 'status' => 'open', 'created_by' => current_user()['id'], 'created_at' => date('c'), 'note' => 'Split from '.$ord['code']]);
  foreach ($take as $id => $n) {
    $r = $rows[$id]; $keep = (int)$r['qty'] - $n;
    if ($keep <= 0) { update('order_items', ['order_id' => $new], 'id=:id', ['id' => $id]); continue; }
    update('order_items', ['qty' => $keep, 'amount' => round((float)$r['price'] * $keep, 2)], 'id=:id', ['id' => $id]);
    unset($r['id']); $r['order_id'] = $new; $r['qty'] = $n; $r['amount'] = round((float)$r['price'] * $n, 2); if ((int)$r['kot_id']) { $r['kot_id'] = 0; $r['status'] = 'ready'; } insert('order_items', $r);
  }
  recompute((int)$ord['id']); recompute($new); db()->commit(); audit('split', ['from' => $ord['code']]);
  ok(['order' => order_full($new)]);
}
function c_order_move() { // to a free table = transfer; to a running table = merge
  require_write(); $o = org_id(); $ord = my_order((int)inp('order_id')); $tid = (int)inp('table_id'); $old = (int)$ord['table_id'];
  if (!one('SELECT id FROM dining_tables WHERE id=? AND org_id=?', [$tid, $o])) err('Table not found'); if ($tid === $old) err('Choose another table');
  $to = one("SELECT * FROM orders WHERE org_id=? AND table_id=? AND status='open' ORDER BY id LIMIT 1", [$o, $tid]);
  db()->beginTransaction();
  if ($to) {
    if ((float)$ord['discount'] > 0) { db()->rollBack(); err('Remove the discount on this bill before merging'); }
    q('UPDATE order_items SET order_id=? WHERE order_id=?', [$to['id'], $ord['id']]); q('UPDATE kots SET order_id=? WHERE order_id=?', [$to['id'], $ord['id']]);
    update('orders', ['packaging' => (float)$to['packaging'] + (float)$ord['packaging'], 'delivery' => (float)$to['delivery'] + (float)$ord['delivery']], 'id=:id', ['id' => $to['id']]);
    update('orders', ['status' => 'merged', 'packaging' => 0, 'delivery' => 0, 'closed_at' => date('c'), 'note' => 'Merged into '.$to['code']], 'id=:id', ['id' => $ord['id']]); recompute((int)$ord['id']); $id = (int)$to['id'];
  } else { update('orders', ['table_id' => $tid, 'type' => 'dinein'], 'id=:id', ['id' => $ord['id']]); $id = (int)$ord['id']; }
  recompute($id); free_table($old); free_table($tid); db()->commit(); audit($to ? 'merge' : 'transfer', ['order' => $ord['code']]);
  ok(['order' => order_full($id), 'merged' => (bool)$to]);
}

/* ---------------- Razorpay checkout (customer page) ---------------- */
function rzp_ready(int $o): bool { return osetting($o, 'razorpay_key', '') && osetting($o, 'razorpay_secret', ''); }
function rzp_create(int $o, float $amount, string $receipt): array {
  $ch = curl_init(cfg('razorpay_base', 'https://api.razorpay.com/v1').'/orders');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => 20, CURLOPT_USERPWD => osetting($o, 'razorpay_key').':'.osetting($o, 'razorpay_secret'), CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode(['amount' => (int)round($amount * 100), 'currency' => 'INR', 'payment_capture' => 1, 'receipt' => $receipt])]);
  $r = json_decode((string)curl_exec($ch), true); return is_array($r) ? $r : [];
}
function online_mark_paid(array $oo, string $ref): void {
  q("UPDATE online_orders SET pay_status='paid', pay_ref=?, status=CASE WHEN status='awaiting' THEN 'new' ELSE status END WHERE id=? AND pay_status!='paid'", [$ref, $oo['id']]);
}
function c_pay_verify() { // public; trusted only through Razorpay's signature
  $rid = (string)inp('razorpay_order_id'); $pid = (string)inp('razorpay_payment_id'); $sig = (string)inp('razorpay_signature');
  $oo = $rid ? one('SELECT * FROM online_orders WHERE rzp_order_id=?', [$rid]) : null; if (!$oo) err('Order not found', 404);
  $secret = (string)osetting((int)$oo['org_id'], 'razorpay_secret', '');
  if (!$secret || !hash_equals(hash_hmac('sha256', $rid.'|'.$pid, $secret), $sig)) err('Payment could not be verified', 400);
  online_mark_paid($oo, $pid); ok(['id' => $oo['id'], 'message' => 'Payment received. Your order is placed!']);
}
function c_razorpay_webhook() { // covers a customer who closes the page right after paying
  $raw = file_get_contents('php://input'); $j = json_decode($raw, true); $p = $j['payload']['payment']['entity'] ?? [];
  $oo = !empty($p['order_id']) ? one('SELECT * FROM online_orders WHERE rzp_order_id=?', [(string)$p['order_id']]) : null; if (!$oo) ok(['ignored' => true]);
  $secret = (string)osetting((int)$oo['org_id'], 'razorpay_webhook_secret', '');
  if (!$secret || !hash_equals(hash_hmac('sha256', $raw, $secret), (string)($_SERVER['HTTP_X_RAZORPAY_SIGNATURE'] ?? ''))) err('Bad signature', 401);
  if (in_array($j['event'] ?? '', ['payment.captured', 'order.paid'], true)) online_mark_paid($oo, (string)$p['id']); ok();
}
// close the POS bill behind an online order once the money is in
function online_settle(int $order_id, string $mode, string $ref = ''): void {
  $ord = one("SELECT * FROM orders WHERE id=? AND status='open'", [$order_id]); if (!$ord) return;
  insert('payments', ['org_id' => $ord['org_id'], 'order_id' => $order_id, 'mode' => $mode, 'amount' => $ord['total'], 'ref' => $ref, 'user_id' => current_user()['id'] ?? 0, 'created_at' => date('c')]);
  update('orders', ['status' => 'paid', 'closed_at' => date('c')], 'id=:id', ['id' => $order_id]); deduct_stock_for_order($order_id);
}

/* ---------------- offline bills ---------------- */
function c_offline_sync() {
  require_write(); $u = require_role(['owner', 'manager', 'cashier', 'captain']); $o = org_id(); $res = [];
  foreach (array_slice((array)inp('bills', []), 0, 100) as $b) {
    $uuid = substr((string)($b['uuid'] ?? ''), 0, 60); if ($uuid === '') continue;
    if ($x = one('SELECT code FROM orders WHERE org_id=? AND ext_uuid=?', [$o, $uuid])) { $res[] = ['uuid' => $uuid, 'ok' => true, 'code' => $x['code']]; continue; }
    try {
      db()->beginTransaction();
      $tm = fn($s) => ($t = strtotime((string)$s)) && $t <= time() + 300 && $t > time() - 30 * 86400 ? date('c', $t) : date('c');
      $sid = (int)($b['server_order_id'] ?? 0); $base = $sid ? one('SELECT * FROM orders WHERE id=? AND org_id=?', [$sid, $o]) : null;
      if ($base && $base['status'] !== 'open') throw new RuntimeException('Bill '.$base['code'].' was already closed on another device');
      $f = ['discount' => max(0, (float)($b['discount'] ?? 0)), 'packaging' => max(0, (float)($b['packaging'] ?? 0)), 'delivery' => max(0, (float)($b['delivery'] ?? 0)), 'ext_uuid' => $uuid, 'coupon_id' => 0, 'points_used' => 0];
      $f['manual_disc'] = $f['discount']; $pts = (int)($base['points_used'] ?? 0);
      if ($base) { $id = $sid; q('DELETE FROM order_items WHERE order_id=?', [$id]); update('orders', $f, 'id=:id', ['id' => $id]); }
      else $id = insert('orders', $f + ['org_id' => $o, 'code' => next_code($o, 'OFF'), 'type' => in_array($b['type'] ?? '', ['dinein', 'takeaway', 'delivery'], true) ? $b['type'] : 'dinein', 'table_id' => (int)($b['table_id'] ?? 0), 'status' => 'open', 'created_by' => $u['id'], 'created_at' => $tm($b['created_at'] ?? ''), 'note' => 'Offline bill '.substr((string)($b['code'] ?? ''), 0, 40)]);
      foreach ((array)($b['items'] ?? []) as $l) { $n = max(1, (int)($l['qty'] ?? 1)); $p = max(0, (float)($l['price'] ?? 0)); insert('order_items', ['order_id' => $id, 'item_id' => (int)($l['item_id'] ?? 0), 'name' => substr((string)($l['name'] ?? ''), 0, 160), 'variation' => (string)($l['variation'] ?? ''), 'qty' => $n, 'price' => $p, 'amount' => round($p * $n, 2), 'note' => substr((string)($l['note'] ?? ''), 0, 200), 'status' => 'ready', 'kot_id' => (int)($l['kot_id'] ?? 0)]); }
      $ord = recompute($id); $at = $tm($b['closed_at'] ?? '');
      insert('payments', ['org_id' => $o, 'order_id' => $id, 'mode' => in_array($b['mode'] ?? '', ['cash', 'upi', 'card', 'wallet'], true) ? $b['mode'] : 'cash', 'amount' => $ord['total'], 'user_id' => $u['id'], 'created_at' => $at]);
      update('orders', ['status' => 'paid', 'closed_at' => $at, 'points_used' => $pts], 'id=:id', ['id' => $id]); deduct_stock_for_order($id); settle_offers($id); free_table((int)$ord['table_id']);
      db()->commit(); $res[] = ['uuid' => $uuid, 'ok' => true, 'code' => $ord['code'], 'total' => (float)$ord['total']];
    } catch (Throwable $e) { if (db()->inTransaction()) db()->rollBack(); $res[] = ['uuid' => $uuid, 'ok' => false, 'error' => $e->getMessage()]; }
  }
  audit('offline_sync', ['bills' => count($res)]); ok(['results' => $res]);
}
