<?php
// Auxora Restaurant OS — Phase 4 API: staff & roles, printable bill, delivery channels

/* ---------------- Staff & roles ---------------- */
// Role -> default allowed page keys (frontend mirrors this; access=['*'] means everything)
function role_pages(): array {
  return [
    'owner'   => ['*'],
    'manager' => ['*'],
    'cashier' => ['dashboard','pos','floor','orders','online','customers'],
    'captain' => ['pos','floor'],
    'kitchen' => ['kds'],
    'store'   => ['inventory','purchase'],
  ];
}

function c_staff() {
  require_role(['owner','manager']); $o = org_id();
  $rows = all('SELECT id,name,email,role,access,active,created_at FROM users WHERE org_id=? ORDER BY id', [$o]);
  foreach ($rows as &$r) { $r['access'] = json_decode($r['access'] ?: 'null', true); }
  ok(['staff' => $rows, 'role_pages' => role_pages()]);
}

function c_staff_save() {
  $me = require_role(['owner','manager']); $o = org_id(); $id = (int)inp('id');
  $name = trim((string)inp('name')); $email = strtolower(trim((string)inp('email')));
  $role = (string)inp('role', 'cashier'); $pass = (string)inp('pass', '');
  $access = inp('access', null); // array of page keys, or ['*'], or null -> use role default
  if (!$name || !$email) err('Name and email required');
  if (!array_key_exists($role, role_pages())) err('Unknown role');
  // only an owner may create or edit another owner
  if ($role === 'owner' && $me['role'] !== 'owner') err('Only an owner can assign the owner role', 403);
  $data = ['name' => $name, 'email' => $email, 'role' => $role, 'active' => (int)inp('active', 1)];
  if (is_array($access)) $data['access'] = json_encode(array_values($access));
  if ($id) {
    $u = one('SELECT * FROM users WHERE id=? AND org_id=?', [$id, $o]); if (!$u) err('Staff not found');
    if ($u['role'] === 'owner' && $me['role'] !== 'owner') err('Only an owner can edit an owner', 403);
    if ($pass !== '') { if (strlen($pass) < 4) err('Password must be 4+ chars'); $data['pass'] = password_hash($pass, PASSWORD_DEFAULT); }
    if (!isset($data['access']) && $role !== $u['role']) $data['access'] = json_encode(role_pages()[$role]); // new role, new screens
    update('users', $data, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]);
  } else {
    if (one('SELECT id FROM users WHERE email=?', [$email])) err('That email already has a login');
    if (strlen($pass) < 4) err('Set a 4+ character password');
    $data['org_id'] = $o; $data['pass'] = password_hash($pass, PASSWORD_DEFAULT);
    if (!isset($data['access'])) $data['access'] = json_encode(role_pages()[$role]);
    $data['created_at'] = date('c');
    $id = insert('users', $data);
  }
  audit('staff_save', ['id' => $id, 'role' => $role]); ok(['id' => $id]);
}

function c_staff_delete() {
  $me = require_role(['owner','manager']); $o = org_id(); $id = (int)inp('id');
  if ($id === (int)$me['id']) err('You cannot remove your own login');
  $u = one('SELECT * FROM users WHERE id=? AND org_id=?', [$id, $o]); if (!$u) err('Staff not found');
  if ($u['role'] === 'owner') { $c = (int)(one('SELECT COUNT(*) c FROM users WHERE org_id=? AND role=\'owner\' AND active=1', [$o])['c']); if ($c <= 1) err('Cannot remove the last owner'); if ($me['role'] !== 'owner') err('Only an owner can remove an owner', 403); }
  update('users', ['active' => 0], 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]);
  audit('staff_delete', ['id' => $id]); ok();
}

/* ---------------- Printable bill (80mm) ---------------- */
function c_bill() {
  $o = org_id(); $id = (int)inp('id');
  $ord = one('SELECT * FROM orders WHERE id=? AND org_id=?', [$id, $o]); if (!$ord) err('Order not found');
  $ord['items'] = all('SELECT name,variation,qty,price,amount,note FROM order_items WHERE order_id=? ORDER BY id', [$id]);
  $ord['payments'] = all('SELECT mode,amount FROM payments WHERE order_id=? ORDER BY id', [$id]);
  $org = one('SELECT name,address,phone,email FROM orgs WHERE id=?', [$o]);
  // tax split (CGST/SGST = half each of the single GST rate)
  $tx = one('SELECT name,rate FROM taxes WHERE org_id=? ORDER BY id LIMIT 1', [$o]);
  $rate = $tx ? (float)$tx['rate'] : 0;
  $tableName = ''; if ($ord['table_id']) { $t = one('SELECT name FROM dining_tables WHERE id=?', [$ord['table_id']]); $tableName = $t['name'] ?? ''; }
  ok([
    'org' => $org,
    'gstin' => setting('gstin', ''),
    'upi_id' => setting('upi_id', ''),
    'payee_name' => setting('payee_name', $org['name'] ?? ''),
    'print_footer' => setting('print_footer', 'Thank you! Visit again.'),
    'order' => $ord,
    'table' => $tableName,
    'tax_rate' => $rate,
    'cgst' => round((float)$ord['tax'] / 2, 2),
    'sgst' => round((float)$ord['tax'] / 2, 2),
  ]);
}

/* ---------------- Delivery channels (Zomato / Swiggy) ---------------- */
function channel_secret(): string {
  $s = setting('channel_secret', '');
  if (!$s) { $s = bin2hex(random_bytes(16)); set_setting('channel_secret', $s); }
  return $s;
}
function c_channel_config() {
  $o = org_id();
  $base = (($_SERVER['HTTPS'] ?? '') ? 'https' : 'https').'://'.($_SERVER['HTTP_HOST'] ?? 'restaurant.auxorasystems.com');
  $secret = channel_secret();
  $chs = setting('channels', ['zomato' => false, 'swiggy' => false, 'own' => true]);
  $urls = [];
  foreach (['zomato','swiggy'] as $c) {
    $urls[$c] = $base.'/api/channel_webhook?org='.$o.'&channel='.$c.'&secret='.$secret;
  }
  ok(['secret' => $secret, 'channels' => $chs, 'webhook_urls' => $urls, 'org' => $o]);
}
function c_channel_save() {
  require_role(['owner','manager']);
  $chs = (array)inp('channels', []);
  set_setting('channels', ['zomato' => !empty($chs['zomato']), 'swiggy' => !empty($chs['swiggy']), 'own' => true]);
  if (inp('rotate')) { set_setting('channel_secret', bin2hex(random_bytes(16))); }
  audit('channel_save'); ok(['secret' => channel_secret()]);
}
// manual entry of an aggregator order (until live API is connected)
function c_online_manual() {
  require_write(); $o = org_id();
  $lines = (array)inp('items', []); $detail = []; $amount = 0;
  foreach ($lines as $l) { $n = trim((string)($l['name'] ?? '')); if ($n === '') continue; $q = max(1, (int)($l['qty'] ?? 1)); $p = (float)($l['price'] ?? 0); $detail[] = ['name' => $n, 'qty' => $q, 'price' => $p]; $amount += $p * $q; }
  if (!$detail) err('Add at least one item');
  $id = insert('online_orders', ['org_id' => $o, 'channel' => (string)inp('channel', 'zomato'), 'ext_id' => (string)inp('ext_id', ''), 'customer_name' => (string)inp('customer_name', 'Order'), 'phone' => (string)inp('phone', ''), 'address' => (string)inp('address', ''), 'items' => json_encode($detail), 'amount' => round($amount, 2), 'status' => 'new', 'created_at' => date('c')]);
  ok(['id' => $id]);
}
