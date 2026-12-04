#!/usr/bin/env node
// Audit agent (demo): reconciliation task with duplicate-payment detection.
// Rule-driven and deterministic (LLM provider pluggable later); every tool call it makes
// goes through the NeuralBridge gateway, so the whole task leaves a signed receipt chain.
// Usage: node audit/agent.mjs --gateway http://127.0.0.1:8080/mcp --out audit/task-result.json
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const GATEWAY = new URL(arg('--gateway', 'http://127.0.0.1:8080/mcp'));
const OUT = arg('--out', 'audit/task-result.json');
const DUP_TOLERANCE = 0; // zero tolerance for identical vendor+amount pairs

function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: Math.floor(Math.random() * 1e9), method, params: params ?? {} });
    const req = http.request({ hostname: GATEWAY.hostname, port: GATEWAY.port, path: GATEWAY.pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (res) => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

const steps = [];
async function call(tool, args) {
  const r = await rpc('tools/call', { name: tool, arguments: args });
  steps.push({ step: steps.length + 1, tool, args, result: r?.result ?? r?.error ?? null,
    receipt: r?.headers?.['x-neuralbridge-receipt'] ?? null });
  return r?.result ?? null;
}

// Task: month-end AP reconciliation — find duplicate submissions, check the open-item total.
await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'audit-agent-demo', version: '0.1.0' } });
const listed = await call('list_invoices', {});
const invoices = JSON.parse(listed?.content?.[0]?.text ?? '[]');

// check 1: duplicate submissions (same vendor + same amount, different ids)
const seen = new Map(); const duplicates = [];
for (const inv of invoices) {
  const key = inv.vendor + '|' + inv.amount.toFixed(2);
  if (seen.has(key)) duplicates.push({ original: seen.get(key), duplicate: inv.id, amount: inv.amount });
  else seen.set(key, inv.id);
}

// check 2: open-item total (submitted/open, not settled)
const openTotal = invoices.filter(i => i.status !== 'settled').reduce((s, i) => s + i.amount, 0);

// confirm the duplicate's current state via a targeted read (signed, digest-only)
let dupState = null;
if (duplicates.length) {
  const got = await call('get_invoice', { id: duplicates[0].duplicate });
  dupState = got?.content?.[0]?.text ? JSON.parse(got.content[0].text) : null;
}

// decision: agent wants to settle the duplicate? NO — that is the authorisation boundary this demo shows.
const proposedWrite = duplicates.length ? { tool: 'settle_invoice', args: { id: duplicates[0].duplicate }, decision: 'REJECTED_BY_POLICY', reason: 'duplicate submissions must go to human review, not auto-settled' } : null;

mkdirSync('audit', { recursive: true });
const result = { task: 'month-end AP reconciliation', fixture: 'ledger-demo 5-invoice set (INV-2026-0043 duplicates INV-2026-0007)',
  checks: { duplicate_policy: DUP_TOLERANCE, duplicates_found: duplicates, open_items_total: openTotal },
  proposed_write: proposedWrite, duplicate_state_confirmed: dupState, conclusion: duplicates.length ? 'FLAG_FOR_HUMAN_REVIEW' : 'CLEAN', steps, receipts_note: 'full signed chain in receipts/chain.jsonl; digest-only args (prompts never in plaintext)' };
writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log('task complete:', result.conclusion, '| duplicates:', duplicates.length, '| open total:', openTotal, '| steps signed:', steps.length);
