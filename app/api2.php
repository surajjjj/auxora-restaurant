<?php
// Auxora Restaurant OS — Phase 2 API: inventory, recipe, purchase/vendor, add-ons, QR menu

// ---------- inventory ----------
function c_inventory() {
  $o = org_id();
  $items = all('SELECT * FROM stock_items WHERE org_id=? ORDER BY name', [$o]);
  $low = array_values(array_filter($items, fn($s) => (float)$s['min_qty'] > 0 && (float)$s['qty'] <= (float)$s['min_qty']));
  $val = 0; foreach ($items as $s) $val += (float)$s['qty'] * (float)$s['cost'];
  ok(['items' => $items, 'low' => $low, 'valuation' => round($val, 2)]);
}
function c_stock_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['name' => trim((string)inp('name')), 'unit' => (string)inp('unit', 'kg'), 'min_qty' => (float)inp('min_qty', 0), 'cost' => (float)inp('cost', 0), 'category' => (string)inp('category', '')];
  if (!$d['name']) err('Name required');
  if ($id) update('stock_items', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]);
  else { $d['org_id'] = $o; $d['qty'] = (float)inp('qty', 0); $d['created_at'] = date('c'); $id = insert('stock_items', $d); }
  ok(['id' => $id]);
}
function c_stock_adjust() {
  require_write(); $o = org_id(); $sid = (int)inp('stock_id'); $kind = (string)inp('kind', 'in'); $qty = (float)inp('qty', 0);
  $s = one('SELECT * FROM stock_items WHERE id=? AND org_id=?', [$sid, $o]); if (!$s) err('Stock item not found');
  $delta = $kind === 'out' ? -abs($qty) : ($kind === 'set' ? ($qty - (float)$s['qty']) : abs($qty));
  update('stock_items', ['qty' => (float)$s['qty'] + $delta], 'id=:id', ['id' => $sid]);
  insert('stock_txns', ['org_id' => $o, 'stock_id' => $sid, 'kind' => $kind, 'qty' => $delta, 'note' => (string)inp('note', ''), 'ref' => (string)inp('ref', ''), 'created_at' => date('c')]);
  ok(['qty' => (float)$s['qty'] + $delta]);
}
function c_stock_txns() { ok(['txns' => all('SELECT t.*, s.name stock_name FROM stock_txns t JOIN stock_items s ON s.id=t.stock_id WHERE t.org_id=? ORDER BY t.id DESC LIMIT 100', [org_id()])]); }

// ---------- recipe ----------
function c_recipe_get() {
  $item = (int)inp('item_id'); $var = (string)inp('variation', '');
  ok(['recipe' => all('SELECT r.*, s.name stock_name, s.unit FROM recipes r JOIN stock_items s ON s.id=r.stock_id WHERE r.org_id=? AND r.item_id=? AND r.variation=?', [org_id(), $item, $var])]);
}
function c_recipe_save() {
  require_write(); $o = org_id(); $item = (int)inp('item_id'); $var = (string)inp('variation', '');
  q('DELETE FROM recipes WHERE org_id=? AND item_id=? AND variation=?', [$o, $item, $var]);
  foreach ((array)inp('lines', []) as $l) { if (!empty($l['stock_id']) && (float)($l['qty'] ?? 0) > 0) insert('recipes', ['org_id' => $o, 'item_id' => $item, 'variation' => $var, 'stock_id' => (int)$l['stock_id'], 'qty' => (float)$l['qty']]); }
  ok();
}
// called from c_order_pay (api.php)
function deduct_stock_for_order(int $order_id): void {
  $o = one('SELECT org_id FROM orders WHERE id=?', [$order_id]); if (!$o) return; $org = (int)$o['org_id'];
  foreach (all('SELECT * FROM order_items WHERE order_id=?', [$order_id]) as $oi) {
    $rec = all('SELECT * FROM recipes WHERE org_id=? AND item_id=? AND variation=?', [$org, $oi['item_id'], $oi['variation'] ?? '']);
    if (!$rec) $rec = all('SELECT * FROM recipes WHERE org_id=? AND item_id=? AND variation=?', [$org, $oi['item_id'], '']);
    foreach ($rec as $r) {
      $use = (float)$r['qty'] * (int)$oi['qty'];
      q('UPDATE stock_items SET qty=qty-? WHERE id=?', [$use, $r['stock_id']]);
      insert('stock_txns', ['org_id' => $org, 'stock_id' => $r['stock_id'], 'kind' => 'sale', 'qty' => -$use, 'note' => $oi['name'], 'ref' => 'order:'.$order_id, 'created_at' => date('c')]);
    }
  }
}

// ---------- suppliers ----------
function c_suppliers() { ok(['suppliers' => all('SELECT * FROM suppliers WHERE org_id=? ORDER BY name', [org_id()])]); }
function c_supplier_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['name' => trim((string)inp('name')), 'phone' => (string)inp('phone', ''), 'email' => (string)inp('email', ''), 'gstin' => (string)inp('gstin', ''), 'address' => (string)inp('address', '')];
  if (!$d['name']) err('Name required');
  if ($id) update('suppliers', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]);
  else { $d['org_id'] = $o; $d['balance'] = 0; $d['created_at'] = date('c'); $id = insert('suppliers', $d); }
  ok(['id' => $id]);
}

// ---------- purchase orders ----------
function c_purchases() { ok(['pos' => all('SELECT p.*, s.name supplier FROM purchase_orders p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.org_id=? ORDER BY p.id DESC LIMIT 100', [org_id()])]); }
function c_po_get() {
  $id = (int)inp('id'); $po = one('SELECT * FROM purchase_orders WHERE id=? AND org_id=?', [$id, org_id()]); if (!$po) err('PO not found');
  $po['items'] = all('SELECT * FROM purchase_order_items WHERE po_id=?', [$id]);
  ok(['po' => $po]);
}
function c_po_save() {
  require_write(); $o = org_id(); $id = (int)inp('id'); $lines = (array)inp('lines', []);
  $total = 0; foreach ($lines as $l) $total += (float)($l['qty'] ?? 0) * (float)($l['rate'] ?? 0);
  if ($id) { update('purchase_orders', ['supplier_id' => (int)inp('supplier_id'), 'note' => (string)inp('note', ''), 'total' => $total], 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); q('DELETE FROM purchase_order_items WHERE po_id=?', [$id]); }
  else { $code = 'PO-'.date('ymd').'-'.str_pad((string)((int)(one('SELECT COUNT(*) c FROM purchase_orders WHERE org_id=?', [$o])['c']) + 1), 3, '0', STR_PAD_LEFT); $id = insert('purchase_orders', ['org_id' => $o, 'code' => $code, 'supplier_id' => (int)inp('supplier_id'), 'status' => 'draft', 'total' => $total, 'note' => (string)inp('note', ''), 'created_at' => date('c')]); }
  foreach ($lines as $l) { if (!empty($l['stock_id'])) { $st = one('SELECT name FROM stock_items WHERE id=?', [(int)$l['stock_id']]); insert('purchase_order_items', ['po_id' => $id, 'stock_id' => (int)$l['stock_id'], 'name' => $st['name'] ?? '', 'qty' => (float)($l['qty'] ?? 0), 'rate' => (float)($l['rate'] ?? 0), 'amount' => (float)($l['qty'] ?? 0) * (float)($l['rate'] ?? 0)]); } }
  ok(['id' => $id]);
}
function c_po_receive() {
  require_write(); $o = org_id(); $id = (int)inp('id'); $po = one('SELECT * FROM purchase_orders WHERE id=? AND org_id=?', [$id, $o]); if (!$po) err('PO not found'); if ($po['status'] === 'received') err('Already received');
  foreach (all('SELECT * FROM purchase_order_items WHERE po_id=?', [$id]) as $li) {
    q('UPDATE stock_items SET qty=qty+?, cost=? WHERE id=?', [(float)$li['qty'], (float)$li['rate'], $li['stock_id']]);
    insert('stock_txns', ['org_id' => $o, 'stock_id' => $li['stock_id'], 'kind' => 'purchase', 'qty' => (float)$li['qty'], 'note' => $po['code'], 'ref' => 'po:'.$id, 'created_at' => date('c')]);
  }
  update('purchase_orders', ['status' => 'received', 'received_at' => date('c')], 'id=:id', ['id' => $id]);
  if ($po['supplier_id']) q('UPDATE suppliers SET balance=balance+? WHERE id=?', [(float)$po['total'], $po['supplier_id']]);
  audit('po_receive', ['code' => $po['code']]); ok();
}

// ---------- add-on groups ----------
function c_addons() {
  $o = org_id();
  $groups = all('SELECT * FROM addon_groups WHERE org_id=? ORDER BY name', [$o]);
  foreach ($groups as &$g) { $g['addons'] = all('SELECT * FROM addons WHERE group_id=? ORDER BY id', [$g['id']]); }
  ok(['groups' => $groups]);
}
function c_addon_group_save() {
  require_write(); $o = org_id(); $id = (int)inp('id');
  $d = ['name' => trim((string)inp('name')), 'min_pick' => (int)inp('min_pick', 0), 'max_pick' => (int)inp('max_pick', 1)];
  if (!$d['name']) err('Name required');
  if ($id) update('addon_groups', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $id = insert('addon_groups', $d); }
  q('DELETE FROM addons WHERE group_id=?', [$id]);
  foreach ((array)inp('addons', []) as $a) { if (!empty($a['name'])) insert('addons', ['group_id' => $id, 'name' => $a['name'], 'price' => (float)($a['price'] ?? 0)]); }
  ok(['id' => $id]);
}
function c_addon_group_delete() { require_write(); $id = (int)inp('id'); q('DELETE FROM addons WHERE group_id=?', [$id]); q('DELETE FROM addon_groups WHERE id=? AND org_id=?', [$id, org_id()]); q('DELETE FROM item_addon_groups WHERE group_id=?', [$id]); ok(); }

// ---------- QR / digital menu (public) ----------
function c_qr_menu() {
  $o = (int)inp('org', 1);
  $org = one('SELECT name,theme FROM orgs WHERE id=?', [$o]);
  $cats = all('SELECT id,name FROM categories WHERE org_id=? AND active=1 ORDER BY sort,name', [$o]);
  $items = all('SELECT id,cat_id,name,price,veg FROM menu_items WHERE org_id=? AND available=1 ORDER BY sort,name', [$o]);
  ok(['org' => $org, 'categories' => $cats, 'items' => $items, 'tax_rate' => tax_rate_of($o), 'pay_online' => rzp_ready($o)]);
}
