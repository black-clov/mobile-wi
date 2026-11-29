# 0003. Hoisted node_modules, per-icon imports, lazy pdf-lib

- Status: accepted · 2026-11-29

## Context

Metro (Expo) resolves poorly through pnpm's symlinked layout and does not tree-shake.
The first PWA bundle was 4.3 MB because importing `lucide-react-native` ships ~1,600 icons (NF-01: first load < 3 s on 4G).

## Decision

- `.npmrc`: `node-linker=hoisted`.
- Mobile icons are imported one by one through `apps/mobile/src/components/icons.ts`.
- `pdf-lib` (multi-page photo → PDF, DO-03) is loaded with a dynamic `import()` only when needed.
- `argon2`'s install script is not run (its prebuilt binaries are used); its `.bin` shim breaks on Windows.

## Consequences

Initial PWA JS is ~455 KB gzipped. New icons must be added to `icons.ts`.
