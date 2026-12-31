<?php
// Build the SELL edition package (domain-locked licence, no Control-connect).
// Usage: php bin/build.php
$root = dirname(__DIR__);
$dist = $root.'/dist';
$sell = $dist.'/auxora-restaurant-os';
@mkdir($dist, 0775, true);
exec('rm -rf '.escapeshellarg($sell)); mkdir($sell, 0775, true);

function rcopy($s, $d, $skip = []) {
  foreach (scandir($s) as $f) {
    if ($f === '.' || $f === '..') continue;
    if (in_array($f, $skip, true)) continue;
    $sp = "$s/$f"; $dp = "$d/$f";
    if (is_dir($sp)) { @mkdir($dp, 0775, true); rcopy($sp, $dp, $skip); }
    else copy($sp, $dp);
  }
}

// app/ without cloud.php (Control connector is removed from the sold copy)
mkdir("$sell/app", 0775, true);
rcopy("$root/app", "$sell/app", ['cloud.php', 'cloud_connect.php', 'auxora-connect.php']);
// public/ without auxora-connect.php and without any built sqlite
mkdir("$sell/public", 0775, true);
rcopy("$root/public", "$sell/public", ['auxora-connect.php', 'auxora-key.php', 'index.php']);
// bin (demo seeder only)
mkdir("$sell/bin", 0775, true); copy("$root/bin/demo.php", "$sell/bin/demo.php");
// storage (fresh) + docs
mkdir("$sell/storage", 0775, true);
mkdir("$sell/docs", 0775, true);
file_put_contents("$sell/storage/config.php", "<?php\nreturn ['demo'=>false];\n");

// sell index.php: define SELL_EDITION, load licence + own instead of cloud connector
file_put_contents("$sell/public/index.php", <<<'PHP'
<?php
// Auxora Restaurant OS — SELL EDITION front controller
define('SELL_EDITION', true);
require __DIR__.'/../app/core.php';
require __DIR__.'/../app/schema.php';
require __DIR__.'/../app/api.php';
require __DIR__.'/../app/api2.php';
require __DIR__.'/../app/api3.php';
require __DIR__.'/../app/api4.php';
require __DIR__.'/../app/api5.php';
require __DIR__.'/../app/licence.php';
require __DIR__.'/../app/own.php';
migrate(); migrate5();
$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (preg_match('#/api/([a-z0-9_]+)#', $uri, $m)) { if (in_array($m[1], OPEN_API5, true)) { ('c_'.$m[1])(); exit; } route(); exit; }
$shell = __DIR__.'/app.html';
if (is_file($shell)) { header('Content-Type: text/html; charset=utf-8'); readfile($shell); exit; }
echo 'Auxora Restaurant OS API is live.';
PHP);

// LICENSE + buyer docs
file_put_contents("$sell/LICENSE.txt", "Auxora Restaurant OS — Commercial Licence\nOne licence key is valid for ONE domain.\nResale or redistribution of the source is not permitted.\n© Auxora Systems Pvt. Ltd.\n");
file_put_contents("$sell/docs/README.md", "# Auxora Restaurant OS (purchased copy)\n\n1. Upload & extract to your server; point the web root to `public/`.\n2. MySQL: create a DB (no underscores) + user (host 127.0.0.1); set them in `storage/config.php`. Or leave blank for SQLite.\n3. Open the site -> Setup -> create owner account.\n4. Settings -> Licence: paste your key to unlock editing (locked to your domain).\n5. Optional demo data: `php bin/demo.php`.\n\nFor online payment on the ordering page, enter your Razorpay key and secret in Settings.\n");

// zip
$zip = "$dist/auxora-restaurant-os-sell.zip";
@unlink($zip);
exec('cd '.escapeshellarg($sell).' && zip -r '.escapeshellarg($zip).' . >/dev/null');
echo "Sell edition built: $zip\n";
echo "Folder: $sell\n";
