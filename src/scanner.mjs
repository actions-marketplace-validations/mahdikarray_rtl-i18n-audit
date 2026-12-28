import fs from 'node:fs';
import path from 'node:path';
import {
  applyRtlFixes,
  RULE_META,
  scanClassUtilities,
  scanRegexWordBoundaryTrap,
  scanRootHtmlDir,
  SEVERITY_RANK,
} from './rules.mjs';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.turbo']);
const UI_AND_CODE_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.html', '.vue', '.svelte', '.astro']);
const LOCALE_DIR_RE = /(?:^|\/)(?:locales?|messages|i18n|lang|translations)(?:\/|$)/i;
const LOCALE_FILE_RE = /^[a-z]{2}(?:-[A-Z]{2})?\.json$/;
const MAX_BYTES = 1024 * 1024;

function isSuppressed(lines, lineNumber, ruleId) {
  const cur = lines[lineNumber - 1] || '';
  const prev = lines[lineNumber - 2] || '';
  const hit = (txt, marker) => {
    const idx = txt.indexOf(marker);
    if (idx === -1) return false;
    const tokens = txt
      .slice(idx + marker.length)
      .trim()
      .split(/[\s,;]+/)
      .map((s) => s.toUpperCase());
    return tokens.includes(ruleId.toUpperCase()) || tokens.includes('ALL');
  };
  return hit(cur, 'rtl-ignore:') || hit(prev, 'rtl-ignore-next-line:');
}

function isExcluded(relPath, excludes) {
  if (!excludes || excludes.length === 0) return false;
  const norm = relPath.toLowerCase();
  return excludes.some((item) => {
    const t = item.trim().toLowerCase();
    return t && (norm === t || norm.startsWith(`${t}/`) || norm.includes(`/${t}/`) || norm.endsWith(`/${t}`));
  });
}

function flattenKeys(obj, prefix = '', out = new Map()) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenKeys(v, key, out);
    } else {
      out.set(key, v);
    }
  }
  return out;
}

function scanLocaleGroups(localeFiles) {
  // Group locale JSON files by their parent directory
  const groups = new Map();
  for (const entry of localeFiles) {
    const dir = path.dirname(entry.rel);
    if (!groups.has(dir)) groups.set(dir, []);
    groups.get(dir).push(entry);
  }
  const findings = [];
  for (const [dir, entries] of groups.entries()) {
    const parsed = [];
    for (const entry of entries) {
      let json;
      try {
        json = JSON.parse(fs.readFileSync(entry.abs, 'utf8'));
      } catch {
        continue;
      }
      const flat = flattenKeys(json);
      parsed.push({ ...entry, flat });
      for (const [key, val] of flat.entries()) {
        if (typeof val === 'string' && (!val.trim() || /^(?:TODO|TBD|FIXME|__TRANSLATE__)$/i.test(val.trim()))) {
          findings.push({
            ruleId: 'I18N-002',
            severity: 'medium',
            title: `Empty or placeholder translation for "${key}"`,
            remediation: `Provide a real localized value for "${key}" in ${entry.rel}.`,
            file: entry.rel,
            line: 1,
            column: 1,
            snippet: `"${key}": ${JSON.stringify(val)}`,
            fixable: false,
          });
        }
      }
    }
    if (parsed.length < 2) continue;
    const unionKeys = new Set();
    for (const p of parsed) {
      for (const k of p.flat.keys()) unionKeys.add(k);
    }
    for (const p of parsed) {
      const missing = [...unionKeys].filter((k) => !p.flat.has(k)).sort();
      for (const key of missing) {
        findings.push({
          ruleId: 'I18N-001',
          severity: 'high',
          title: `Missing translation key "${key}" in ${dir}`,
          remediation: `Add "${key}" to ${p.rel} so all locales stay in parity.`,
          file: p.rel,
          line: 1,
          column: 1,
          snippet: `Missing key: ${key}`,
          fixable: false,
        });
      }
    }
  }
  return findings;
}

export function scanContent(content, filePath, options = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const minRank = SEVERITY_RANK[options.severity || 'medium'] || 1;
  const lines = content.split(/\r?\n/);
  const raw = [
    ...scanClassUtilities(content, ext),
    ...scanRootHtmlDir(content, filePath.split(path.sep).join('/'), ext),
    ...scanRegexWordBoundaryTrap(content, ext),
  ];
  return raw
    .filter((f) => (SEVERITY_RANK[f.severity] || 0) >= minRank)
    .filter((f) => !isSuppressed(lines, f.line, f.ruleId))
    .map((f) => ({ ...f, file: filePath }));
}

export function fixContent(content, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return applyRtlFixes(content, ext);
}

function collectFiles(targetPath, excludes = []) {
  const resolved = path.resolve(targetPath);
  const stat = fs.lstatSync(resolved);
  if (stat.isSymbolicLink()) return [];
  if (stat.isFile()) return [resolved];

  const files = [];
  const stack = [resolved];
  while (stack.length > 0 && files.length < 3000) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(resolved, full).split(path.sep).join('/');
      if (isExcluded(rel, excludes)) continue;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        stack.push(full);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const isLocale = ext === '.json' && LOCALE_DIR_RE.test(rel) && LOCALE_FILE_RE.test(entry.name);
        if ((UI_AND_CODE_EXTS.has(ext) || isLocale) && fs.statSync(full).size <= MAX_BYTES) {
          files.push(full);
        }
      }
    }
  }
  return files;
}

export function scanPath(targetPath, options = {}) {
  const resolvedRoot = path.resolve(targetPath);
  const rootStat = fs.statSync(resolvedRoot);
  const baseDir = rootStat.isDirectory() ? resolvedRoot : path.dirname(resolvedRoot);
  const files = collectFiles(resolvedRoot, options.exclude || []);
  const minRank = SEVERITY_RANK[options.severity || 'medium'] || 1;

  const findings = [];
  const localeFiles = [];
  let fixedEdits = 0;
  let fixedFiles = 0;

  for (const abs of files) {
    const rel = path.relative(baseDir, abs).split(path.sep).join('/') || path.basename(abs);
    const ext = path.extname(abs).toLowerCase();
    if (ext === '.json' && LOCALE_DIR_RE.test(rel) && LOCALE_FILE_RE.test(path.basename(abs))) {
      localeFiles.push({ abs, rel });
      continue;
    }
    const content = fs.readFileSync(abs, 'utf8');
    if (options.fix) {
      const { content: next, edits } = fixContent(content, rel);
      if (edits > 0) {
        fixedEdits += edits;
        fixedFiles++;
        if (!options.dryRun) {
          fs.writeFileSync(abs, next, 'utf8');
        }
        findings.push(...scanContent(next, rel, options));
        continue;
      }
    }
    findings.push(...scanContent(content, rel, options));
  }

  for (const lf of scanLocaleGroups(localeFiles)) {
    if ((SEVERITY_RANK[lf.severity] || 0) >= minRank) {
      findings.push(lf);
    }
  }

  findings.sort((a, b) => {
    const diff = (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0);
    if (diff !== 0) return diff;
    return a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column;
  });

  return {
    target: targetPath,
    summary: {
      filesScanned: files.length,
      total: findings.length,
      high: findings.filter((f) => f.severity === 'high').length,
      medium: findings.filter((f) => f.severity === 'medium').length,
      fixable: findings.filter((f) => f.fixable).length,
      fixedFiles,
      fixedEdits,
    },
    findings,
  };
}

export function shouldFail(findings, failOn = 'high') {
  if (!failOn || failOn === 'none') return false;
  const threshold = SEVERITY_RANK[failOn];
  if (!threshold) return false;
  return findings.some((f) => (SEVERITY_RANK[f.severity] || 0) >= threshold);
}

export function formatTextReport(result) {
  const { summary, findings } = result;
  const fixNote = summary.fixedEdits > 0 ? ` (applied ${summary.fixedEdits} fix(es) in ${summary.fixedFiles} file(s))` : '';
  if (findings.length === 0) {
    return `PASS: Scanned ${summary.filesScanned} file(s), 0 findings${fixNote}.`;
  }
  const lines = [];
  for (const f of findings) {
    lines.push(`[${f.severity.toUpperCase()}] ${f.ruleId} ${f.file}:${f.line}:${f.column}`);
    lines.push(`  ${f.title}`);
    if (f.snippet) lines.push(`  > ${f.snippet}`);
    lines.push(`  Fix: ${f.remediation}`);
    lines.push('');
  }
  lines.push(
    `Summary: ${summary.total} finding(s) in ${summary.filesScanned} file(s) ` +
      `(high: ${summary.high}, medium: ${summary.medium}, auto-fixable: ${summary.fixable})${fixNote}.`
  );
  return lines.join('\n');
}

export function formatSarifReport(result, version = '1.0.0') {
  const ruleIndex = new Map(RULE_META.map((r) => [r.id, r]));
  const used = new Map();
  for (const f of result.findings) {
    if (!used.has(f.ruleId)) {
      used.set(f.ruleId, {
        id: f.ruleId,
        name: f.ruleId,
        shortDescription: { text: ruleIndex.get(f.ruleId)?.title || f.title },
        help: { text: f.remediation },
        properties: { tags: ['rtl', 'i18n', 'accessibility'] },
      });
    }
  }
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'rtl-i18n-audit',
            version,
            informationUri: 'https://github.com/mahdikarray/rtl-i18n-audit',
            rules: [...used.values()],
          },
        },
        results: result.findings.map((f) => ({
          ruleId: f.ruleId,
          level: f.severity === 'high' ? 'error' : 'warning',
          message: { text: `${f.title}. Fix: ${f.remediation}` },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file },
                region: { startLine: f.line, startColumn: f.column },
              },
            },
          ],
        })),
      },
    ],
  };
}
