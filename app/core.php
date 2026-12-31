<?php
// Auxora Restaurant OS — core (PHP 8.1+ / PDO)
// Follows the Auxora generic base conventions.
declare(strict_types=1);
date_default_timezone_set('Asia/Kolkata');

define('APP', 'restro');
define('STORE', getenv('RESTRO_STORAGE') ?: (dirname(__DIR__).'/storage'));
if (!is_dir(STORE)) @mkdir(STORE, 0775, true);

function cfg(string $k = null, $d = null) {
  static $c = null;
  if ($c === null) { $f = STORE.'/config.php'; $c = is_file($f) ? (include $f) : []; if (!is_array($c)) $c = []; }
  if ($k === null) return $c;
  return $c[$k] ?? $d;
}
function is_demo(): bool { return (bool)cfg('demo', false); }

function app_key(): string {
  $f = STORE.'/app.key';
  if (!is_file($f)) @file_put_contents($f, bin2hex(random_bytes(32)));
  return trim((string)@file_get_contents($f));
}

function db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  $name = cfg('db_name');
  if ($name) {
    $host = cfg('db_host', '127.0.0.1'); $user = cfg('db_user', 'root'); $pass = cfg('db_pass', '');
    $pdo = new PDO("mysql:host=$host;dbname=$name;charset=utf8mb4", $user, $pass, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
  } else {
    $file = STORE.'/'.APP.'.sqlite';
    $pdo = new PDO("sqlite:$file", null, null, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  }
  return $pdo;
}
function is_mysql(): bool { return (bool)cfg('db_name'); }

// --- query helpers ---
function q(string $sql, array $a = []): PDOStatement { $s = db()->prepare($sql); $s->execute($a); return $s; }
function one(string $sql, array $a = []) { $r = q($sql, $a)->fetch(); return $r === false ? null : $r; }
function all(string $sql, array $a = []): array { return q($sql, $a)->fetchAll(); }
function insert(string $table, array $data): int {
  $cols = array_keys($data); $ph = array_map(fn($c) => ':'.$c, $cols);
  q("INSERT INTO $table (".implode(',', $cols).") VALUES (".implode(',', $ph).")", $data);
  return (int)db()->lastInsertId();
}
function update(string $table, array $data, string $where, array $wa = []): void {
  $set = implode(',', array_map(fn($c) => "$c=:$c", array_keys($data)));
  q("UPDATE $table SET $set WHERE $where", $data + $wa);
}

// --- request / response ---
function body(): array { $j = json_decode(file_get_contents('php://input'), true); return is_array($j) ? $j : []; }
function inp(string $k, $d = null) { $b = body(); return $b[$k] ?? ($_POST[$k] ?? ($_GET[$k] ?? $d)); }
function out($data, int $code = 200): never { http_response_code($code); header('Content-Type: application/json'); echo json_encode($data); exit; }
function ok($data = []): never { out(['ok' => true] + (is_array($data) ? $data : ['data' => $data])); }
function err(string $msg, int $code = 400): never { out(['ok' => false, 'error' => $msg], $code); }

// --- auth ---
function bearer(): ?string {
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
  if (!$h && function_exists('getallheaders')) { foreach (getallheaders() as $k => $v) if (strtolower($k) === 'authorization') $h = $v; }
  if (preg_match('/Bearer\s+(.+)/i', $h, $m)) return trim($m[1]);
  return null;
}
function make_token(int $user_id): string {
  $t = bin2hex(random_bytes(24));
  insert('sessions', ['token' => $t, 'user_id' => $user_id, 'created_at' => date('c')]);
  return $t;
}
function current_user(): ?array {
  static $u = false;
  if ($u !== false) return $u;
  $t = bearer(); if (!$t) return $u = null;
  $s = one('SELECT * FROM sessions WHERE token=?', [$t]);
  if (!$s) return $u = null;
  return $u = one('SELECT id,org_id,name,email,role,access FROM users WHERE id=?', [$s['user_id']]);
}
function require_user(): array { $u = current_user(); if (!$u) err('Login required', 401); return $u; }
function require_role(array $roles): array { $u = require_user(); if (!in_array($u['role'], $roles, true)) err('Not allowed', 403); return $u; }

// writes allowed when: not demo (demo = read-only unless signed in). In hosted edition org_open always true once licensed/subscribed.
function can_write(): bool {
  // sell edition: writes need an active licence (or demo) AND a logged-in user
  if (function_exists('org_open')) return org_open() && current_user() !== null;
  // hosted edition: writes allowed when live; in demo only when signed in
  return !is_demo() || current_user() !== null;
}
function require_write(): void {
  if (can_write()) return;
  if (function_exists('org_open') && !org_open()) err('Activate your licence (Settings) to make changes', 403);
  err('Demo mode: sign in to make changes', 403);
}

function audit(string $action, $meta = null): void {
  $u = current_user();
  try { insert('audit_log', ['org_id' => $u['org_id'] ?? 0, 'user_id' => $u['id'] ?? 0, 'action' => $action, 'meta' => $meta ? json_encode($meta) : null, 'created_at' => date('c')]); } catch (Throwable $e) {}
}

function setting(string $key, $default = null) {
  $u = current_user(); $org = $u['org_id'] ?? 1;
  $r = one('SELECT val FROM settings WHERE org_id=? AND skey=?', [$org, $key]);
  return $r ? json_decode($r['val'], true) : $default;
}
function set_setting(string $key, $val): void {
  $u = current_user(); $org = $u['org_id'] ?? 1;
  $ex = one('SELECT id FROM settings WHERE org_id=? AND skey=?', [$org, $key]);
  if ($ex) update('settings', ['val' => json_encode($val)], 'id=:id', ['id' => $ex['id']]);
  else insert('settings', ['org_id' => $org, 'skey' => $key, 'val' => json_encode($val)]);
}

// endpoints that need no auth
const OPEN_API = ['ping','me','setup_status','setup','login','logout','forgot','reset','signup','public_menu','qr_menu','place_order','feedback_submit','channel_webhook'];

function route(): void {
  $uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
  if (!preg_match('#/api/([a-z0-9_]+)$#i', $uri, $m)) err('Not found', 404);
  $name = strtolower($m[1]);
  $fn = 'c_'.$name;
  if (!function_exists($fn)) err("Unknown endpoint: $name", 404);
  if (!in_array($name, OPEN_API, true)) require_user();
  try { $fn(); } catch (Throwable $e) { err('Server error: '.$e->getMessage(), 500); }
}
