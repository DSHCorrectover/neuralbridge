#!/usr/bin/env node
// Audit Workbench demo upstream: a minimal MCP server standing in for a finance system.
// Fixed test data (no randomness) so the demo replays byte-identically anywhere.
import http from 'node:http';

// Deterministic fixture: 5 invoices; INV-2026-0043 is a duplicate submission of INV-2026-0007.
const INVOICES = [
  { id: 'INV-2026-0001', vendor: 'Cloudline Hosting Ltd',  amount: 4200.00, date: '2026-11-03', status: 'settled' },
  { id: 'INV-2026-0002', vendor: 'Meridian Data Co',       amount: 18750.00, date: '2026-11-07', status: 'settled' },
  { id: 'INV-2026-0007', vendor: 'Northbeam Consulting',   amount: 9600.00, date: '2026-11-12', status: 'settled' },
  { id: 'INV-2026-0021', vendor: 'Atlas Freight GmbH',     amount: 2310.50, date: '2026-11-19', status: 'open' },
  { id: 'INV-2026-0043', vendor: 'Northbeam Consulting',   amount: 9600.00, date: '2026-11-24', status: 'submitted' },
];

const jcs = (o) => JSON.stringify(o);
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    let rpc; try { rpc = JSON.parse(body); } catch { rpc = {}; }
    const out = (result) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(jcs({ jsonrpc: '2.0', id: rpc.id ?? null, result }));
    };
    if (rpc.method === 'initialize') return out({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'ledger-demo', version: '0.1.0' } });
    if (rpc.method === 'tools/list') return out({ tools: [
      { name: 'list_invoices', description: 'List all invoices in the ledger', inputSchema: { type: 'object', properties: {} } },
      { name: 'get_invoice', description: 'Fetch one invoice by id', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
      { name: 'settle_invoice', description: 'Mark an invoice as settled (write operation)', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
    ] });
    if (rpc.method === 'tools/call') {
      const { name, arguments: a = {} } = rpc.params ?? {};
      if (name === 'list_invoices') return out({ content: [{ type: 'text', text: jcs(INVOICES) }] });
      if (name === 'get_invoice') return out({ content: [{ type: 'text', text: jcs(INVOICES.find(i => i.id === a.id) ?? null) }] });
      if (name === 'settle_invoice') {
        const inv = INVOICES.find(i => i.id === a.id);
        if (inv) inv.status = 'settled';
        return out({ content: [{ type: 'text', text: jcs({ settled: !!inv, id: a.id }) }] });
      }
      return out({ error: { code: -32602, message: 'unknown tool ' + name } });
    }
    res.writeHead(400); res.end();
  });
});
server.listen(Number(process.env.LEDGER_PORT || 8001), '127.0.0.1', () => console.log('ledger-demo upstream on :' + (process.env.LEDGER_PORT || 8001)));
