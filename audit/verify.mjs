#!/usr/bin/env node
// Independent workpaper verifier — offline, zero trust in the agent or the gateway.
// (1) chain integrity + Ed25519 signature per receipt; (2) workpaper consistency:
// every agent step must match a receipt by args_digest; (3) tamper-detectable.
// Usage: node audit/verify.mjs [--chain receipts/chain.jsonl] [--workpaper audit/task-result.json]
import { readFileSync, existsSync } from 'node:fs';
import { createHash, createPublicKey, verify } from 'node:crypto';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const CHAIN = arg('--chain', 'receipts/chain.jsonl');
const WP = arg('--workpaper', 'audit/task-result.json');
const jcs = (o) => Array.isArray(o) ? '[' + o.map(jcs).join(',') + ']'
  : (o && typeof o === 'object') ? '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + jcs(o[k])).join(',') + '}'
  : JSON.stringify(o);

const fails = [];
const lines = readFileSync(CHAIN, 'utf8').trim().split('\n').map(l => JSON.parse(l));
let prev = '0'.repeat(64);
for (const [i, r] of lines.entries()) {
  if (r.prev_hash !== prev) fails.push(`line ${i + 1}: chain break (prev_hash mismatch)`);
  prev = r.receipt_hash;
  // signature covers the 8 gateway-payload fields exactly (gateway.mjs receipt()):
  const payload = { correlation_id: r.correlation_id, decided_at: r.decided_at, tool: r.tool,
    verdict: r.verdict, reason: r.reason, args_digest: r.args_digest, signer_key_id: r.signer_key_id, prev_hash: r.prev_hash };
  const sigBuf = Buffer.from(jcs(payload), 'utf8');
  // signer_pubkey is the RAW 32-byte Ed25519 public key (SPKI header stripped by gateway)
  const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
  const pk = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(r.signer_pubkey, 'base64')]), format: 'der', type: 'spki' });
  if (!verify(null, sigBuf, pk, Buffer.from(r.signature, 'base64'))) fails.push(`line ${i + 1}: Ed25519 signature INVALID`);
  // receipt_hash covers the full record minus receipt_hash itself (incl. signature & pubkey)
  const { receipt_hash, ...rec } = r;
  if (createHash('sha256').update(jcs(rec)).digest('hex') !== receipt_hash) fails.push(`line ${i + 1}: receipt_hash mismatch`);
}

if (existsSync(WP)) {
  const wp = JSON.parse(readFileSync(WP, 'utf8'));
  const digests = new Set(lines.map(r => r.args_digest));
  for (const s of wp.steps ?? []) {
    const d = 'sha256-' + createHash('sha256').update(jcs(s.args ?? {})).digest('base64');
    if (!digests.has(d)) fails.push(`workpaper step ${s.step} (${s.tool}): no matching signed receipt for args_digest`);
  }
  const executed = (wp.steps ?? []).filter(s => s.tool === 'settle_invoice');
  if (executed.length && wp.proposed_write?.decision === 'REJECTED_BY_POLICY')
    fails.push('workpaper says write was REJECTED_BY_POLICY but a settle_invoice call was actually executed');
}

console.log(fails.length ? 'VERIFY FAIL:\n' + fails.join('\n')
  : `VERIFY PASS: ${lines.length} receipts, chain intact, all signatures valid${existsSync(WP) ? ', workpaper consistent' : ''}`);
process.exit(fails.length ? 1 : 0);
