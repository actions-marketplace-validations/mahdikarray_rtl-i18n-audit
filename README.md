<p align="center">
  <img src="./assets/banner.svg" alt="rtl-i18n-audit banner" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/mahdikarray/rtl-i18n-audit/actions/workflows/ci.yml"><img src="https://github.com/mahdikarray/rtl-i18n-audit/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/marketplace/actions/rtl-i18n-audit"><img src="https://img.shields.io/badge/GitHub%20Marketplace-Action-2088FF?logo=githubactions&logoColor=white" alt="GitHub Marketplace" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" alt="Apache-2.0" /></a>
  <img src="https://img.shields.io/badge/Node-%3E%3D20-339933?logo=node.js&logoColor=white" alt="Node >= 20" />
  <img src="https://img.shields.io/badge/Dependencies-0-10b981" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/SARIF-2.1.0-0ea5e9" alt="SARIF 2.1.0" />
</p>

**Zero-dependency linter, auto-fix codemod, `SKILL.md` Agent Skill, stdio MCP server, and GitHub Action for multilingual & RTL (Arabic / Hebrew / Persian / French / English) web apps.**

Most "RTL lint" tools target Verilog hardware design. `rtl-i18n-audit` catches the **actual web bugs** that break bilingual SaaS and e-commerce UIs in production:

- **Physical Tailwind classes** (`ml-*`, `mr-*`, `pl-*`, `pr-*`, `left-*`, `right-*`, `text-left/right`, `border-l/r`, `rounded-l/r`, `origin-left/right`, `float-left/right`) — with safe `--fix` conversion to CSS logical utilities while preserving explicit `rtl:` / `ltr:` overrides.
- **Missing `<html dir=...>`** in `layout.tsx`, `_document.tsx`, or `index.html`.
- **JavaScript `\b` regex trap** with Arabic or accented Latin (French/EU) characters — `\b` only matches ASCII `[A-Za-z0-9_]` and silently misses real matches.
- **i18n locale JSON key parity & empty/TODO strings** across `locales/`, `messages/`, `i18n/`, or `lang/`.

## Quick Start

```bash
# Audit any web project
npx github:mahdikarray/rtl-i18n-audit scan ./src --fail-on high

# Auto-fix physical Tailwind utilities (preview with --dry-run)
npx github:mahdikarray/rtl-i18n-audit scan ./src --fix --dry-run
npx github:mahdikarray/rtl-i18n-audit scan ./src --fix

# Install the Agent Skill (claude | codex | cursor | gemini | antigravity | all)
npx github:mahdikarray/rtl-i18n-audit install --target all
```

## GitHub Actions

```yaml
- uses: mahdikarray/rtl-i18n-audit@v1
  with:
    path: ./src
    format: sarif
    output-file: rtl-results.sarif
    fail-on: high
```

## Rules

| Rule | Severity | Auto-Fix | Description |
| :--- | :---: | :---: | :--- |
| `RTL-001` | High | Yes | Physical margin `ml-*` / `mr-*` → `ms-*` / `me-*` |
| `RTL-002` | High | Yes | Physical padding `pl-*` / `pr-*` → `ps-*` / `pe-*` |
| `RTL-003` | High | Yes | Physical inset `left-*` / `right-*` → `start-*` / `end-*` |
| `RTL-004` | Medium | Yes | `text-left/right`, `border-l/r`, `rounded-l/r`, `origin-left/right`, `float-left/right` |
| `RTL-005` | High | No | Root `<html>` missing `dir` attribute |
| `RTL-006` | High | No | JS `\b` word boundary used with Arabic or accented Latin text |
| `I18N-001` | High | No | Missing translation keys across locale JSON files |
| `I18N-002` | Medium | No | Empty or placeholder (`TODO`/`TBD`) translation values |

Suppress intentional exceptions with `// rtl-ignore: RTL-001` or `// rtl-ignore-next-line: RTL-003`.

## MCP Server

```json
{
  "mcpServers": {
    "rtl-i18n-audit": {
      "command": "npx",
      "args": ["-y", "github:mahdikarray/rtl-i18n-audit", "mcp"]
    }
  }
}
```

## License

[Apache-2.0](./LICENSE) © [Mahdi Karray](https://github.com/mahdikarray)
