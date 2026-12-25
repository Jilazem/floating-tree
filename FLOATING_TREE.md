# Floating Tree, by sudoingx

A one-file 3D build benchmark. Hand this file to any coding agent, frontier or local, vision or text-only, and it has everything it needs: the scene, the module contract, the full palette, the project files, the acceptance tests and the visual gate. The grade is the same for every model: `npm test` all green and `npm run smoke` green.

v1, October 2026.

---

## 0. How to run it

Put this file in an empty folder and give the agent this prompt:

> Build the Floating Tree from FLOATING_TREE.md in this folder. Create the project files from section 7 and the two test files from sections 4 and 5 exactly as written, run `npm install` and `npx playwright install chromium`, then build `src/` to the spec. Start the dev server with `npm run dev` in the background and keep it running. Run `npm test` and `npm run smoke` as you go until both are green. If you can see images, screenshot your render (for example `mkdir -p shots && npx playwright screenshot --viewport-size "1280, 800" --wait-for-timeout 4000 http://localhost:5173 shots/01.png`), compare it with the scene in section 3, and keep improving what you see: the canopy and its individual leaves, the trunk, the cliff, the sky and the light. At the end, report the `npm test` result, the smoke stats line and your screenshots.

**Done** = `npm test` all green (12 tests), `npm run smoke` green, and the render reads like section 3. Watch it live at http://localhost:5173 while it builds; the dev server binds 0.0.0.0, so any device on your network can open it too.

---

## 1. Stack + rules
- **Vite + Three.js (npm) + Vitest. Multi-file ES modules under `src/`.** The spec is one file; the build it produces is a multi-file project with every dependency from npm, no CDN.
- **Pin Three to `^0.160`** in `package.json` (the scene was first authored on r128; 0.160 is a known-good modern line for this spec). If you use a newer Three, set `renderer.outputColorSpace = THREE.SRGBColorSpace` and expect to re-tune light intensities upward vs the values below, because modern Three uses physically-correct lighting by default and the listed intensities were dialled on r128. Colours in section 3A are sRGB hex / r128-style `THREE.Color` floats; keep colour management consistent so they land.
- Serve with `npm run dev` (Vite, host on). Tests run with `npm test`.
- **Definition of done = `npm test` all green AND `npm run smoke` green.** `npm test` is the node suite (structure, counts, state, the village and lake ecosystem, the flying goblins); `npm run smoke` is the visual gate (section 5), the one test that exercises `main.js`: it loads the page in Chromium at http://localhost:5173 and checks the rendered default view. Build, run both, look at your render, improve, repeat.
- **Headless rule (so the tests actually run):** the 5 graded modules (`world/sky/island/tree/leaves.js`) must construct without a live DOM or RAF. No `document`, `window`, `getElementById`, `appendChild`, or `requestAnimationFrame` at module top-level or inside the graded builders. Put all DOM wiring, the UI, and the animation loop in `main.js` only (untested). `createWorld()` takes a `{ headless }` option: when true it skips the WebGLRenderer and DOM append and returns a stub renderer, so the scene/camera/lights/controls still build for grading. See section 4 for the exact Vitest setup.
  - **Canvas textures stay headless-safe:** route every procedural texture through a `makeCanvas(w,h)` helper that returns `null` when `typeof document === 'undefined'`. In that case the texture builder returns a bare `new THREE.Texture()` (or leaves `material.map` unset), so the material and geometry still construct. The tests grade structure, counts, and state, never pixels, so a null map is fine. Without this guard the first bark/rock/leaf draw throws `document is not defined` and every builder test dies at construction.
  - **Controls never touch the DOM in `createWorld`:** build the orbit controls as plain state (`target/radius/theta/phi`) with an `update()` method inside `createWorld`, and attach the pointer/wheel/touch listeners separately in `main.js` via `controls.connect(renderer.domElement)`. So `createWorld({ headless:true })` returns a working `controls` object with nothing bound to a DOM node.

## 2. Module contract (build to these exact exports so the tests can grade)
```
src/world.js     export function createWorld()            -> { scene, camera, renderer, controls, lights:{hemi,sun,fill} }
src/sky.js       export function buildSky(scene)          -> { dome, stars, sun, moon, clouds:[], applyDayNight(tod /*0..1*/) }
src/island.js    export function buildIsland(scene)       -> { island, grassCap, blades:[], grassMesh, vines:[], flowers:[], pebbles:[],
                                                               goblins:[], shrubs:[], houses:[Group w/ .smokes[]], lake:Mesh,
                                                               lilyPads:[Mesh], fireflies:[Mesh], GRASS_Y, LAKE_R }
src/island.js    export function tickGoblins(goblins, t, dt)   (goblins are objects: [{ grp:Group, baseY:float, ... }])
src/tree.js      export function buildTree(scene)         -> { trunk, branchMesh, leafSlots:[ {pos,quat,size,flex} ] }
src/leaves.js    export function buildLeaves(scene, leafSlots) -> { leaves:[ Leaf ], meshes:[], tick(dt, t, {wind, activeCount, fallRate}) }
src/grass.js     export function tickGrass(blades, grassMesh, t, wind)
src/main.js      wires it all + the loop + the UI; export const state = { wind, activeLeaves, fallAmt, autoRotate, skyMode }
```
**Leaf object shape (the tests read these exact field names, not just `home`):**
```
Leaf = { state:int, home:Vector3 (slot rest pos), p:Vector3 (live position), v:Vector3 (velocity),
         hidden:bool (true when thinned out by the Leaves slider), grow:float (0..1 sprout),
         quat, size, flex, phase, swayF, timer, rx/ry/rz (fall tumble), rRx/rRy/rRz (landed rest) }
```
`p` starts as `home.clone()` and is what falls. `hidden` is set within the same `tick` when a leaf's index is beyond `activeCount`.

**Leaf states:** `ATTACHED=0, FALLING=1, LANDED=2, REGROW=3`. **Export them as bare named constants** (`export const ATTACHED = 0` ...), not as an `ST_`-prefixed object, because the tests do `import { ATTACHED, FALLING } from "../src/leaves.js"`.

All builders follow the headless rule: constructable with no DOM, textures via `makeCanvas()`, animation only in ticks and `main.js`.

## 3. The scene (the build prompt)
> Build a realistic 3D scene matching this spec as a Vite + Three.js multi-file project, then make `npm test` and `npm run smoke` pass. Golden-hour, cozy, vibrant. Build, run the tests, iterate to green.
>
> **The look:** an ancient tree whose huge rounded canopy is thousands of individual leaves, on a floating cliff island at golden hour. Shed leaves fall, pile on the grass and regrow. A day/night cycle, wind through the grass, wildflowers and small shrubs on the rim, a goblin village of two houses by a pond with lily pads, fireflies drifting through the island and goblins flying above it. The clouds are blocky voxel clusters; everything else is realistic.
>
> **Renderer/scene/camera:** WebGL antialias, `PCFSoftShadowMap`. `Fog` tinted to the horizon colour (~#f7b06e), near ~34 far ~165. PerspectiveCamera fov 48, near 0.1, far 600. A sun direction low and behind-left (normalize(-0.62, 0.10, -0.52)). A shared wind direction (normalize(0.85,0,0.22)).
>
> **Scene scale + default framing:** the island top sits at y = 0 with radius ~5.4 and hangs ~7.4 below; the tree crown spans radius ~5 to 6 around the trunk with its lowest foliage near y ~4.5 and its top near y ~11 to 12. **Default orbit camera:** target (0, 5.0, 0), radius ~21, polar angle ~78° (just above the plateau, looking slightly up at the crown), azimuth so the sun glow sits behind-left of the tree. Zoom range radius 9 to 45, polar range 20° to 100°. The default frame shows the whole crown, the trunk, the plateau rim with the village and pond, and the top of the cliff, with sky on both sides; the camera starts outside all geometry.
>
> **Sky dome:** BackSide sphere (r~280), a custom shader: vertical 3-stop gradient (deep indigo top → dusty purple mid → warm orange low) by `vDir.y`, plus a horizon sun-glow (pow(dot(dir,sunDir)) banded near the horizon). Colours are uniforms driven live by the day/night cycle.
>
> **Day/night cycle:** 4 keyframes around a loop: day(0.0), dusk(0.22, the default look), night(0.5), dawn(0.78). Each keyframe sets sky top/mid/low colours, fog colour, sun-glow strength, star brightness, moon opacity, sun light colour+intensity, hemisphere colour+intensity, fill colour+intensity. `applyDayNight(tod)` lerps between keyframes. Auto-advance ~55s per loop while idle; the Sky button cycles Auto → Day → Night (Day/Night ease the time-of-day toward 0.0/0.5).
>
> **Stars:** ~650 shader points in the upper hemisphere, twinkling (sin(time+phase)), size by distance, additive, opacity = day/night star value. **Sun + moon:** radial-gradient glow sprites (sun = wide halo + bright core near the horizon; moon = soft glow + crisp disc, high opposite); opacities driven by day/night. **Clouds:** ~6 clusters of small `BoxGeometry` blocks (blocky), sunset-tinted gold → cool by proximity to the sun azimuth, slight emissive.
>
> **Lights:** HemisphereLight (warm sky / dark-purple ground, ~0.62) + a shadow-casting DirectionalLight (warm, ~1.25, 1024 shadow map, tight ortho frustum around the tree) + a cool fill DirectionalLight (~0.32).
>
> **Procedural textures (canvas → THREE.CanvasTexture, every canvas via the headless-safe `makeCanvas()` helper from the headless rule):** **Bark** = a grayscale height map (broad vertical ridges + ~5200 fine fibres + ~46 deep wandering grooves + ~70 short cracks) converted to a normal map via finite differences, plus a warm-brown colour map derived from the height with sparse grey-green lichen flecks. **Rock** = stacked sediment colour bands (7-colour earthy palette, variable band heights, dark seams) + grain speckle + vertical fractures, plus a matching height→normal map.
>
> **Floating island:** a `CylinderGeometry` (top r~5.4, bottom near-point, height ~7.4) deformed by layered sine "rockBump" noise, craggier toward the hanging base, with horizontal shelves, flared; the upper ~40% of the wall is a near-vertical blocky cliff (vertical stone columns, ledges) before it tapers to the hanging point. Rock material uses the rock texture (repeat ~5×2.2). On top: a shallow domed grass cap (radius = the island top radius, rising ~0.35 above `GRASS_Y` at the centre; green, flatShading), a thin soil rim, and ~6 hanging vines under the lip. It floats, with open sky below.
>
> **Grass:** ~8,000 instanced tapered blades (`GRASS_N = 8000`; the tests' floor is 7,000), each a `PlaneGeometry` tapered to a point + forward bow + dark→light vertex-colour gradient, scattered on the domed cap with a small clearing at the trunk and a clear ring around the pond; each bends in the wind (pivot at its base, amount = wind × per-blade phase).
>
> **Flora:** ~16 wildflowers (thin stem + 5 to 7 squashed-sphere petals in mixed colours + a yellow center) and ~8 flat pebbles (dodecahedron, flatShading) nestled in the grass. ~12 small shrubs / saplings (short trunk + 2 to 3 small clusters of individual leaves in the leaf tones, instanced like the tree's leaves) near the plateau rim, a few on cliff ledges; return them as `shrubs`.
>
> **The tree:** a buttressed, slightly twisting trunk (`CylinderGeometry` ~0.62→1.55 over height ~4.6, deformed with flutes + flared roots at the base) on the bark material, plus ~7 surface roots splaying onto the grass. A **recursive branch skeleton**: from ~5 primary branches + 1 central leader, recurse (2 to 4 children per node, narrowing radius ×~0.74, lifting the crown into a rounded shape, ~5 levels deep); each segment is a tapered cylinder carrying a per-vertex `aFlex` attribute (0 rigid trunk → 1 thin twig). **Merge all branch segments into one BufferGeometry** for performance. **Crown:** a broad rounded canopy about as wide as the plateau (see the scale line), with the leaves gathered densely around the twig tips into ~40 to 60 heavy puffs over the branches, every puff made of individual leaves, each its own blade you can pick out up close. At twig tips and along finer branches, record **leaf attachment slots** ({pos, outward quat, size, flex}); aim for ~8,000 to 12,000 so individual leaves fill the crown (the tests' floor is 2,000). The branch material's `onBeforeCompile` injects a **wind-sway vertex shader** so thin twigs bend and the trunk stays put (it must match the JS `windSway` exactly so leaves stay on their twigs).
>
> **Leaves (the centerpiece):** 5 tone variants (4 greens + 1 autumn fleck), each a shaped, veined, lanceolate leaf texture on a cupped+bowed plane (stem at origin). Every leaf is its own instance with its own position, outward angle, size and a slight tone jitter, so the whole canopy is built from real leaves. Because r128-class InstancedMesh has no per-instance colour, split leaves across **5 InstancedMeshes by tone**. Each leaf has a state and a full **lifecycle**: ATTACHED (sit at its slot + sway with wind + a small blade flutter; sprout-grow on (re)attach) → on a shed roll (rate = Falling slider + a little wind) → FALLING (gravity toward a terminal velocity, wind push, air drag, sideways flutter, tumbling rotation) → on hitting the grass within the plateau radius → LANDED (rest on the grass, accumulate) → litter cap (~700; oldest landed leaves quietly cycle back) → REGROW (hidden, short timer) → ATTACHED again. Leaf-shaped shadows via a custom depth material respecting the texture alpha.
>
> **Goblin village:** 2 small houses nestled in the grass at (2.9, 2.4) rotY 0.8 and (0.8, −3.6) rotY −2.1. Each: flat-shaded box walls (0.85×0.7×0.9, warm brown #5c4033), a triangular roof from two slanted dark boxes (#3d2b1f), a door (#2a1f0f), a chimney, and a small warm window. Each house carries a `smokes` array of soft puffs that rise from the chimney on loop; windows glow and twinkle at night (ticked in `main.js`).
>
> **The pond:** a real pond on the grass cap. Center (3.8, 0.7), radius 1.2 (`LAKE_R`), surface raised to GRASS_Y + 0.32 (well above the blades), depth 0.20 with a darker bed disc at 0.92R underneath. Surface = CircleGeometry(1.2, 32), MeshPhong #2a7fff, specular #99ddff, shininess ~110, opacity 0.93, DoubleSide, vertexColors for a lighter shoreline gradient. Gentle wave animation on the surface vertices. Grass is cleared within R + 0.15 of the center so the water reads clean. **Lily pads:** ~11 flat hex-ish discs (CircleGeometry, 6 segments, sizes 0.16 to 0.27, #2a5c3a) scattered within 0.65R of the pond center, tiny random tilts, each bobbing gently with the water (per-pad phase + bob speed 0.7 to 1.2).
>
> **Fireflies:** ~32 tiny glowing spheres (r 0.025, MeshBasic #fff066) wandering the island volume (x/z ±4.5, y 0.8 to 6.5), each with its own phase + speed (0.5 to 1.3), drifting around their base points; their brightness follows the day/night cycle in `main.js`, so they read as night life.
>
> **Flying goblins:** ~2 little goblins built from primitives (legs/body/loincloth/arms/head/ears/nose/glowing eyes/mouth) that WANDER IN THE AIR above the island. `tickGoblins(goblins, t, dt)` steers each goblin toward a moving wander target (loose orbit, radius ~3.5 ± 1.8, height oscillating above the cap), with occasional random fly-away impulses, per-axis jitter for a lively float, a soft floor (never below y ≈ 7 world), and a subtle scale pulse.
>
> **Orbit camera:** custom (target ~ the trunk mid-height; radius/theta/phi). Mouse drag rotate, wheel zoom (clamped), touch drag + two-finger pinch. Auto-rotate by default; Reset restores the default view. The controls object (state + `update()`) is built in `createWorld`; its DOM listeners attach in `main.js` via `controls.connect(el)`, never in the graded builder.
>
> **UI panel:** three sliders, **Wind**, **Leaves** (active leaf count / canopy density) and **Falling** (shed rate), and three buttons, **Auto-rotate**, **Reset view** and **Sky** (Auto·Day·Night). A one-line drag hint that fades. A loader that fades on first frame.
>
> **Animation loop:** advance day/night; fly the goblins (`tickGoblins`); auto-rotate; compute wind with gusts (sin layers); simulate every leaf by state; enforce the litter cap; bend the grass; ripple the pond and bob the lily pads; drift the fireflies with their night brightness; rise the chimney smoke and twinkle the windows; render. Cap dt to ~0.05.

## 3A. Palette (the colour spine, exact values)

The full palette lives here so a text-only model can match it exactly. Match these.

**Sky dome shader base uniforms (default look = dusk):** `cTop = Color(0.085, 0.10, 0.26)` deep indigo, `cMid = Color(0.42, 0.33, 0.50)` dusty purple, `cLow = Color(0.98, 0.66, 0.40)` warm orange. These are driven live by `applyDayNight(tod)` lerping the table below.

**Day/night 4-keyframe table** (`top/mid/low/fog` are linear `THREE.Color(r,g,b)` floats; `sun/hemiSky/hemiGround/fill` are sRGB hex; `glow/star/moon` are 0..1; `*I` are light intensities). `applyDayNight` lerps between the two bracketing keyframes by `tod`. **Default time-of-day = dusk (0.22).**

| tod | top | mid | low | fog | glow | star | moon | sun | sunI | hemiSky | hemiGround | hemiI | fill | fillI |
|-----|-----|-----|-----|-----|------|------|------|-----|------|---------|-----------|-------|------|-------|
| **0.00 day** | (0.27,0.50,0.86) | (0.56,0.72,0.92) | (0.82,0.90,0.97) | (0.82,0.90,0.97) | 0.45 | 0.0 | 0.0 | `#fff4d4` | 1.35 | `#bfd6ff` | `#55503f` | 0.90 | `#9fb3df` | 0.34 |
| **0.22 dusk (default)** | (0.10,0.12,0.30) | (0.45,0.34,0.52) | (0.98,0.66,0.40) | (0.97,0.69,0.43) | 1.0 | 0.12 | 0.0 | `#ffd49a` | 1.20 | `#ffd9a0` | `#261d33` | 0.62 | `#6878b8` | 0.32 |
| **0.50 night** | (0.015,0.02,0.07) | (0.05,0.07,0.17) | (0.10,0.13,0.27) | (0.05,0.07,0.16) | 0.0 | 1.0 | 1.0 | `#9fb4e8` | 0.22 | `#2a3568` | `#06080f` | 0.30 | `#3550a0` | 0.18 |
| **0.78 dawn** | (0.12,0.12,0.32) | (0.50,0.36,0.46) | (0.98,0.72,0.50) | (0.98,0.74,0.52) | 0.90 | 0.12 | 0.25 | `#ffdca6` | 1.10 | `#ffe0b0` | `#2a2238` | 0.60 | `#7080c0` | 0.30 |

**Elements:**
- **Grass blades:** vertical vertex gradient base `#35631f` (dark, at root) → tip `#82c247` (bright).
- **Grass cap disc:** `#4c8a32`, flatShading. **Soil rim:** `#4a3826`. **Hanging vines:** `#4a6b2e`.
- **Rock / island:** rock CanvasTexture tinted `#9a8e7d`, roughness 1, metalness 0. Sediment band palette for the texture + pebbles: `#8d8478`, `#756d61`, `#9a9184`.
- **Bark:** warm-brown colour map derived from the height map, dark accent `#9c8b7b`, sparse grey-green lichen flecks.
- **Wildflowers:** stem `#4f7a2e`, center `#f4c430` (emissive `#3a2c00`), petals pick from `[#ffffff, #fff3a0, #ff9ec2, #ff6f6f, #b58cff, #fff7d6, #ff7fb0]`.
- **Goblins:** skin `#6f8f3f` (darker parts `#5a7531`), flatShading; eyes `#ffd24a` emissive `#6a4e00` (glowing).
- **Leaf tones (5 variants, base / edge), split across 5 InstancedMeshes:** `#7cbf52`/`#4f8a30`, `#6aa83f`/`#467c2a`, `#8fc55d`/`#5c9a38`, `#5d9836`/`#3c6b25`, `#c9a84a`/`#9c7e2e` (the last = the autumn fleck). Leaf emissive ≈ base × 0.05.
- **Geometry constants:** `GRASS_Y = 0`, `PLATEAU_R = 5.1` (leaves land within this radius), `FLOOR = GRASS_Y - 9` (below this a falling leaf regrows), litter cap ~700.

---

## 4. Acceptance tests (Vitest, all green = done)
**Headless setup (do this or every test fails at line 1):** `createWorld()` must accept `{ headless:true }` and, in that mode, skip `new THREE.WebGLRenderer()` and any DOM append, returning a stub renderer (`{ render(){}, setSize(){}, shadowMap:{}, domElement:{ addEventListener(){}, removeEventListener(){}, style:{}, getBoundingClientRect:()=>({left:0,top:0,width:1,height:1}), clientWidth:1, clientHeight:1 } }`) while still building the real scene/camera/lights/controls. The tests call `createWorld({ headless:true })`. `vitest.config.js` uses `environment: "node"` (no jsdom needed once the graded modules avoid `document`). Because `node` has no `document`, the `makeCanvas()` helper returns `null` and texture generation no-ops (see the headless rule), so the builders run pure Three math. (If you prefer to run the real canvas code, switch to `environment: "jsdom"` plus a canvas shim, but node + the guard is simpler and ARM-safe.) Builders touch only Three math + geometry, never the DOM.

Create this file exactly as written. These are the grade: build `src/` until every assertion is green.

#### `tests/floating_tree.acceptance.test.js`
```js
// Acceptance gate. Build src/ until every assertion is green; the assertions are the grade.
// Spec = FLOATING_TREE.md. Headless under vitest (environment: node): no DOM, no WebGL, no RAF.
import { describe, it, expect } from "vitest";
import { createWorld } from "../src/world.js";
import { buildSky } from "../src/sky.js";
import { buildIsland } from "../src/island.js";
import { buildTree } from "../src/tree.js";
import { buildLeaves, ATTACHED, FALLING, LANDED } from "../src/leaves.js";

describe("world", () => {
  it("assembles renderer + camera + scene + controls + 3 lights", () => {
    const w = createWorld({ headless: true });
    expect(w.scene).toBeTruthy(); expect(w.camera.isCamera).toBe(true);
    expect(w.controls).toBeTruthy(); expect(w.lights.sun.castShadow).toBe(true);
  });
});

describe("sky + day/night", () => {
  it("has a dome, >=300 stars, sun, moon, >=4 clouds", () => {
    const { scene } = createWorld({ headless: true }); const s = buildSky(scene);
    expect(s.dome).toBeTruthy(); expect(s.stars.geometry.attributes.position.count).toBeGreaterThanOrEqual(300);
    expect(s.sun && s.moon).toBeTruthy(); expect(s.clouds.length).toBeGreaterThanOrEqual(4);
  });
  it("mutates sky colour between day and night", () => {
    const { scene } = createWorld({ headless: true }); const s = buildSky(scene);
    s.applyDayNight(0.0); const day = s.dome.material.uniforms.cTop.value.clone();
    s.applyDayNight(0.5); const night = s.dome.material.uniforms.cTop.value.clone();
    expect(day.equals(night)).toBe(false);
  });
});

describe("island", () => {
  it("has island + grass cap + >=7000 blades + >=10 flowers + >=5 pebbles + vines + goblins + village houses + a raised pond", () => {
    const { scene } = createWorld({ headless: true }); const i = buildIsland(scene);
    expect(i.island && i.grassCap).toBeTruthy();
    expect(i.blades.length).toBeGreaterThanOrEqual(7000);
    expect(i.flowers.length).toBeGreaterThanOrEqual(10); expect(i.pebbles.length).toBeGreaterThanOrEqual(5);
    expect(i.vines.length).toBeGreaterThan(0); expect(i.goblins.length).toBeGreaterThanOrEqual(1);
    expect(i.houses && i.houses.length).toBeGreaterThanOrEqual(2);
    // pond with depth and waves
    expect(i.lake).toBeTruthy();
    expect(i.lake.geometry).toBeTruthy();
    expect(i.lake.position.y).toBeGreaterThan(0.2);  // raised above grass for visibility
    expect(i.LAKE_R).toBeGreaterThan(1);
    // the darker bed disc is added in the build (not exported, construction succeeds)
  });
});

describe("tree", () => {
  it("has a trunk, a merged branch mesh, and >=2000 leaf slots", () => {
    const { scene } = createWorld({ headless: true }); const t = buildTree(scene);
    expect(t.trunk).toBeTruthy(); expect(t.branchMesh.geometry.attributes.aFlex).toBeTruthy();
    expect(t.leafSlots.length).toBeGreaterThanOrEqual(2000);
  });
});

describe("leaves lifecycle + physics", () => {
  it("creates >=2000 leaves attached at their slots", () => {
    const { scene } = createWorld({ headless: true }); const t = buildTree(scene); const L = buildLeaves(scene, t.leafSlots);
    expect(L.leaves.length).toBeGreaterThanOrEqual(2000);
    expect(L.leaves.every(l => l.state === ATTACHED)).toBe(true);
  });
  it("sheds under high Falling and the falling leaves actually drop (gravity, not just a state flip)", () => {
    const { scene } = createWorld({ headless: true }); const t = buildTree(scene); const L = buildLeaves(scene, t.leafSlots);
    let everSawFalling = false;
    for (let f = 0; f < 600; f++) {
      L.tick(0.03, f * 0.03, { wind: 1.2, activeCount: L.leaves.length, fallRate: 1.0 });
      if (L.leaves.some(l => l.state === FALLING)) everSawFalling = true;
    }
    expect(L.leaves.some(l => l.state !== ATTACHED)).toBe(true);
    expect(everSawFalling).toBe(true);
    const descended = L.leaves.some(l => (l.state === FALLING || l.state === LANDED) && l.p.y < l.home.y - 0.5);
    expect(descended).toBe(true);
    L.leaves.filter(l => l.state === LANDED).forEach(l => expect(l.p.y).toBeLessThan(1.5));
  });
  it("conserves the leaf count (regrow cycle, never leaks)", () => {
    const { scene } = createWorld({ headless: true }); const t = buildTree(scene); const L = buildLeaves(scene, t.leafSlots);
    const n = L.leaves.length;
    for (let f = 0; f < 1500; f++) L.tick(0.03, f * 0.03, { wind: 1.0, activeCount: n, fallRate: 1.0 });
    expect(L.leaves.length).toBe(n);
  });
  it("Leaves slider thins the active canopy", () => {
    const { scene } = createWorld({ headless: true }); const t = buildTree(scene); const L = buildLeaves(scene, t.leafSlots);
    L.tick(0.03, 0, { wind: 0.3, activeCount: Math.floor(L.leaves.length * 0.3), fallRate: 0 });
    const visible = L.leaves.filter(l => !l.hidden).length;
    expect(visible).toBeLessThanOrEqual(Math.ceil(L.leaves.length * 0.35));
  });
});

// ---- the village, the pond ecosystem and the flying goblins ----
import { tickGoblins } from "../src/island.js";

describe("village + pond ecosystem", () => {
  it("has 2 houses with chimney smoke, lily pads on the pond, and fireflies", () => {
    const { scene } = createWorld({ headless: true }); const i = buildIsland(scene);
    expect(i.houses.length).toBeGreaterThanOrEqual(2);
    expect(i.houses.every(h => h.smokes && h.smokes.length >= 1)).toBe(true);
    expect(i.lilyPads.length).toBeGreaterThanOrEqual(8);
    expect(i.fireflies.length).toBeGreaterThanOrEqual(24);
  });
  it("pond sits raised on the cap near (3.8, 0.7) with a shoreline vertex gradient", () => {
    const { scene } = createWorld({ headless: true }); const i = buildIsland(scene);
    expect(Math.abs(i.lake.position.x - 3.8)).toBeLessThan(0.6);
    expect(Math.abs(i.lake.position.z - 0.7)).toBeLessThan(0.6);
    expect(i.lake.geometry.attributes.color).toBeTruthy();
    expect(i.lake.material.vertexColors).toBe(true);
  });
});

describe("flying goblins", () => {
  it("exports tickGoblins and the goblins actually travel through the air", () => {
    const { scene } = createWorld({ headless: true }); const i = buildIsland(scene);
    expect(typeof tickGoblins).toBe("function");
    const g = i.goblins[0];
    const start = g.grp.position.clone();
    for (let f = 0; f < 900; f++) tickGoblins(i.goblins, f * 0.03, 0.03);
    const moved = g.grp.position.distanceTo(start);
    expect(moved).toBeGreaterThan(1.0);
    expect(g.grp.position.y).toBeGreaterThanOrEqual(6.5);
  });
});
```

## 5. Visual gate (Playwright, `npm run smoke` with the dev server up)
Playwright + Chromium loads the page at 1280×800, waits for frames, requires zero console or page errors, then reads the default-view pixels: sky across the top band, canopy greens in the upper middle, trunk / rock browns in the lower middle, and real colour variety. It is the one test that exercises `main.js` (render loop, canvas, UI), so node-green plus a rendering scene is what gets it green. Iterate on `npm test` first, then the smoke gate. (Counts are floors.) `FT_URL` overrides the default URL if the page is served elsewhere.

#### `tests/visual.smoke.spec.js`
```js
import { test, expect } from '@playwright/test';

// The visual gate. The node suite grades structure; this grades the default view.
// Run it while the dev server is up: npm run smoke   (FT_URL overrides the default URL)
const URL = process.env.FT_URL || 'http://localhost:5173';

test('default view shows sky, canopy and trunk, with zero errors', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);                          // loader fades, frames render
  const shot = await page.screenshot({ type: 'png' });

  const stats = await page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data;
    const px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const green = ([r, gg, b]) => gg > r + 12 && gg > b + 12;
    const brown = ([r, gg, b]) => r > b + 18 && r >= gg - 6 && r > 35 && r < 190;
    const frac = (x0, x1, y0, y1, fn) => {
      let n = 0, k = 0;
      for (let y = Math.floor(y0 * H); y < y1 * H; y += 4)
        for (let x = Math.floor(x0 * W); x < x1 * W; x += 4) { n++; if (fn(px(x, y))) k++; }
      return k / n;
    };
    const seen = new Set();
    for (let y = 0; y < H; y += 6) for (let x = 0; x < W; x += 6) {
      const [r, gg, b] = px(x, y); seen.add(((r >> 3) << 10) | ((gg >> 3) << 5) | (b >> 3));
    }
    return {
      skyTopGreen: frac(0.30, 1.0, 0.0, 0.10, green),       // top band, clear of the UI panel on the left
      skyTopBrown: frac(0.30, 1.0, 0.0, 0.10, brown),
      canopyGreen: frac(0.30, 0.70, 0.15, 0.50, green),
      trunkBrown:  frac(0.40, 0.60, 0.50, 0.80, brown),
      colours: seen.size,
    };
  }, shot.toString('base64'));

  console.log('visual gate', JSON.stringify(stats));
  expect(errors, errors.join('\n')).toHaveLength(0);
  expect(stats.skyTopGreen, 'sky band is green: camera inside the grass or crown').toBeLessThan(0.15);
  expect(stats.skyTopBrown, 'sky band is brown: camera inside or under the rock').toBeLessThan(0.15);
  expect(stats.canopyGreen, 'no canopy in the upper middle of the default view').toBeGreaterThan(0.10);
  expect(stats.trunkBrown, 'no trunk or rock in the lower middle of the default view').toBeGreaterThan(0.03);
  expect(stats.colours, 'the frame is nearly flat colour').toBeGreaterThan(150);
});
```

## 6. Approach notes for the hard parts (so the build and the tests line up)
- **Wind sway must match in two places:** the branch vertex shader (`onBeforeCompile`) and the JS `windSway(px,py,pz,flex,t,w)` used to place leaves. Same formula: `phase = x*0.6 + z*0.6 + y*0.25; osc = sin(t*1.4+phase)*0.6 + sin(t*2.3+phase*1.3)*0.4; amp = flex*wind*0.5;` offset along windDir × (0.5+0.5*osc), tiny −y dip. If they diverge, leaves float off their twigs.
- **Leaf physics constants:** GRAVITY 3.2, TERMINAL 1.5, WIND_PUSH 1.3, AIR_DRAG 0.8. The shed roll is evaluated **per attached leaf, every frame**, at probability ≈ (fallRate*0.02 + wind*0.003)*dt (a single global roll per frame would leave `everSawFalling` at zero over a short run). Land when `y <= grassY+~0.12` within the plateau radius; regrow timer ~2 to 5s; litter cap ~700 (oldest → regrow).
- **Day/night keyframes** are the colour spine. The exact 4-keyframe table (day/dusk/night/dawn for sky top/mid/low, fog, sun colour+intensity, hemi colour+intensity, fill, star + moon + glow) is in **section 3A**; use those values verbatim. Default time-of-day = dusk (0.22).
- **Performance:** branches merged into one geometry (with the `aFlex` attribute) and leaves and grass as InstancedMeshes are what keep it smooth at ~10,000 leaves + 8,000 grass blades + shadows. On Three ^0.160 the merge util is `import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"` (r128's `mergeBufferGeometries` was renamed, so the old name breaks the import).
- **Procedural textures are canvas-drawn** then `new THREE.CanvasTexture(canvas)`; the normal maps come from a height→normal finite-difference pass. Everything is generated in code, with no external image files.
- **No per-instance colour (r128-class):** split leaves into 5 InstancedMeshes by tone; with a newer Three that has `instanceColor`, one mesh is fine.

## 7. Project files (create these exactly as written)

#### `package.json`
```json
{
  "name": "floating-tree-benchmark",
  "private": true,
  "type": "module",
  "version": "1.0.0",
  "description": "Floating Tree by sudoingx: a one-file 3D build benchmark. Spec in FLOATING_TREE.md.",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview --host",
    "test": "vitest run",
    "test:watch": "vitest",
    "smoke": "playwright test tests/visual.smoke.spec.js --reporter=list"
  },
  "dependencies": {
    "three": "^0.160.0"
  },
  "devDependencies": {
    "@playwright/test": "^1.61.0",
    "vite": "^5.4.0",
    "vitest": "^2.1.0"
  }
}
```

#### `vite.config.js`
```js
import { defineConfig } from 'vite'

// host: true binds 0.0.0.0 so any device on your network can watch the build live.
// HMR pushes every src/ edit, so the scene fills in as each module lands.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // fresh loads every time while building
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  },
})
```

#### `vitest.config.js`
```js
import { defineConfig } from 'vitest/config'

// environment: node, no jsdom. The 5 graded modules construct without a live DOM
// (FLOATING_TREE.md, the headless rule): makeCanvas() returns null when document is
// undefined, and createWorld({ headless:true }) returns a stub renderer.
// The browser-only smoke test runs separately under Playwright.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})
```

#### `index.html`
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
    <title>Floating Tree</title>
    <style>
      html, body { margin: 0; height: 100%; background: #10131a; overflow: hidden; }
      #app { position: fixed; inset: 0; }
      #app canvas { display: block; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.js"></script>
  </body>
</html>
```

## 8. What to report
- the `npm test` result (12 of 12 green)
- the smoke stats line (`visual gate {...}` from `npm run smoke`)
- screenshots: the default view, and a close-up of the canopy showing the individual leaves
- the model, the agent harness and the hardware it ran on

Floating Tree by sudoingx (@sudoingX).
