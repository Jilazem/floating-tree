# Floating Tree

Interactive 3D build of the Floating Tree scene (three.js r160 + Vite): a floating
island with a broad-crowned tree, wind-driven instanced leaves, grass, pond,
houses and fireflies, with a small control panel (Wind, Leaves, Falling,
Auto-rotate, Reset view, Sky).

## Run

    npm install
    npm run dev        # http://localhost:5173
    npm run build      # production bundle in dist/
    npm run preview    # serve the built bundle
    npm test           # vitest acceptance suite (12 tests)
    npm run smoke      # Playwright visual smoke gate (needs the dev server on :5173)

## Smoke gate note

On macOS the Playwright headless-shell build cannot create a WebGL context, so
playwright.config.js sets `channel: 'chromium'` (full chromium, new headless).
The smoke spec itself is untouched. Browsers are cached under
`/Volumes/EX/007-HERMES-M4-LIVE/03-KOD-VE-ARACLAR/playwright-browsers`; run with
`PLAYWRIGHT_BROWSERS_PATH` pointing there, e.g.

    PLAYWRIGHT_BROWSERS_PATH=/Volumes/EX/007-HERMES-M4-LIVE/03-KOD-VE-ARACLAR/playwright-browsers npm run smoke

## Layout

- `src/world.js` — renderer, camera, controls, lights, resize
- `src/sky.js` — gradient sky dome + day/night cycle
- `src/island.js` — floating cliff, plateau, pond, lily pads, houses, goblins, fireflies
- `src/tree.js` — trunk/branches (bark textures, growth, leaf slots)
- `src/leaves.js` — instanced leaf meshes, lifecycle states, wind/fall physics
- `src/grass.js` — instanced grass blades with wind
- `src/main.js` — app wiring, UI panel, animation loop
- `tests/` — vitest acceptance suite and Playwright visual smoke spec
- `shots/` — captured reference renders (default, canopy close-up, village)

Spec: `FLOATING_TREE.md` (from sudoingX/floating-tree).
