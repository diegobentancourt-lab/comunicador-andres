---
name: stack-commands
description: >-
  Canonical test, lint, build, and serve commands for this stack overlay (web-ts:
  Vite + TypeScript + Vitest). Use when running checks, verifying work, or when
  unsure which script to invoke.
---

# Stack commands (`web-ts`)

Run from the project root unless noted. Install once with `npm ci`.

## Test

```bash
npm test
```

## Lint / format

```bash
npm run lint
npm run typecheck
```

## Dev / serve

```bash
npm run dev
```

Opens on localhost; the camera needs localhost or https. Tick "Usar mouse en vez de mirada" to test without a camera.

## Build

```bash
npm run build
```

Produces `dist/index.html`, one self-contained file. Copy it to the old Mac and open it in Safari or Firefox.

## Other

- Target check: the build targets `safari15` / `firefox115`. A feature newer than that needs a fallback.
- Manual check on the real target (2016 Intel Mac, macOS 12) at the end of each phase: fps ≥ 15, Spanish voices present, calibration error shown in the diagnostics bar.
