import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getHolidayForDate } from '../data/holidays';
import { localDateKey } from '../lib/dates';
import { arcDay, colorLevel, type OsState } from './osState';
import type { Resident } from './OsYard';

/**
 * The OS 3D walkable yard (v1, Dec 18 2026, Amber: "Build").
 * Scope: ~/workspace/your_files/2026-12-18-os-3d-world-scope.md
 * Defaults taken from scope recommendations (Amber had not made the
 * seven decisions explicitly): third-person camera, tap-to-walk,
 * procedural low-poly dressed residents, flat mode kept as fallback.
 *
 * Plain Three.js, lazy-loaded from OsHubView so the dashboard bundle
 * never carries it. Low-poly primitives only, capped pixel ratio,
 * fake glow (emissive) instead of many real lights: one ambient,
 * one hemisphere, one fire-pit point light. No shadows.
 * Homes and residents NEVER fade; yard dressing desaturates with
 * the player's colour level (Big Plan drain). Single-player.
 * Doors open the existing screens unchanged — this is a front porch.
 */

export type YardAction = Resident | 'avatar' | 'board' | 'games' | 'leaderboard';

interface Props {
  state: OsState;
  onAction: (a: YardAction) => void;
  onFlat: () => void;
  onWebGLFail: () => void;
}

const GREY = new THREE.Color('#6b7280');
type Dressing = { mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; full: THREE.Color };

function labelSprite(text: string, bg = 'rgba(2,20,46,0.82)', fg = '#ffffff'): THREE.Sprite {
  const pad = 18;
  const font = 'bold 44px system-ui, sans-serif';
  const meas = document.createElement('canvas').getContext('2d')!;
  meas.font = font;
  const w = Math.ceil(meas.measureText(text).width) + pad * 2;
  const h = 72;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 34);
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const scale = 0.011;
  sprite.scale.set(w * scale, h * scale, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...opts });
}
function glow(color: string, intensity = 1.4) {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
}
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  return mesh;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 10) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  return mesh;
}
function ball(r: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), m);
  mesh.position.set(x, y, z);
  return mesh;
}

/** Stylised dressed human from primitives. No mannequins: skin, hair,
 *  clothes, shoes always. Returns group + limbs for walk swing. */
function human(o: {
  skin: string; hair: string; top: string; bottom: string;
  bun?: boolean; cap?: string; beard?: string; cape?: string; streak?: string;
}) {
  const g = new THREE.Group();
  const skin = mat(o.skin), hair = mat(o.hair), top = mat(o.top), bottom = mat(o.bottom);
  const legL = new THREE.Group(); legL.position.set(-0.14, 0.78, 0);
  legL.add(box(0.2, 0.72, 0.22, bottom, 0, -0.36, 0), box(0.22, 0.1, 0.32, mat('#1f2937'), 0, -0.74, 0.05));
  const legR = legL.clone(); legR.position.x = 0.14;
  const torso = box(0.62, 0.78, 0.36, top, 0, 1.17, 0);
  const armL = new THREE.Group(); armL.position.set(-0.4, 1.48, 0);
  armL.add(box(0.16, 0.62, 0.18, top, 0, -0.28, 0), ball(0.09, skin, 0, -0.62, 0));
  const armR = armL.clone(); armR.position.x = 0.4;
  const head = ball(0.27, skin, 0, 1.86, 0);
  const hairCap = ball(0.29, hair, 0, 1.94, -0.04);
  hairCap.scale.set(1, 0.82, 1);
  g.add(legL, legR, torso, armL, armR, head, hairCap);
  // eyes
  const eye = mat('#111827');
  g.add(ball(0.032, eye, -0.09, 1.88, 0.25), ball(0.032, eye, 0.09, 1.88, 0.25));
  if (o.bun) {
    g.add(ball(0.16, hair, 0, 2.2, -0.08));
    if (o.streak) g.add(ball(0.09, mat(o.streak), 0.13, 2.24, -0.05));
  }
  if (o.cap) {
    const capM = mat(o.cap);
    g.add(cyl(0.3, 0.31, 0.14, capM, 0, 2.08, 0), box(0.34, 0.05, 0.3, capM, 0, 2.02, 0.34));
  }
  if (o.beard) {
    const b = ball(0.22, mat(o.beard), 0, 1.7, 0.13);
    b.scale.set(1, 0.85, 0.7);
    g.add(b);
  }
  if (o.cape) {
    const cape = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: o.cape, roughness: 0.9, side: THREE.DoubleSide }));
    cape.position.set(0, 1.05, -0.22);
    cape.rotation.x = 0.18;
    g.add(cape);
  }
  return { group: g, legL, legR, armL, armR };
}

/** Small Chihuahua from primitives: body, head, big ears, curled tail. */
function dog(o: { coat: string; collar: string; scale?: number }) {
  const g = new THREE.Group();
  const coat = mat(o.coat);
  const body = ball(0.3, coat, 0, 0.42, 0);
  body.scale.set(0.85, 0.8, 1.25);
  const head = ball(0.21, coat, 0, 0.68, 0.34);
  const snout = box(0.16, 0.13, 0.2, coat, 0, 0.62, 0.52);
  const earGeo = new THREE.ConeGeometry(0.1, 0.3, 6);
  const earL = new THREE.Mesh(earGeo, coat); earL.position.set(-0.13, 0.92, 0.3); earL.rotation.z = 0.25;
  const earR = earL.clone(); earR.position.x = 0.13; earR.rotation.z = -0.25;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 6, 14), glow(o.collar, 0.7));
  collar.position.set(0, 0.6, 0.3); collar.rotation.x = 1.1;
  const tail = new THREE.Group(); tail.position.set(0, 0.55, -0.36);
  const tailMesh = cyl(0.035, 0.05, 0.42, coat, 0, 0.18, -0.08, 6);
  tailMesh.rotation.x = -0.7;
  tail.add(tailMesh);
  g.add(body, head, snout, earL, earR, collar, tail);
  const eye = mat('#111827');
  g.add(ball(0.035, eye, -0.08, 0.72, 0.5), ball(0.035, eye, 0.08, 0.72, 0.5), ball(0.04, eye, 0, 0.64, 0.63));
  for (const [x, z] of [[-0.14, 0.22], [0.14, 0.22], [-0.14, -0.24], [0.14, -0.24]] as const) {
    g.add(cyl(0.05, 0.045, 0.34, coat, x, 0.17, z, 6));
  }
  g.scale.setScalar(o.scale ?? 1);
  return { group: g, tail };
}

export const OsYard3D: React.FC<Props> = ({ state, onAction, onFlat, onWebGLFail }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const stateRef = useRef(state);
  stateRef.current = state;

  const today = localDateKey();
  const holiday = getHolidayForDate(today);
  const done = state.missions[today] ?? [];
  const slots = [
    { id: 'A1', text: holiday.adventures[0] },
    { id: 'A2', text: holiday.adventures[1] },
    { id: 'Q1', text: holiday.whoIsThisSoul[0] },
    { id: 'Q2', text: holiday.whoIsThisSoul[1] },
  ].filter((s) => s.text);
  const nextMission = slots.find((s) => !done.includes(s.id));
  const c = colorLevel(state);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    } catch {
      onWebGLFail();
      return;
    }
    const colour = colorLevel(stateRef.current);
    const drain = (1 - colour) * 0.85; // dressing only; homes/residents excluded
    const dressing: Dressing[] = [];
    const dress = (m: THREE.MeshStandardMaterial) => {
      dressing.push({ mat: m, full: m.color.clone() });
      m.color.lerp(GREY, drain);
      if (m.emissiveIntensity > 0) m.emissiveIntensity *= 0.35 + colour * 0.65;
      return m;
    };

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyFull = new THREE.Color('#0b1e3f');
    scene.background = skyFull.clone().lerp(new THREE.Color('#374151'), drain);
    scene.fog = new THREE.Fog(scene.background.clone(), 26, 60);
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 120);

    scene.add(new THREE.HemisphereLight(0x8fb7ff, 0x1f2937, 0.85));
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const fireLight = new THREE.PointLight(0xff8c3a, 30, 16, 1.8);
    fireLight.position.set(0, 1.4, 0);
    scene.add(fireLight);

    const colliders: { x: number; z: number; r: number }[] = [];
    const interactives: THREE.Object3D[] = [];
    const markInteractive = (obj: THREE.Object3D, action: YardAction, label: string, labelY: number) => {
      obj.userData.action = action;
      obj.traverse((child) => { child.userData.action = action; });
      const s = labelSprite(label);
      s.position.y = labelY;
      obj.add(s);
      interactives.push(obj);
    };

    // ---- ground, paths, fence (dressing: drains) ----
    const ground = new THREE.Mesh(new THREE.CircleGeometry(16, 40), dress(mat('#14532d')));
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'ground';
    scene.add(ground);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28), dress(mat('#92600f')));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.02;
    plaza.name = 'ground';
    scene.add(plaza);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const path = box(1.7, 0.04, 9.5, dress(mat('#a16207')), Math.sin(a) * 7.6, 0.02, Math.cos(a) * 7.6);
      path.rotation.y = a;
      path.name = 'ground';
      scene.add(path);
    }
    const fenceM = dress(mat('#7c4a21'));
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      if (Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.16) continue; // south gate gap
      const post = box(0.14, 1.05, 0.14, fenceM, Math.sin(a) * 15.4, 0.52, Math.cos(a) * 15.4);
      scene.add(post);
    }

    // stars + moon (dressing)
    const starGeo = new THREE.BufferGeometry();
    const starPos: number[] = [];
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, e = 0.25 + Math.random() * 1.2, r = 55;
      starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, opacity: 0.35 + colour * 0.65 })));
    const moon = ball(2.2, glow('#fef9c3', 0.9), -26, 24, -38);
    scene.add(moon);

    // string lights between poles (dressing warmth follows colour)
    const bulbM = dress(glow('#fbbf24', 1.6));
    const poleM = dress(mat('#5b3a1a'));
    const poleTops: THREE.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const x = Math.sin(a) * 9.5, z = Math.cos(a) * 9.5;
      scene.add(cyl(0.07, 0.09, 3.6, poleM, x, 1.8, z, 7));
      poleTops.push(new THREE.Vector3(x, 3.6, z));
      colliders.push({ x, z, r: 0.35 });
    }
    const bulbGeo = new THREE.SphereGeometry(0.09, 7, 6);
    for (let i = 0; i < poleTops.length; i++) {
      const from = poleTops[i], to = poleTops[(i + 1) % poleTops.length];
      for (let j = 1; j < 9; j++) {
        const t = j / 9;
        const p = from.clone().lerp(to, t);
        p.y -= Math.sin(t * Math.PI) * 0.55;
        const bulb = new THREE.Mesh(bulbGeo, bulbM);
        bulb.position.copy(p);
        scene.add(bulb);
      }
    }

    // pine trees (dressing); December gets snow + ornaments
    const isDecember = new Date().getMonth() === 11;
    const treeM = dress(mat('#166534'));
    const trunkM = dress(mat('#6b4423'));
    const treeSpots: [number, number][] = [[-13.5, -6], [13.5, -7], [-13, 7.5], [13, 8], [0, -14.2], [-7, -13], [7.5, -13]];
    for (const [x, z] of treeSpots) {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      tree.add(cyl(0.16, 0.22, 0.9, trunkM, 0, 0.45, 0, 7));
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.25, 2.4, 9), treeM);
      c1.position.y = 1.9;
      tree.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.9, 9), treeM); c2.position.y = 3.0;
      const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 9), treeM); c3.position.y = 4.0;
      tree.add(c2, c3);
      if (isDecember) {
        const ornCols = ['#f01457', '#fbbf24', '#22d3ee', '#a78bfa'];
        for (let k = 0; k < 8; k++) {
          const a = Math.random() * Math.PI * 2, y = 1.4 + Math.random() * 2.8;
          const r = 1.25 - (y - 1.2) * 0.24;
          tree.add(ball(0.09, glow(ornCols[k % 4], 1.2), Math.cos(a) * r, y, Math.sin(a) * r));
        }
        tree.add(ball(0.14, glow('#fde68a', 1.8), 0, 4.85, 0));
      }
      scene.add(tree);
      colliders.push({ x, z, r: 0.8 });
    }
    // falling snow in December
    let snow: THREE.Points | null = null;
    if (isDecember) {
      const n = 420, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 34;
        pos[i * 3 + 1] = Math.random() * 14;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.13, transparent: true, opacity: 0.85 }));
      scene.add(snow);
    }

    // ---- fire pit (centre) ----
    const fire = new THREE.Group();
    const stoneM = mat('#6b7280');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      fire.add(ball(0.28, stoneM, Math.cos(a) * 0.95, 0.18, Math.sin(a) * 0.95));
    }
    const logM = mat('#5b3a1a');
    for (let i = 0; i < 4; i++) {
      const log = cyl(0.09, 0.09, 1.15, logM, 0, 0.22, 0, 7);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i / 4) * Math.PI;
      fire.add(log);
    }
    const flames: THREE.Mesh[] = [];
    const flameCols = ['#f97316', '#fbbf24', '#fde68a'];
    flameCols.forEach((col, i) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.42 - i * 0.11, 1.15 - i * 0.18, 8), glow(col, 1.9));
      f.position.y = 0.75;
      flames.push(f);
      fire.add(f);
    });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const bench = box(2.1, 0.18, 0.5, dress(mat('#7c4a21')), Math.cos(a) * 2.15, 0.42, Math.sin(a) * 2.15);
      bench.rotation.y = -a + Math.PI / 2;
      fire.add(bench);
    }
    scene.add(fire);
    colliders.push({ x: 0, z: 0, r: 1.45 });

    // ---- four shaped homes (NEVER fade) ----
    const homeDefs: { id: Resident; name: string; color: string; roof: string; x: number; z: number }[] = [
      { id: 'ambo', name: 'Ambo *', color: '#f01457', roof: '#b30e42', x: -8.6, z: -8.6 },
      { id: 'snoopster', name: 'Snoopster !', color: '#007d7a', roof: '#005c5a', x: 8.6, z: -8.6 },
      { id: 'jb', name: 'JB ?', color: '#0891b2', roof: '#155e75', x: 8.6, z: 8.6 },
      { id: 'leia', name: 'Leia ☾', color: '#6d28d9', roof: '#4c1d95', x: -8.6, z: 8.6 },
    ];
    const signFor = (id: Resident, color: string): THREE.Group => {
      const s = new THREE.Group();
      const m = glow(color, 1.5);
      if (id === 'ambo') {
        for (let i = 0; i < 3; i++) {
          const bar = box(0.22, 1.7, 0.22, m);
          bar.rotation.z = (i / 3) * Math.PI;
          s.add(bar);
        }
      } else if (id === 'snoopster') {
        s.add(cyl(0.16, 0.22, 1.15, m, 0, 0.35, 0, 9), ball(0.21, m, 0, -0.55, 0));
      } else if (id === 'jb') {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.15, 8, 16, Math.PI * 1.25), m);
        arc.position.y = 0.45; arc.rotation.z = Math.PI * 0.85;
        s.add(arc, cyl(0.14, 0.14, 0.5, m, 0, -0.05, 0, 8), ball(0.19, m, 0, -0.62, 0));
      } else {
        const shape = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 0.85 : 0.38;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const px = Math.cos(a) * r, py = Math.sin(a) * r;
          if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
        }
        shape.closePath();
        const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }), glow('#fbbf24', 1.3));
        star.position.z = -0.11;
        const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.13, 8, 16, Math.PI * 1.35), glow('#fef9c3', 1.5));
        crescent.position.set(0.55, 0.85, 0);
        crescent.rotation.z = -0.7;
        s.add(star, crescent);
      }
      return s;
    };
    for (const h of homeDefs) {
      const home = new THREE.Group();
      home.position.set(h.x, 0, h.z);
      home.lookAt(0, 0, 0);
      const wall = mat(h.color), roofM = mat(h.roof);
      home.add(box(3.4, 2.5, 3.0, wall, 0, 1.25, 0));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.75, 1.5, 4), roofM);
      roof.position.y = 3.25; roof.rotation.y = Math.PI / 4;
      home.add(roof);
      home.add(box(0.95, 1.7, 0.12, mat('#3b2412'), 0, 0.85, 1.53)); // door faces centre
      home.add(ball(0.07, glow('#fbbf24', 1.4), 0.32, 0.9, 1.62));
      const winM = glow('#fde68a', 1.5);
      home.add(box(0.62, 0.62, 0.08, winM, -1.05, 1.55, 1.53), box(0.62, 0.62, 0.08, winM, 1.05, 1.55, 1.53));
      const sign = signFor(h.id, h.color);
      sign.position.set(0, 4.75, 0.4);
      home.add(sign);
      scene.add(home);
      colliders.push({ x: h.x, z: h.z, r: 2.45 });
      markInteractive(home, h.id, h.name, 6.1);
    }

    // ---- mission board by the fire pit ----
    const board = new THREE.Group();
    board.position.set(3.1, 0, 3.1);
    board.lookAt(0, 0, 6);
    const woodM = mat('#7c4a21');
    board.add(box(0.16, 2.0, 0.16, woodM, -0.85, 1.0, 0), box(0.16, 2.0, 0.16, woodM, 0.85, 1.0, 0));
    board.add(box(2.15, 1.45, 0.12, mat('#92400e'), 0, 1.75, 0));
    const paperCols = ['#ffffff', '#fbcfe8', '#99f6e4', '#fde68a'];
    paperCols.forEach((col, i) => {
      board.add(box(0.42, 0.55, 0.04, mat(col), -0.72 + i * 0.48, 1.8, 0.09));
    });
    board.add(box(2.3, 0.14, 0.3, mat('#5b3a1a'), 0, 2.55, 0));
    scene.add(board);
    colliders.push({ x: 3.1, z: 3.1, r: 0.9 });
    markInteractive(board, 'board', 'Mission board', 3.3);

    // ---- Brain Games table (west) ----
    const table = new THREE.Group();
    table.position.set(-6.4, 0, 0);
    table.add(box(2.4, 0.16, 1.3, mat('#7c4a21'), 0, 0.95, 0));
    for (const [x, z] of [[-1.05, -0.5], [1.05, -0.5], [-1.05, 0.5], [1.05, 0.5]] as const) {
      table.add(box(0.14, 0.95, 0.14, woodM, x, 0.47, z));
    }
    const blockCols = ['#f01457', '#007d7a', '#fbbf24', '#6d28d9', '#0891b2', '#f97316', '#22c55e', '#ec4899'];
    blockCols.forEach((col, i) => {
      table.add(box(0.34, 0.34, 0.34, glow(col, 0.55), -0.9 + (i % 4) * 0.6, 1.2, i < 4 ? -0.28 : 0.28));
    });
    scene.add(table);
    colliders.push({ x: -6.4, z: 0, r: 1.35 });
    markInteractive(table, 'games', 'Brain Games', 2.2);

    // ---- leaderboard + Optimizer's cloak stand (east) ----
    const cloakStand = new THREE.Group();
    cloakStand.position.set(6.4, 0, 0);
    cloakStand.lookAt(0, 0, 0);
    cloakStand.add(box(0.16, 2.3, 0.16, woodM, -0.8, 1.15, 0), box(0.16, 2.3, 0.16, woodM, 0.8, 1.15, 0));
    cloakStand.add(box(1.9, 1.15, 0.1, mat('#111827'), 0, 1.95, 0));
    cloakStand.add(box(1.6, 0.16, 0.05, glow('#fbbf24', 1.0), 0, 2.3, 0.07));
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.5, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.9, side: THREE.DoubleSide }));
    cloak.position.set(0, 0.95, 0.45);
    cloakStand.add(cloak, cyl(0.05, 0.05, 1.7, woodM, 0, 0.85, 0.45, 7));
    scene.add(cloakStand);
    colliders.push({ x: 6.4, z: 0, r: 1.1 });
    markInteractive(cloakStand, 'leaderboard', 'Leaderboard · cloak', 3.2);

    // ---- changing station near spawn (south) ----
    const mirror = new THREE.Group();
    mirror.position.set(-3.2, 0, 6.2);
    mirror.lookAt(0, 0, 10);
    mirror.add(box(1.15, 2.1, 0.12, mat('#b45309'), 0, 1.25, 0));
    mirror.add(box(0.92, 1.85, 0.06, glow('#a5f3fc', 0.8), 0, 1.25, 0.06));
    scene.add(mirror);
    colliders.push({ x: -3.2, z: 6.2, r: 0.8 });
    markInteractive(mirror, 'avatar', 'Changing station', 2.9);

    // ---- residents (dressed, never fade) ----
    const idles: { obj: THREE.Object3D; baseY: number; phase: number; tail?: THREE.Object3D }[] = [];
    const placeResident = (
      built: { group: THREE.Group; tail?: THREE.Group },
      x: number, z: number, action: YardAction, label: string, labelY: number,
    ) => {
      built.group.position.set(x, 0, z);
      built.group.lookAt(0, 0, 0);
      scene.add(built.group);
      colliders.push({ x, z, r: 0.55 });
      markInteractive(built.group, action, label, labelY);
      idles.push({ obj: built.group, baseY: 0, phase: Math.random() * 6, tail: built.tail });
      return built.group;
    };
    placeResident(human({ skin: '#f1c27d', hair: '#f01457', streak: '#007d7a', top: '#15803d', bottom: '#1e3a8a', bun: true }),
      -5.9, -5.9, 'ambo', 'Ambo', 2.75);
    placeResident(dog({ coat: '#ffffff', collar: '#007d7a' }), 5.9, -5.9, 'snoopster', 'Snoopster', 1.55);
    placeResident(dog({ coat: '#d9a05b', collar: '#f01457', scale: 1.12 }), -5.9, 5.9, 'leia', 'Leia', 1.65);
    // JB in his wheelchair, red cap + shirt, gold chain
    const jb = human({ skin: '#e8b88a', hair: '#9ca3af', beard: '#9ca3af', top: '#dc2626', bottom: '#374151', cap: '#dc2626' });
    jb.legL.rotation.x = -1.35; jb.legR.rotation.x = -1.35;
    jb.group.children.forEach((ch) => { if (ch !== jb.legL && ch !== jb.legR) ch.position.y -= 0.42; });
    const chair = new THREE.Group();
    const chairM = mat('#111827'), chromeM = mat('#9ca3af', { metalness: 0.6, roughness: 0.35 });
    for (const sx of [-0.42, 0.42]) {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 20), chairM);
      wheel.position.set(sx, 0.42, -0.12);
      wheel.rotation.y = Math.PI / 2;
      chair.add(wheel, ball(0.09, chromeM, sx, 0.42, -0.12));
      chair.add(ball(0.13, chairM, sx * 0.8, 0.13, 0.42));
    }
    chair.add(box(0.78, 0.1, 0.7, chairM, 0, 0.62, 0), box(0.78, 0.85, 0.1, chairM, 0, 1.05, -0.36));
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 16), glow('#fbbf24', 0.9));
    chain.position.set(0, 1.12, 0.2); chain.rotation.x = 0.5;
    chair.add(chain);
    jb.group.add(chair);
    placeResident(jb, 5.9, 5.9, 'jb', 'JB', 2.35);
    // The Optimizer: grey, evil cape, north edge. Presence thins as colour returns.
    const optimizer = human({ skin: '#cbd5e1', hair: '#475569', top: '#334155', bottom: '#1e293b', cape: '#111827' });
    optimizer.group.position.set(0, 0, -12.6);
    optimizer.group.lookAt(0, 0, 0);
    optimizer.group.scale.setScalar(1.18);
    const optLabel = labelSprite('The Optimizer', 'rgba(17,24,39,0.85)', '#cbd5e1');
    optLabel.position.y = 2.9;
    optimizer.group.add(optLabel);
    scene.add(optimizer.group);
    colliders.push({ x: 0, z: -12.6, r: 0.7 });
    idles.push({ obj: optimizer.group, baseY: 0, phase: 2 });

    // ---- player avatar (third-person, wears saved look colours) ----
    const look = stateRef.current.avatar;
    const player = human({
      skin: look.skin, hair: look.hairColor, streak: look.streakColor !== 'none' ? look.streakColor : undefined,
      top: look.topColor, bottom: look.bottomColor, bun: look.hairStyle === 'bun',
      beard: look.facialHair !== 'none' ? look.hairColor : undefined,
      cape: stateRef.current.equippedItem ? '#6d28d9' : undefined,
    });
    player.group.position.set(0, 0, 7.5);
    camera.position.set(0, 9.5, 21.5);
    player.group.rotation.y = Math.PI; // face the fire pit (north)
    scene.add(player.group);

    // ---- movement: tap-to-walk + drag camera + WASD ----
    let target: THREE.Vector3 | null = null;
    let pending: YardAction | null = null;
    let yaw = 0; // camera behind player, looking north at spawn
    const keys = new Set<string>();
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downAt: { x: number; y: number; t: number } | null = null;
    let dragging = false;

    const el = renderer.domElement;
    el.tabIndex = 0;
    el.setAttribute('aria-label', '3D yard. Tap a spot to walk there, tap a resident, home, board or table to visit. Drag to look around.');

    const onPointerDown = (e: PointerEvent) => {
      downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      dragging = false;
      el.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!downAt) return;
      const dx = e.clientX - downAt.x, dy = e.clientY - downAt.y;
      if (Math.hypot(dx, dy) > 9) dragging = true;
      if (dragging) {
        yaw -= (e.movementX ?? 0) * 0.006;
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const wasTap = downAt && !dragging && performance.now() - downAt.t < 450;
      downAt = null;
      if (!wasTap) return;
      const rect = el.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects([...interactives, ground, plaza], true);
      if (!hits.length) return;
      const hit = hits[0];
      const action = hit.object.userData.action as YardAction | undefined;
      if (action) {
        // walk to a spot in front of the thing, then open it
        const objPos = new THREE.Vector3();
        let root: THREE.Object3D = hit.object;
        while (root.parent && root.parent !== scene) root = root.parent;
        root.getWorldPosition(objPos);
        const toPlayer = player.group.position.clone().sub(objPos).setY(0);
        const dist = Math.max(toPlayer.length(), 0.001);
        const stop = action === 'snoopster' || action === 'leia' || action === 'ambo' || action === 'jb' ? 1.5 : 2.3;
        target = objPos.clone().add(toPlayer.normalize().multiplyScalar(Math.min(stop, dist)));
        target.y = 0;
        pending = action;
        if (dist <= stop + 0.4) {
          pending = null;
          target = null;
          actionRef.current(action);
        }
      } else {
        target = hit.point.clone();
        target.y = 0;
        pending = null;
      }
    };
    const onKeyDown = (e: KeyboardEvent) => { keys.add(e.key.toLowerCase()); };
    const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); };
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('keydown', onKeyDown);
    el.addEventListener('keyup', onKeyUp);

    const resize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    let visible = true;
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    io.observe(mount);
    const clock = new THREE.Clock();
    let walkPhase = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      // keyboard movement (camera-relative)
      const move = new THREE.Vector3();
      if (keys.has('w') || keys.has('arrowup')) move.z -= 1;
      if (keys.has('s') || keys.has('arrowdown')) move.z += 1;
      if (keys.has('a') || keys.has('arrowleft')) move.x -= 1;
      if (keys.has('d') || keys.has('arrowright')) move.x += 1;
      let walking = false;
      if (move.lengthSq() > 0) {
        target = null; pending = null;
        move.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        player.group.position.addScaledVector(move, dt * 4.2);
        player.group.rotation.y = Math.atan2(move.x, move.z);
        walking = true;
      } else if (target) {
        const to = target.clone().sub(player.group.position).setY(0);
        const dist = to.length();
        if (dist < 0.18) {
          target = null;
          if (pending) { const a = pending; pending = null; actionRef.current(a); }
        } else {
          to.normalize();
          player.group.position.addScaledVector(to, Math.min(dt * 4.2, dist));
          const wantYaw = Math.atan2(to.x, to.z);
          let dy = wantYaw - player.group.rotation.y;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          player.group.rotation.y += dy * Math.min(1, dt * 10);
          walking = true;
        }
      }
      // collisions + yard bounds
      const p = player.group.position;
      for (const col of colliders) {
        const dx = p.x - col.x, dz = p.z - col.z;
        const d = Math.hypot(dx, dz);
        if (d < col.r && d > 0.001) {
          p.x = col.x + (dx / d) * col.r;
          p.z = col.z + (dz / d) * col.r;
        }
      }
      const pr = Math.hypot(p.x, p.z);
      if (pr > 14.4) { p.x *= 14.4 / pr; p.z *= 14.4 / pr; }
      p.y = 0;

      // walk swing / idle breathing
      if (walking) {
        walkPhase += dt * 9;
        const s = Math.sin(walkPhase) * 0.55;
        player.legL.rotation.x = s; player.legR.rotation.x = -s;
        player.armL.rotation.x = -s * 0.8; player.armR.rotation.x = s * 0.8;
        player.group.position.y = Math.abs(Math.sin(walkPhase)) * 0.06;
      } else {
        player.legL.rotation.x *= 0.85; player.legR.rotation.x *= 0.85;
        player.armL.rotation.x = Math.sin(t * 1.6) * 0.06;
        player.armR.rotation.x = -Math.sin(t * 1.6) * 0.06;
        player.group.position.y = Math.sin(t * 1.6) * 0.015;
      }
      for (const idle of idles) {
        idle.obj.position.y = idle.baseY + Math.sin(t * 1.8 + idle.phase) * 0.03;
        if (idle.tail) idle.tail.rotation.y = Math.sin(t * 7 + idle.phase) * 0.55;
      }
      flames.forEach((f, i) => {
        const s = 1 + Math.sin(t * 9 + i * 2.1) * 0.16;
        f.scale.set(1, s, 1);
        f.rotation.y = t * (1.4 + i * 0.5);
      });
      fireLight.intensity = 26 + Math.sin(t * 11) * 5 + Math.sin(t * 23) * 3;
      if (snow) {
        const pos = snow.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) - dt * 1.1;
          if (y < 0) y = 14;
          pos.setY(i, y);
        }
        pos.needsUpdate = true;
      }

      // third-person follow camera. Phone-width canvas: pull back and
      // up, and look past the avatar so the yard (not her back) fills
      // the frame and the HUD does not sit on the fire pit.
      const narrow = camera.aspect < 1;
      const camDist = narrow ? 14 : 10.5, camHeight = narrow ? 9.5 : 6.4;
      const desired = new THREE.Vector3(
        p.x + Math.sin(yaw) * camDist,
        camHeight,
        p.z + Math.cos(yaw) * camDist,
      );
      camera.position.lerp(desired, Math.min(1, dt * 4.5));
      camera.lookAt(p.x - Math.sin(yaw) * 2.4, 1.1, p.z - Math.cos(yaw) * 2.4);

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('keydown', onKeyDown);
      el.removeEventListener('keyup', onKeyUp);
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => x.dispose());
        else if (m) {
          const sm = m as THREE.SpriteMaterial;
          if (sm.map) sm.map.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
      mount.removeChild(el);
    };
    // Scene built once per mount; colour/state read at build time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="rounded-3xl overflow-hidden border-2 border-stone-800 shadow-md bg-[#0b1e3f]">
      <div className="relative">
        <div ref={mountRef} className="h-[520px] max-h-[72vh] w-full" />
        {/* HUD: today's mission first, points chips, flat toggle */}
        <div className="pointer-events-none absolute inset-x-0 top-0 p-3 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="rounded-2xl bg-black/55 text-white px-3 py-2 max-w-[78%]">
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-teal-300">
                Do this first · {holiday.title}
              </div>
              <p className="text-sm font-semibold leading-snug">
                {nextMission ? nextMission.text : 'All missions done today. Boredom loses. 🎉'}
              </p>
              <p className="text-[11px] text-white/70 mt-0.5">
                Day {arcDay(state) + 1} of your arc · Color {Math.round(c * 100)}% · Boredom=Death
              </p>
            </div>
            <button onClick={onFlat}
              className="pointer-events-auto shrink-0 rounded-xl bg-white/90 text-stone-800 text-[11px] font-black uppercase tracking-wide px-3 py-2 shadow">
              Flat mode
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-code font-bold text-white">
            <span className="rounded-full bg-black/55 px-2.5 py-1">🎟 {state.tickets}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">XP {state.xp}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">🔩 {state.bolts}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">device-local tallies</span>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
          <p className="mx-auto w-fit rounded-full bg-black/55 text-white text-[11px] font-semibold px-3 py-1.5 text-center">
            Tap a spot to walk · tap a resident, home, board or table to visit · drag to look around
          </p>
        </div>
      </div>
      <p className="bg-[#02142e] text-teal-100 text-center text-sm font-serif-display italic px-4 py-2.5">
        This is not a productivity system. It is a mirror. Go do the thing.
      </p>
    </section>
  );
};
