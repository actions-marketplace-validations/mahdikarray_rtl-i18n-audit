#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatSarifReport, formatTextReport, scanPath, shouldFail } from './scanner.mjs';
import { startMcpServer } from './mcp-server.mjs';

const VERSION = '1.0.0';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKILL_PATH = path.join(ROOT, 'skills', 'rtl-i18n-audit', 'SKILL.md');

const TARGETS = {
  claude: '.claude/skills',
  codex: '.codex/skills',
  cursor: '.cursor/skills',
  gemini: '.gemini/skills',
  antigravity: '.agent/skills',
};

function parseFlags(args) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function help() {
  console.log(`rtl-i18n-audit v${VERSION}

Zero-dependency web RTL/LTR Tailwind logical-property linter, --fix codemod,
Arabic/French regex trap detector, i18n key parity checker, and MCP server.

Usage:
  rtl-i18n-audit scan <path> [--fix] [--dry-run] [--format text|json|sarif] [--severity medium|high] [--fail-on high|medium|none] [--exclude <a,b>] [--out <file>]
  rtl-i18n-audit install [--target claude|codex|cursor|gemini|antigravity|all|<dir>] [--force]
  rtl-i18n-audit show
  rtl-i18n-audit mcp
  rtl-i18n-audit --version | --help
`);
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    help();
    return;
  }
  if (cmd === '--version' || cmd === '-v') {
    console.log(VERSION);
    return;
  }
  const { positionals, flags } = parseFlags(rest);
  try {
    if (cmd === 'show') {
      process.stdout.write(fs.readFileSync(SKILL_PATH, 'utf8'));
      return;
    }
    if (cmd === 'install') {
      const target = typeof flags.target === 'string' ? flags.target : 'claude';
      const force = Boolean(flags.force);
      const dests = target === 'all' ? Object.values(TARGETS) : [TARGETS[target] || target];
      for (const dest of dests) {
        const outDir = path.resolve(process.cwd(), dest, 'rtl-i18n-audit');
        const outFile = path.join(outDir, 'SKILL.md');
        if (fs.existsSync(outFile) && !force) {
          console.log(`skipped -> ${outFile} (already exists; pass --force)`);
          continue;
        }
        fs.mkdirSync(outDir, { recursive: true });
        fs.copyFileSync(SKILL_PATH, outFile);
        console.log(`installed -> ${outFile}`);
      }
      return;
    }
    if (cmd === 'scan') {
      const target = positionals[0] || '.';
      const format = typeof flags.format === 'string' ? flags.format.toLowerCase() : 'text';
      const severity = typeof flags.severity === 'string' ? flags.severity.toLowerCase() : 'medium';
      const failOn = typeof flags['fail-on'] === 'string' ? flags['fail-on'].toLowerCase() : 'high';
      const exclude = typeof flags.exclude === 'string' ? flags.exclude.split(',').filter(Boolean) : [];
      if (!['text', 'json', 'sarif'].includes(format)) {
        throw new Error(`Unsupported format "${format}".`);
      }
      const result = scanPath(target, {
        severity,
        exclude,
        fix: Boolean(flags.fix),
        dryRun: Boolean(flags['dry-run']),
      });
      const rendered =
        format === 'json'
          ? JSON.stringify(result, null, 2)
          : format === 'sarif'
            ? JSON.stringify(formatSarifReport(result, VERSION), null, 2)
            : formatTextReport(result);
      if (typeof flags.out === 'string') {
        const outPath = path.resolve(flags.out);
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, `${rendered}\n`, 'utf8');
        console.log(`Wrote ${format.toUpperCase()} report to ${outPath}`);
      } else {
        console.log(rendered);
      }
      if (shouldFail(result.findings, failOn)) {
        process.exit(1);
      }
      return;
    }
    if (cmd === 'mcp') {
      startMcpServer();
      return;
    }
    throw new Error(`Unknown command "${cmd}".`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

main();
