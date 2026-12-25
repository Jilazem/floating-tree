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
