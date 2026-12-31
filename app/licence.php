<?php
/**
 * Licence of this copy. One key works on one domain.
 * The key is checked once a day. If the licence server cannot be reached, the product keeps working for 14 days.
 * Please leave this file as it is. Everything else in the project is yours to change.
 */
final class AuxoraLicence
{
    private const SERVER = '__MARKET_URL__';
    private const PUBLIC_KEY = '__MARKET_KEY__';
    private static ?array $now = null;

    public function __construct(private string $file, private string $product, private string $version) { }

    public static function domain(): string { $d = strtolower((string) ($_SERVER['HTTP_HOST'] ?? '')); return (string) preg_replace(['/:\d+$/', '/^www\./'], '', $d); }
    private function read(): array { $x = is_file($this->file) ? json_decode((string) file_get_contents($this->file), true) : null; return is_array($x) ? $x : []; }
    private function write(array $x): void { $d = dirname($this->file); if (!is_dir($d)) @mkdir($d, 0750, true); @file_put_contents($this->file, json_encode($x), LOCK_EX); @chmod($this->file, 0600); }
    /** Returns the signed answer, or null when it was changed or belongs to another key. */
    private function open(array $x): ?array
    {
        $s = base64_decode((string) ($x['sign'] ?? ''), true); $k = base64_decode(self::PUBLIC_KEY, true); if (!is_string($x['data'] ?? null) || !$s || strlen($s) !== 64 || !$k || strlen($k) !== 32 || !sodium_crypto_sign_verify_detached($s, $x['data'], $k)) return null;
        $a = json_decode($x['data'], true); return is_array($a) && hash_equals(substr(hash('sha256', (string) ($x['key'] ?? '')), 0, 16), (string) ($a['key'] ?? '')) ? $a : null;
    }
    private function ask(string $do, string $key, string $domain): array
    {
        $c = curl_init(self::SERVER . '/api/licence'); curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode(['do' => $do, 'key' => $key, 'domain' => $domain, 'product' => $this->product, 'version' => $this->version]), CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_TIMEOUT => 12]);
        $r = json_decode((string) curl_exec($c), true); return is_array($r) ? $r + ['key' => $key] : [];
    }
    /** Enters a key for this domain. Returns '' or what went wrong. */
    public function activate(string $key, string $domain = ''): string
    {
        $key = strtoupper(preg_replace('/\s/', '', $key)); if ($key === '') return 'Enter your licence key'; $domain = $domain ?: self::domain(); $x = $this->ask('activate', $key, $domain); $a = $x ? $this->open($x) : null;
        if (!$a) return 'The licence server did not answer. Check that this server may open ' . self::SERVER; if (empty($a['ok'])) return (string) ($a['why'] ?? 'This licence key does not work here'); $this->write($x + ['asked' => time(), 'home' => $domain]); self::$now = null; return '';
    }
    public function release(): void { $x = $this->read(); if ($x) { $this->ask('release', (string) $x['key'], (string) ($x['home'] ?? self::domain())); @unlink($this->file); self::$now = null; } }
    /** ok, why, key (shortened), domain, latest version, support date */
    public function state(): array
    {
        if (self::$now) return self::$now; $x = $this->read(); if (!$x) return self::$now = ['ok' => false, 'why' => 'Enter the licence key of this copy']; $cli = PHP_SAPI === 'cli'; $here = $cli ? (string) ($x['home'] ?? '') : self::domain(); $a = $this->open($x);
        if (time() - (int) ($x['asked'] ?? 0) > ($a && !empty($a['ok']) ? 86400 : 600)) { $n = $this->ask('check', (string) ($x['key'] ?? ''), $here); $b = $n ? $this->open($n) : null; if ($b) { $x = $n + ['asked' => time(), 'home' => $x['home'] ?? $here]; $a = $b; } else $x['asked'] = time() - 82800; $this->write($x); }
        $o = ['key' => substr((string) ($x['key'] ?? ''), 0, 9) . '…', 'domain' => (string) ($a['domain'] ?? ''), 'latest' => (string) ($a['latest'] ?? ''), 'support' => (string) ($a['support_until'] ?? '')];
        if (!$a) return self::$now = $o + ['ok' => false, 'why' => 'Enter the licence key again']; if (empty($a['ok'])) return self::$now = $o + ['ok' => false, 'why' => (string) ($a['why'] ?? 'This licence does not work here')];
        if (($a['product'] ?? '') !== $this->product || preg_replace('/^www\./', '', (string) $a['domain']) !== $here) return self::$now = $o + ['ok' => false, 'why' => 'This key belongs to ' . $a['domain'] . '. Release it in your account and enter it here.']; if ((int) ($a['until'] ?? 0) < time()) return self::$now = $o + ['ok' => false, 'why' => 'The licence could not be checked for 14 days. Allow this server to open ' . self::SERVER];
        return self::$now = $o + ['ok' => true, 'why' => ''];
    }
    public static function server(): string { return self::SERVER; }
}
