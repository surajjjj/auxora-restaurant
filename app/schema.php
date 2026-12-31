<?php
// Auxora Restaurant OS — schema (portable: SQLite dev + MySQL prod)
function migrate(): void {
  $pdo = db(); $my = is_mysql();
  $PK = $my ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  $ENG = $my ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
  $tables = [
    "orgs" => "id {PK}, name VARCHAR(160), slug VARCHAR(80), phone VARCHAR(40), email VARCHAR(160), address TEXT, logo TEXT, theme VARCHAR(20) DEFAULT 'spice', currency VARCHAR(8) DEFAULT 'INR', created_at VARCHAR(40)",
    "users" => "id {PK}, org_id INT, name VARCHAR(160), email VARCHAR(160), pass VARCHAR(255), role VARCHAR(30), access TEXT, active INT DEFAULT 1, created_at VARCHAR(40)",
    "sessions" => "id {PK}, token VARCHAR(80), user_id INT, created_at VARCHAR(40)",
    "settings" => "id {PK}, org_id INT, skey VARCHAR(80), val TEXT",
    "audit_log" => "id {PK}, org_id INT, user_id INT, action VARCHAR(120), meta TEXT, created_at VARCHAR(40)",
    "taxes" => "id {PK}, org_id INT, name VARCHAR(80), rate DECIMAL(6,2) DEFAULT 0, created_at VARCHAR(40)",
    "categories" => "id {PK}, org_id INT, name VARCHAR(120), sort INT DEFAULT 0, active INT DEFAULT 1",
    "menu_items" => "id {PK}, org_id INT, cat_id INT, name VARCHAR(160), price DECIMAL(10,2) DEFAULT 0, tax_id INT DEFAULT 0, veg INT DEFAULT 1, image TEXT, available INT DEFAULT 1, sort INT DEFAULT 0, code VARCHAR(40)",
    "item_variations" => "id {PK}, item_id INT, name VARCHAR(120), price DECIMAL(10,2) DEFAULT 0",
    "addon_groups" => "id {PK}, org_id INT, name VARCHAR(120), min_pick INT DEFAULT 0, max_pick INT DEFAULT 1",
    "addons" => "id {PK}, group_id INT, name VARCHAR(120), price DECIMAL(10,2) DEFAULT 0",
    "areas" => "id {PK}, org_id INT, name VARCHAR(120), sort INT DEFAULT 0",
    "dining_tables" => "id {PK}, org_id INT, area_id INT, name VARCHAR(80), seats INT DEFAULT 4, status VARCHAR(20) DEFAULT 'free', sort INT DEFAULT 0",
    "customers" => "id {PK}, org_id INT, name VARCHAR(160), phone VARCHAR(40), email VARCHAR(160), points INT DEFAULT 0, note TEXT, created_at VARCHAR(40)",
    "orders" => "id {PK}, org_id INT, code VARCHAR(40), type VARCHAR(20) DEFAULT 'dinein', table_id INT DEFAULT 0, customer_id INT DEFAULT 0, status VARCHAR(20) DEFAULT 'open', subtotal DECIMAL(10,2) DEFAULT 0, tax DECIMAL(10,2) DEFAULT 0, discount DECIMAL(10,2) DEFAULT 0, discount_reason VARCHAR(160), packaging DECIMAL(10,2) DEFAULT 0, delivery DECIMAL(10,2) DEFAULT 0, total DECIMAL(10,2) DEFAULT 0, note TEXT, created_by INT DEFAULT 0, created_at VARCHAR(40), closed_at VARCHAR(40)",
    "order_items" => "id {PK}, order_id INT, item_id INT, name VARCHAR(160), variation VARCHAR(120), qty INT DEFAULT 1, price DECIMAL(10,2) DEFAULT 0, amount DECIMAL(10,2) DEFAULT 0, note VARCHAR(200), status VARCHAR(20) DEFAULT 'new', kot_id INT DEFAULT 0",
    "kots" => "id {PK}, org_id INT, order_id INT, number INT, station VARCHAR(60) DEFAULT 'Kitchen', status VARCHAR(20) DEFAULT 'new', created_at VARCHAR(40)",
    "payments" => "id {PK}, org_id INT, order_id INT, mode VARCHAR(30), amount DECIMAL(10,2) DEFAULT 0, created_at VARCHAR(40)",
    "expenses" => "id {PK}, org_id INT, title VARCHAR(160), category VARCHAR(80), amount DECIMAL(10,2) DEFAULT 0, note TEXT, created_at VARCHAR(40)",
    // --- Phase 2 ---
    "stock_items" => "id {PK}, org_id INT, name VARCHAR(160), unit VARCHAR(20) DEFAULT 'kg', qty DECIMAL(12,3) DEFAULT 0, min_qty DECIMAL(12,3) DEFAULT 0, cost DECIMAL(10,2) DEFAULT 0, category VARCHAR(80), created_at VARCHAR(40)",
    "stock_txns" => "id {PK}, org_id INT, stock_id INT, kind VARCHAR(20), qty DECIMAL(12,3) DEFAULT 0, note VARCHAR(200), ref VARCHAR(60), created_at VARCHAR(40)",
    "recipes" => "id {PK}, org_id INT, item_id INT, variation VARCHAR(120) DEFAULT '', stock_id INT, qty DECIMAL(12,3) DEFAULT 0",
    "suppliers" => "id {PK}, org_id INT, name VARCHAR(160), phone VARCHAR(40), email VARCHAR(160), gstin VARCHAR(40), address TEXT, balance DECIMAL(12,2) DEFAULT 0, created_at VARCHAR(40)",
    "purchase_orders" => "id {PK}, org_id INT, code VARCHAR(40), supplier_id INT, status VARCHAR(20) DEFAULT 'draft', total DECIMAL(12,2) DEFAULT 0, note TEXT, created_at VARCHAR(40), received_at VARCHAR(40)",
    "purchase_order_items" => "id {PK}, po_id INT, stock_id INT, name VARCHAR(160), qty DECIMAL(12,3) DEFAULT 0, rate DECIMAL(10,2) DEFAULT 0, amount DECIMAL(12,2) DEFAULT 0",
    "item_addon_groups" => "id {PK}, item_id INT, group_id INT",
    // --- Phase 3 ---
    "online_orders" => "id {PK}, org_id INT, channel VARCHAR(20) DEFAULT 'web', ext_id VARCHAR(60), customer_name VARCHAR(160), phone VARCHAR(40), address TEXT, items TEXT, amount DECIMAL(10,2) DEFAULT 0, status VARCHAR(20) DEFAULT 'new', rider_id INT DEFAULT 0, note TEXT, order_id INT DEFAULT 0, created_at VARCHAR(40)",
    "riders" => "id {PK}, org_id INT, name VARCHAR(120), phone VARCHAR(40), active INT DEFAULT 1, created_at VARCHAR(40)",
    "feedback" => "id {PK}, org_id INT, order_code VARCHAR(40), customer_name VARCHAR(160), phone VARCHAR(40), rating INT DEFAULT 5, comment TEXT, created_at VARCHAR(40)",
    "campaigns" => "id {PK}, org_id INT, title VARCHAR(160), channel VARCHAR(20), message TEXT, audience VARCHAR(40), sent INT DEFAULT 0, created_at VARCHAR(40)",
    "messages_log" => "id {PK}, org_id INT, channel VARCHAR(20), to_addr VARCHAR(120), body TEXT, status VARCHAR(20), created_at VARCHAR(40)",
    "ai_insights" => "id {PK}, org_id INT, kind VARCHAR(40), content TEXT, created_at VARCHAR(40)",
  ];
  foreach ($tables as $t => $cols) {
    $cols = str_replace('{PK}', $PK, $cols);
    $pdo->exec("CREATE TABLE IF NOT EXISTS $t ($cols)$ENG");
  }
  // helpful indexes
  foreach (["CREATE INDEX IF NOT EXISTS ix_sess ON sessions(token)",
            "CREATE INDEX IF NOT EXISTS ix_items ON menu_items(org_id,cat_id)",
            "CREATE INDEX IF NOT EXISTS ix_orders ON orders(org_id,status)",
            "CREATE INDEX IF NOT EXISTS ix_oi ON order_items(order_id)"] as $ix) {
    try { $pdo->exec($ix); } catch (Throwable $e) {}
  }
}
