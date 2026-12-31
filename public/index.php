<?php
// Auxora Restaurant OS — front controller
require __DIR__.'/../app/core.php';
require __DIR__.'/../app/schema.php';
require __DIR__.'/../app/api.php';
require __DIR__.'/../app/api2.php';
require __DIR__.'/../app/api3.php';
require __DIR__.'/../app/api4.php';
require __DIR__.'/../app/api5.php';
require __DIR__.'/../app/cloud.php';

migrate();
migrate5();

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// JSON API
if (preg_match('#/api/([a-z0-9_]+)$#', $uri, $m) && in_array($m[1], OPEN_API5, true)) { try { ('c_'.$m[1])(); } catch (Throwable $e) { err('Server error', 500); } }
if (preg_match('#/api/#', $uri)) { route(); exit; }

// Auxora Control one-time sign-in ("Open its settings")
if (preg_match('#/auxora-in/([a-f0-9]{48})$#', $uri, $m)) { restro_auxora_in($m[1]); }

// Serve the SPA shell for everything else
$shell = __DIR__.'/app.html';
if (is_file($shell)) { header('Content-Type: text/html; charset=utf-8'); readfile($shell); exit; }
echo 'Auxora Restaurant OS API is live.';
