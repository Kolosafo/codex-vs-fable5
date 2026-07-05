"use client";
// Install: npm install three @types/three

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from "react";
import * as THREE from "three";

/* ────────────────────────── palette & content ────────────────────────── */

const BG = "#050a13";
const BG_HEX = 0x050a13;
const TEAL = "#3ee6d2";
const INK = "#edf6f6";
const MUTED = "#9db4c4";
const FAINT = "#7a8fa0";

const CAM_KEYS: { pos: [number, number, number]; look: [number, number, number] }[] = [
  { pos: [1.9, 3.02, 8.8], look: [-1.05, 2.62, 0] },
  { pos: [-4.9, 1.05, 5.6], look: [0.4, 2.8, -0.4] },
  { pos: [8.2, 4.6, 7.6], look: [-0.8, 1.7, -1.2] },
  { pos: [0.4, 15.5, 2.8], look: [0.05, 0.25, -0.3] },
];

const STEPS = [
  {
    kind: "request" as const,
    num: "01",
    title: "A clinic calls it in",
    body: "Two taps in the Zephyr console — or a plain SMS where bandwidth is thin. The nearest nest confirms stock and seals the cold-chain payload in under four minutes.",
  },
  {
    kind: "launch" as const,
    num: "02",
    title: "The nest responds",
    body: "An autonomous Zephyr lifts into its reserved corridor and cruises at 110 km/h, tracked every second by our operations mesh and national airspace control.",
  },
  {
    kind: "deliver" as const,
    num: "03",
    title: "Delivered, door to door",
    body: "The drone descends over the clinic pad, sets its payload down gently, and climbs for home — a median of 32 minutes from request to handoff.",
  },
];

const STATS = [
  { value: 42600, suffix: "+", label: "Deliveries completed", detail: "Blood, vaccines & essential medicines" },
  { value: 32, suffix: " min", label: "Median delivery time", detail: "From request to handoff" },
  { value: 314, suffix: "", label: "Clinics on the network", detail: "Across six countries" },
];

const REGIONS = [
  { code: "GH", name: "Ghana", status: "Active" as const, meta: "4 nests · 96 clinics" },
  { code: "NG", name: "Nigeria", status: "Active" as const, meta: "6 nests · 122 clinics" },
  { code: "CI", name: "Côte d’Ivoire", status: "Active" as const, meta: "3 nests · 58 clinics" },
  { code: "SN", name: "Senegal", status: "Expanding" as const, meta: "2 nests · 27 clinics" },
  { code: "BJ", name: "Benin", status: "Expanding" as const, meta: "1 nest · 11 clinics" },
  { code: "SL", name: "Sierra Leone", status: "Survey" as const, meta: "Corridor survey · 2027" },
];

const NAV = [
  { id: "how", label: "How it works" },
  { id: "impact", label: "Impact" },
  { id: "coverage", label: "Coverage" },
];

/* ────────────────────────── procedural terrain ────────────────────────── */

function sstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function terrainHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const rolling =
    Math.sin(x * 0.16) * Math.cos(z * 0.19) * 1.15 +
    Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.23 + 0.6) * 0.62 +
    Math.sin(x * 0.09 + 4.2) * Math.sin(z * 0.12 + 2.1) * 0.9;
  const angle = Math.atan2(z, x);
  const rim =
    Math.pow(sstep(21, 33, d), 1.35) *
    (2.9 + 1.4 * Math.sin(angle * 3 + 1.3) + 0.9 * Math.sin(angle * 7 + 0.4));
  return rolling * sstep(2.6, 7.5, d) + rim;
}

/* ────────────────────────── scene construction ──────────────────────────
   Pure builders — only ever invoked from inside useEffect.               */

function buildTerrain(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(84, 84, 66, 66);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color("#0b1524");
  const high = new THREE.Color("#123a43");
  const crest = new THREE.Color("#1e5a52");
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i);
    const wz = -pos.getY(i);
    const h = terrainHeight(wx, wz);
    pos.setZ(i, h);
    c.copy(low).lerp(high, Math.min(1, Math.max(0, (h + 2.7) / 6.5)));
    c.lerp(crest, sstep(2.2, 4.8, h) * 0.6);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.96,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

interface DroneHandles {
  group: THREE.Group;
  payload: THREE.Group;
  rotors: { rotor: THREE.Group; dir: number; speed: number }[];
  strobe: THREE.Mesh;
}

function buildDrone(): DroneHandles {
  const group = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({ color: "#24313d", metalness: 0.6, roughness: 0.35, flatShading: true });
  const liveryMat = new THREE.MeshStandardMaterial({ color: "#e9f2f1", metalness: 0.08, roughness: 0.45, flatShading: true });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#10161d", metalness: 0.5, roughness: 0.5 });
  const glowMat = new THREE.MeshStandardMaterial({ color: "#0a2622", emissive: new THREE.Color(TEAL), emissiveIntensity: 1.9, roughness: 0.4 });

  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.34, 8), hullMat);
  hull.rotation.y = Math.PI / 8;
  hull.castShadow = true;
  group.add(hull);

  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.56, 0.22, 8), liveryMat);
  canopy.position.y = 0.28;
  canopy.rotation.y = Math.PI / 8;
  canopy.castShadow = true;
  group.add(canopy);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), darkMat);
  dome.position.set(0, 0.02, 0.68);
  group.add(dome);

  const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 8), hullMat);
  mount.position.y = -0.24;
  group.add(mount);

  const armGeo = new THREE.BoxGeometry(1.0, 0.07, 0.14);
  const stripeGeo = new THREE.BoxGeometry(0.3, 0.075, 0.145);
  const podGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8);
  const capGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8);
  const hubGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8);
  const bladeGeo = new THREE.BoxGeometry(0.86, 0.014, 0.07);
  const discGeo = new THREE.CircleGeometry(0.46, 24);
  const discMat = new THREE.MeshBasicMaterial({
    color: "#9bf3e8",
    transparent: true,
    opacity: 0.06,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const rotors: DroneHandles["rotors"] = [];
  for (let k = 0; k < 4; k++) {
    const armPivot = new THREE.Group();
    armPivot.rotation.y = Math.PI / 4 + (k * Math.PI) / 2;

    const arm = new THREE.Mesh(armGeo, hullMat);
    arm.position.x = 0.72;
    arm.castShadow = true;
    armPivot.add(arm);

    const stripe = new THREE.Mesh(stripeGeo, glowMat);
    stripe.position.x = 0.62;
    armPivot.add(stripe);

    const pod = new THREE.Mesh(podGeo, hullMat);
    pod.position.set(1.18, 0.05, 0);
    pod.castShadow = true;
    armPivot.add(pod);

    const cap = new THREE.Mesh(capGeo, darkMat);
    cap.position.set(1.18, 0.16, 0);
    armPivot.add(cap);

    const rotor = new THREE.Group();
    rotor.position.set(1.18, 0.21, 0);
    const hubMesh = new THREE.Mesh(hubGeo, darkMat);
    rotor.add(hubMesh);
    const blade = new THREE.Mesh(bladeGeo, darkMat);
    blade.position.y = 0.02;
    rotor.add(blade);
    armPivot.add(rotor);

    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(1.18, 0.23, 0);
    armPivot.add(disc);

    rotors.push({ rotor, dir: k % 2 === 0 ? 1 : -1, speed: 24 + k * 2.3 });
    group.add(armPivot);
  }

  const railGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.92, 8);
  const strutGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8);
  for (const sx of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(railGeo, darkMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(sx, -0.42, 0);
    rail.castShadow = true;
    group.add(rail);
    for (const sz of [-0.28, 0.28]) {
      const strut = new THREE.Mesh(strutGeo, darkMat);
      strut.position.set(sx, -0.28, sz);
      strut.rotation.z = sx > 0 ? 0.32 : -0.32;
      group.add(strut);
    }
  }

  const payload = new THREE.Group();
  payload.position.y = -0.3;

  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), darkMat);
  cable.position.y = -0.17;
  payload.add(cable);

  const boxMat = new THREE.MeshStandardMaterial({ color: "#f2f7f5", roughness: 0.6, metalness: 0.05 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), boxMat);
  box.position.y = -0.51;
  box.castShadow = true;
  payload.add(box);

  const strapMat = new THREE.MeshStandardMaterial({ color: "#1b2833", roughness: 0.7, metalness: 0.2 });
  const strapGeo = new THREE.BoxGeometry(0.445, 0.055, 0.445);
  for (const oy of [-0.42, -0.6]) {
    const strap = new THREE.Mesh(strapGeo, strapMat);
    strap.position.y = oy;
    payload.add(strap);
  }

  const w = 0.045;
  const L = 0.13;
  const crossShape = new THREE.Shape();
  crossShape.moveTo(-w, L);
  crossShape.lineTo(w, L);
  crossShape.lineTo(w, w);
  crossShape.lineTo(L, w);
  crossShape.lineTo(L, -w);
  crossShape.lineTo(w, -w);
  crossShape.lineTo(w, -L);
  crossShape.lineTo(-w, -L);
  crossShape.lineTo(-w, -w);
  crossShape.lineTo(-L, -w);
  crossShape.lineTo(-L, w);
  crossShape.lineTo(-w, w);
  const crossGeo = new THREE.ExtrudeGeometry(crossShape, { depth: 0.02, bevelEnabled: false });
  const crossMat = new THREE.MeshStandardMaterial({
    color: "#e2504c",
    emissive: new THREE.Color("#e2504c"),
    emissiveIntensity: 0.45,
    roughness: 0.5,
  });
  const crossFront = new THREE.Mesh(crossGeo, crossMat);
  crossFront.position.set(0, -0.51, 0.211);
  payload.add(crossFront);
  const crossBack = new THREE.Mesh(crossGeo, crossMat);
  crossBack.rotation.y = Math.PI;
  crossBack.position.set(0, -0.51, -0.211);
  payload.add(crossBack);
  const crossTop = new THREE.Mesh(crossGeo, crossMat);
  crossTop.rotation.x = -Math.PI / 2;
  crossTop.position.set(0, -0.339, 0);
  payload.add(crossTop);

  group.add(payload);

  const lightGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const port = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: "#ff5a52" }));
  port.position.set(-0.86, 0.06, 0.86);
  group.add(port);
  const starboard = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: "#3be873" }));
  starboard.position.set(0.86, 0.06, 0.86);
  group.add(starboard);
  const strobe = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  strobe.position.set(0, 0.42, -0.44);
  group.add(strobe);

  const underLight = new THREE.PointLight("#2fe0c8", 6, 7, 2);
  underLight.position.set(0, -0.4, 0);
  group.add(underLight);

  group.position.y = 2.55;
  return { group, payload, rotors, strobe };
}

interface WorldHandles {
  update: (t: number, dt: number) => void;
}

function buildWorld(scene: THREE.Scene): WorldHandles {
  const key = new THREE.DirectionalLight("#eaf4ff", 2.6);
  key.position.set(7, 11, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -10;
  key.shadow.camera.right = 10;
  key.shadow.camera.top = 10;
  key.shadow.camera.bottom = -10;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  scene.add(key);

  const rim = new THREE.DirectionalLight("#37d9c6", 1.7);
  rim.position.set(-9, 5.5, -12);
  scene.add(rim);

  scene.add(new THREE.HemisphereLight("#1b3a50", "#04070d", 0.55));

  scene.add(buildTerrain());

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 32, 24),
    new THREE.MeshBasicMaterial({ color: "#8fd9ce" })
  );
  moon.position.set(-25, 10, -42);
  scene.add(moon);

  const padMat = new THREE.MeshStandardMaterial({ color: "#0c1a29", roughness: 0.85, metalness: 0.15 });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.75, 0.14, 24), padMat);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  scene.add(pad);

  const ringMat = new THREE.MeshStandardMaterial({
    color: "#06131f",
    emissive: new THREE.Color(TEAL),
    emissiveIntensity: 1.6,
    roughness: 0.4,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.035, 8, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.15;
  scene.add(ring);

  const beaconSpots: [number, number][] = [
    [7.5, -4.5],
    [-8, -7],
    [10, 4],
    [-6, 8.5],
    [4, -10.5],
  ];
  const pedestalGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.3, 8);
  const coreGeo = new THREE.SphereGeometry(0.09, 12, 10);
  const pillarGeo = new THREE.CylinderGeometry(0.16, 0.02, 3.2, 8, 1, true);
  const coreMat = new THREE.MeshStandardMaterial({
    color: "#062018",
    emissive: new THREE.Color(TEAL),
    emissiveIntensity: 2.2,
    roughness: 0.4,
  });
  const pillarMat = new THREE.MeshBasicMaterial({
    color: TEAL,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cores: { mesh: THREE.Mesh; phase: number }[] = [];
  const corridorMat = new THREE.MeshBasicMaterial({
    color: TEAL,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const packetGeo = new THREE.SphereGeometry(0.06, 8, 8);
  const packetMat = new THREE.MeshBasicMaterial({ color: "#b8fff4" });
  const packets: { curve: THREE.CatmullRomCurve3; mesh: THREE.Mesh; speed: number; offset: number }[] = [];

  beaconSpots.forEach(([bx, bz], i) => {
    const h = terrainHeight(bx, bz);
    const pedestal = new THREE.Mesh(pedestalGeo, padMat);
    pedestal.position.set(bx, h + 0.15, bz);
    scene.add(pedestal);
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(bx, h + 0.42, bz);
    scene.add(core);
    cores.push({ mesh: core, phase: i * 1.7 });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(bx, h + 1.9, bz);
    scene.add(pillar);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.7, 0),
      new THREE.Vector3(bx / 2, 3.4 + h * 0.5, bz / 2),
      new THREE.Vector3(bx, h + 0.6, bz),
    ]);
    curve.getLength();
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.018, 6, false), corridorMat);
    scene.add(tube);

    const packet = new THREE.Mesh(packetGeo, packetMat);
    scene.add(packet);
    packets.push({ curve, mesh: packet, speed: 0.1 + i * 0.017, offset: i * 0.23 });
  });

  let seed = 1234;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const makePoints = (count: number, spread: number, yMin: number, yMax: number, size: number, color: string, opacity: number) => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rnd() * 2 - 1) * spread;
      positions[i * 3 + 1] = yMin + rnd() * (yMax - yMin);
      positions[i * 3 + 2] = (rnd() * 2 - 1) * spread;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    return new THREE.Points(geo, mat);
  };
  const farField = makePoints(420, 34, 0.5, 17, 0.05, "#6fcdc2", 0.55);
  const nearField = makePoints(160, 13, 0.6, 11, 0.1, "#a7f3e9", 0.75);
  scene.add(farField);
  scene.add(nearField);

  const drone = buildDrone();
  scene.add(drone.group);

  const update = (t: number, dt: number) => {
    drone.group.position.y = 2.55 + Math.sin(t * 1.25) * 0.14;
    drone.group.rotation.z = Math.sin(t * 0.9) * 0.035;
    drone.group.rotation.x = Math.sin(t * 0.7 + 1.2) * 0.028;
    drone.group.rotation.y = Math.sin(t * 0.21) * 0.22;
    drone.payload.rotation.z = Math.sin(t * 1.05 + 0.8) * 0.055;
    drone.payload.rotation.x = Math.sin(t * 0.85 + 2.1) * 0.045;
    for (const r of drone.rotors) r.rotor.rotation.y += dt * r.dir * r.speed;
    drone.strobe.visible = t % 1.6 < 0.07 || (t + 0.22) % 1.6 < 0.07;
    for (const b of cores) b.mesh.scale.setScalar(1 + Math.sin(t * 2.1 + b.phase) * 0.22);
    for (const p of packets) p.curve.getPointAt((t * p.speed + p.offset) % 1, p.mesh.position);
    farField.rotation.y = t * 0.004;
    nearField.rotation.y = -t * 0.007;
    nearField.position.y = Math.sin(t * 0.12) * 0.4;
  };

  return { update };
}

/* ────────────────────────── hooks ────────────────────────── */

function useReducedMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  return reduced;
}

function useReveal(reduced: boolean | null): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (reduced !== false) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            io.disconnect();
          }
        }
      },
      { threshold: 0.2, rootMargin: "0px 0px -8% 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);
  return [ref, reduced ? true : shown];
}

/* ────────────────────────── UI atoms ────────────────────────── */

function DroneMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path d="M9 9l5 5m9-5l-5 5m-9 9l5-5m9 5l-5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="7.5" cy="7.5" r="3" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="24.5" cy="7.5" r="3" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="7.5" cy="24.5" r="3" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="24.5" cy="24.5" r="3" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.4" y="13.4" width="5.2" height="5.2" rx="1.6" fill="currentColor" />
    </svg>
  );
}

function StepIcon({ kind }: { kind: "request" | "launch" | "deliver" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-6 w-6">
      {kind === "request" && (
        <>
          <circle cx="12" cy="16.5" r="1.7" fill="currentColor" />
          <path d="M8.5 12.5a5 5 0 0 1 7 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5.6 9.4a9.2 9.2 0 0 1 12.8 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {kind === "launch" && (
        <path
          d="M3.5 11.2L20.5 4l-6.8 17-2.6-7.2L3.5 11.2z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {kind === "deliver" && (
        <>
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M12 12l8-4.5M12 12L4 7.5M12 12v9" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

function Eyebrow({ children }: { children: string }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.32em]" style={{ color: TEAL }}>
      {children}
    </p>
  );
}

function StatusChip({ status }: { status: "Active" | "Expanding" | "Survey" }) {
  const styles =
    status === "Active"
      ? "border-[#3ee6d2]/30 bg-[#3ee6d2]/10 text-[#3ee6d2]"
      : status === "Expanding"
        ? "border-[#f5b85c]/30 bg-[#f5b85c]/10 text-[#f5b85c]"
        : "border-white/15 bg-white/5 text-[#8ca3b8]";
  const label = status === "Survey" ? "Planned" : status;
  return (
    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] ${styles}`}>
      {label}
    </span>
  );
}

function Stat({
  value,
  suffix,
  label,
  detail,
  active,
  reduced,
}: {
  value: number;
  suffix: string;
  label: string;
  detail: string;
  active: boolean;
  reduced: boolean | null;
}) {
  const numRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!active) return;
    const el = numRef.current;
    if (!el) return;
    if (reduced) {
      el.textContent = value.toLocaleString("en-US");
      return;
    }
    const start = performance.now();
    const duration = 1600;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(value * eased).toLocaleString("en-US");
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, reduced, value]);

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a1626]/60 p-8 backdrop-blur-md">
      <p className="text-5xl font-semibold tracking-tight text-white md:text-6xl">
        <span ref={numRef}>0</span>
        <span style={{ color: TEAL }}>{suffix}</span>
      </p>
      <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.24em]" style={{ color: MUTED }}>
        {label}
      </p>
      <p className="mt-1.5 text-sm" style={{ color: FAINT }}>
        {detail}
      </p>
    </div>
  );
}

/* ────────────────────────── page ────────────────────────── */

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const reduced = useReducedMotion();

  const [heroRef, heroShown] = useReveal(reduced);
  const [howRef, howShown] = useReveal(reduced);
  const [step0Ref, step0Shown] = useReveal(reduced);
  const [step1Ref, step1Shown] = useReveal(reduced);
  const [step2Ref, step2Shown] = useReveal(reduced);
  const [impactRef, impactShown] = useReveal(reduced);
  const [covHeadRef, covHeadShown] = useReveal(reduced);
  const [covGridRef, covGridShown] = useReveal(reduced);
  const [ctaRef, ctaShown] = useReveal(reduced);
  const stepRefs = [step0Ref, step1Ref, step2Ref];
  const stepShown = [step0Shown, step1Shown, step2Shown];

  useEffect(() => {
    document.title = "Zephyr — Medical drone logistics for West Africa";
    const rootStyle = document.documentElement.style;
    const prevBg = rootStyle.backgroundColor;
    const prevScheme = rootStyle.colorScheme;
    rootStyle.backgroundColor = BG;
    rootStyle.colorScheme = "dark";
    return () => {
      rootStyle.backgroundColor = prevBg;
      rootStyle.colorScheme = prevScheme;
    };
  }, []);

  useEffect(() => {
    if (reduced === null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const touchLike = window.matchMedia("(hover: none), (pointer: coarse)").matches;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_HEX);
    scene.fog = new THREE.Fog(BG_HEX, 18, 55);

    const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 90);

    const world = buildWorld(scene);

    const keys = CAM_KEYS.map((k) => ({
      p: new THREE.Vector3(k.pos[0], k.pos[1], k.pos[2]),
      l: new THREE.Vector3(k.look[0], k.look[1], k.look[2]),
    }));
    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3();
    const tmpV = new THREE.Vector3();

    let pull = 0;
    const computePull = () => {
      pull = THREE.MathUtils.clamp((0.85 - camera.aspect) * 0.9, 0, 0.55);
    };
    computePull();

    let maxScroll = 1;
    const computeMaxScroll = () => {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    };
    computeMaxScroll();

    let scrollEased = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const applyCamera = (progress: number, t: number, px: number, py: number) => {
      const u = progress * (keys.length - 1);
      const i = Math.min(keys.length - 2, Math.floor(u));
      const lt = u - i;
      const e = lt * lt * (3 - 2 * lt);
      camPos.lerpVectors(keys[i].p, keys[i + 1].p, e);
      camLook.lerpVectors(keys[i].l, keys[i + 1].l, e);
      if (pull > 0) {
        tmpV.subVectors(camPos, camLook).multiplyScalar(1 + pull);
        camPos.copy(camLook).add(tmpV);
      }
      camPos.x += px * 0.55;
      camPos.y += -py * 0.32 + Math.sin(t * 0.42) * 0.06;
      camLook.x += px * 0.18;
      camera.position.copy(camPos);
      camera.lookAt(camLook);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const usePointer = !reduced && !touchLike;
    if (usePointer) window.addEventListener("pointermove", onPointerMove, { passive: true });

    const renderStatic = () => {
      world.update(0.65, 0);
      applyCamera(0, 0, 0, 0);
      renderer.render(scene, camera);
    };

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      computePull();
      computeMaxScroll();
      if (reduced) renderStatic();
    };
    window.addEventListener("resize", onResize);

    const timer = new THREE.Timer();
    let raf = 0;
    let frame = 0;

    const loop = () => {
      raf = requestAnimationFrame(loop);
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05);
      const t = timer.getElapsed();
      frame++;
      if (frame % 120 === 0) computeMaxScroll();

      const target = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      scrollEased += (target - scrollEased) * (1 - Math.exp(-4.2 * dt));

      if (touchLike) {
        smoothX = Math.sin(t * 0.13) * 0.75;
        smoothY = Math.sin(t * 0.09 + 2) * 0.4;
      } else {
        const ease = 1 - Math.exp(-3 * dt);
        smoothX += (pointerX - smoothX) * ease;
        smoothY += (pointerY - smoothY) * ease;
      }

      world.update(t, dt);
      applyCamera(scrollEased, t, smoothX, smoothY);
      renderer.render(scene, camera);
    };

    if (reduced) {
      renderStatic();
    } else {
      loop();
    }
    setReady(true);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      if (usePointer) window.removeEventListener("pointermove", onPointerMove);
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
          geos.add(obj.geometry as THREE.BufferGeometry);
          const material = obj.material as THREE.Material | THREE.Material[];
          if (Array.isArray(material)) material.forEach((m) => mats.add(m));
          else mats.add(material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [reduced]);

  const goTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  const navClick = (id: string) => (e: ReactMouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    goTo(id);
  };

  return (
    <div className="relative w-full font-sans" style={{ backgroundColor: BG, color: INK }}>
      {/* 3D scene */}
      <div className="fixed inset-0 z-0 pointer-events-none" aria-hidden="true">
        <canvas
          ref={canvasRef}
          className={`block h-full w-full transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}
        />
      </div>
      <div
        className="pointer-events-none fixed inset-0 z-[1]"
        aria-hidden="true"
        style={{ background: "radial-gradient(120% 90% at 50% 42%, transparent 55%, rgba(3,7,14,0.62) 100%)" }}
      />

      {/* loading overlay */}
      <div
        className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 transition-opacity duration-700 ${
          ready ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
        style={{ backgroundColor: BG }}
        aria-hidden={ready}
      >
        <DroneMark className="h-10 w-10 animate-pulse motion-reduce:animate-none" />
        <p className="text-xl font-semibold tracking-[0.4em]">ZEPHYR</p>
        <div className="h-9 w-9 rounded-full border-2 border-white/10 border-t-[#3ee6d2] animate-spin motion-reduce:animate-none" />
        <p className="font-mono text-[10px] uppercase tracking-[0.32em]" style={{ color: FAINT }}>
          Preparing flight systems
        </p>
      </div>

      {/* header */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/5 bg-[#050a13]/55 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 md:px-10">
          <a
            href="#top"
            onClick={navClick("top")}
            className="flex items-center gap-2.5 outline-offset-4 focus-visible:outline-2 focus-visible:outline-[#3ee6d2]"
            aria-label="Zephyr — back to top"
          >
            <DroneMark className="h-6 w-6" />
            <span className="text-sm font-semibold tracking-[0.3em]">ZEPHYR</span>
          </a>
          <nav aria-label="Primary" className="hidden items-center gap-8 md:flex">
            {NAV.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={navClick(item.id)}
                className="font-mono text-[11px] uppercase tracking-[0.22em] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ee6d2]"
                style={{ color: MUTED }}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <a
            href="#request"
            onClick={navClick("request")}
            className="rounded-full border border-[#3ee6d2]/40 px-4 py-2 text-xs font-semibold text-[#3ee6d2] transition-colors hover:bg-[#3ee6d2]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ee6d2]"
          >
            Request a corridor
          </a>
        </div>
      </header>

      {/* content */}
      <main id="top" className="relative z-10">
        {/* hero */}
        <section aria-labelledby="hero-heading" className="relative flex min-h-svh items-center">
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
            style={{
              background:
                "radial-gradient(62% 58% at 30% 55%, rgba(5,10,19,0.78) 0%, rgba(5,10,19,0.3) 55%, transparent 100%)",
            }}
          />
          <div className="relative mx-auto w-full max-w-6xl px-5 pb-24 pt-36 md:px-10 md:pt-28">
            <div
              ref={heroRef}
              className={`max-w-2xl transition-all duration-1000 ease-out motion-reduce:transition-none ${
                heroShown && ready ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
              }`}
            >
              <Eyebrow>Medical drone logistics · West Africa</Eyebrow>
              <h1
                id="hero-heading"
                className="mt-6 text-[2.6rem] font-semibold leading-[1.04] tracking-tight text-white sm:text-6xl lg:text-7xl"
              >
                Every clinic,{" "}
                <span style={{ color: TEAL }}>45 minutes</span> from resupply.
              </h1>
              <p className="mt-7 max-w-xl text-lg leading-relaxed md:text-xl" style={{ color: MUTED }}>
                Zephyr flies blood, vaccines, and essential medicines through reserved air corridors across West
                Africa — arriving in under 45 minutes, wherever the road ends.
              </p>
              <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center">
                <a
                  href="#request"
                  onClick={navClick("request")}
                  className="rounded-full bg-[#3ee6d2] px-7 py-3.5 text-center text-sm font-semibold text-[#04212b] shadow-[0_0_44px_rgba(62,230,210,0.28)] transition-colors hover:bg-[#7df0e2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ee6d2]"
                >
                  Request a delivery corridor
                </a>
                <a
                  href="#how"
                  onClick={navClick("how")}
                  className="rounded-full border border-white/15 px-7 py-3.5 text-center text-sm font-medium text-white backdrop-blur-sm transition-colors hover:border-white/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ee6d2]"
                >
                  See how it works
                </a>
              </div>
              <p className="mt-12 font-mono text-[10px] uppercase tracking-[0.28em]" style={{ color: FAINT }}>
                32 min median · 99.6% on-time · cold-chain sealed
              </p>
            </div>
          </div>
          <div className="absolute bottom-7 left-1/2 -translate-x-1/2">
            <a
              href="#how"
              onClick={navClick("how")}
              className="flex flex-col items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ee6d2]"
              aria-label="Scroll to how it works"
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.34em]" style={{ color: FAINT }}>
                Scroll
              </span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="h-4 w-4 animate-bounce motion-reduce:animate-none"
                style={{ color: TEAL }}
              >
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          </div>
        </section>

        {/* how it works */}
        <section id="how" aria-labelledby="how-heading" className="scroll-mt-28 py-28 md:py-40">
          <div className="mx-auto max-w-6xl px-5 md:px-10">
            <div
              ref={howRef}
              className={`max-w-2xl transition-all duration-700 ease-out motion-reduce:transition-none ${
                howShown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
              }`}
            >
              <Eyebrow>The network</Eyebrow>
              <h2 id="how-heading" className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl">
                From request to rooftop in three steps.
              </h2>
            </div>
            <div className="mt-14 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <div
                  key={step.num}
                  ref={stepRefs[i]}
                  className={`rounded-2xl border border-white/10 bg-[#0a1626]/60 p-8 backdrop-blur-md transition-all duration-700 ease-out motion-reduce:transition-none ${
                    stepShown[i] ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0"
                  }`}
                  style={{ transitionDelay: stepShown[i] ? `${i * 120}ms` : "0ms" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm tracking-[0.2em]" style={{ color: TEAL }}>
                      {step.num}
                    </span>
                    <span style={{ color: TEAL }}>
                      <StepIcon kind={step.kind} />
                    </span>
                  </div>
                  <h3 className="mt-7 text-xl font-semibold text-white">{step.title}</h3>
                  <p className="mt-3.5 text-[15px] leading-relaxed" style={{ color: MUTED }}>
                    {step.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* impact */}
        <section id="impact" aria-labelledby="impact-heading" className="scroll-mt-28 py-28 md:py-40">
          <div className="mx-auto max-w-6xl px-5 md:px-10">
            <div
              ref={impactRef}
              className={`transition-all duration-700 ease-out motion-reduce:transition-none ${
                impactShown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
              }`}
            >
              <div className="max-w-2xl">
                <Eyebrow>Impact to date</Eyebrow>
                <h2
                  id="impact-heading"
                  className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl"
                >
                  Numbers that mean heartbeats.
                </h2>
              </div>
              <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {STATS.map((stat) => (
                  <Stat key={stat.label} {...stat} active={impactShown} reduced={reduced} />
                ))}
              </div>
              <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.24em]" style={{ color: FAINT }}>
                Independently audited network data · Jan 2024 – Jun 2026
              </p>
            </div>
          </div>
        </section>

        {/* coverage */}
        <section id="coverage" aria-labelledby="coverage-heading" className="scroll-mt-28 py-28 md:py-40">
          <div className="mx-auto max-w-6xl px-5 md:px-10">
            <div
              ref={covHeadRef}
              className={`max-w-2xl transition-all duration-700 ease-out motion-reduce:transition-none ${
                covHeadShown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
              }`}
            >
              <Eyebrow>Coverage</Eyebrow>
              <h2
                id="coverage-heading"
                className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-5xl"
              >
                Six countries. One sky.
              </h2>
              <p className="mt-6 text-lg leading-relaxed" style={{ color: MUTED }}>
                Every Zephyr corridor is commissioned with national aviation authorities and health ministries — each
                one a permanent piece of public-health infrastructure.
              </p>
            </div>
            <div
              ref={covGridRef}
              className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {REGIONS.map((region, i) => (
                <div
                  key={region.code}
                  className={`rounded-2xl border border-white/10 bg-[#0a1626]/60 p-7 backdrop-blur-md transition-all duration-700 ease-out motion-reduce:transition-none ${
                    covGridShown ? "translate-y-0 opacity-100" : "translate-y-10 opacity-0"
                  }`}
                  style={{ transitionDelay: covGridShown ? `${i * 70}ms` : "0ms" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm tracking-[0.24em]" style={{ color: TEAL }}>
                      {region.code}
                    </span>
                    <StatusChip status={region.status} />
                  </div>
                  <p className="mt-5 text-xl font-semibold text-white">{region.name}</p>
                  <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.18em]" style={{ color: FAINT }}>
                    {region.meta}
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-10 text-sm" style={{ color: FAINT }}>
              A new corridor can be live within 90 days of first survey.
            </p>
          </div>
        </section>

        {/* final CTA + footer */}
        <div className="bg-gradient-to-b from-transparent via-[#050a13]/80 to-[#050a13]">
          <section id="request" aria-labelledby="request-heading" className="scroll-mt-28 px-5 py-28 md:px-10 md:py-40">
            <div
              ref={ctaRef}
              className={`mx-auto max-w-3xl rounded-3xl border border-white/10 bg-gradient-to-b from-[#0b1b2e]/85 to-[#081221]/95 p-10 text-center backdrop-blur-xl transition-all duration-700 ease-out motion-reduce:transition-none md:p-16 ${
                ctaShown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0"
              }`}
            >
              <DroneMark className="mx-auto h-9 w-9" />
              <h2
                id="request-heading"
                className="mt-7 text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]"
              >
                Put your clinic 45 minutes from anywhere.
              </h2>
              <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed" style={{ color: MUTED }}>
                Tell us where you operate. Our corridor team answers within 48 hours with a route survey, regulatory
                path, and commissioning plan.
              </p>
              <div className="mt-10 flex flex-col items-center gap-5">
                <a
                  href="mailto:corridors@zephyr.aero"
                  className="rounded-full bg-[#3ee6d2] px-8 py-4 text-sm font-semibold text-[#04212b] shadow-[0_0_44px_rgba(62,230,210,0.28)] transition-colors hover:bg-[#7df0e2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ee6d2]"
                >
                  Request a delivery corridor
                </a>
                <a
                  href="mailto:corridors@zephyr.aero"
                  className="font-mono text-xs tracking-[0.22em] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ee6d2]"
                  style={{ color: FAINT }}
                >
                  corridors@zephyr.aero
                </a>
              </div>
            </div>
          </section>

          <footer className="border-t border-white/5" style={{ backgroundColor: BG }}>
            <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-12 md:flex-row md:items-center md:justify-between md:px-10">
              <div className="flex items-center gap-2.5">
                <DroneMark className="h-5 w-5" />
                <div>
                  <p className="text-xs font-semibold tracking-[0.3em]">ZEPHYR</p>
                  <p className="mt-1 text-xs" style={{ color: FAINT }}>
                    Aerial logistics for humanitarian supply.
                  </p>
                </div>
              </div>
              <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-3">
                {NAV.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    onClick={navClick(item.id)}
                    className="font-mono text-[10px] uppercase tracking-[0.22em] transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ee6d2]"
                    style={{ color: FAINT }}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em]" style={{ color: FAINT }}>
                © 2026 Zephyr Logistics · Accra · Abuja · Dakar
              </p>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
