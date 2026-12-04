# NeuralBridge

**The problem:** your AI agent called a tool. Now someone asks you to prove it — an auditor, an insurer, a regulator, your own security team. The log is a story the application tells about itself: the platform that ran the agent also wrote the log, and you have no way to check either.

**NeuralBridge fixes exactly that.** It is an MCP gateway that signs a verifiable, hash-chained receipt for **every tool call** your agent makes — Ed25519, digest-only arguments (SHA-256/JCS, prompts never in plaintext), and a failure mode that still produces evidence: *fail-with-evidence*. Any third party can re-verify the chain offline, without trusting the agent, the gateway, or us.

> Automation tools prove what the agent *did*. NeuralBridge proves what the agent *was allowed to do* — and makes the difference independently checkable.

## Quickstart (2 minutes)

```bash
npx neuralbridge-gateway --target http://localhost:8000/mcp --port 8080
# your agent connects to :8080 instead of :8000 — everything else unchanged
```

Every `tools/call` gets: allowlist check → Ed25519 receipt over `{tool, args_digest, verdict, prev_hash}` → hash-chained into `receipts/chain.jsonl` → forwarded with the receipt attached.

Then:

```bash
npx neuralbridge-gateway nb verify                # chain integrity + every signature
npx neuralbridge-gateway nb report                # shareable HTML audit report
```

The report page is generated from the chain itself — [see a generated sample](audit/report-sample.html) — open it, send it to whoever asked "prove what the agent did". Tamper test: change one byte of any receipt, re-run `nb verify`, watch it go red.

## Three moments of verification — one layer is a feature; all three are the product

Competitors cover one moment. An agent's action is only as trustworthy as its weakest:

1. **Before — admission.** Who may call what. The gateway enforces an allowlist; the authorization rules themselves are inspectable — not a prompt-level promise. (ECR recovery-admission: six orthogonal dimensions, 288 fixed vectors.)
2. **During — receipts.** Every tool call signed *before forwarding*, digest-only args, hash-chained, and a refusal produces evidence too. Not just fail-closed: fail-with-evidence. (This package.)
3. **After — independent verification.** `nb verify` re-checks every signature offline; `nb report` renders the chain into a shareable audit page; judgment vectors and cross-verifier divergence live in corpus repos anyone can replay. No trust in the agent, the gateway, or us.

Each layer alone will eventually be matched. The moat is that all three speak one spec — [draft-correctover-ccs](https://datatracker.ietf.org/doc/draft-correctover-ccs/) (individual submission, not an RFC or IETF endorsement) — so the admission decision, the in-flight receipt, and the post-hoc audit reference the same signed vocabulary.

## Who this is for

- **Audit & assurance** — workpapers citing agent work need agent-action evidence, not platform self-testimony. See the working demo: [`audit/`](audit/) — a reconciliation agent whose policy-rejected write is itself receipted.
- **Insurance & compliance** — standalone AI liability products underwrite on observability and autonomy; a receipt chain turns self-reported governance into verifiable telemetry.
- **Anyone shipping agents** — the receipt chain is the artifact that survives "prove it later".

## Receipts, not logs

| log | receipt |
|---|---|
| written by the app that ran the agent | signed by the gateway, before forwarding |
| editable by anyone with access | hash-chained: edit one receipt, everything after stops verifying |
| "trust us" | third party re-verifies with one command, offline |

Spec: [draft-correctover-ccs](https://datatracker.ietf.org/doc/draft-correctover-ccs/) (individual submission, not an RFC or IETF endorsement). Zero dependencies: `node:http` + `node:crypto` only.

## Scale evidence

The receipt engine replays the entire public MCP tool census — **229,827 tools** (13,120 servers, [mcp-atlas](https://github.com/DSHCorrectover/mcp-atlas), SHA-256 `2350dc77…`) — with **zero** synthesis, digest, or chain failures (24.7 s, single process). Report: [`test/scale-report.json`](test/scale-report.json).

## Sibling projects

The gateway does in-band enforcement. For the post-hoc half of the problem — verifier divergence, corpus-locked judgment vectors — see [mcp-session-audit](https://github.com/DSHCorrectover/mcp-session-audit) and [verifier-divergence-corpus](https://github.com/DSHCorrectover/verifier-divergence-corpus).

MIT. Guigui Wang | Correctover.
