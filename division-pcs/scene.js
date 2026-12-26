// The PC on the front page, drawn from simple shapes so it can come apart.
// makeStage(canvas, onFrame) returns { go(step), drag(dx, dy), size(), still(...) }.
// Axes: +x is the front of the case, +z is the glass side that faces the viewer.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export const LOOKS = {
  white: { shell: 0xf3f1ec, soft: 0xe4e1da, fan: 0xf6f4f0, blade: 0xe9e6df, card: 0xf1efe9 },
  black: { shell: 0x1b1b1e, soft: 0x26262a, fan: 0x1d1d20, blade: 0x3a3a40, card: 0x222226 },
  mixed: { shell: 0x24262b, soft: 0x33363c, fan: 0xf2f0eb, blade: 0xe6e3dc, card: 0xeeece6 },
};

// Order in which the parts come out. The glass goes first and has no price.
export const ORDER = ["glass", "gpu", "ram", "cooler", "cpu", "ssd", "board", "psu", "case"];

export function makeStage(canvas, onFrame = () => {}, look = "white") {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: location.hash === "#still" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 100);

  // A photo studio to reflect: softboxes above and beside, orange paper all around.
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0xc9785a);
    const lamp = (w, h, p, power, color = 0xffffff) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 0, 0); room.add(m);
    };
    lamp(9, 9, [0, 9, 2], 5);
    lamp(3, 10, [-9, 2, 5], 7);
    lamp(2, 9, [9, 3, 6], 5);
    lamp(8, 3, [2, 1, 11], 1.5);
    lamp(20, 20, [0, -7, 0], 0.7, 0xff5a1f);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.02).texture;
    scene.environmentIntensity = 0.64;
  }
  const key = new THREE.DirectionalLight(0xfff4ea, 2.7);
  key.position.set(-5, 10, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -7, near: 1, far: 32 });
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.025; key.shadow.radius = 7;
  scene.add(key);

  const rig = new THREE.Group();
  scene.add(rig);
  const FLOOR = -2.62;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: 0x7a1600, opacity: 0.42 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true;
  scene.add(floor);

  // ---- shapes ----
  const mat = (color, rough = 0.5, metal = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...more });
  const L = LOOKS[look];
  const M = {
    shell: mat(L.shell, 0.42, 0.05), soft: mat(L.soft, 0.55, 0.05), inner: mat(look === "white" ? 0xc4beb4 : 0x202024, 0.7),
    fan: mat(L.fan, 0.5), blade: mat(L.blade, 0.38, 0, { side: THREE.DoubleSide }), card: mat(L.card, 0.36, 0.05),
    dark: mat(0x18181b, 0.55, 0.1), pcb: mat(0x1e2024, 0.6, 0.15), steel: mat(0xc6c7cc, 0.24, 1), fin: mat(0xdfe0e4, 0.34, 0.9),
    copper: mat(0xd98a5b, 0.25, 1), gold: mat(0xe2b04a, 0.3, 1), well: mat(0x2a2a2e, 0.9),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1e2).multiplyScalar(1.5) }),
    cable: mat(look === "black" ? 0x2b2b30 : 0xf0eee8, 0.75),
  };
  const put = (o, p) => { o.position.set(...p); o.castShadow = o.receiveShadow = true; return o; };
  const box = (w, h, d, m, r, p = [0, 0, 0]) => put(new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.02, h / 2.02, d / 2.02)) : new THREE.BoxGeometry(w, h, d), m), p);
  // A disc or tube facing +z.
  const disc = (r, h, m, p = [0, 0, 0], seg = 40) => { const g = new THREE.CylinderGeometry(r, r, h, seg); g.rotateX(Math.PI / 2); return put(new THREE.Mesh(g, m), p); };
  const group = (...kids) => { const g = new THREE.Group(); g.add(...kids.flat()); return g; };
  const tube = (points, r, m) => { const o = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), 28, r, 8), m); o.castShadow = o.receiveShadow = true; return o; };

  const bladeShape = (() => {
    const s = new THREE.Shape();
    s.moveTo(0.15, -0.06); s.bezierCurveTo(0.3, -0.18, 0.44, -0.21, 0.535, -0.13);
    s.bezierCurveTo(0.56, 0, 0.53, 0.15, 0.45, 0.25); s.bezierCurveTo(0.38, 0.12, 0.26, 0.07, 0.14, 0.1); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 14 });
    g.translate(0, 0, -0.01); g.rotateX(0.36); return g;
  })();
  const rotors = [];
  function rotor(k, bladeM, hubM, n = 9) {
    const g = new THREE.Group();
    const im = new THREE.InstancedMesh(bladeShape, bladeM, n), q = new THREE.Object3D();
    for (let i = 0; i < n; i++) { q.rotation.z = (i / n) * Math.PI * 2; q.scale.setScalar(k); q.updateMatrix(); im.setMatrixAt(i, q.matrix); }
    im.castShadow = true; g.add(im, disc(0.17 * k, 0.13, hubM, [0, 0, 0]), disc(0.115 * k, 0.012, M.steel, [0, 0, 0.068]));
    rotors.push(g); return g;
  }
  function ring(r, w, m, z) { const o = new THREE.Mesh(new THREE.TorusGeometry(r, w, 12, 72), m); o.position.z = z; return o; }
  function squareFan(size, lit) {
    const a = size / 2, c = 0.1, k = size / 1.2, s = new THREE.Shape(), d = 0.24;
    s.moveTo(-a + c, -a); s.lineTo(a - c, -a); s.quadraticCurveTo(a, -a, a, -a + c); s.lineTo(a, a - c); s.quadraticCurveTo(a, a, a - c, a);
    s.lineTo(-a + c, a); s.quadraticCurveTo(-a, a, -a, a - c); s.lineTo(-a, -a + c); s.quadraticCurveTo(-a, -a, -a + c, -a);
    const hole = new THREE.Path(); hole.absarc(0, 0, 0.555 * k, 0, Math.PI * 2, true); s.holes.push(hole);
    const f = put(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 56 }), M.fan), [0, 0, -d / 2]);
    const g = group(f, rotor(k, M.blade, M.fan), disc(0.55 * k, 0.01, M.well, [0, 0, -d / 2], 56));
    if (lit) g.add(ring(0.548 * k, 0.016, M.glow, d / 2));
    for (const x of [-1, 1]) for (const y of [-1, 1]) g.add(disc(0.04, 0.014, M.steel, [x * (a - 0.095), y * (a - 0.095), d / 2 + 0.014], 18));
    return g;
  }
  function print(w, h, base, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"); x.fillStyle = base; x.fillRect(0, 0, w, h); draw(x);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  const slots = (n, w, d, step, m, p) => { // a row of ventilation slots
    const im = new THREE.InstancedMesh(new RoundedBoxGeometry(w, 0.02, d, 2, 0.009), m, n), q = new THREE.Object3D();
    for (let i = 0; i < n; i++) { q.position.set((i - (n - 1) / 2) * step, 0, 0); q.updateMatrix(); im.setMatrixAt(i, q.matrix); }
    im.position.set(...p); return im;
  };

  // ---- the parts ----
  const P = {};
  // home: where it sits. show: where it is held up. rest: where it waits after that.
  const part = (id, g, home, show, rest, turnShow = [0, 0, 0], turnRest = turnShow, via = null) => {
    g.position.copy(home); rig.add(g);
    P[id] = { g, home, show, rest, turnShow, turnRest, via };
  };
  const W = 4.7, H = 4.7, BACK = -2.0, FACE = 1.2, MID = (BACK + FACE) / 2, DEEP = FACE - BACK;

  { // case with two chambers, glass on two sides
    const shell = group(
      box(W, 0.2, DEEP, M.shell, 0.07, [0, H / 2 - 0.1, MID]), box(W, 0.26, DEEP, M.shell, 0.07, [0, -H / 2 + 0.13, MID]),
      box(0.1, H - 0.3, DEEP - 0.04, M.shell, 0.03, [-W / 2 + 0.06, 0, MID]), box(W - 0.1, H - 0.3, 0.07, M.shell, 0.02, [0, 0, BACK + 0.05]),
      box(W - 0.14, H - 0.4, 0.07, M.inner, 0.01, [0, 0, -0.98]), box(0.09, H - 0.36, 1.0, M.shell, 0.03, [W / 2 - 0.06, 0, -1.48]),
      slots(26, 0.07, 1.5, 0.15, M.dark, [0.1, H / 2 + 0.001, 0.1]), slots(9, 0.05, 0.75, 0.1, M.dark, [1.5, H / 2 + 0.001, -1.45]),
      [-1.8, 1.8].flatMap((x) => [BACK + 0.4, FACE - 0.4].map((z) => box(0.6, 0.13, 0.3, M.dark, 0.05, [x, -H / 2 - 0.05, z]))),
      disc(0.055, 0.03, M.steel, [2.05, -H / 2 + 0.13, FACE + 0.006], 28),
      box(0.16, 0.05, 0.02, M.dark, 0.01, [1.78, -H / 2 + 0.13, FACE + 0.002]), box(0.16, 0.05, 0.02, M.dark, 0.01, [1.54, -H / 2 + 0.13, FACE + 0.002]),
      // back of the case: slot covers and a grommet
      [0, 1, 2, 3].map((i) => box(0.02, 0.17, 1.15, M.soft, 0.008, [-W / 2 + 0.12, -0.55 - i * 0.24, 0.05])),
      box(0.18, 1.5, 0.03, M.dark, 0.05, [0.78, 0.65, -0.94]), box(0.18, 0.55, 0.03, M.dark, 0.05, [0.78, -1.45, -0.94]),
    );
    rig.add(shell);
    const pane = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.1, clearcoat: 1, envMapIntensity: 1.5, depthWrite: false });
    const glass = (w, h, d, p) => { const o = box(w, h, d, pane, 0.015, p); o.castShadow = o.receiveShadow = false; return o; };
    part("glass", group(glass(W - 0.03, H - 0.48, 0.045, [0, 0, FACE - 0.04]), glass(0.045, H - 0.48, FACE + 0.95, [W / 2 - 0.03, 0, 0.12])), V(0, 0, 0), V(0.6, 0.1, 4.4), V(3, 0.4, 9), [0, 0, 0], [0, 0.35, 0]);
    // the three fans come out as the last part, for "case and fans"
    const three = group([1.33, 0, -1.33].map((y) => { const f = squareFan(1.3, true); f.position.y = y; return f; }));
    part("case", three, V(1.52, 0, -0.8), V(0.9, 0.1, 3.1), V(2.2, 0.1, 1.9), [0, 0.35, 0], [0, 0.35, 0]);
  }

  { // motherboard, everything placed around its own middle
    const w = 2.5, h = 3.05;
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const face = print(640, 780, "#1f2126", (x) => {
      x.strokeStyle = "#343840"; x.lineWidth = 1.7;
      for (let i = 0; i < 150; i++) {
        let a = rnd() * 640, b = rnd() * 780; x.beginPath(); x.moveTo(a, b);
        for (let j = 0; j < 3; j++) { const l = 16 + rnd() * 80, d = (rnd() * 4) | 0; a += [l, 0, l * 0.7, -l * 0.7][d]; b += [0, l, l * 0.7, l * 0.7][d]; x.lineTo(a, b); }
        x.stroke(); x.fillStyle = "#464b55"; x.beginPath(); x.arc(a, b, 2.6, 0, 7); x.fill();
      }
    });
    const caps = (n, x, y, dx, dy) => Array.from({ length: n }, (_, i) => disc(0.042, 0.13, i % 3 ? M.steel : M.dark, [x + dx * i, y + dy * i, 0.1], 18));
    const slot = (y, m) => group(box(1.75, 0.085, 0.1, m, 0.02, [-0.25, y, 0.08]), box(0.08, 0.11, 0.08, M.dark, 0.01, [0.66, y, 0.07]));
    const board = group(
      box(w, h, 0.06, M.pcb, 0.02), put(new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), mat(0xffffff, 0.55, 0.1, { map: face })), [0, 0, 0.032]),
      box(0.42, 1.5, 0.5, M.card, 0.05, [-1.02, 0.72, 0.26]), box(1.1, 0.26, 0.3, M.card, 0.05, [-0.2, 1.36, 0.17]),
      Array.from({ length: 6 }, (_, i) => box(0.43, 0.025, 0.4, M.soft, 0.008, [-1.02, 0.2 + i * 0.2, 0.33])),
      caps(6, -0.72, 0.35, 0, 0.13), caps(5, -0.55, 1.14, 0.15, 0),
      box(0.62, 0.72, 0.05, M.steel, 0.02, [-0.18, 0.72, 0.055]), box(0.5, 0.5, 0.03, M.dark, 0.01, [-0.18, 0.72, 0.085]),
      [0, 1, 2, 3].map((i) => box(0.055, 1.42, 0.09, i % 2 ? M.dark : M.soft, 0.012, [0.5 + i * 0.13, 0.72, 0.07])),
      slot(-0.36, M.steel), slot(-1.24, M.dark),
      box(1.5, 0.24, 0.02, M.pcb, 0.01, [-0.2, -0.11, 0.045]), box(0.68, 0.68, 0.1, M.card, 0.05, [0.72, -0.72, 0.08]), box(0.4, 0.05, 0.02, M.soft, 0.01, [0.72, -0.72, 0.135]),
      box(1.35, 0.26, 0.08, M.card, 0.03, [-0.35, -0.8, 0.08]), box(0.14, 0.62, 0.16, M.dark, 0.02, [1.14, 0.35, 0.1]),
      Array.from({ length: 6 }, (_, i) => tube([[1.14, 0.12 + i * 0.09, 0.18], [1.3, 0.12 + i * 0.09, 0.42], [1.52, 0.13 + i * 0.085, 0.3], [1.56, 0.14 + i * 0.08, 0.02]], 0.036, M.cable)),
      disc(0.1, 0.03, M.steel, [-0.95, -1.0, 0.05], 30),
    );
    part("board", board, V(-0.92, 0.35, -0.9), V(-0.3, 0.1, 2.6), V(-0.9, 0.35, 0.7), [0, 0.25, 0], [0, 0, 0]);
  }
  const at = (x, y, z) => V(-0.92 + x, 0.35 + y, -0.9 + z); // a place on the board

  { // processor
    const lid = print(256, 256, "#cfd0d4", (x) => { x.fillStyle = "#8a8c92"; x.font = "600 25px sans-serif"; x.textAlign = "center"; x.fillText("RYZEN 5", 128, 108); x.font = "500 19px sans-serif"; x.fillText("7600", 128, 138); x.fillRect(84, 160, 88, 3); });
    const s = new THREE.Shape(); // the heat spreader with its cut-outs
    const a = 0.2, n = 0.05; s.moveTo(-a, -a); s.lineTo(-0.06, -a); s.lineTo(-0.06, -a + n); s.lineTo(0.06, -a + n); s.lineTo(0.06, -a); s.lineTo(a, -a); s.lineTo(a, -0.06); s.lineTo(a - n, -0.06); s.lineTo(a - n, 0.06); s.lineTo(a, 0.06); s.lineTo(a, a); s.lineTo(0.06, a); s.lineTo(0.06, a - n); s.lineTo(-0.06, a - n); s.lineTo(-0.06, a); s.lineTo(-a, a); s.lineTo(-a, 0.06); s.lineTo(-a + n, 0.06); s.lineTo(-a + n, -0.06); s.lineTo(-a, -0.06); s.closePath();
    const top = put(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }), M.steel), [0, 0, 0.02]);
    const label = put(new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), mat(0xffffff, 0.35, 0.7, { map: lid })), [0, 0, 0.075]);
    const pins = Array.from({ length: 12 }, (_, i) => box(0.018, 0.018, 0.012, M.gold, 0, [-0.19 + (i % 6) * 0.076, i < 6 ? 0.218 : -0.218, 0.02]));
    const cpu = group(box(0.47, 0.47, 0.035, mat(0x2d5a45, 0.6), 0.006), top, label, pins);
    part("cpu", cpu, at(-0.18, 0.72, 0.11), V(-0.2, 0.2, 5.4), V(-2.95, 0.55, 2.4), [-0.35, 0.35, 0.08]);
    P.cpu.grow = 2.1;
  }

  { // memory
    const stick = (x) => group(
      box(0.05, 1.36, 0.34, M.pcb, 0.005, [x, 0, 0.1]), box(0.1, 1.38, 0.36, M.card, 0.03, [x, 0, 0.22]), box(0.104, 0.9, 0.05, M.soft, 0.01, [x, 0.05, 0.2]),
      put(new THREE.Mesh(new RoundedBoxGeometry(0.07, 1.36, 0.05, 3, 0.02), M.glow), [x, 0, 0.41]),
      Array.from({ length: 18 }, (_, i) => box(0.056, 0.045, 0.03, M.gold, 0, [x, -0.62 + i * 0.073, -0.07])),
    );
    part("ram", group(stick(-0.13), stick(0.13)), at(0.76, 0.72, 0.13), V(0.2, 0.2, 3.9), V(1.35, 2.2, 2.0), [0.1, 1.0, -0.35], [0.1, 0.9, -0.2]);
  }

  { // tower cooler: fins, pipes, a fan on the front
    const n = 30, fins = new THREE.InstancedMesh(new RoundedBoxGeometry(0.72, 1.32, 0.014, 1, 0.006), M.fin, n), q = new THREE.Object3D();
    for (let i = 0; i < n; i++) { q.position.set(0, 0, 0.42 + i * 0.036); q.updateMatrix(); fins.setMatrixAt(i, q.matrix); }
    fins.castShadow = fins.receiveShadow = true;
    const pipes = [-0.42, -0.2, 0.2, 0.42].flatMap((y) => [tube([[-0.16, y, 1.5], [-0.16, y, 0.5], [-0.12, y * 0.75, 0.2], [0, y * 0.45, 0.09]], 0.04, M.copper), tube([[0.16, y, 1.5], [0.16, y, 0.5], [0.12, y * 0.75, 0.2], [0, y * 0.45, 0.09]], 0.04, M.copper)]);
    const fan = squareFan(1.3, true); fan.rotation.y = Math.PI / 2; fan.position.set(0.5, 0, 0.92);
    part("cooler", group(fins, pipes, box(0.74, 1.34, 0.07, M.card, 0.03, [0, 0, 1.52]), box(0.5, 0.5, 0.1, M.steel, 0.02, [0, 0, 0.06]), fan), at(-0.18, 0.72, 0.16), V(-0.4, -0.1, 2.9), V(-3.3, 1.45, 0.9), [0.1, -0.95, 0], [0.1, -0.75, 0]);
  }

  { // graphics card. Built lying flat: fans face -y like in the case
    const len = 3.05, deep = 1.42, th = 0.52;
    const s = new THREE.Shape(), a = len / 2, b = deep / 2, c = 0.1;
    s.moveTo(-a + c, -b); s.lineTo(a - 0.32, -b); s.lineTo(a, -b + 0.26); s.lineTo(a, b - c); s.quadraticCurveTo(a, b, a - c, b); s.lineTo(-a + c, b); s.quadraticCurveTo(-a, b, -a, b - c); s.lineTo(-a, -b + c); s.quadraticCurveTo(-a, -b, -a + c, -b);
    for (const x of [-1, 0, 1]) { const o = new THREE.Path(); o.absarc(x * 0.98 + 0.0, 0.0, 0.45, 0, Math.PI * 2, true); s.holes.push(o); }
    const shroud = put(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: th * 0.72, bevelEnabled: true, bevelSize: 0.022, bevelThickness: 0.022, bevelSegments: 4, curveSegments: 48 }), M.card), [0, 0, 0]);
    const fans = [-1, 0, 1].map((x) => { const g = group(rotor(0.8, look === "white" ? M.blade : M.blade, M.card, 11), ring(0.452, 0.012, M.steel, 0.2)); g.position.set(x * 0.98, 0, 0.17); return g; });
    const heat = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, deep - 0.12, 0.3), M.fin, 110), q = new THREE.Object3D();
    for (let i = 0; i < 110; i++) { q.position.set(-1.44 + i * 0.0264, 0, -0.12); q.updateMatrix(); heat.setMatrixAt(i, q.matrix); } heat.castShadow = heat.receiveShadow = true;
    const flat = group(shroud, fans, heat, box(len, deep, 0.045, M.card, 0.02, [0, 0, -0.3]), box(len - 0.5, 0.05, 0.008, M.soft, 0.003, [-0.1, 0.32, -0.326]), box(0.66, 0.44, 0.01, M.dark, 0.02, [0.98, 0, -0.326]),
      box(0.035, deep + 0.12, th + 0.12, M.steel, 0.01, [-a - 0.02, 0, -0.02]), box(1.7, 0.1, 0.03, M.gold, 0.004, [-0.25, b + 0.03, -0.26]),
      box(0.34, 0.1, 0.17, M.dark, 0.02, [0.35, -b - 0.02, -0.14]), put(new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.02, 0.05, 2, 0.008), M.glow), [-0.75, -b - 0.022, 0.17]));
    // flat: the slot edge is +y. In the case that edge points to the board (-z) and the fans point down.
    const g = new THREE.Group(); flat.rotation.set(-Math.PI / 2, 0, 0); flat.rotation.x = Math.PI + Math.PI / 2; flat.scale.z = 1; g.add(flat);
    flat.rotation.set(Math.PI / 2, 0, 0); flat.scale.y = -1; // mirrored so the edge meets the slot
    part("gpu", g, V(-0.66, -0.12, -0.12), V(-0.1, -0.35, 3.3), V(0.5, -1.72, 2.6), [-Math.PI / 2 + 0.12, 0, 0.1], [-Math.PI / 2 + 0.75, 0, 0]);
  }

  { // solid state drive
    const label = print(512, 128, "#f7f5f0", (x) => { x.fillStyle = "#ff5a1f"; x.fillRect(0, 0, 96, 128); x.fillStyle = "#1b1310"; x.font = "800 58px sans-serif"; x.fillText("1TB", 122, 70); x.font = "500 24px sans-serif"; x.fillText("NVMe M.2 2280", 122, 104); });
    const ssd = group(box(1.32, 0.36, 0.03, M.pcb, 0.01), put(new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.24), mat(0xffffff, 0.5, 0, { map: label })), [-0.08, 0, 0.062]), box(0.42, 0.27, 0.04, M.dark, 0.01, [-0.33, 0, 0.035]), box(0.42, 0.27, 0.04, M.dark, 0.01, [0.13, 0, 0.035]), box(0.16, 0.2, 0.03, M.dark, 0.01, [0.5, 0, 0.03]),
      Array.from({ length: 10 }, (_, i) => box(0.05, 0.018, 0.034, M.gold, 0, [0.64, -0.14 + i * 0.031, 0])));
    part("ssd", ssd, at(-0.2, -0.11, 0.07), V(-0.2, 0.1, 4.8), V(-2.9, -0.4, 2.7), [-0.25, 0.4, 0.12], [-0.2, 0.4, 0.1]);
    P.ssd.grow = 1.35;
  }

  { // power supply, from the chamber behind the board
    const grille = Array.from({ length: 6 }, (_, i) => ring(0.1 + i * 0.105, 0.013, M.dark, 0.5));
    const sticker = print(512, 256, "#f7f5f0", (x) => { x.fillStyle = "#1b1310"; x.font = "800 120px sans-serif"; x.fillText("750W", 30, 128); x.font = "600 40px sans-serif"; x.fillText("80 Plus Gold, new", 32, 196); });
    const side = put(new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), mat(0xffffff, 0.5, 0, { map: sticker })), [0.79, 0.1, 0]); side.rotation.y = Math.PI / 2;
    const fan = rotor(1.12, M.dark, M.dark, 9); fan.position.z = 0.36;
    const psu = group(box(1.56, 1.56, 0.92, M.card, 0.05), disc(0.66, 0.02, M.dark, [0, 0, 0.462], 56), fan, grille.map((r) => (r.position.z = 0.485, r)), side);
    part("psu", psu, V(-1.2, -1.2, -1.48), V(0, -0.2, 2.9), V(-3.2, -1.5, 1.5), [-0.15, -0.6, 0], [0, 0.45, 0], V(-5.4, -0.6, 0.2));
  }

  // ---- movement ----
  // How the whole PC is turned at each step, starting before the first scroll.
  const YAW = [-0.52, -0.38, -0.3, -0.42, -0.18, -0.12, -0.3, -0.34, -0.12, -0.6, -0.5];
  let step = 0, shown = 0, yawDrag = 0, pitchDrag = 0, leanX = 0, leanY = 0, intro = calm ? 0 : 1, yawNow = 0, pitchNow = 0, last = 0, alive = true, raf = 0;
  const N = ORDER.length, tmp = V(0, 0, 0), a3 = V(0, 0, 0);

  function pose(s) {
    // s = 0 closed. s = i + 1 holds up part i. After the last part everything goes back.
    const back = ease(clamp(s - N - 0.15, 0, 0.85) / 0.85);
    ORDER.forEach((id, i) => {
      const p = P[id], out = ease(clamp((s - i - 0.12) / 0.76)), away = ease(clamp((s - i - 1.12) / 0.76)), wide = narrow ? 0.7 : 0.94;
      const home = p.home, g = p.g;
      if (p.via) { // a curve around the case
        const u = 1 - out; tmp.set(0, 0, 0).addScaledVector(home, u * u).addScaledVector(p.via, 2 * u * out).addScaledVector(p.show, out * out);
      } else tmp.lerpVectors(home, p.show, out);
      a3.copy(p.rest); a3.x *= wide;
      tmp.lerp(a3, away);
      const r = back * (p.via ? 1 : 1);
      if (r > 0) { if (p.via) { const u = 1 - r; tmp.set(0, 0, 0).addScaledVector(a3, u * u).addScaledVector(p.via, 2 * u * r).addScaledVector(home, r * r); } else tmp.lerp(home, r); }
      g.position.copy(tmp);
      const k = (1 - r), t = (j) => (p.turnShow[j] * out + (p.turnRest[j] - p.turnShow[j]) * away) * k;
      g.rotation.set(t(0), t(1), t(2));
      const grow = p.grow ? 1 + (p.grow - 1) * out * k : 1; g.scale.setScalar(grow);
      if (id === "glass") g.visible = away < 0.98 || r > 0.02;
    });
    const y = clamp(s, 0, YAW.length - 1), i = Math.floor(y), f = ease(y - i);
    return YAW[i] + ((YAW[i + 1] ?? YAW[i]) - YAW[i]) * f;
  }

  let narrow = false, lift = 0;
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; narrow = w / h < 0.8;
    // Fit the case plus some air, whichever way the window is shaped.
    const need = narrow ? 5.7 : 8.2, tan = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max(need / (2 * tan * camera.aspect), (narrow ? 9.6 : 8.7) / (2 * tan)) + 2;
    lift = narrow ? 1.0 : 1.42;
    camera.position.set(0, 2.0 + lift * 0.4, dist); camera.lookAt(0, lift, 0); camera.updateProjectionMatrix();
    wake();
  }
  const spot = V(0, 0, 0);
  // Where a part is on the screen, for the price sticker.
  function where(id) { P[id].g.getWorldPosition(spot).project(camera); return [(spot.x + 1) / 2, (1 - spot.y) / 2]; }

  // On a slow phone, draw fewer pixels so the movement stays smooth.
  let frames = 0, spent = 0, eased = false;
  function pace(ms) {
    if (eased || ms > 200) return;
    spent += ms;
    if (++frames === 50) { if (spent / frames > 23) { eased = true; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25)); key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; size(); } frames = spent = 0; }
  }

  function draw(now = performance.now()) {
    pace(now - last);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    const k = calm ? 1 : 1 - Math.exp(-dt * 7);
    shown += (step - shown) * k; if (Math.abs(step - shown) < 0.0005) shown = step;
    yawNow += (yawDrag + leanX - yawNow) * k * 0.7; pitchNow += (pitchDrag + leanY - pitchNow) * k * 0.7;
    intro *= Math.exp(-dt * 2.6); if (intro < 0.001) intro = 0; // turns into place when the page opens
    rig.rotation.y = pose(shown) + yawNow - intro * 0.9; rig.rotation.x = pitchNow;
    if (!calm) for (const r of rotors) r.rotation.z -= dt * 3.2;
    renderer.render(scene, camera);
    onFrame(shown, where);
  }
  const loop = (now) => { raf = 0; draw(now); if (alive && !calm) raf = requestAnimationFrame(loop); };
  function wake() { if (!raf) raf = requestAnimationFrame(loop); }
  new IntersectionObserver(([e]) => { alive = e.isIntersecting; if (alive) wake(); }).observe(canvas);
  new ResizeObserver(size).observe(canvas);
  size();

  return {
    go(s) { step = s; if (alive) wake(); },
    drag(dx, dy) { yawDrag += dx * 0.008; pitchDrag = clamp(pitchDrag + dy * 0.004, -0.15, 0.5); wake(); },
    lean(x, y) { leanX = x * 0.16; leanY = y * 0.07; wake(); }, // follows the mouse a little
    settle() { yawDrag = Math.round(yawDrag / (Math.PI * 2)) * Math.PI * 2; pitchDrag = 0; wake(); },
    jump(s) { step = shown = s; intro = 0; cancelAnimationFrame(raf); raf = 0; alive = false; draw(); }, // for still pictures and tests
    turn(y) { yawDrag = yawNow = y; },
  };
}
