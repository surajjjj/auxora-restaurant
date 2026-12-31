<?php
// Auxora Restaurant OS: licence of this copy (SELL EDITION).
// app/licence.php holds the check itself. One key works on one domain.

const LICENCE_PRODUCT = 'auxora-restaurant';
const APP_VERSION = '1.1.0';

function licence_engine(): AuxoraLicence { static $l = null; return $l ??= new AuxoraLicence(STORE.'/licence.json', LICENCE_PRODUCT, APP_VERSION); }
/** Writes need demo mode or an active licence. Reading always works. */
function org_open(): bool { return is_demo() || !empty(licence_engine()->state()['ok']); }
function licence_box(): array {
  $s = licence_engine()->state();
  return ['active' => !empty($s['ok']), 'domain' => $s['domain'] ?? '' ?: AuxoraLicence::domain(), 'key' => $s['key'] ?? '', 'expires' => null, 'support' => $s['support'] ?? '', 'latest' => $s['latest'] ?? '', 'why' => $s['why'] ?? ''];
}
function c_licence() { require_role(['owner']); ok(['licence' => licence_box()]); }
function c_save_licence() {
  require_role(['owner']);
  if (is_demo()) err('Not in the demo', 403);
  if ($why = licence_engine()->activate((string)inp('key'))) err($why);
  audit('licence_save'); ok(['licence' => licence_box()]);
}
function c_delete_licence() { require_role(['owner']); licence_engine()->release(); audit('licence_release'); ok(); }
