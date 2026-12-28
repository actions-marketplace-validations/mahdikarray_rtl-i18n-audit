---
name: rtl-i18n-audit
description: Audit and auto-fix web RTL/LTR layouts (Tailwind logical properties), root html dir attributes, Arabic/French regex word-boundary traps, and i18n locale JSON key parity in React, Next.js, Vue, Svelte, Astro, and HTML apps. Use when building multilingual or Arabic/Hebrew/Persian UIs.
---

# Web RTL / LTR & i18n Audit

Prevent right-to-left layout regressions, broken Arabic/French regex matching, and missing locale keys before they ship.

## Rules Covered

| Rule ID | Severity | Auto-Fix | Check |
| :--- | :--- | :---: | :--- |
| `RTL-001` | High | Yes | Physical Tailwind margins (`ml-*`, `mr-*`) → `ms-*` / `me-*` |
| `RTL-002` | High | Yes | Physical Tailwind paddings (`pl-*`, `pr-*`) → `ps-*` / `pe-*` |
| `RTL-003` | High | Yes | Physical Tailwind inset (`left-*`, `right-*`) → `start-*` / `end-*` |
| `RTL-004` | Medium | Yes | `text-left/right`, `border-l/r`, `rounded-l/r`, `origin-left/right`, `float-left/right` → logical equivalents |
| `RTL-005` | High | No | Root `<html>` missing `dir=` attribute in `layout.tsx`, `index.html`, `_document.tsx` |
| `RTL-006` | High | No | JS regex `\b` used with Arabic or accented Latin script (silently fails because `\b` is ASCII-only) |
| `I18N-001` | High | No | Missing key parity across locale JSON files in `locales/`, `messages/`, `i18n/`, or `lang/` |
| `I18N-002` | Medium | No | Empty or placeholder (`TODO`, `TBD`) translation strings |

## Workflow

1. **Audit first:** `npx github:mahdikarray/rtl-i18n-audit scan ./src --fail-on high`
2. **Auto-fix Tailwind utilities:** `npx github:mahdikarray/rtl-i18n-audit scan ./src --fix` (or preview with `--dry-run`).
3. **Preserve intentional direction overrides:** Prefixes like `rtl:mr-2` or `ltr:ml-2` are automatically skipped.
4. **Fix Arabic & French regexes manually:** Replace `\b` around accented Latin or Arabic words with Unicode property boundaries (`(?<![\p{L}\p{N}])...(?![\p{L}\p{N}])` + `/u`) or script-safe substring checks.
5. **Verify visual mirroring:** Check directional icons (arrows, chevrons — apply `rtl:rotate-180` where meaningful), numbers/phones/URLs (`dir="ltr"` isolation), and full `en`/`fr`/`ar` screenshots.
