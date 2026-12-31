<?php
// Seed a demo "Auxora Spice Kitchen" — run: php bin/demo.php [--demo]
require __DIR__.'/../app/core.php';
require __DIR__.'/../app/schema.php';
migrate();
$demo = in_array('--demo', $argv, true);

if (one('SELECT COUNT(*) c FROM users')['c'] > 0) { echo "Already seeded.\n"; }
else {
  $org = insert('orgs', ['name' => 'Auxora Spice Kitchen', 'slug' => 'auxora-spice', 'phone' => '020-1234567', 'email' => 'owner@spice.test', 'address' => 'Hinjewadi, Pune', 'theme' => 'spice', 'currency' => 'INR', 'created_at' => date('c')]);
  insert('users', ['org_id' => $org, 'name' => 'Owner', 'email' => 'owner@spice.test', 'pass' => password_hash('owner123', PASSWORD_DEFAULT), 'role' => 'owner', 'access' => json_encode(['*']), 'active' => 1, 'created_at' => date('c')]);
  insert('taxes', ['org_id' => $org, 'name' => 'GST 5%', 'rate' => 5, 'created_at' => date('c')]);
  $cats = [];
  foreach (['Starters', 'Main Course', 'Breads', 'Rice & Biryani', 'Beverages', 'Desserts'] as $i => $n) $cats[$n] = insert('categories', ['org_id' => $org, 'name' => $n, 'sort' => $i, 'active' => 1]);
  $items = [
    ['Starters', 'Paneer Tikka', 240, 1], ['Starters', 'Chicken 65', 280, 0], ['Starters', 'Veg Manchurian', 200, 1],
    ['Main Course', 'Paneer Butter Masala', 300, 1], ['Main Course', 'Butter Chicken', 360, 0], ['Main Course', 'Dal Makhani', 240, 1], ['Main Course', 'Kadai Veg', 260, 1],
    ['Breads', 'Butter Naan', 50, 1], ['Breads', 'Tandoori Roti', 30, 1], ['Breads', 'Garlic Naan', 70, 1],
    ['Rice & Biryani', 'Veg Biryani', 260, 1], ['Rice & Biryani', 'Chicken Biryani', 320, 0], ['Rice & Biryani', 'Jeera Rice', 160, 1],
    ['Beverages', 'Masala Chai', 40, 1], ['Beverages', 'Fresh Lime Soda', 70, 1], ['Beverages', 'Cold Coffee', 120, 1],
    ['Desserts', 'Gulab Jamun', 90, 1], ['Desserts', 'Gajar Halwa', 110, 1],
  ];
  foreach ($items as $it) insert('menu_items', ['org_id' => $org, 'cat_id' => $cats[$it[0]], 'name' => $it[1], 'price' => $it[2], 'veg' => $it[3], 'available' => 1, 'tax_id' => 0, 'sort' => 0]);
  // areas + tables
  foreach (['Ground Floor' => 8, 'Terrace' => 6] as $an => $cnt) {
    $aid = insert('areas', ['org_id' => $org, 'name' => $an, 'sort' => 0]);
    for ($i = 1; $i <= $cnt; $i++) insert('dining_tables', ['org_id' => $org, 'area_id' => $aid, 'name' => ($an === 'Terrace' ? 'T' : 'G').$i, 'seats' => 4, 'status' => 'free', 'sort' => $i]);
  }
  insert('customers', ['org_id' => $org, 'name' => 'Walk-in', 'phone' => '', 'points' => 0, 'created_at' => date('c')]);
  insert('customers', ['org_id' => $org, 'name' => 'Rahul Sharma', 'phone' => '9876543210', 'points' => 12, 'created_at' => date('c')]);
  echo "Seeded Auxora Spice Kitchen (owner@spice.test / owner123).\n";
}

if ($demo) { @file_put_contents(STORE.'/config.php', "<?php\nreturn ['demo'=>true];\n"); echo "Demo mode ON.\n"; }
