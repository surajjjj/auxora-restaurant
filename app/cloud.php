<?php
// Auxora Restaurant OS — hosted edition: Auxora Control connector
// (Base connector functions per the Auxora playbook.)

function restro_plans(): array {
  // Plans this product offers (shown in Control + apps landing). Owner can edit later.
  return [
    ['name' => 'Starter',  'monthly' => 799,  'yearly' => 7990,  'includes' => ['POS billing', 'Kitchen display (KDS)', '1 outlet', '2 users', 'GST invoices']],
    ['name' => 'Growth',   'monthly' => 1499, 'yearly' => 14990, 'includes' => ['Everything in Starter', 'Online orders', 'Captain app', '6 users', 'Inventory & recipes']],
    ['name' => 'Advanced', 'monthly' => 2999, 'yearly' => 29990, 'includes' => ['Everything in Growth', 'AI insights & forecasts', 'Multi-outlet', 'Unlimited users', 'Loyalty & reports']],
  ];
}

function auxora_key_stored(): string {
  return (string)(setting('auxora_control_key', '') ?? '');
}
function auxora_use_link(string $key): void { set_setting('auxora_control_key', trim($key)); }

function auxora_product_snapshot(): array {
  $o = 1; // single-tenant hosted install reports its own org
  $cust = (int)(one('SELECT COUNT(*) c FROM customers')['c'] ?? 0);
  $mrr = 0; // real subscription revenue tracked by Control; product reports usage
  return [
    'ok' => true,
    'product' => 'Auxora Restaurant OS',
    'slug' => 'auxora-restaurant',
    'version' => '1.0.0',
    'status' => 'connected',
    'url' => (cfg('base_url') ?: ('https://'.($_SERVER['HTTP_HOST'] ?? 'restro.auxorasystems.com'))),
    'plans' => restro_plans(),
    'customers' => [],
    'stats' => ['customers' => $cust, 'paid' => 0, 'trial' => 0, 'free' => 0, 'mrr' => $mrr],
  ];
}

// Called by public/auxora-connect.php. Handles both Control's verification POST
// and the owner saving the key for the first time.
function auxora_connect(): void {
  header('Content-Type: application/json');
  if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') { echo json_encode(['error' => 'Use POST']); return; }
  $raw = file_get_contents('php://input');
  $j = json_decode($raw, true); if (!is_array($j)) $j = [];
  $H = function_exists('getallheaders') ? getallheaders() : [];
  $blob = $raw.' '.json_encode($_POST).' '.json_encode($_GET).' '.json_encode($H);
  // the Control key is a 64-hex token; find it wherever it is sent
  $key = '';
  if (preg_match('/[a-f0-9]{64}/i', $blob, $m)) $key = $m[0];
  $saved = auxora_key_stored();
  if ($saved === '' && $key !== '') { auxora_use_link($key); $saved = $key; } // pair on first contact
  if ($key === '' || !hash_equals($saved, $key)) { http_response_code(401); echo json_encode(['error' => 'The key does not match']); return; }
  echo json_encode(auxora_product_snapshot());
}
