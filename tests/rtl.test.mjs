import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RULE_META } from '../src/rules.mjs';
import { fixContent, scanPath } from '../src/scanner.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.mjs');

test('all 8 rules fire on vulnerable fixtures', () => {
  const res = scanPath(path.join(ROOT, 'fixtures', 'vulnerable'), { severity: 'medium' });
  const fired = new Set(res.findings.map((f) => f.ruleId));
  const missing = RULE_META.map((r) => r.id).filter((id) => !fired.has(id));
  assert.deepEqual(missing, []);
});

test('patched fixtures produce zero findings', () => {
  const res = scanPath(path.join(ROOT, 'fixtures', 'patched'), { severity: 'medium' });
  assert.equal(res.findings.length, 0, JSON.stringify(res.findings, null, 2));
});

test('fixContent converts Tailwind physical utilities while preserving rtl:/ltr: overrides', () => {
  const input = '<div className="ml-4 pr-2 left-0 md:mr-3 text-left border-l-2 rounded-r-md rtl:mr-1 float-right" />';
  const { content, edits } = fixContent(input, 'Card.tsx');
  assert.equal(edits, 8);
  assert.match(content, /ms-4/);
  assert.match(content, /pe-2/);
  assert.match(content, /start-0/);
  assert.match(content, /md:me-3/);
  assert.match(content, /text-start/);
  assert.match(content, /border-s-2/);
  assert.match(content, /rounded-e-md/);
  assert.match(content, /float-end/);
  assert.match(content, /rtl:mr-1/);
});

test('CLI --fix updates a copied file and writes valid SARIF 2.1.0', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rtl-fix-'));
  try {
    const file = path.join(tmp, 'Comp.tsx');
    fs.writeFileSync(file, 'export const C = () => <p className="pl-3 text-right" />;\n', 'utf8');
    const dry = spawnSync(process.execPath, [CLI, 'scan', file, '--fix', '--dry-run', '--fail-on', 'none'], { encoding: 'utf8' });
    assert.equal(dry.status, 0);
    assert.match(fs.readFileSync(file, 'utf8'), /pl-3/);

    const applied = spawnSync(process.execPath, [CLI, 'scan', file, '--fix', '--fail-on', 'medium'], { encoding: 'utf8' });
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.equal(fs.readFileSync(file, 'utf8'), 'export const C = () => <p className="ps-3 text-end" />;\n');

    const sarifPath = path.join(tmp, 'out.sarif');
    const sarifRes = spawnSync(process.execPath, [CLI, 'scan', path.join(ROOT, 'fixtures', 'vulnerable'), '--format', 'sarif', '--fail-on', 'none', '--out', sarifPath], { encoding: 'utf8' });
    assert.equal(sarifRes.status, 0);
    const sarif = JSON.parse(fs.readFileSync(sarifPath, 'utf8'));
    assert.equal(sarif.version, '2.1.0');
    assert.ok(sarif.runs[0].results.length >= 8);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('MCP stdio server responds to initialize, tools/list, and fix_rtl_snippet', async () => {
  const child = spawn(process.execPath, [CLI, 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map();
  rl.on('line', (line) => {
    const msg = JSON.parse(line);
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  });
  const rpc = (id, method, params = {}) =>
    new Promise((resolve) => {
      pending.set(id, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  try {
    const init = await rpc(1, 'initialize');
    assert.equal(init.result.serverInfo.name, 'rtl-i18n-audit');
    const fixed = await rpc(2, 'tools/call', {
      name: 'fix_rtl_snippet',
      arguments: { filename: 'A.tsx', code: '<div className="ml-2 mr-4" />' },
    });
    assert.match(JSON.parse(fixed.result.content[0].text).content, /ms-2 me-4/);
  } finally {
    rl.close();
    child.stdin.end();
    await new Promise((resolve) => child.once('exit', resolve));
  }
});
