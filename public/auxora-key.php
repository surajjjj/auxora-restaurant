<?php
// Super-admin page: paste / allow / remove the Auxora Control connection key.
require __DIR__ . '/../app/core.php';
require __DIR__ . '/../app/schema.php';
require __DIR__ . '/../app/cloud.php';
migrate();
$csrf = (string) ($_COOKIE['axcsrf'] ?? '');
if (!preg_match('/^[a-f0-9]{32}$/', $csrf)) { $csrf = bin2hex(random_bytes(16)); setcookie('axcsrf', $csrf, ['path' => '/', 'secure' => true, 'httponly' => false, 'samesite' => 'Lax']); }
$on = strlen(gconf('connect_key', '')) >= 32;
auxora_key_page('Auxora Restaurant OS', $on, $csrf, fn($k) => set_gconf('connect_key', $k));
