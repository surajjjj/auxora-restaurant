<?php
// OLD DRAFT, do not use for Market: its texts are out of date. The Market thread's package is in project files, market/restaurant-1.1/.
// Build the Auxora Market package: market.json + shots/ + product.zip -> one zip for storage/inbox/.
// Run AFTER: php bin/build.php  and  python3 bin/make_shots.py
$root = dirname(__DIR__); $dist = $root.'/dist';
$pkg = $dist.'/market-pkg';
exec('rm -rf '.escapeshellarg($pkg)); mkdir($pkg.'/shots', 0775, true);

// product.zip (sell edition)
$sellZip = $dist.'/auxora-restaurant-os-sell.zip';
if (!is_file($sellZip)) { fwrite(STDERR, "Run bin/build.php first.\n"); exit(1); }
copy($sellZip, $pkg.'/product.zip');

// shots
$shots = [];
$caps = ['Full admin dashboard', 'Fast POS & billing', 'Live Kitchen Display (KDS)', 'Sales dashboard & analytics', 'AI insights & forecasting'];
$files = glob($dist.'/shots/*.webp'); sort($files); $i = 0;
foreach ($files as $f) { $bn = basename($f); copy($f, $pkg.'/shots/'.$bn); $shots[] = ['img' => 'shots/'.$bn, 'cap' => $caps[$i] ?? 'Screenshot']; $i++; }

$market = [
  'name' => 'Auxora Restaurant OS',
  'slug' => 'auxora-restaurant',
  'line' => 'Complete AI-powered restaurant management system — POS, KDS, inventory, online orders, CRM, finance & AI.',
  'category' => 1, // Billing and inventory
  'price' => 29999,
  'support_price' => 4999,
  'version' => '1.1.0',
  'color' => '#e8792b',
  'tags' => ['restaurant', 'pos', 'billing', 'kds', 'inventory', 'petpooja', 'food', 'cafe', 'cloud kitchen'],
  'demo_url' => 'https://restro.auxorasystems.com',
  'about' => "Auxora Restaurant OS is a full restaurant operating system — not just billing. Run POS, kitchen, tables, inventory with recipe-level auto stock deduction, purchase & vendors, online ordering + delivery, CRM & loyalty, finance, and an AI layer (daily brief, demand forecast, menu engineering, review analysis). PHP + PDO backend with a React back-office; MySQL or SQLite. Licence locks the source to one domain.",
  'blocks' => ['One system for dine-in, takeaway, delivery & cloud kitchen', 'AI that actually helps the owner decide', 'Your own payment keys — set in Settings'],
  'features' => [
    'Smart POS — dine-in / takeaway / delivery, split and join bills, GST, cash/UPI/card/wallet',
    'Kitchen Display (KDS) with KOT, timers & station routing',
    'Floor & tables with QR table ordering',
    'Inventory with ingredient-level recipes & automatic stock deduction on every sale',
    'Purchase orders, vendors & goods-receive',
    'Online ordering website + customer page + Swiggy/Zomato webhook + rider assignment',
    'CRM, loyalty points, coupons, table booking & feedback',
    'Finance: expenses, purchases, P&L, day close, cashier shift, GST report (CSV)',
    'AI: owner daily brief, 7-day forecast, menu engineering, review analysis',
    'Roles & access grid, bulk tools',
  ],
  'panels' => [
    ['t' => 'Owner / Admin', 'd' => 'Full control — menu, inventory, finance, reports, AI, settings'],
    ['t' => 'Cashier / Captain', 'd' => 'POS billing, tables, KOT'],
    ['t' => 'Kitchen', 'd' => 'KDS live tickets'],
    ['t' => 'Customer', 'd' => 'Online ordering page + QR digital menu'],
  ],
  'included' => ['Full PHP source', 'React back-office', 'Customer ordering + QR menu pages', 'Demo seeder', 'Documentation', '1 year updates'],
  'needs' => ['PHP 8.1+', 'MySQL 5.7+ or SQLite', 'Any Linux/cPanel/CloudPanel host'],
  'install' => ['Upload & extract', 'Point web root to public/', 'Create DB & set storage/config.php', 'Open site -> Setup', 'Settings -> Licence: paste key'],
  'tech' => ['PHP 8.1+', 'PDO', 'MySQL / SQLite', 'React', 'REST JSON API'],
  'compat' => 'PHP 8.1 – 8.3',
  'faq' => [
    ['q' => 'Does it work offline?', 'a' => 'Billing and KOT keep working on a device that was opened online once, and sync when internet is back. Other screens need internet.'],
    ['q' => 'Can I use my own payment gateway?', 'a' => 'Yes. Add your Razorpay key and secret in Settings for the online ordering page.'],
    ['q' => 'One licence = how many domains?', 'a' => 'One domain per licence key.'],
    ['q' => 'Swiggy / Zomato?', 'a' => 'Webhook endpoint included; connect via their partner API.'],
  ],
  'shots' => $shots,
  'demo_logins' => [['role' => 'Owner', 'user' => 'owner@spice.test', 'pass' => 'owner123']],
  'seo_title' => 'Auxora Restaurant OS — Restaurant POS, KDS & Inventory Software (PHP source)',
  'seo_desc' => 'Complete AI-powered restaurant management source code: POS, KDS, inventory with recipes, online ordering, CRM, finance & AI. PHP + React. One-domain licence.',
];
file_put_contents($pkg.'/market.json', json_encode($market, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

$out = $dist.'/auxora-restaurant-os.market.zip';
@unlink($out);
exec('cd '.escapeshellarg($pkg).' && zip -r '.escapeshellarg($out).' . >/dev/null');
echo "Market package: $out\n";
echo "Contents: market.json + ".count($shots)." shots + product.zip\n";
