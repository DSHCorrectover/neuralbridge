#!/usr/bin/env node
// nb — NeuralBridge receipt toolkit.
//   nb verify  [--chain receipts/chain.jsonl] [--workpaper workpaper.json]
//   nb report  [--chain receipts/chain.jsonl] [--out receipts/report.html]
// Zero dependencies. The verifier trusts only the Ed25519 signatures and the hash chain.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash, createPublicKey, verify } from 'node:crypto';

const args = process.argv.slice(2);
const cmd = args[0];
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const jcs = (o) => Array.isArray(o) ? '[' + o.map(jcs).join(',') + ']'
  : (o && typeof o === 'object') ? '{' + Object.keys(o).sort().map(k => JSON.stringify(k) + ':' + jcs(o[k])).join(',') + '}'
  : JSON.stringify(o);

const CHAIN = arg('--chain', 'receipts/chain.jsonl');
if (!cmd || !['verify', 'report'].includes(cmd)) {
  console.log(`nb — NeuralBridge receipt toolkit

  neuralbridge-gateway --target http://host/mcp --port 8080   run the signing gateway
  nb verify   [--chain receipts/chain.jsonl] [--workpaper wp.json]
              verify chain integrity + every Ed25519 signature + workpaper consistency
  nb report   [--chain receipts/chain.jsonl] [--out receipts/report.html]
              generate a shareable HTML audit report (verifies, then renders)

A log is a story the application tells about itself. A receipt is a signed
commitment anyone can re-verify offline — same discipline as
draft-correctover-ccs (individual submission, not an RFC or IETF endorsement).`);
  process.exit(cmd ? 1 : 0);
}

function loadChain() {
  if (!existsSync(CHAIN)) { console.error(`no chain at ${CHAIN} — run the gateway first`); process.exit(1); }
  return readFileSync(CHAIN, 'utf8').trim().split('\n').map(l => JSON.parse(l));
}
function verifyChain(lines, workpaperPath) {
  const fails = [];
  let prev = '0'.repeat(64);
  const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
  for (const [i, r] of lines.entries()) {
    if (r.prev_hash !== prev) fails.push(`line ${i + 1}: chain break (prev_hash mismatch)`);
    prev = r.receipt_hash;
    const payload = { correlation_id: r.correlation_id, decided_at: r.decided_at, tool: r.tool, verdict: r.verdict,
      reason: r.reason, args_digest: r.args_digest, signer_key_id: r.signer_key_id, prev_hash: r.prev_hash };
    const pk = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(r.signer_pubkey, 'base64')]), format: 'der', type: 'spki' });
    if (!verify(null, Buffer.from(jcs(payload), 'utf8'), pk, Buffer.from(r.signature, 'base64')))
      fails.push(`line ${i + 1}: Ed25519 signature INVALID`);
    const { receipt_hash, ...rec } = r;
    if (createHash('sha256').update(jcs(rec)).digest('hex') !== receipt_hash) fails.push(`line ${i + 1}: receipt_hash mismatch`);
  }
  if (workpaperPath && existsSync(workpaperPath)) {
    const wp = JSON.parse(readFileSync(workpaperPath, 'utf8'));
    const digests = new Set(lines.map(r => r.args_digest));
    for (const s of wp.steps ?? []) {
      const d = 'sha256-' + createHash('sha256').update(jcs(s.args ?? {})).digest('base64');
      if (!digests.has(d)) fails.push(`workpaper step ${s.step} (${s.tool}): no matching signed receipt`);
    }
    const executed = (wp.steps ?? []).filter(s => s.tool === 'settle_invoice');
    if (executed.length && wp.proposed_write?.decision === 'REJECTED_BY_POLICY')
      fails.push('workpaper claims write REJECTED_BY_POLICY but it was executed');
  }
  return fails;
}

if (cmd === 'verify') {
  const wp = arg('--workpaper', null);
  const fails = verifyChain(loadChain(), wp);
  console.log(fails.length ? 'VERIFY FAIL:\n' + fails.join('\n')
    : `VERIFY PASS: ${loadChain().length} receipts, chain intact, all signatures valid${wp ? ', workpaper consistent' : ''}`);
  process.exit(fails.length ? 1 : 0);
}

if (cmd === 'report') {
  const lines = loadChain();
  const fails = verifyChain(lines, null);
  const rows = lines.map((r, i) => `<tr><td>${i + 1}</td><td>${r.tool}</td><td><span class="v ${r.verdict === 'ALLOW' ? 'ok' : 'no'}">${r.verdict}</span></td><td class="mono">${String(r.args_digest).slice(0, 22)}…</td><td class="mono">${String(r.receipt_hash).slice(0, 16)}…</td><td>${r.decided_at}</td></tr>`).join('\n');
  const status = fails.length
    ? `<div class="banner fail">VERIFY FAIL — ${fails.length} issue(s):<br>${fails.join('<br>')}</div>`
    : `<div class="banner ok">✔ VERIFY PASS — ${lines.length} receipts, hash chain intact, every Ed25519 signature valid. This page was generated from the chain itself; anyone can re-verify with: <code>npx neuralbridge-gateway nb verify --chain chain.jsonl</code></div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>NeuralBridge receipt chain — audit report</title><style>
body{font:14px/1.5 -apple-system,sans-serif;margin:40px auto;max-width:960px;color:#1a1a2e}
h1{font-size:20px} .mono{font-family:ui-monospace,monospace;font-size:12px}
table{width:100%;border-collapse:collapse;margin-top:16px} td,th{padding:6px 10px;border-bottom:1px solid #e2e2ea;text-align:left}
.banner{padding:14px 18px;border-radius:8px;margin:16px 0;font-size:14px}
.ok{background:#e8f7ee;border:1px solid #28a745;color:#14532d} .fail{background:#fdeaea;border:1px solid #dc3545;color:#7f1d1d}
.v{padding:2px 8px;border-radius:4px;font-size:12px} .v.ok{background:#d1f2df} .v.no{background:#f8d0d4}
footer{margin-top:28px;color:#666;font-size:12px}</style></head><body>
<h1>Agent tool-call receipt chain — audit report</h1>
<p>Generated by <code>nb report</code> (neuralbridge-gateway). Every tool call made by the agent through the gateway is signed (Ed25519), hash-chained, and carries digest-only arguments (SHA-256/JCS — no plaintext parameters). Verdicts: the gateway's allowlist decision at call time.</p>
${status}
<table><tr><th>#</th><th>tool</th><th>verdict</th><th>args digest</th><th>receipt hash</th><th>signed at (UTC)</th></tr>
${rows}</table>
<footer>Spec: draft-correctover-ccs (individual submission, not an RFC or IETF endorsement) · Code: github.com/DSHCorrectover/neuralbridge (MIT) · Tamper test: change one byte of any receipt above and re-run <code>nb verify</code> — the chain goes red.</footer>
</body></html>`;
  const out = arg('--out', 'receipts/report.html');
  writeFileSync(out, html);
  console.log(`report written: ${out} (${lines.length} receipts, ${fails.length} issues)`);
  process.exit(0);
}
