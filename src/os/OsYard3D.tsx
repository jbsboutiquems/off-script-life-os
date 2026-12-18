import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { getHolidayForDate } from '../data/holidays';
import { localDateKey } from '../lib/dates';
import { arcDay, colorLevel, type OsState } from './osState';
import { EARNED_ITEMS } from './AvatarCreator';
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
 *
 * Phase 2 (Dec 18 2026, Amber: "Keep building on the branch"):
 * resident dialogue + walk-up prompts, Find Snoopster hiding in the
 * yard itself (one awarded find/day, same award as the courtyard
 * game), daily scavenger props (5/day, seeded by date, +5 XP each,
 * set bonus), mission-board next-mission marker, fire-pit smoke.
 * Defaults consistent with v1; nothing here merges/pushes itself.
 *
 * Phase 3 (Dec 18 2026, Amber: "Build next phase"): residents wander
 * short waypoint loops (dogs trot, JB rolls, the Optimizer patrols
 * the north edge; they pause when you walk up, talk, or hunt),
 * fireflies whose density follows the colour level, earnable unlock
 * celebrations at the changing station (cloak at the cloak stand),
 * a daily date-stone marker with mission pips, and January/February
 * gates on the north fence (visual only; they open on their dates).
 */

export type YardAction = Resident | 'avatar' | 'board' | 'games' | 'leaderboard';

interface Props {
  state: OsState;
  onAction: (a: YardAction) => void;
  /** Snoopster found hiding in the yard (awarded once/day in osState). */
  onYardFind: () => void;
  /** One of today's scavenger props collected (itemId, set size). */
  onCollectScavenger: (itemId: string, total: number) => void;
  onFlat: () => void;
  onWebGLFail: () => void;
}

type Talker = Resident | 'optimizer';

const TALKERS: Record<Talker, { name: string; role: string; lines: string[] }> = {
  ambo: {
    name: 'Ambo', role: 'Soul questions · side quest',
    lines: [
      'You showed up. That is the whole system. Everything after this is decoration.',
      'One small real thing today beats a perfect plan you abandon by Thursday.',
      'The board has your missions. I have the questions you keep dodging.',
      'Boredom is the villain. We are not feeding it today.',
    ],
  },
  snoopster: {
    name: 'Snoopster', role: 'Greeter · nose work',
    lines: [
      '(tail wagging at professional speed) You came back. Best part of the day. Again.',
      '(nose up) Something interesting happened here. Probably a snack. Investigating.',
      '(one ear up, one flopped) I hid something. Or I am about to. Hard to say.',
      '(spins once) That was the whole trick. Tips accepted in treats.',
    ],
  },
  jb: {
    name: 'JB', role: 'Shopkeep · ramp home',
    lines: [
      'Shop is open. Browsing is free, opinions are extra.',
      'You want the thing or the version of the thing? Choose like you mean it.',
      'I mind the shop, the jukebox minds the mood. We run a tight yard.',
      'No rush. The good stuff is not going anywhere. Neither am I.',
    ],
  },
  leia: {
    name: 'Leia', role: 'Mystic · the deck',
    lines: [
      '(ears up, ancient wisdom loading) The deck already knows. Come see.',
      '(stares at the moon like it owes her money) Your sky is doing something tonight.',
      '(small dog, enormous authority) Pull a card. Argue with it later.',
      '(tail thump) The stars are not instructions. They are company.',
    ],
  },
  optimizer: {
    name: 'The Optimizer', role: 'Big Plan · colour drain',
    lines: [
      'Have you considered doing more today? All of it? At once?',
      'A colourless yard is an efficient yard. Grey is just focus.',
      'Rest is unscheduled. I have filed a complaint.',
      'Your one small thing is noted. It is not enough. It is never enough.',
    ],
  },
};

/** Daily scavenger set: five props, spots reshuffled by date seed. */
const SCAVENGER = [
  { id: 'brass-key', name: 'Brass key' },
  { id: 'lost-ticket', name: 'Lost ticket' },
  { id: 'yard-bolt', name: 'Yard bolt' },
  { id: 'fallen-star', name: 'Fallen star' },
  { id: 'tin-heart', name: 'Tin heart' },
] as const;

function dateSeed(key: string) {
  let s = 0;
  for (const ch of key) s = (s * 31 + ch.charCodeAt(0)) % 4294967296;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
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
  // Legs pivot at the hip so the trot can swing them (Phase 3).
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[-0.14, 0.22], [0.14, 0.22], [-0.14, -0.24], [0.14, -0.24]] as const) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.34, z);
    leg.add(cyl(0.05, 0.045, 0.34, coat, 0, -0.17, 0, 6));
    legs.push(leg);
    g.add(leg);
  }
  g.scale.setScalar(o.scale ?? 1);
  return { group: g, tail, legs };
}

export const OsYard3D: React.FC<Props> = ({ state, onAction, onYardFind, onCollectScavenger, onFlat, onWebGLFail }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const yardFindRef = useRef(onYardFind);
  yardFindRef.current = onYardFind;
  const collectRef = useRef(onCollectScavenger);
  collectRef.current = onCollectScavenger;
  const stateRef = useRef(state);
  stateRef.current = state;

  // Phase 2 overlay state (dialogue / prompt / toast / hunt / scavenger).
  const [dialogue, setDialogue] = useState<{ who: Talker; line: string } | null>(null);
  const [prompt, setPrompt] = useState<Talker | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [hunting, setHunting] = useState(false);
  const [scavFound, setScavFound] = useState<string[]>(() =>
    state.scavengerDate === localDateKey() ? state.scavengerFound : []);
  const dialogueRef = useRef(dialogue);
  dialogueRef.current = dialogue;
  const promptRef = useRef<Talker | null>(null);
  const huntingRef = useRef(false);
  const scavFoundRef = useRef(scavFound);
  scavFoundRef.current = scavFound;
  const talkCountRef = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const huntApiRef = useRef<{ start: () => void; giveUp: () => void } | null>(null);
  // Phase 3: earnable celebration burst + daily-marker pip updates,
  // wired into the scene closure once it mounts.
  const celebrateRef = useRef<((where: 'mirror' | 'cloak') => void) | null>(null);
  const markerApiRef = useRef<((doneCount: number) => void) | null>(null);
  const celebratedRef = useRef<string[] | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4200);
  }, []);
  const openDialogue = useCallback((who: Talker) => {
    const lines = TALKERS[who].lines;
    const day = Math.floor(Date.now() / 86400000);
    const line = lines[(day + talkCountRef.current++) % lines.length];
    setPrompt(null);
    promptRef.current = null;
    setDialogue({ who, line });
  }, []);
  const openDialogueRef = useRef(openDialogue);
  openDialogueRef.current = openDialogue;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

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
    const markInteractive = (obj: THREE.Object3D, action: YardAction, label: string, labelY: number, talk?: Talker) => {
      obj.userData.action = action;
      obj.traverse((child) => { child.userData.action = action; if (talk) child.userData.talk = talk; });
      if (talk) obj.userData.talk = talk;
      const s = labelSprite(label);
      s.position.y = labelY;
      obj.add(s);
      interactives.push(obj);
      return s;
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
    // Fire-pit smoke (ambient life, Phase 2): soft points drifting up.
    const smokeN = 26, smokePos = new Float32Array(smokeN * 3);
    for (let i = 0; i < smokeN; i++) {
      smokePos[i * 3] = (Math.random() - 0.5) * 0.5;
      smokePos[i * 3 + 1] = 1.4 + Math.random() * 4.2;
      smokePos[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
    const smoke = new THREE.Points(smokeGeo,
      new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.42, transparent: true, opacity: 0.32, depthWrite: false }));
    scene.add(smoke);

    // Fireflies (Phase 3 ambient life): one cheap Points cloud.
    // Density + brightness follow the colour level — as Big Plan's
    // drain lifts, the yard literally lights up with life.
    const flyN = 90;
    const flyBase = new Float32Array(flyN * 3);
    const flyPhase = new Float32Array(flyN);
    for (let i = 0; i < flyN; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.6 + Math.random() * 10.6;
      flyBase[i * 3] = Math.cos(a) * r;
      flyBase[i * 3 + 1] = 0.45 + Math.random() * 2.1;
      flyBase[i * 3 + 2] = Math.sin(a) * r;
      flyPhase[i] = Math.random() * Math.PI * 2;
    }
    const flyGeo = new THREE.BufferGeometry();
    flyGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flyBase), 3));
    flyGeo.setDrawRange(0, Math.floor(14 + colour * (flyN - 14)));
    const fireflies = new THREE.Points(flyGeo,
      new THREE.PointsMaterial({ color: 0xfde68a, size: 0.15, transparent: true, opacity: 0.3 + colour * 0.6, depthWrite: false }));
    scene.add(fireflies);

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
      markInteractive(home, h.id, h.name, 6.1, h.id);
    }

    // ---- mission board by the fire pit ----
    const board = new THREE.Group();
    board.position.set(3.1, 0, 3.1);
    board.lookAt(0, 0, 6);
    const woodM = mat('#7c4a21');
    board.add(box(0.16, 2.0, 0.16, woodM, -0.85, 1.0, 0), box(0.16, 2.0, 0.16, woodM, 0.85, 1.0, 0));
    board.add(box(2.15, 1.45, 0.12, mat('#92400e'), 0, 1.75, 0));
    // Papers mirror today's slots: done = greyed, next = glowing.
    const boardHoliday = getHolidayForDate(localDateKey());
    const boardSlots = [
      { id: 'A1', text: boardHoliday.adventures[0] },
      { id: 'A2', text: boardHoliday.adventures[1] },
      { id: 'Q1', text: boardHoliday.whoIsThisSoul[0] },
      { id: 'Q2', text: boardHoliday.whoIsThisSoul[1] },
    ].filter((s) => s.text);
    const boardDone = stateRef.current.missions[localDateKey()] ?? [];
    const nextSlot = boardSlots.find((s) => !boardDone.includes(s.id));
    const paperCols = ['#ffffff', '#fbcfe8', '#99f6e4', '#fde68a'];
    boardSlots.forEach((slot, i) => {
      const isDone = boardDone.includes(slot.id);
      const isNext = nextSlot?.id === slot.id;
      const paperM = isDone ? mat('#9ca3af') : isNext ? glow(paperCols[i % 4], 0.9) : mat(paperCols[i % 4]);
      board.add(box(0.42, 0.55, 0.04, paperM, -0.72 + i * 0.48, 1.8, 0.09));
    });
    board.add(box(2.3, 0.14, 0.3, mat('#5b3a1a'), 0, 2.55, 0));
    // Bouncing marker over the board while missions remain today.
    let boardMarker: THREE.Sprite | null = null;
    if (nextSlot) {
      boardMarker = labelSprite('!', 'rgba(240,20,87,0.92)');
      boardMarker.position.set(0, 3.15, 0);
      boardMarker.scale.multiplyScalar(0.62);
      board.add(boardMarker);
    }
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

    // ---- daily marker: the date stone (Phase 3) ----
    // A plinth with today's date and four mission pips (lit = done).
    // Tapping it opens the mission board below, same as the board.
    const marker = new THREE.Group();
    marker.position.set(-1.7, 0, 4.9);
    marker.lookAt(0, 0, 9);
    marker.add(cyl(0.55, 0.72, 0.85, mat('#475569'), 0, 0.42, 0, 9));
    marker.add(cyl(0.62, 0.62, 0.12, mat('#334155'), 0, 0.9, 0, 9));
    const markerStar = signFor('ambo', '#f01457');
    markerStar.scale.setScalar(0.42);
    markerStar.position.set(0, 1.45, 0);
    marker.add(markerStar);
    const pipLit = glow('#2dd4bf', 1.5);
    const pipDark = mat('#1f2937');
    const pips: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const pip = ball(0.11, pipDark, -0.42 + i * 0.28, 0.98, 0.5);
      pips.push(pip);
      marker.add(pip);
    }
    const setMarkerPips = (doneCount: number) => {
      pips.forEach((pip, i) => { pip.material = i < doneCount ? pipLit : pipDark; });
    };
    setMarkerPips((stateRef.current.missions[localDateKey()] ?? []).length);
    markerApiRef.current = setMarkerPips;
    scene.add(marker);
    colliders.push({ x: -1.7, z: 4.9, r: 0.85 });
    const todayLabel = new Date(localDateKey() + 'T00:00:00')
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const markerLabel = markInteractive(marker, 'board', `Today · ${todayLabel}`, 2.05);
    markerLabel.scale.multiplyScalar(0.82);

    // ---- January / February gates (Phase 3, visual only) ----
    // Archways on the north fence. Closed panels + "opens" sign until
    // their date, then panels swing open and the sign glows warm.
    // They never lock content — the yard stays fully walkable.
    const gateDefs = [
      { id: 'jan', label: 'January gate', word: 'UNRAVEL', opens: '2027-01-01', opensLabel: 'Jan 1', x: -4.6, post: '#ea4798', sign: '#007d7a' },
      { id: 'feb', label: 'February gate', word: 'FERAL', opens: '2027-02-01', opensLabel: 'Feb 1', x: 4.6, post: '#007d7a', sign: '#ea4798' },
    ] as const;
    for (const gd of gateDefs) {
      const open = localDateKey() >= gd.opens;
      const gate = new THREE.Group();
      gate.position.set(gd.x, 0, -14.1);
      const postM = dress(mat(gd.post));
      gate.add(box(0.34, 3.3, 0.34, postM, -1.35, 1.65, 0), box(0.34, 3.3, 0.34, postM, 1.35, 1.65, 0));
      gate.add(ball(0.24, glow(gd.sign, 1.3), -1.35, 3.45, 0), ball(0.24, glow(gd.sign, 1.3), 1.35, 3.45, 0));
      gate.add(box(3.4, 0.42, 0.3, postM, 0, 3.25, 0));
      const signSprite = labelSprite(
        open ? `${gd.word} · open` : `${gd.word} · opens ${gd.opensLabel}`,
        open ? 'rgba(0,125,122,0.9)' : 'rgba(2,20,46,0.85)');
      signSprite.scale.multiplyScalar(0.78);
      signSprite.position.set(0, 2.72, 0.25);
      gate.add(signSprite);
      // Two barred panels; open gates swing them wide.
      for (const side of [-1, 1] as const) {
        const hinge = new THREE.Group();
        hinge.position.set(side * 1.2, 0, 0);
        const panelM = dress(mat('#5b3a1a'));
        for (let b = 0; b < 4; b++) {
          hinge.add(box(0.09, 2.1, 0.09, panelM, -side * (0.18 + b * 0.3), 1.15, 0));
        }
        hinge.add(box(1.15, 0.12, 0.1, panelM, -side * 0.6, 2.05, 0));
        hinge.add(box(1.15, 0.12, 0.1, panelM, -side * 0.6, 0.35, 0));
        if (open) hinge.rotation.y = side * 1.9;
        gate.add(hinge);
      }
      const gateLabel = labelSprite(gd.label);
      gateLabel.position.y = 4.05;
      gate.add(gateLabel);
      gate.traverse((child) => {
        child.userData.gate = gd.id;
        child.userData.gateMsg = open
          ? `${gd.label} is open — ${gd.word} is here.`
          : `${gd.label} opens ${gd.opensLabel}. ${gd.word} is loading…`;
      });
      scene.add(gate);
      colliders.push({ x: gd.x, z: -14.1, r: 1.15 });
      interactives.push(gate);
    }

    // ---- earnable unlock celebration (Phase 3) ----
    // One reusable confetti burst. Fires at the changing station when
    // a new earnable lands (the Optimizer's cloak bursts at its stand).
    const burstN = 150;
    const burstPos = new Float32Array(burstN * 3);
    const burstCol = new Float32Array(burstN * 3);
    const burstVel = new Float32Array(burstN * 3);
    const burstPalette = ['#f01457', '#007d7a', '#fbbf24', '#6d28d9', '#22d3ee', '#ffffff']
      .map((c) => new THREE.Color(c));
    for (let i = 0; i < burstN; i++) {
      const col = burstPalette[i % burstPalette.length];
      burstCol[i * 3] = col.r; burstCol[i * 3 + 1] = col.g; burstCol[i * 3 + 2] = col.b;
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
    burstGeo.setAttribute('color', new THREE.BufferAttribute(burstCol, 3));
    const burstMat = new THREE.PointsMaterial({ size: 0.17, vertexColors: true, transparent: true, opacity: 0, depthWrite: false });
    const burst = new THREE.Points(burstGeo, burstMat);
    burst.visible = false;
    burst.frustumCulled = false;
    scene.add(burst);
    let burstLife = 0;
    celebrateRef.current = (where) => {
      const [ox, oz] = where === 'cloak' ? [6.4, 0] : [-3.2, 6.2];
      for (let i = 0; i < burstN; i++) {
        burstPos[i * 3] = ox; burstPos[i * 3 + 1] = 1.9; burstPos[i * 3 + 2] = oz;
        const a = Math.random() * Math.PI * 2;
        const spread = 0.6 + Math.random() * 2.2;
        burstVel[i * 3] = Math.cos(a) * spread;
        burstVel[i * 3 + 1] = 2.6 + Math.random() * 3.2;
        burstVel[i * 3 + 2] = Math.sin(a) * spread;
      }
      (burstGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      burstLife = 2.4;
      burst.visible = true;
      burstMat.opacity = 1;
    };

    // ---- daily scavenger props (Phase 2) ----
    // Five glowing props; which spot each takes reshuffles by date.
    const scavSpots: [number, number][] = [
      [-4.6, 3.4], [4.8, 2.6], [-2.8, -6.8], [7.2, -3.4],
      [-7.4, -3.2], [2.6, 7.6], [-10.6, 4.6], [10.8, 4.2],
    ];
    const rnd = dateSeed(localDateKey());
    const shuffledSpots = [...scavSpots];
    for (let i = shuffledSpots.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [shuffledSpots[i], shuffledSpots[j]] = [shuffledSpots[j], shuffledSpots[i]];
    }
    const scavPropFor = (id: string): THREE.Group => {
      const g = new THREE.Group();
      if (id === 'brass-key') {
        const m = glow('#fbbf24', 1.1);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 7, 14), m);
        ring.position.y = 0.22;
        g.add(ring, box(0.09, 0.5, 0.09, m, 0, -0.16, 0), box(0.2, 0.09, 0.09, m, 0.1, -0.34, 0));
      } else if (id === 'lost-ticket') {
        const t = box(0.62, 0.36, 0.05, glow('#f01457', 0.9));
        t.rotation.z = -0.35;
        g.add(t, box(0.62, 0.09, 0.06, glow('#ffffff', 0.7), 0, 0.02, 0));
      } else if (id === 'yard-bolt') {
        const m = mat('#d1d5db', { metalness: 0.65, roughness: 0.3 });
        g.add(cyl(0.2, 0.2, 0.18, m, 0, 0.16, 0, 6), cyl(0.09, 0.09, 0.42, m, 0, -0.14, 0, 8));
      } else if (id === 'fallen-star') {
        const shape = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 0.38 : 0.17;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const px = Math.cos(a) * r, py = Math.sin(a) * r;
          if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
        }
        shape.closePath();
        const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }), glow('#fde68a', 1.4));
        star.position.z = -0.06;
        g.add(star);
      } else {
        const m = glow('#ec4899', 1.0);
        const point = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.55, 10), m);
        point.rotation.x = Math.PI;
        point.position.y = -0.12;
        g.add(ball(0.19, m, -0.16, 0.14, 0), ball(0.19, m, 0.16, 0.14, 0), point);
      }
      const halo = labelSprite('?', 'rgba(2,20,46,0.75)', '#fde68a');
      halo.scale.multiplyScalar(0.42);
      halo.position.y = 0.72;
      g.add(halo);
      return g;
    };
    type ScavProp = { id: string; name: string; group: THREE.Group; baseY: number; phase: number; taken: boolean };
    const scavProps: ScavProp[] = SCAVENGER.map((item, i) => {
      const [x, z] = shuffledSpots[i];
      const group = scavPropFor(item.id);
      group.position.set(x, 0.75, z);
      const taken = scavFoundRef.current.includes(item.id);
      group.visible = !taken;
      group.traverse((child) => { child.userData.collect = item.id; });
      group.userData.collect = item.id;
      scene.add(group);
      interactives.push(group);
      return { id: item.id, name: item.name, group, baseY: 0.75, phase: i * 1.37, taken };
    });
    const collectProp = (id: string) => {
      const prop = scavProps.find((p) => p.id === id);
      if (!prop || prop.taken) return;
      prop.taken = true;
      prop.group.visible = false;
      const next = [...scavFoundRef.current, id];
      scavFoundRef.current = next;
      setScavFound(next);
      collectRef.current(id, SCAVENGER.length);
      showToastRef.current(next.length >= SCAVENGER.length
        ? `${prop.name} — set complete! +5 XP · +1 ticket · +10 bolts 🎉`
        : `${prop.name} collected · +5 XP · ${next.length}/${SCAVENGER.length} today`);
    };

    // ---- residents (dressed, never fade) ----
    const placeResident = <B extends { group: THREE.Group }>(
      built: B,
      x: number, z: number, action: Resident, label: string, labelY: number,
    ) => {
      built.group.position.set(x, 0, z);
      built.group.lookAt(0, 0, 0);
      scene.add(built.group);
      const collider = { x, z, r: 0.55 };
      colliders.push(collider);
      const labelSpriteObj = markInteractive(built.group, action, label, labelY, action);
      return { group: built.group, collider, label: labelSpriteObj, built };
    };
    const amboR = placeResident(human({ skin: '#f1c27d', hair: '#f01457', streak: '#007d7a', top: '#15803d', bottom: '#1e3a8a', bun: true }),
      -5.9, -5.9, 'ambo', 'Ambo', 2.75);
    const snoopsterHome = { x: 5.9, z: -5.9 };
    const snoopster = placeResident(dog({ coat: '#ffffff', collar: '#007d7a' }),
      snoopsterHome.x, snoopsterHome.z, 'snoopster', 'Snoopster', 1.55);
    snoopster.group.traverse((child) => { child.userData.isSnoopsterBody = true; });
    const leiaR = placeResident(dog({ coat: '#d9a05b', collar: '#f01457', scale: 1.12 }), -5.9, 5.9, 'leia', 'Leia', 1.65);
    // JB in his wheelchair, red cap + shirt, gold chain
    const jb = human({ skin: '#e8b88a', hair: '#9ca3af', beard: '#9ca3af', top: '#dc2626', bottom: '#374151', cap: '#dc2626' });
    jb.legL.rotation.x = -1.35; jb.legR.rotation.x = -1.35;
    jb.group.children.forEach((ch) => { if (ch !== jb.legL && ch !== jb.legR) ch.position.y -= 0.42; });
    const chair = new THREE.Group();
    const chairM = mat('#111827'), chromeM = mat('#9ca3af', { metalness: 0.6, roughness: 0.35 });
    const jbWheels: THREE.Group[] = [];
    for (const sx of [-0.42, 0.42]) {
      // Wheel in a pivot group with spokes so rolling reads (Phase 3).
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.42, -0.12);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 20), chairM);
      wheel.rotation.y = Math.PI / 2;
      pivot.add(wheel, box(0.05, 0.8, 0.05, chromeM), box(0.05, 0.05, 0.8, chromeM));
      jbWheels.push(pivot);
      chair.add(pivot, ball(0.09, chromeM, sx, 0.42, -0.12));
      chair.add(ball(0.13, chairM, sx * 0.8, 0.13, 0.42));
    }
    chair.add(box(0.78, 0.1, 0.7, chairM, 0, 0.62, 0), box(0.78, 0.85, 0.1, chairM, 0, 1.05, -0.36));
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 16), glow('#fbbf24', 0.9));
    chain.position.set(0, 1.12, 0.2); chain.rotation.x = 0.5;
    chair.add(chain);
    jb.group.add(chair);
    const jbR = placeResident(jb, 5.9, 5.9, 'jb', 'JB', 2.35);
    // The Optimizer: grey, evil cape, north edge. Presence thins as colour returns.
    const optimizer = human({ skin: '#cbd5e1', hair: '#475569', top: '#334155', bottom: '#1e293b', cape: '#111827' });
    optimizer.group.position.set(0, 0, -12.6);
    optimizer.group.lookAt(0, 0, 0);
    optimizer.group.scale.setScalar(1.18);
    scene.add(optimizer.group);
    // Talkable (dialogue only, no door): action value unused for him.
    markInteractive(optimizer.group, 'leaderboard', 'The Optimizer', 2.9, 'optimizer');
    const optimizerCollider = { x: 0, z: -12.6, r: 0.7 };
    colliders.push(optimizerCollider);

    // ---- resident wandering (Phase 3) ----
    // Short waypoint loops near each home + fire pit + one shared
    // spot, slow stroll, pause/idle at each stop, face travel (or
    // the fire / you while paused). They stop and greet you when
    // you walk up, while you walk over to talk, or during dialogue;
    // Snoopster never wanders while hiding. Cheap: five movers,
    // straight lines, no pathfinding.
    type Wanderer = {
      who: Talker; kind: 'human' | 'dog' | 'jb' | 'optimizer';
      group: THREE.Group; collider: { x: number; z: number; r: number };
      route: [number, number][]; next: number; speed: number;
      mode: 'pause' | 'walk'; timer: number; phase: number; anim: number;
      limbs?: { legL: THREE.Group; legR: THREE.Group; armL: THREE.Group; armR: THREE.Group };
      tail?: THREE.Group; legs?: THREE.Group[]; wheels?: THREE.Group[];
    };
    const wanderers: Wanderer[] = [
      { who: 'ambo', kind: 'human', group: amboR.group, collider: amboR.collider, limbs: amboR.built,
        route: [[-5.9, -5.9], [-3.2, -3.2], [-6.4, -2.0], [-3.2, -3.2]], next: 1, speed: 0.55,
        mode: 'pause', timer: 1.2, phase: 0.4, anim: 0 },
      { who: 'snoopster', kind: 'dog', group: snoopster.group, collider: snoopster.collider,
        tail: snoopster.built.tail, legs: snoopster.built.legs,
        route: [[5.9, -5.9], [3.2, -3.2], [5.1, -1.8], [3.4, -0.6], [5.1, -1.8]], next: 1, speed: 0.9,
        mode: 'pause', timer: 2.6, phase: 1.7, anim: 0 },
      { who: 'leia', kind: 'dog', group: leiaR.group, collider: leiaR.collider,
        tail: leiaR.built.tail, legs: leiaR.built.legs,
        route: [[-5.9, 5.9], [-3.2, 3.2], [-6.4, 2.0], [-4.7, 6.4]], next: 1, speed: 0.8,
        mode: 'pause', timer: 3.8, phase: 3.1, anim: 0 },
      { who: 'jb', kind: 'jb', group: jbR.group, collider: jbR.collider, limbs: jbR.built, wheels: jbWheels,
        route: [[5.9, 5.9], [4.7, 4.0], [5.1, 1.8], [3.4, 0.6], [5.1, 1.8]], next: 1, speed: 0.5,
        mode: 'pause', timer: 4.6, phase: 4.4, anim: 0 },
      { who: 'optimizer', kind: 'optimizer', group: optimizer.group, collider: optimizerCollider, limbs: optimizer,
        route: [[0, -12.6], [-3.4, -12.4], [0, -12.6], [3.4, -12.4]], next: 1, speed: 0.34,
        mode: 'pause', timer: 2.0, phase: 2.0, anim: 0 },
    ];
    const snoopsterWander = wanderers[1];

    // ---- Find Snoopster in the yard (Phase 2) ----
    // Hiding spots: behind homes, pines, fence corners, board, table,
    // benches. Label hidden while hiding (it would give him away).
    const hideSpots: [number, number][] = [
      [-10.9, -10.9], [10.9, -10.9], [10.9, 10.9], [-10.9, 10.9],
      [-12.4, -4.6], [12.4, -5.6], [1.8, -12.9], [-6.2, -11.6],
      [4.4, 4.6], [-7.9, 1.6], [7.9, 1.4], [-1.9, 12.6],
    ];
    let lastHide = -1;
    const returnSnoopsterHome = () => {
      snoopster.group.position.set(snoopsterHome.x, 0, snoopsterHome.z);
      snoopster.group.lookAt(0, 0, 0);
      snoopster.collider.x = snoopsterHome.x;
      snoopster.collider.z = snoopsterHome.z;
      snoopster.label.visible = true;
    };
    const startHunt = () => {
      if (huntingRef.current) return;
      let idx = Math.floor(Math.random() * hideSpots.length);
      if (idx === lastHide) idx = (idx + 1) % hideSpots.length;
      lastHide = idx;
      const [x, z] = hideSpots[idx];
      snoopster.group.position.set(x, 0, z);
      snoopster.group.rotation.y = Math.random() * Math.PI * 2;
      snoopster.collider.x = x;
      snoopster.collider.z = z;
      snoopster.label.visible = false;
      snoopsterWander.mode = 'pause'; // hidden means stays hidden
      huntingRef.current = true;
      setHunting(true);
      showToastRef.current('Snoopster is hiding in the yard. No timer — he loves this.');
    };
    const finishHunt = (found: boolean) => {
      if (!huntingRef.current) return;
      huntingRef.current = false;
      setHunting(false);
      returnSnoopsterHome();
      snoopsterWander.mode = 'pause';
      snoopsterWander.timer = 2.5;
      snoopsterWander.next = 1;
      if (!found) {
        showToastRef.current('He wins this round. He is very pleased with himself.');
        return;
      }
      const eligible = stateRef.current.yardFindDate !== localDateKey();
      if (eligible) yardFindRef.current();
      showToastRef.current(eligible
        ? 'Found him! +1 ticket · +20 XP · +10 bolts 🎉'
        : 'Found him! Today\'s yard find is already claimed — this one was for bragging rights.');
    };
    huntApiRef.current = { start: startHunt, giveUp: () => finishHunt(false) };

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
    type Pending =
      | { kind: 'action'; action: YardAction }
      | { kind: 'talk'; who: Talker }
      | { kind: 'found' }
      | { kind: 'collect'; id: string }
      | { kind: 'toast'; msg: string };
    let pending: Pending | null = null;
    const runPending = (p: Pending) => {
      if (p.kind === 'action') actionRef.current(p.action);
      else if (p.kind === 'talk') openDialogueRef.current(p.who);
      else if (p.kind === 'found') finishHunt(true);
      else if (p.kind === 'toast') showToastRef.current(p.msg);
      else collectProp(p.id);
    };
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
      const talk = hit.object.userData.talk as Talker | undefined;
      const collect = hit.object.userData.collect as string | undefined;
      const gateMsg = hit.object.userData.gateMsg as string | undefined;
      if (action || collect || gateMsg) {
        // Walk to a spot in front of the thing, then talk/open/collect.
        const objPos = new THREE.Vector3();
        let root: THREE.Object3D = hit.object;
        while (root.parent && root.parent !== scene) root = root.parent;
        root.getWorldPosition(objPos);
        const toPlayer = player.group.position.clone().sub(objPos).setY(0);
        const dist = Math.max(toPlayer.length(), 0.001);
        const isResident = talk !== undefined && talk !== 'optimizer';
        const stop = collect ? 1.1 : isResident || talk === 'optimizer' ? 1.6 : 2.3;
        let next: Pending;
        if (gateMsg) next = { kind: 'toast', msg: gateMsg };
        else if (collect) next = { kind: 'collect', id: collect };
        else if (huntingRef.current && talk === 'snoopster') {
          if (!hit.object.userData.isSnoopsterBody) {
            showToastRef.current('He is not home. He is hiding somewhere in the yard.');
            return;
          }
          next = { kind: 'found' };
        } else if (talk) next = { kind: 'talk', who: talk };
        else next = { kind: 'action', action: action! };
        target = objPos.clone().add(toPlayer.normalize().multiplyScalar(Math.min(stop, dist)));
        target.y = 0;
        pending = next;
        if (dist <= stop + 0.4) {
          pending = null;
          target = null;
          runPending(next);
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
    let frameCount = 0;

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
          if (pending) { const p = pending; pending = null; runPending(p); }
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
      // Resident wandering (Phase 3). Pause to greet: dialogue open,
      // player walking over to talk, or player standing close.
      // Snoopster hidden = frozen (tail still wags; he can't help it).
      const turnToward = (obj: THREE.Object3D, wantYaw: number, rate: number) => {
        let dy = wantYaw - obj.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        obj.rotation.y += dy * Math.min(1, dt * rate);
      };
      for (const w of wanderers) {
        const g = w.group;
        if (w.who === 'snoopster' && huntingRef.current) {
          if (w.tail) w.tail.rotation.y = Math.sin(t * 7 + w.phase) * 0.55;
          continue;
        }
        const distToPlayer = Math.hypot(p.x - g.position.x, p.z - g.position.z);
        const greeting = dialogueRef.current?.who === w.who
          || (pending?.kind === 'talk' && pending.who === w.who)
          || distToPlayer < 3.0;
        let moving = false;
        if (!greeting && w.mode === 'pause') {
          w.timer -= dt;
          if (w.timer <= 0) w.mode = 'walk';
        }
        if (!greeting && w.mode === 'walk') {
          const [tx, tz] = w.route[w.next];
          const dx = tx - g.position.x, dz = tz - g.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.16) {
            w.mode = 'pause';
            w.timer = 2.5 + Math.random() * 3.5;
            w.next = (w.next + 1) % w.route.length;
          } else {
            const step = Math.min(w.speed * dt, dist);
            g.position.x += (dx / dist) * step;
            g.position.z += (dz / dist) * step;
            turnToward(g, Math.atan2(dx, dz), 5);
            moving = true;
            if (w.wheels) for (const wheel of w.wheels) wheel.rotation.x += step / 0.42;
          }
        }
        if (greeting) {
          turnToward(g, Math.atan2(p.x - g.position.x, p.z - g.position.z), 6);
        } else if (w.mode === 'pause') {
          turnToward(g, Math.atan2(-g.position.x, -g.position.z), 2.5); // face the fire
        }
        w.collider.x = g.position.x;
        w.collider.z = g.position.z;
        // Animation: stroll swing / trot / roll-push / glide, else breathe.
        if (moving) {
          w.anim += dt * (w.kind === 'dog' ? 11 : 6.5);
          const s = Math.sin(w.anim);
          if (w.kind === 'dog') {
            g.position.y = Math.abs(Math.sin(w.anim)) * 0.055;
            g.rotation.x = Math.sin(w.anim) * 0.05;
            if (w.legs) {
              w.legs[0].rotation.x = s * 0.7; w.legs[3].rotation.x = s * 0.7;
              w.legs[1].rotation.x = -s * 0.7; w.legs[2].rotation.x = -s * 0.7;
            }
            if (w.tail) w.tail.rotation.y = Math.sin(t * 11 + w.phase) * 0.65;
          } else if (w.kind === 'jb' && w.limbs) {
            g.position.y = 0;
            w.limbs.armL.rotation.x = s * 0.45 - 0.25;
            w.limbs.armR.rotation.x = s * 0.45 - 0.25;
          } else if (w.limbs) {
            const swing = w.kind === 'optimizer' ? 0.28 : 0.45;
            w.limbs.legL.rotation.x = s * swing;
            w.limbs.legR.rotation.x = -s * swing;
            w.limbs.armL.rotation.x = -s * swing * 0.8;
            w.limbs.armR.rotation.x = s * swing * 0.8;
            g.position.y = w.kind === 'optimizer'
              ? 0.05 + Math.sin(t * 2 + w.phase) * 0.035
              : Math.abs(Math.sin(w.anim)) * 0.045;
          }
        } else {
          g.position.y = (w.kind === 'optimizer' ? 0.05 : 0) + Math.sin(t * 1.8 + w.phase) * 0.025;
          g.rotation.x *= 0.85;
          if (w.legs) for (const leg of w.legs) leg.rotation.x *= 0.85;
          if (w.tail) w.tail.rotation.y = Math.sin(t * 7 + w.phase) * 0.55;
          if (w.limbs) {
            if (w.kind !== 'jb') {
              w.limbs.legL.rotation.x *= 0.85;
              w.limbs.legR.rotation.x *= 0.85;
            }
            w.limbs.armL.rotation.x = Math.sin(t * 1.6 + w.phase) * 0.07;
            w.limbs.armR.rotation.x = -Math.sin(t * 1.6 + w.phase) * 0.07;
          }
        }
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
      // smoke drift, board marker bounce, scavenger bob/spin
      {
        const pos = smoke.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let y = pos.getY(i) + dt * 0.55;
          if (y > 5.8) y = 1.4;
          pos.setY(i, y);
          pos.setX(i, pos.getX(i) + Math.sin(t * 0.9 + i) * dt * 0.12);
        }
        pos.needsUpdate = true;
      }
      if (boardMarker) boardMarker.position.y = 3.15 + Math.abs(Math.sin(t * 3.2)) * 0.28;
      for (const prop of scavProps) {
        if (prop.taken) continue;
        prop.group.position.y = prop.baseY + Math.sin(t * 2.2 + prop.phase) * 0.13;
        prop.group.rotation.y = t * 1.1 + prop.phase;
      }
      // Firefly drift + soft blink (Phase 3).
      {
        const pos = fireflies.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < flyN; i++) {
          const ph = flyPhase[i];
          pos.setXYZ(i,
            flyBase[i * 3] + Math.sin(t * 0.45 + ph) * 0.85,
            flyBase[i * 3 + 1] + Math.sin(t * 0.8 + ph * 1.7) * 0.32,
            flyBase[i * 3 + 2] + Math.cos(t * 0.38 + ph) * 0.85);
        }
        pos.needsUpdate = true;
        (fireflies.material as THREE.PointsMaterial).opacity =
          (0.3 + colour * 0.6) * (0.72 + 0.28 * Math.sin(t * 2.3));
      }
      // Earnable confetti burst physics (Phase 3).
      if (burstLife > 0) {
        burstLife -= dt;
        for (let i = 0; i < burstN; i++) {
          burstVel[i * 3 + 1] -= dt * 4.6; // gentle gravity, confetti not rocks
          burstVel[i * 3] *= 1 - dt * 0.9;
          burstVel[i * 3 + 2] *= 1 - dt * 0.9;
          burstPos[i * 3] += burstVel[i * 3] * dt;
          burstPos[i * 3 + 1] = Math.max(0.06, burstPos[i * 3 + 1] + burstVel[i * 3 + 1] * dt);
          burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
        }
        (burstGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        burstMat.opacity = Math.min(1, burstLife / 0.9);
        if (burstLife <= 0) burst.visible = false;
      }

      // Proximity (throttled): walk-up talk prompt, scavenger pickup,
      // and finding Snoopster by walking up to his hiding spot.
      frameCount++;
      if (frameCount % 10 === 0) {
        // Live positions — residents wander now (Phase 3). Snoopster
        // only prompts when he isn't hiding.
        const spots = wanderers
          .filter((w) => w.who !== 'snoopster' || !huntingRef.current)
          .map((w) => ({ who: w.who, x: w.group.position.x, z: w.group.position.z }));
        let nearest: Talker | null = null;
        let nearestD = 2.7;
        for (const s of spots) {
          const d = Math.hypot(p.x - s.x, p.z - s.z);
          if (d < nearestD) { nearestD = d; nearest = s.who; }
        }
        const wantPrompt = dialogueRef.current ? null : nearest;
        if (wantPrompt !== promptRef.current) {
          promptRef.current = wantPrompt;
          setPrompt(wantPrompt);
        }
        for (const prop of scavProps) {
          if (!prop.taken && Math.hypot(p.x - prop.group.position.x, p.z - prop.group.position.z) < 1.25) {
            collectProp(prop.id);
          }
        }
        if (huntingRef.current &&
            Math.hypot(p.x - snoopster.group.position.x, p.z - snoopster.group.position.z) < 1.8) {
          finishHunt(true);
        }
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
      huntApiRef.current = null;
      celebrateRef.current = null;
      markerApiRef.current = null;
      huntingRef.current = false;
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

  // Earnable unlock moment (Phase 3): when a new item lands in
  // earnedItems — here or elsewhere — celebrate once in the yard.
  // Celebrated ids persist device-locally so it never replays.
  useEffect(() => {
    if (celebratedRef.current === null) {
      try {
        celebratedRef.current = JSON.parse(
          localStorage.getItem('lifeos-os-yard-celebrated-v1') ?? '[]') as string[];
      } catch { celebratedRef.current = []; }
    }
    const fresh = state.earnedItems.filter((id) => !celebratedRef.current!.includes(id));
    if (!fresh.length) return;
    celebratedRef.current = [...celebratedRef.current, ...fresh];
    try {
      localStorage.setItem('lifeos-os-yard-celebrated-v1', JSON.stringify(celebratedRef.current));
    } catch { /* private mode: in-memory ref still prevents replays this mount */ }
    const item = EARNED_ITEMS.find((i) => i.id === fresh[0]);
    const name = item?.name ?? 'A new earnable';
    celebrateRef.current?.(fresh[0] === 'optimizers-cloak' ? 'cloak' : 'mirror');
    showToast(fresh[0] === 'optimizers-cloak'
      ? `🎉 ${name} unlocked! Ambo: "Look at you. Earned, not bought." It's on the cloak stand.`
      : `🎉 ${name} unlocked! Ambo: "Look at you. Earned, not bought." It's waiting at the changing station.`);
  }, [state.earnedItems, showToast]);

  // Keep the date stone's mission pips honest while the yard is open.
  useEffect(() => {
    markerApiRef.current?.(done.length);
  }, [done.length]);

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
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-code font-bold text-white">
            <span className="rounded-full bg-black/55 px-2.5 py-1">🎟 {state.tickets}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">XP {state.xp}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">🔩 {state.bolts}</span>
            <span className="rounded-full bg-black/55 px-2.5 py-1">🧺 scavenger {scavFound.length}/{SCAVENGER.length}</span>
            {hunting ? (
              <button onClick={() => huntApiRef.current?.giveUp()}
                className="pointer-events-auto rounded-full bg-[#f01457] px-2.5 py-1 text-white">
                🔎 He's hiding… give up
              </button>
            ) : (
              <button onClick={() => huntApiRef.current?.start()}
                className="pointer-events-auto rounded-full bg-[#007d7a] px-2.5 py-1 text-white">
                🔎 Find Snoopster
              </button>
            )}
            <span className="rounded-full bg-black/55 px-2.5 py-1">device-local tallies</span>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3 flex flex-col items-center gap-2">
          {toast && (
            <p role="status" className="rounded-2xl bg-[#007d7a] text-white text-[12px] font-bold px-3.5 py-2 text-center shadow-lg max-w-[92%]">
              {toast}
            </p>
          )}
          {prompt && !dialogue && (
            <button onClick={() => openDialogue(prompt)}
              className="pointer-events-auto rounded-full bg-white text-stone-900 text-[12px] font-black px-4 py-2 shadow-lg">
              💬 Talk to {TALKERS[prompt].name}
            </button>
          )}
          {dialogue && (
            <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-[#02142e]/95 border-2 border-teal-300/50 text-white p-4 shadow-xl">
              <div className="text-[10px] font-mono-code font-bold uppercase tracking-widest text-teal-300">
                {TALKERS[dialogue.who].name} · {TALKERS[dialogue.who].role}
              </div>
              <p className="text-[15px] font-semibold leading-snug mt-1">{dialogue.line}</p>
              <div className="flex flex-wrap gap-2 mt-3">
                {dialogue.who !== 'optimizer' && (
                  <button onClick={() => { const who = dialogue.who as Resident; setDialogue(null); onAction(who); }}
                    className="rounded-xl bg-[#f01457] text-white text-[12px] font-black uppercase tracking-wide px-3.5 py-2">
                    Visit {TALKERS[dialogue.who].name} →
                  </button>
                )}
                {dialogue.who === 'snoopster' && !hunting && (
                  <button onClick={() => { setDialogue(null); huntApiRef.current?.start(); }}
                    className="rounded-xl bg-[#007d7a] text-white text-[12px] font-black uppercase tracking-wide px-3.5 py-2">
                    🔎 Hide &amp; seek
                  </button>
                )}
                <button onClick={() => setDialogue(null)}
                  className="rounded-xl bg-white/15 text-white text-[12px] font-black uppercase tracking-wide px-3.5 py-2">
                  Later
                </button>
              </div>
            </div>
          )}
          <p className="mx-auto w-fit rounded-full bg-black/55 text-white text-[11px] font-semibold px-3 py-1.5 text-center">
            Tap to walk · residents talk (they wander — walk up) · ? props are today's scavenger set · date stone + Jan/Feb gates · drag to look
          </p>
        </div>
      </div>
      <p className="bg-[#02142e] text-teal-100 text-center text-sm font-serif-display italic px-4 py-2.5">
        This is not a productivity system. It is a mirror. Go do the thing.
      </p>
    </section>
  );
};
