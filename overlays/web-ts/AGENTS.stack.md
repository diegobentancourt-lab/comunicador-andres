# Stack brief (`web-ts`)

## Identity

- Stack name: `web-ts`
- Language / runtime: TypeScript 5.9, Node 22 for tooling; runs in the browser
- Framework: none (plain DOM). Vite 8 + `vite-plugin-singlefile`; Vitest 5; ESLint 10 + typescript-eslint

## Target machine (hard constraint)

- Must run on a **2016 Intel MacBook Pro on macOS 12 Monterey**, in **Safari 15+** and **Firefox**. Chrome no longer updates on Monterey.
- Development happens on an Apple Silicon MacBook Air: never treat "works in Chrome on the Air" as done.
- Build target is `safari15` / `firefox115` (`vite.config.ts`). No browser API newer than Safari 15 without a fallback (e.g. `OffscreenCanvas` is missing there).
- MediaPipe `@mediapipe/tasks-vision` stays at **0.10.21**: the last release with the no-SIMD WASM that Safari < 16.4 needs.
- CPU budget: gaze tracking must keep **≥ 15 fps** on the old Mac. No heavy libraries or frameworks.

## Layout

- App code: `src/` (`src/mirada/` gaze logic, `src/voz.ts` speech, `src/main.ts` UI wiring)
- Page: `index.html`, styles `src/estilos.css`
- Tests: next to the code, `src/**/*.test.ts`
- Build output: `dist/index.html` (one self-contained file, opens with a double click)
- No `.env`, no secrets.

## Canonical commands

| Action | Command |
|--------|---------|
| Install | `npm ci` |
| Test | `npm test` |
| Lint | `npm run lint` |
| Type check | `npm run typecheck` |
| Dev / serve | `npm run dev` |
| Build | `npm run build` |

## Conventions

- Pure logic (calibration, dwell, phrase building) lives in small modules with Vitest tests; DOM code stays in `main.ts` / UI modules.
- Camera / MediaPipe / speech are not available in tests: keep them behind thin wrappers and test the logic around them. Mouse mode simulates gaze for manual checks.
- UI text and identifiers in Spanish (rioplatense) are fine and preferred for user-facing strings.
- Banned: CSS animations / transitions, autoplaying sound, remote analytics, sending camera frames or user data off the device.
