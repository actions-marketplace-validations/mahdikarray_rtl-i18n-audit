import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { fixContent, scanContent, scanPath } from './scanner.mjs';

const SKILL_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'rtl-i18n-audit', 'SKILL.md');
const VERSION = '1.0.0';

const TOOLS = [
  {
    name: 'scan_rtl_snippet',
    description: 'Scan a UI/JS/TS/HTML snippet for physical Tailwind classes, missing dir attr, and Arabic/French regex \\b traps.',
    inputSchema: {
      type: 'object',
      properties: { filename: { type: 'string' }, code: { type: 'string' } },
      required: ['filename', 'code'],
      additionalProperties: false,
    },
  },
  {
    name: 'fix_rtl_snippet',
    description: 'Auto-convert physical Tailwind classes (ml/mr/pl/pr/left/right/text-left/border-l/rounded-l) to logical equivalents.',
    inputSchema: {
      type: 'object',
      properties: { filename: { type: 'string' }, code: { type: 'string' } },
      required: ['filename', 'code'],
      additionalProperties: false,
    },
  },
  {
    name: 'scan_directory',
    description: 'Audit a local project directory for RTL/LTR bugs and locale JSON key parity.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, fix: { type: 'boolean' }, dryRun: { type: 'boolean' } },
      required: ['path'],
      additionalProperties: false,
    },
  },
];

function send(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function text(data, isError = false) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

export function startMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let req;
    try {
      req = JSON.parse(trimmed);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    const { id, method, params } = req;
    if (method?.startsWith('notifications/') || id === undefined) return;
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'rtl-i18n-audit', version: VERSION },
        },
      });
      return;
    }
    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }
    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }
    if (method === 'tools/call') {
      const name = params?.name;
      const args = params?.arguments || {};
      if (name === 'scan_rtl_snippet') {
        const findings = scanContent(args.code || '', args.filename || 'component.tsx');
        send({ jsonrpc: '2.0', id, result: text({ total: findings.length, findings }) });
        return;
      }
      if (name === 'fix_rtl_snippet') {
        const result = fixContent(args.code || '', args.filename || 'component.tsx');
        send({ jsonrpc: '2.0', id, result: text(result) });
        return;
      }
      if (name === 'scan_directory') {
        if (!args.path || !fs.existsSync(args.path)) {
          send({ jsonrpc: '2.0', id, result: text(`Path does not exist: ${args.path}`, true) });
          return;
        }
        send({ jsonrpc: '2.0', id, result: text(scanPath(args.path, { fix: Boolean(args.fix), dryRun: Boolean(args.dryRun) })) });
        return;
      }
      send({ jsonrpc: '2.0', id, result: text(`Unknown tool: ${name}`, true) });
      return;
    }
    if (method === 'resources/list') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [{ uri: 'rtl://skills/rtl-i18n-audit', name: 'rtl-i18n-audit', mimeType: 'text/markdown' }],
        },
      });
      return;
    }
    if (method === 'resources/read' && params?.uri === 'rtl://skills/rtl-i18n-audit') {
      send({
        jsonrpc: '2.0',
        id,
        result: { contents: [{ uri: params.uri, mimeType: 'text/markdown', text: fs.readFileSync(SKILL_PATH, 'utf8') }] },
      });
      return;
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  });
  rl.on('close', () => process.exit(0));
}
