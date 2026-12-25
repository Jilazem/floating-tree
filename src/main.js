import * as THREE from "three";
import { createWorld } from "./world.js";
import { buildSky } from "./sky.js";
import {
  buildIsland,
  tickGoblins,
  rippleLake,
  bobLilyPads,
  driftFireflies,
  riseSmoke,
  twinkleWindows,
} from "./island.js";
import { buildTree } from "./tree.js";
import { buildLeaves } from "./leaves.js";
import { tickGrass } from "./grass.js";

// Live UI state (readable from outside, e.g. devtools).
export const state = {
  wind: 1.0,
  activeLeaves: 0,
  fallAmt: 0.35,
  autoRotate: true,
  skyMode: "auto", // "auto" | "day" | "night"
};

const SKY_MODES = ["auto", "day", "night"];
const SKY_TARGET = { day: 0.0, night: 0.5 };
const LOOP_SECONDS = 55;

function wrap01(v) {
  return ((v % 1) + 1) % 1;
}

function nightnessOf(tod) {
  const n = 0.5 + 0.5 * Math.cos((tod - 0.5) * Math.PI * 2);
  return Math.max(0, Math.min(1, n));
}

function windNow(t) {
  const gust =
    0.8 + 0.2 * Math.sin(t * 0.6) + 0.1 * Math.sin(t * 1.7 + 1.2) + 0.05 * Math.sin(t * 3.1 + 0.4);
  return state.wind * gust;
}

export function startApp() {
  if (typeof document === "undefined" || typeof window === "undefined") return null;

  const app = document.getElementById("app");
  if (!app) return null;

  const world = createWorld();
  const { scene, camera, renderer, controls } = world;

  const sky = buildSky(scene);
  const island = buildIsland(scene);
  const tree = buildTree(scene);
  const leaves = buildLeaves(scene, tree.leafSlots);

  state.activeLeaves = tree.leafSlots.length;
  const maxLeaves = tree.leafSlots.length;

  // ---- DOM: loader, panel, drag hint ----
  const loader = document.createElement("div");
  loader.id = "loader";
  loader.textContent = "Loading the floating tree…";
  Object.assign(loader.style, {
    position: "fixed",
    inset: "0",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#10131a",
    color: "#e8e2d0",
    fontFamily: "Georgia, serif",
    fontSize: "18px",
    letterSpacing: "0.5px",
    zIndex: "30",
    transition: "opacity 0.7s ease",
    opacity: "1",
    pointerEvents: "none",
  });
  document.body.appendChild(loader);

  const panel = document.createElement("div");
  panel.id = "ui";
  Object.assign(panel.style, {
    position: "fixed",
    left: "14px",
    top: "14px",
    width: "216px",
    padding: "10px 12px",
    background: "rgba(16, 19, 26, 0.80)",
    border: "1px solid rgba(255, 210, 150, 0.36)",
    borderRadius: "8px",
    color: "#f6efe0",
    fontFamily: "Georgia, serif",
    fontSize: "12.5px",
    zIndex: "20",
    userSelect: "none",
  });

  function makeSlider(label, min, max, step, value, onInput) {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.alignItems = "center";
    row.style.justifyContent = "space-between";
    row.style.margin = "5px 0";
    const lab = document.createElement("span");
    lab.textContent = label;
    lab.style.minWidth = "52px";
    const inp = document.createElement("input");
    inp.type = "range";
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    inp.style.flex = "1";
    inp.style.marginLeft = "6px";
    inp.addEventListener("input", () => onInput(parseFloat(inp.value)));
    row.appendChild(lab);
    row.appendChild(inp);
    panel.appendChild(row);
    return inp;
  }

  function makeButton(label, onClick) {
    const b = document.createElement("button");
    b.textContent = label;
    Object.assign(b.style, {
      margin: "4px 4px 0 0",
      padding: "4px 9px",
      background: "rgba(255, 200, 130, 0.16)",
      border: "1px solid rgba(255, 200, 130, 0.4)",
      borderRadius: "5px",
      color: "#f4e8d4",
      fontFamily: "Georgia, serif",
      fontSize: "12px",
      cursor: "pointer",
    });
    b.addEventListener("click", onClick);
    panel.appendChild(b);
    return b;
  }

  makeSlider("Wind", 0, 2.5, 0.05, state.wind, (v) => {
    state.wind = v;
  });
  makeSlider("Leaves", 0, 1, 0.01, 1, (v) => {
    state.activeLeaves = Math.round(v * maxLeaves);
  });
  makeSlider("Falling", 0, 1.5, 0.05, state.fallAmt, (v) => {
    state.fallAmt = v;
  });

  const btnRow = document.createElement("div");
  btnRow.style.display = "flex";
  btnRow.style.flexWrap = "wrap";
  panel.appendChild(btnRow);

  const autoBtn = document.createElement("button");
  autoBtn.textContent = "Auto-rotate: on";
  Object.assign(autoBtn.style, {
    margin: "4px 4px 0 0",
    padding: "4px 9px",
    background: "rgba(255, 200, 130, 0.16)",
    border: "1px solid rgba(255, 200, 130, 0.4)",
    borderRadius: "5px",
    color: "#f4e8d4",
    fontFamily: "Georgia, serif",
    fontSize: "12px",
    cursor: "pointer",
  });
  autoBtn.addEventListener("click", () => {
    state.autoRotate = !state.autoRotate;
    autoBtn.textContent = "Auto-rotate: " + (state.autoRotate ? "on" : "off");
  });
  btnRow.appendChild(autoBtn);

  const resetBtn = document.createElement("button");
  resetBtn.textContent = "Reset view";
  Object.assign(resetBtn.style, {
    margin: "4px 4px 0 0",
    padding: "4px 9px",
    background: "rgba(255, 200, 130, 0.16)",
    border: "1px solid rgba(255, 200, 130, 0.4)",
    borderRadius: "5px",
    color: "#f4e8d4",
    fontFamily: "Georgia, serif",
    fontSize: "12px",
    cursor: "pointer",
  });
  resetBtn.addEventListener("click", () => {
    controls.reset();
  });
  btnRow.appendChild(resetBtn);

  const skyBtn = document.createElement("button");
  skyBtn.textContent = "Sky: Auto";
  Object.assign(skyBtn.style, {
    margin: "4px 4px 0 0",
    padding: "4px 9px",
    background: "rgba(255, 200, 130, 0.16)",
    border: "1px solid rgba(255, 200, 130, 0.4)",
    borderRadius: "5px",
    color: "#f4e8d4",
    fontFamily: "Georgia, serif",
    fontSize: "12px",
    cursor: "pointer",
  });
  skyBtn.addEventListener("click", () => {
    const idx = SKY_MODES.indexOf(state.skyMode);
    state.skyMode = SKY_MODES[(idx + 1) % SKY_MODES.length];
    skyBtn.textContent = "Sky: " + state.skyMode[0].toUpperCase() + state.skyMode.slice(1);
  });
  btnRow.appendChild(skyBtn);

  document.body.appendChild(panel);

  const hint = document.createElement("div");
  hint.textContent = "Drag to orbit · scroll to zoom · pinch on touch";
  Object.assign(hint.style, {
    position: "fixed",
    bottom: "18px",
    left: "50%",
    transform: "translateX(-50%)",
    color: "#f4e8d4",
    fontFamily: "Georgia, serif",
    fontSize: "12.5px",
    background: "rgba(16, 19, 26, 0.80)",
    border: "1px solid rgba(255, 210, 150, 0.28)",
    textShadow: "0 1px 3px rgba(0, 0, 0, 0.85)",
    padding: "4px 10px",
    borderRadius: "6px",
    zIndex: "20",
    transition: "opacity 1.4s ease",
    opacity: "0.9",
    pointerEvents: "none",
  });
  document.body.appendChild(hint);
  const fadeHint = () => {
    hint.style.opacity = "0";
  };
  const hintTimer = setTimeout(fadeHint, 6500);
  window.addEventListener("pointerdown", () => {
    clearTimeout(hintTimer);
    fadeHint();
  }, { once: true });

  // ---- controls + resize ----
  controls.connect(renderer.domElement);
  window.addEventListener("resize", () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });

  // ---- day/night ----
  let tod = 0.22;

  function advanceTod(dt) {
    if (state.skyMode === "auto") {
      tod = wrap01(tod + dt / LOOP_SECONDS);
    } else {
      const target = SKY_TARGET[state.skyMode];
      let diff = target - tod;
      if (diff > 0.5) diff -= 1;
      if (diff < -0.5) diff += 1;
      const k = Math.min(1, dt * 2.2);
      tod = wrap01(tod + diff * k);
    }
    sky.applyDayNight(tod);
  }

  // ---- loop ----
  const clock = new THREE.Clock();
  let elapsed = 0;
  let firstFrame = true;

  function frame() {
    const dt = Math.min(0.05, Math.max(0.0001, clock.getDelta()));
    elapsed += dt;

    const w = windNow(elapsed);

    advanceTod(dt);
    const night = nightnessOf(tod);

    tickGoblins(island.goblins, elapsed, dt);

    if (state.autoRotate) {
      controls.theta += dt * 0.07;
      controls.update();
    }

    leaves.tick(dt, elapsed, {
      wind: w,
      activeCount: state.activeLeaves,
      fallRate: state.fallAmt,
    });

    tickGrass(island.blades, island.grassMesh, elapsed, w);
    rippleLake(island.lake, elapsed);
    bobLilyPads(island.lilyPads, elapsed);
    driftFireflies(island.fireflies, elapsed, night);
    riseSmoke(island.houses, elapsed);
    twinkleWindows(island.houses, elapsed, night);

    sky.updateTime(elapsed);

    const shader = tree.branchMaterial && tree.branchMaterial.userData.shader;
    if (shader) {
      if (shader.uniforms.uTime) shader.uniforms.uTime.value = elapsed;
      if (shader.uniforms.uWind) shader.uniforms.uWind.value = w;
    }

    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      loader.style.opacity = "0";
      setTimeout(() => {
        if (loader.parentNode) loader.parentNode.removeChild(loader);
      }, 800);
    }

    requestAnimationFrame(frame);
  }

  sky.applyDayNight(tod);
  requestAnimationFrame(frame);

  // Dev hook for screenshots/inspection (harmless in production).
  window.__ft = { world, sky, island, tree, leaves, state, controls };

  return { world, sky, island, tree, leaves, state };
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => startApp());
  } else {
    startApp();
  }
}
