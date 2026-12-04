# Audit Workbench (demo)

**The gap this fills:** Big Four audit platforms (Deloitte Omnia's "connected agentic intelligence", EY Canvas) are putting AI agents into live audit engagements. An audit workpaper that cites agent work needs **agent-action evidence** — not a log the agent tells about itself, but a signed, chain-linked, independently verifiable record of every tool call, what was allowed, and what was refused.

NeuralBridge already signs every tool call. This demo wires it into an audit scenario:

## What runs (one command)

```bash
bash audit/run-demo.sh
```

1. `audit/ledger-mcp.mjs` — a deterministic 5-invoice AP ledger (INV-2026-0043 duplicates INV-2026-0007; fixture is fixed, replays anywhere)
2. `gateway/gateway.mjs` — NeuralBridge in front of the ledger; **every tool call the agent makes is signed (Ed25519, digest-only args) and hash-chained** into `receipts/chain.jsonl`
3. `audit/agent.mjs` — reconciliation agent: duplicate-payment detection, open-item total, and a policy boundary (**it flags the duplicate for human review instead of auto-settling** — the authorization decision is part of the evidence)
4. `audit/task-result.json` — the workpaper: task, checks, findings, proposed-write decision, and per-step receipt linkage (by args_digest)
5. `audit/verify.mjs` — **independent offline verifier** (zero trust in agent or gateway): chain integrity, every Ed25519 signature, workpaper-to-receipt consistency, and the write-rejection invariant (a step the workpaper claims was policy-rejected must not appear as an executed call)

## Verified claims

- `VERIFY PASS: N receipts, chain intact, all signatures valid, workpaper consistent`
- **Mutation self-proof**: edit one byte of any receipt (e.g. verdict `ALLOW`→`BLOCK`) → verifier goes red (signature AND hash both fail). The evidence cannot be quietly rewritten — including by us.
- Deterministic fixture: no LLM API required, replays byte-identically in any CI. (LLM-provider pluggable later; the receipts don't care which brain drove the calls.)

## Why receipts, not logs

A log is a story the application tells about itself. A workpaper is a professional deliverable someone will rely on. Between those two sits a signature: `draft-correctover-ccs` (IETF rev 11) and the gateway that implements it. The auditor re-verifies; the agent cannot rewrite what it did; and the "agent wanted to settle the duplicate but policy said no" decision is *itself* a signed receipt.

Scale evidence for the receipt engine: 229,827 public tools replayed with zero synthesis/chain failures — see [`test/scale-report.json`](../test/scale-report.json).
