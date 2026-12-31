<?php
// Auxora Restaurant OS — Phase 3 API: online ordering/delivery, CRM, finance, AI

// ---------- online ordering ----------
function c_place_order() { // public (web ordering)
  $o = (int)inp('org', 1);
  $lines = (array)inp('items', []); if (!$lines) err('Cart is empty');
  $amount = 0; $detail = [];
  foreach ($lines as $l) {
    $it = one('SELECT name,price FROM menu_items WHERE id=? AND org_id=? AND available=1', [(int)($l['item_id'] ?? 0), $o]);
    if (!$it) continue; $qty = max(1, (int)($l['qty'] ?? 1));
    $amount += (float)$it['price'] * $qty; $detail[] = ['name' => $it['name'], 'qty' => $qty, 'price' => (float)$it['price']];
  }
  if (!$detail) err('No valid items');
  $tax = round($amount * tax_rate_of($o) / 100, 2); $amount = round($amount + $tax, 2); $online = inp('pay') === 'online';
  if ($online && !rzp_ready($o)) err('Online payment is not available right now');
  $id = insert('online_orders', ['org_id' => $o, 'tax' => $tax, 'pay_status' => $online ? 'pending' : 'cod', 'channel' => 'web', 'customer_name' => (string)inp('customer_name', 'Guest'), 'phone' => (string)inp('phone', ''), 'address' => (string)inp('address', ''), 'items' => json_encode($detail), 'amount' => round($amount, 2), 'status' => $online ? 'awaiting' : 'new', 'note' => (string)inp('note', ''), 'created_at' => date('c')]);
  if ($online) {
    $r = rzp_create($o, $amount, 'online-'.$id);
    if (empty($r['id'])) { q('DELETE FROM online_orders WHERE id=?', [$id]); err('Online payment could not start. Please choose cash on delivery.'); }
    q('UPDATE online_orders SET rzp_order_id=? WHERE id=?', [$r['id'], $id]);
    ok(['id' => $id, 'amount' => $amount, 'pay' => ['key' => osetting($o, 'razorpay_key'), 'order_id' => $r['id'], 'amount' => (int)round($amount * 100)]]);
  }
  ok(['id' => $id, 'amount' => round($amount, 2), 'message' => 'Order placed! We will call to confirm.']);
}
function c_online_orders() {
  $o = org_id(); $rows = all("SELECT oo.*, r.name rider FROM online_orders oo LEFT JOIN riders r ON r.id=oo.rider_id WHERE oo.org_id=? AND oo.status!='delivered' AND oo.status!='cancelled' AND oo.status!='awaiting' ORDER BY oo.id DESC", [$o]);
  foreach ($rows as &$x) $x['items'] = json_decode($x['items'], true) ?: [];
  ok(['orders' => $rows, 'riders' => all('SELECT * FROM riders WHERE org_id=? AND active=1', [$o])]);
}
function c_online_status() {
  require_write(); $o = org_id(); $id = (int)inp('id'); $st = (string)inp('status');
  $oo = one('SELECT * FROM online_orders WHERE id=? AND org_id=?', [$id, $o]); if (!$oo) err('Not found'); if ($st === 'cancelled' && $oo['order_id']) err('This order is already accepted. Cancel its bill from Orders.');
  update('online_orders', ['status' => $st], 'id=:id', ['id' => $id]);
  // when accepted, create a POS order so it flows into kitchen + reports
  if ($st === 'accepted' && !$oo['order_id']) {
    $code = 'ONL-'.date('ymd').'-'.str_pad((string)((int)(one('SELECT COUNT(*) c FROM orders WHERE org_id=?', [$o])['c']) + 1), 4, '0', STR_PAD_LEFT);
    $ordId = insert('orders', ['org_id' => $o, 'code' => $code, 'type' => $oo['channel'] === 'web' ? 'delivery' : $oo['channel'], 'status' => 'open', 'created_at' => date('c')]);
    foreach (json_decode($oo['items'], true) ?: [] as $li) {
      $mi = one('SELECT id FROM menu_items WHERE org_id=? AND name=? LIMIT 1', [$o, $li['name']]);
      insert('order_items', ['order_id' => $ordId, 'item_id' => $mi['id'] ?? 0, 'name' => $li['name'], 'qty' => (int)$li['qty'], 'price' => (float)$li['price'], 'amount' => (float)$li['price'] * (int)$li['qty'], 'status' => 'new']);
    }
    $no = (int)one('SELECT COUNT(*) c FROM kots WHERE org_id=?', [$o])['c'] + 1;
    $kid = insert('kots', ['org_id' => $o, 'order_id' => $ordId, 'number' => $no, 'station' => 'Kitchen', 'status' => 'new', 'created_at' => date('c')]);
    q("UPDATE order_items SET kot_id=?, status='cooking' WHERE order_id=?", [$kid, $ordId]);
    recompute($ordId);
    if ($oo['pay_status'] === 'paid') online_settle($ordId, 'razorpay', (string)$oo['pay_ref']);
    update('online_orders', ['order_id' => $ordId], 'id=:id', ['id' => $id]);
  }
  if ($st === 'delivered' && $oo['order_id']) online_settle((int)$oo['order_id'], in_array($oo['channel'], ['zomato', 'swiggy'], true) ? $oo['channel'] : 'cash');
  audit('online_status', ['id' => $id, 'status' => $st]); ok();
}
function c_online_assign() { require_write(); $o = org_id(); update('online_orders', ['rider_id' => (int)inp('rider_id'), 'status' => 'out'], 'id=:id AND org_id=:o', ['id' => (int)inp('id'), 'o' => $o]); ok(); }
function c_riders() { ok(['riders' => all('SELECT * FROM riders WHERE org_id=? ORDER BY name', [org_id()])]); }
function c_rider_save() { require_write(); $o = org_id(); $id = (int)inp('id'); $d = ['name' => trim((string)inp('name')), 'phone' => (string)inp('phone', ''), 'active' => (int)inp('active', 1)]; if (!$d['name']) err('Name required'); if ($id) update('riders', $d, 'id=:id AND org_id=:o', ['id' => $id, 'o' => $o]); else { $d['org_id'] = $o; $d['created_at'] = date('c'); $id = insert('riders', $d); } ok(['id' => $id]); }
function c_channel_webhook() { // aggregator (Swiggy/Zomato) push — secret-gated
  $o = (int)inp('org', 1); $channel = (string)inp('channel', 'swiggy');
  $secret = (string)inp('secret', '');
  // verify against the org's stored channel secret (direct read — no session here)
  $row = one('SELECT val FROM settings WHERE org_id=? AND skey=?', [$o, 'channel_secret']);
  $stored = $row ? json_decode($row['val'], true) : '';
  if (!$stored || !hash_equals((string)$stored, $secret)) err('Invalid channel secret', 401);
  if (!in_array($channel, ['zomato', 'swiggy', 'web', 'own'], true)) $channel = 'swiggy';
  $items = (array)inp('items', []);
  // normalise items to [{name,qty,price}]
  $norm = []; $amt = 0;
  foreach ($items as $it) { $n = trim((string)($it['name'] ?? '')); if ($n === '') continue; $q = max(1, (int)($it['qty'] ?? 1)); $p = (float)($it['price'] ?? 0); $norm[] = ['name' => $n, 'qty' => $q, 'price' => $p]; $amt += $p * $q; }
  $amount = (float)inp('amount', $amt);
  $id = insert('online_orders', ['org_id' => $o, 'channel' => $channel, 'ext_id' => (string)inp('ext_id', ''), 'customer_name' => (string)inp('customer_name', ucfirst($channel).' order'), 'phone' => (string)inp('phone', ''), 'address' => (string)inp('address', ''), 'items' => json_encode($norm), 'amount' => round($amount, 2), 'status' => 'new', 'created_at' => date('c')]);
  ok(['id' => $id, 'accepted' => true]);
}

// ---------- CRM / messaging ----------
function send_message(string $channel, string $to, string $body): string {
  // gated on the customer's own keys (Settings). Logged either way.
  $key = setting($channel === 'sms' ? 'sms_key' : 'whatsapp_key', '');
  $status = $key ? 'queued' : 'skipped-no-key'; // no provider call yet, so never report it as sent
  insert('messages_log', ['org_id' => org_id(), 'channel' => $channel, 'to_addr' => $to, 'body' => $body, 'status' => $status, 'created_at' => date('c')]);
  return $status;
}
function c_feedback_submit() { // public
  $o = (int)inp('org', 1);
  insert('feedback', ['org_id' => $o, 'order_code' => (string)inp('order_code', ''), 'customer_name' => (string)inp('customer_name', 'Guest'), 'phone' => (string)inp('phone', ''), 'rating' => max(1, min(5, (int)inp('rating', 5))), 'comment' => (string)inp('comment', ''), 'created_at' => date('c')]);
  ok(['message' => 'Thanks for your feedback!']);
}
function c_feedback() {
  $o = org_id(); $rows = all('SELECT * FROM feedback WHERE org_id=? ORDER BY id DESC LIMIT 200', [$o]);
  $avg = one('SELECT AVG(rating) a, COUNT(*) c FROM feedback WHERE org_id=?', [$o]);
  ok(['feedback' => $rows, 'avg' => round((float)($avg['a'] ?? 0), 2), 'count' => (int)($avg['c'] ?? 0)]);
}
function c_campaigns() { ok(['campaigns' => all('SELECT * FROM campaigns WHERE org_id=? ORDER BY id DESC', [org_id()])]); }
function c_campaign_save() { require_write(); $o = org_id(); $id = insert('campaigns', ['org_id' => $o, 'title' => (string)inp('title', 'Campaign'), 'channel' => (string)inp('channel', 'whatsapp'), 'message' => (string)inp('message', ''), 'audience' => (string)inp('audience', 'all'), 'sent' => 0, 'created_at' => date('c')]); ok(['id' => $id]); }
function c_campaign_send() {
  require_write(); $o = org_id(); $id = (int)inp('id'); $c = one('SELECT * FROM campaigns WHERE id=? AND org_id=?', [$id, $o]); if (!$c) err('Not found');
  err('Nothing was sent. WhatsApp / SMS sending is not connected yet.');
  $custs = all('SELECT phone FROM customers WHERE org_id=? AND phone!=\'\'', [$o]); $n = 0;
  foreach ($custs as $cu) { send_message($c['channel'], $cu['phone'], $c['message']); $n++; }
  update('campaigns', ['sent' => $n], 'id=:id', ['id' => $id]);
  $key = setting($c['channel'] === 'sms' ? 'sms_key' : 'whatsapp_key', '');
  ok(['sent' => $n, 'live' => (bool)$key, 'note' => $key ? "Sent to $n customers" : "Queued $n (add your ".$c['channel']." key in Settings to send live)"]);
}

// ---------- finance ----------
function c_expenses() { ok(['expenses' => all('SELECT * FROM expenses WHERE org_id=? ORDER BY id DESC LIMIT 200', [org_id()])]); }
function c_expense_save() { require_write(); $o = org_id(); $id = insert('expenses', ['org_id' => $o, 'title' => (string)inp('title'), 'category' => (string)inp('category', 'General'), 'amount' => (float)inp('amount', 0), 'note' => (string)inp('note', ''), 'created_at' => date('c')]); ok(['id' => $id]); }
function c_finance() {
  $o = org_id(); $from = (string)inp('from', date('Y-m-01')); $to = (string)inp('to', date('Y-m-d'));
  $sales = (float)(one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE org_id=? AND status='paid' AND substr(created_at,1,10)>=? AND substr(created_at,1,10)<=?", [$o, $from, $to])['s']);
  $exp = (float)(one("SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE org_id=? AND substr(created_at,1,10)>=? AND substr(created_at,1,10)<=?", [$o, $from, $to])['s']);
  $byCat = all("SELECT category, COALESCE(SUM(amount),0) s FROM expenses WHERE org_id=? AND substr(created_at,1,10)>=? AND substr(created_at,1,10)<=? GROUP BY category ORDER BY s DESC", [$o, $from, $to]);
  $purch = (float)(one("SELECT COALESCE(SUM(total),0) s FROM purchase_orders WHERE org_id=? AND status='received' AND substr(received_at,1,10)>=? AND substr(received_at,1,10)<=?", [$o, $from, $to])['s']);
  ok(['sales' => $sales, 'expenses' => $exp, 'purchases' => $purch, 'net' => round($sales - $exp - $purch, 2), 'by_category' => $byCat]);
}

// ---------- AI layer (rule-based now; Claude key enhances) ----------
function claude_say(string $prompt): ?string {
  $key = setting('claude_api_key', ''); if (!$key) return null;
  $ch = curl_init('https://api.anthropic.com/v1/messages');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-api-key: '.$key, 'anthropic-version: 2023-06-01'],
    CURLOPT_POSTFIELDS => json_encode(['model' => 'claude-3-5-haiku-latest', 'max_tokens' => 500, 'messages' => [['role' => 'user', 'content' => $prompt]]])]);
  $res = curl_exec($ch); if (!$res) return null; $j = json_decode($res, true);
  return $j['content'][0]['text'] ?? null;
}
function c_ai_brief() {
  $o = org_id(); $today = date('Y-m-d');
  $s = one("SELECT COALESCE(SUM(total),0) sales, COUNT(*) c FROM orders WHERE org_id=? AND status='paid' AND substr(created_at,1,10)=?", [$o, $today]);
  $top = one("SELECT oi.name, SUM(oi.qty) q FROM order_items oi JOIN orders ord ON ord.id=oi.order_id WHERE ord.org_id=? AND ord.status='paid' AND substr(ord.created_at,1,10)=? GROUP BY oi.name ORDER BY q DESC LIMIT 1", [$o, $today]);
  $low = all('SELECT name FROM stock_items WHERE org_id=? AND min_qty>0 AND qty<=min_qty', [$o]);
  $open = (int)(one("SELECT COUNT(*) c FROM orders WHERE org_id=? AND status='open'", [$o])['c']);
  $lines = [];
  $lines[] = "Today so far: ₹".number_format((float)$s['sales'], 0)." from ".(int)$s['c']." orders.";
  if ($top) $lines[] = "Best seller: ".$top['name']." (".$top['q']." sold).";
  if ($open) $lines[] = $open." order(s) still open.";
  if ($low) $lines[] = "⚠ Low stock: ".implode(', ', array_map(fn($x) => $x['name'], $low)).". Reorder soon.";
  else $lines[] = "Stock levels look healthy.";
  $brief = implode("\n", $lines);
  $ai = claude_say("You are a restaurant ops advisor. Give a crisp 3-line owner briefing with one action, based on: ".$brief);
  ok(['brief' => $ai ?: $brief, 'ai' => (bool)$ai]);
}
function c_ai_forecast() {
  $o = org_id();
  $rows = all("SELECT substr(created_at,1,10) d, COALESCE(SUM(total),0) s, COUNT(*) c FROM orders WHERE org_id=? AND status='paid' AND created_at>=? GROUP BY d ORDER BY d", [$o, date('c', strtotime('-28 days'))]);
  $avg = 0; $n = count($rows); if ($n) { foreach ($rows as $r) $avg += (float)$r['s']; $avg = $avg / $n; }
  // simple day-of-week weighting
  $dow = []; foreach ($rows as $r) { $k = (int)date('w', strtotime($r['d'])); $dow[$k][] = (float)$r['s']; }
  $fc = [];
  for ($i = 1; $i <= 7; $i++) { $date = date('Y-m-d', strtotime("+$i days")); $k = (int)date('w', strtotime($date)); $vals = $dow[$k] ?? []; $est = $vals ? array_sum($vals) / count($vals) : $avg; $fc[] = ['date' => $date, 'day' => date('D', strtotime($date)), 'estimate' => round($est, 0)]; }
  ok(['forecast' => $fc, 'avg_daily' => round($avg, 0), 'history_days' => $n]);
}
function c_ai_menu() {
  $o = org_id();
  $rows = all("SELECT oi.name, SUM(oi.qty) qty, SUM(oi.amount) amt FROM order_items oi JOIN orders ord ON ord.id=oi.order_id WHERE ord.org_id=? AND ord.status='paid' GROUP BY oi.name", [$o]);
  if (!$rows) ok(['classes' => [], 'note' => 'Not enough sales yet']);
  $qs = array_map(fn($r) => (int)$r['qty'], $rows); $medQ = $qs ? array_sum($qs) / count($qs) : 0;
  $as = array_map(fn($r) => (float)$r['amt'], $rows); $medA = $as ? array_sum($as) / count($as) : 0;
  $cls = [];
  foreach ($rows as $r) {
    $hiQ = (int)$r['qty'] >= $medQ; $hiA = (float)$r['amt'] >= $medA;
    $label = $hiQ && $hiA ? 'Star' : ($hiQ && !$hiA ? 'Plowhorse (popular, low value)' : (!$hiQ && $hiA ? 'Puzzle (high value, push it)' : 'Dog (consider dropping)'));
    $cls[] = ['name' => $r['name'], 'qty' => (int)$r['qty'], 'amount' => (float)$r['amt'], 'class' => $label];
  }
  usort($cls, fn($a, $b) => $b['amount'] <=> $a['amount']);
  ok(['classes' => $cls]);
}
function c_ai_reviews() {
  $o = org_id();
  $fb = all('SELECT rating, comment FROM feedback WHERE org_id=?', [$o]);
  $avg = 0; $pos = 0; $neg = 0; $themes = [];
  foreach ($fb as $f) { $avg += (int)$f['rating']; if ((int)$f['rating'] >= 4) $pos++; elseif ((int)$f['rating'] <= 2) $neg++;
    foreach (['service', 'taste', 'slow', 'cold', 'price', 'clean', 'staff', 'delivery', 'portion'] as $w) if (stripos($f['comment'], $w) !== false) $themes[$w] = ($themes[$w] ?? 0) + 1; }
  $n = count($fb); arsort($themes);
  ok(['count' => $n, 'avg' => $n ? round($avg / $n, 2) : 0, 'positive' => $pos, 'negative' => $neg, 'themes' => $themes]);
}
