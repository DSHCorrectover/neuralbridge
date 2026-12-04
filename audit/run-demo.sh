#!/usr/bin/env bash
# Audit Workbench demo — one command, deterministic, fully signed.
# Agent reconciles a 5-invoice AP ledger through the gateway; every tool call gets an
# Ed25519 receipt; workpaper + receipt chain are independently verifiable offline.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf receipts audit/task-result.json gateway/demo-seed.hex
node audit/ledger-mcp.mjs & LEDGER_PID=$!
sleep 0.5
NEURALBRIDGE_ALLOW="list_invoices,get_invoice,settle_invoice" node gateway/gateway.mjs --target http://127.0.0.1:8001/mcp --port 8080 --key gateway/demo-seed.hex & GW_PID=$!
sleep 0.7
node audit/agent.mjs --gateway http://127.0.0.1:8080/mcp --out audit/task-result.json
kill $GW_PID $LEDGER_PID 2>/dev/null || true
node audit/verify.mjs --chain receipts/chain.jsonl --workpaper audit/task-result.json
echo "--- workpaper head ---"
head -c 400 audit/task-result.json; echo
