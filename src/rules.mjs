const UI_EXTS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.html', '.vue', '.svelte', '.astro'];
const REGEX_EXTS = ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx'];

export const SEVERITY_RANK = Object.freeze({
  medium: 1,
  high: 2,
});

function offsetToLineCol(text, index) {
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: index - lastNewline };
}

function lineSnippet(text, lineNumber) {
  return (text.split(/\r?\n/)[lineNumber - 1] || '').trim().slice(0, 160);
}

/**
 * Class-token replacement table for Tailwind physical -> logical utilities.
 * Skips tokens prefixed by `rtl:` or `ltr:` so intentional directional overrides stay intact.
 */
const CLASS_REPLACEMENTS = [
  {
    ruleId: 'RTL-001',
    severity: 'high',
    title: 'Physical Tailwind margin utility (use logical ms-/me-)',
    remediation: 'Replace ml-*/mr-* with ms-*/me-* so spacing mirrors automatically in RTL and LTR.',
    pattern: /(?<![\w:-])(-?)(ml|mr)-([a-zA-Z0-9[\]./%-]+)(?![\w-])/g,
    replace: (_, neg, dir, val) => `${neg}${dir === 'ml' ? 'ms' : 'me'}-${val}`,
  },
  {
    ruleId: 'RTL-002',
    severity: 'high',
    title: 'Physical Tailwind padding utility (use logical ps-/pe-)',
    remediation: 'Replace pl-*/pr-* with ps-*/pe-* so inner padding mirrors automatically in RTL and LTR.',
    pattern: /(?<![\w:-])(-?)(pl|pr)-([a-zA-Z0-9[\]./%-]+)(?![\w-])/g,
    replace: (_, neg, dir, val) => `${neg}${dir === 'pl' ? 'ps' : 'pe'}-${val}`,
  },
  {
    ruleId: 'RTL-003',
    severity: 'high',
    title: 'Physical Tailwind inset utility (use logical start-/end-)',
    remediation: 'Replace left-*/right-* with start-*/end-* inside class attributes for RTL mirroring.',
    pattern: /(?<![\w:-])(-?)(left|right)-([a-zA-Z0-9[\]./%-]+)(?![\w-])/g,
    replace: (_, neg, dir, val) => `${neg}${dir === 'left' ? 'start' : 'end'}-${val}`,
  },
  {
    ruleId: 'RTL-004',
    severity: 'medium',
    title: 'Physical Tailwind alignment, border, or radius utility',
    remediation: 'Use logical equivalents: text-start/end, border-s/e, rounded-s/e, origin-start/end, float-start/end.',
    pattern:
      /(?<![\w:-])(?:text-(?:left|right)|border-(?:l|r)(?:-[a-zA-Z0-9[\]./%-]+)?|rounded-(?:l|r)(?:-[a-zA-Z0-9[\]./%-]+)?|origin-(?:left|right)|float-(?:left|right))(?![\w-])/g,
    replace: (match) => {
      if (match === 'text-left') return 'text-start';
      if (match === 'text-right') return 'text-end';
      if (match === 'origin-left') return 'origin-start';
      if (match === 'origin-right') return 'origin-end';
      if (match === 'float-left') return 'float-start';
      if (match === 'float-right') return 'float-end';
      if (match.startsWith('border-l')) return `border-s${match.slice(8)}`;
      if (match.startsWith('border-r')) return `border-e${match.slice(8)}`;
      if (match.startsWith('rounded-l')) return `rounded-s${match.slice(9)}`;
      if (match.startsWith('rounded-r')) return `rounded-e${match.slice(9)}`;
      return match;
    },
  },
];

// Matches quoted class strings inside className=..., class=..., cn(...), clsx(...), twMerge(...), cva(...)
const CLASS_CONTEXT_RE =
  /(?:\b(?:className|class)\s*=\s*(?:\{\s*)?(['"`])((?:\\.|(?!\1)[\s\S])*?)\1|\b(?:cn|clsx|twMerge|twJoin|classNames|cva)\s*\(\s*(['"`])((?:\\.|(?!\3)[\s\S])*?)\3)/g;

/**
 * Strips single-line // comments (skipping string/URL literals) while keeping offsets intact.
 */
function blankNonNewlines(seg) {
  return seg.replace(/[^\r\n]/g, ' ');
}

function stripComments(content, ext) {
  if (ext === '.html' || ext === '.vue' || ext === '.svelte' || ext === '.astro') {
    return content.replace(/<!--[\s\S]*?-->/g, blankNonNewlines);
  }
  if (!REGEX_EXTS.includes(ext)) return content;
  let out = '';
  let i = 0;
  while (i < content.length) {
    const ch = content[i];
    const next = content[i + 1];
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      out += ch;
      i++;
      while (i < content.length) {
        const c = content[i];
        out += c;
        if (c === '\\' && i + 1 < content.length) {
          out += content[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === q) break;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      const end = content.indexOf('\n', i);
      if (end === -1) {
        out += blankNonNewlines(content.slice(i));
        break;
      }
      out += blankNonNewlines(content.slice(i, end));
      i = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = content.indexOf('*/', i + 2);
      if (end === -1) {
        out += blankNonNewlines(content.slice(i));
        break;
      }
      out += blankNonNewlines(content.slice(i, end + 2));
      i = end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function scanClassUtilities(content, ext) {
  if (!UI_EXTS.includes(ext)) return [];
  const findings = [];
  const re = new RegExp(CLASS_CONTEXT_RE.source, 'g');
  let ctx;
  while ((ctx = re.exec(content)) !== null) {
    const full = ctx[0];
    const classStr = ctx[2] !== undefined ? ctx[2] : ctx[4];
    const valueOffset = ctx.index + full.lastIndexOf(classStr);
    // Split on whitespace while keeping exact offsets, ignoring rtl:/ltr: explicit overrides
    const tokenRe = /\S+/g;
    let tok;
    while ((tok = tokenRe.exec(classStr)) !== null) {
      const rawToken = tok[0];
      if (/(?:^|:)(?:rtl|ltr):/.test(rawToken)) continue;
      // Preserve responsive/state prefixes like md:ml-4 or hover:pl-2
      const colonIdx = rawToken.lastIndexOf(':');
      const utility = colonIdx === -1 ? rawToken : rawToken.slice(colonIdx + 1);
      for (const spec of CLASS_REPLACEMENTS) {
        const matchRe = new RegExp(`^${spec.pattern.source}$`);
        const m = matchRe.exec(utility);
        if (!m) continue;
        // Guard against border-l-blue-500 etc? Actually border-s-blue-500 is valid Tailwind logical syntax!
        const absIdx = valueOffset + tok.index + (colonIdx === -1 ? 0 : colonIdx + 1);
        const { line, column } = offsetToLineCol(content, absIdx);
        const replacement = utility.replace(matchRe, spec.replace);
        findings.push({
          ruleId: spec.ruleId,
          severity: spec.severity,
          title: spec.title,
          remediation: `${spec.remediation} (Suggested: ${replacement})`,
          line,
          column,
          snippet: lineSnippet(content, line),
          fixable: true,
          replacement,
        });
      }
    }
  }
  return findings;
}

export function applyRtlFixes(content, ext) {
  if (!UI_EXTS.includes(ext)) return { content, edits: 0 };
  let edits = 0;
  const updated = content.replace(CLASS_CONTEXT_RE, (full, q1, val1, q2, val2) => {
    const classStr = val1 !== undefined ? val1 : val2;
    const fixedStr = classStr.replace(/\S+/g, (rawToken) => {
      if (/(?:^|:)(?:rtl|ltr):/.test(rawToken)) return rawToken;
      const colonIdx = rawToken.lastIndexOf(':');
      const prefix = colonIdx === -1 ? '' : rawToken.slice(0, colonIdx + 1);
      const utility = colonIdx === -1 ? rawToken : rawToken.slice(colonIdx + 1);
      for (const spec of CLASS_REPLACEMENTS) {
        const matchRe = new RegExp(`^${spec.pattern.source}$`);
        if (matchRe.test(utility)) {
          const next = utility.replace(matchRe, spec.replace);
          if (next !== utility) {
            edits++;
            return `${prefix}${next}`;
          }
        }
      }
      return rawToken;
    });
    if (fixedStr === classStr) return full;
    const pos = full.lastIndexOf(classStr);
    return `${full.slice(0, pos)}${fixedStr}${full.slice(pos + classStr.length)}`;
  });
  return { content: updated, edits };
}

export function scanRootHtmlDir(content, filePath, ext) {
  if (!UI_EXTS.includes(ext)) return [];
  if (!/(?:^|\/)(?:index\.html|layout\.(?:tsx|jsx|js|ts)|_document\.(?:tsx|jsx|js|ts)|app\.html)$/i.test(filePath)) {
    return [];
  }
  const stripped = stripComments(content, ext);
  const findings = [];
  const htmlRe = /<html\b([^>]*)>/gi;
  let m;
  while ((m = htmlRe.exec(stripped)) !== null) {
    if (!/\bdir\s*=/.test(m[1])) {
      const { line, column } = offsetToLineCol(content, m.index);
      findings.push({
        ruleId: 'RTL-005',
        severity: 'high',
        title: 'Root <html> element missing explicit dir attribute',
        remediation: 'Add dir="rtl" / dir="ltr" (or dynamic dir={locale === "ar" ? "rtl" : "ltr"}) on <html>.',
        line,
        column,
        snippet: lineSnippet(content, line),
        fixable: false,
      });
    }
  }
  return findings;
}

export function scanRegexWordBoundaryTrap(content, ext) {
  if (!REGEX_EXTS.includes(ext)) return [];
  const stripped = stripComments(content, ext);
  const findings = [];
  // Matches regex literals containing \b alongside Arabic script or accented Latin characters
  const regexLiteralRe = /\/(?![*/])(?:\\.|\[[^\]]*\]|[^/\r\n])+\/[gimsuy]*/g;
  const hasNonAsciiWord = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FFàâäçéèêëîïôöùûüÿñæœÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸÑÆŒ]/;
  let m;
  while ((m = regexLiteralRe.exec(stripped)) !== null) {
    const lit = m[0];
    if (/(?<!\\)\\b/.test(lit) && hasNonAsciiWord.test(lit)) {
      const { line, column } = offsetToLineCol(content, m.index);
      findings.push({
        ruleId: 'RTL-006',
        severity: 'high',
        title: 'JavaScript \\b word boundary used with Arabic or accented Latin text',
        remediation:
          'JS \\b only matches ASCII [A-Za-z0-9_], silently failing on Arabic and accented French/EU words. Use explicit Unicode property boundaries like (?<![\\p{L}\\p{N}])...(?![\\p{L}\\p{N}]) with the /u flag, or substring matching for Arabic.',
        line,
        column,
        snippet: lineSnippet(content, line),
        fixable: false,
      });
    }
  }
  return findings;
}

export const RULE_META = [
  { id: 'RTL-001', severity: 'high', title: 'Physical Tailwind margin (ml-/mr-)' },
  { id: 'RTL-002', severity: 'high', title: 'Physical Tailwind padding (pl-/pr-)' },
  { id: 'RTL-003', severity: 'high', title: 'Physical Tailwind inset (left-/right-)' },
  { id: 'RTL-004', severity: 'medium', title: 'Physical Tailwind text/border/radius/origin/float' },
  { id: 'RTL-005', severity: 'high', title: 'Root <html> missing dir attribute' },
  { id: 'RTL-006', severity: 'high', title: 'JS \\b regex trap on Arabic/accented text' },
  { id: 'I18N-001', severity: 'high', title: 'Missing locale key in i18n JSON bundle' },
  { id: 'I18N-002', severity: 'medium', title: 'Empty or placeholder translation string' },
];
