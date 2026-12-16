---
name: Clean TypeScript Conventions
description: Enforce strict TS imports and native fetch
globs: src/**/*.ts, src/**/*.tsx
enabled: true
---
- Always use `import type { ... }` for type-only imports.
- Prefer native `fetch` over external HTTP clients.
