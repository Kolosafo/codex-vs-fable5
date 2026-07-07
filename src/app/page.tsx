"use client";

// npm install three @types/three

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

type StatKey = "deliveries" | "minutes" | "clinics";

type Stat = {
  key: StatKey;
  label: string;
  value: number;
  suffix: string;
};

const stats: Stat[] = [
  { key: "deliveries", label: "Deliveries made", value: 28400, suffix: "+" },
  { key: "minutes", label: "Average delivery time", value: 37, suffix: " min" },
  { key: "clinics", label: "Clinics served", value: 182, suffix: "" },
];

const steps = [
  {
    eyebrow: "01",
    title: "A clinic requests critical stock",
    copy: "Dispatchers verify cold-chain requirements, payload weight, and receiving coordinates in minutes.",
  },
  {
    eyebrow: "02",
    title: "Zephyr launches the corridor",
    copy: "Autonomous routing checks airspace, weather, and landing zones before the drone leaves its hub.",
  },
  {
    eyebrow: "03",
    title: "Supplies arrive under 45 minutes",
    copy: "Medical teams receive blood, vaccines, and medication while ground routes are still catching up.",
  },
];

const regions = ["Lagos", "Accra", "Kumasi", "Abuja", "Ibadan", "Cotonou"];

const formatStat = (key: StatKey, value: number) => {
  if (key === "deliveries") {
    return Math.round(value).toLocaleString("en-US");
  }

  return Math.round(value).toString();
};

export default function Home() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const statsRef = useRef<HTMLDivElement | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const [visibleSteps, setVisibleSteps] = useState<boolean[]>(() =>
    steps.map(() => false),
  );
  const [counts, setCounts] = useState<Record<StatKey, number>>({
    deliveries: 0,
    minutes: 0,
    clinics: 0,
  });

  const statMap = useMemo(
    () => new Map(stats.map((stat) => [stat.key, stat] as const)),
    [],
  );

  useEffect(() => {
    const root = canvasRef.current;

    if (!root) {
      return;
    }

    let animationFrame = 0;
    let readyTimeout = 0;
    let disposed = false;
    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const isReducedMotion = reduceMotionQuery.matches;
    const isTouchDevice =
      "ontouchstart" in window || window.matchMedia("(pointer: coarse)").matches;
    const mouse = { x: 0, y: 0 };
    const scroll = { current: 0, target: 0 };
    const startedAt = window.performance.now();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#061617");
    scene.fog = new THREE.FogExp2("#061617", 0.028);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
    camera.position.set(0, 3.2, 10.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    root.appendChild(renderer.domElement);

    const keyLight = new THREE.DirectionalLight("#e8fff6", 3.8);
    keyLight.position.set(3, 7, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#57f5ff", 2.2);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);
    scene.add(new THREE.HemisphereLight("#99f6e4", "#05211f", 1.8));

    const drone = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: "#dffaf3",
      metalness: 0.55,
      roughness: 0.28,
    });
    const darkMaterial = new THREE.MeshStandardMaterial({
      color: "#123331",
      metalness: 0.4,
      roughness: 0.36,
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: "#2dd4bf",
      emissive: "#0f766e",
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });
    const redMaterial = new THREE.MeshStandardMaterial({
      color: "#ff4d5e",
      emissive: "#7f1d1d",
      emissiveIntensity: 0.2,
      roughness: 0.45,
    });
    const propMaterial = new THREE.MeshStandardMaterial({
      color: "#b7fff2",
      transparent: true,
      opacity: 0.42,
      roughness: 0.1,
    });

    const bodyGeometry = new THREE.BoxGeometry(1.8, 0.34, 0.92);
    const armGeometry = new THREE.BoxGeometry(2.1, 0.08, 0.08);
    const motorGeometry = new THREE.CylinderGeometry(0.18, 0.18, 0.16, 24);
    const propGeometry = new THREE.BoxGeometry(0.94, 0.018, 0.12);
    const payloadGeometry = new THREE.BoxGeometry(0.7, 0.48, 0.58);
    const crossBarGeometry = new THREE.BoxGeometry(0.34, 0.035, 0.035);

    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    drone.add(body);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.58, 32), accentMaterial);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 1.18;
    nose.castShadow = true;
    drone.add(nose);

    const payload = new THREE.Mesh(payloadGeometry, darkMaterial);
    payload.position.set(0, -0.58, 0);
    payload.castShadow = true;
    drone.add(payload);

    const crossHorizontal = new THREE.Mesh(crossBarGeometry, redMaterial);
    crossHorizontal.position.set(0, -0.58, 0.31);
    drone.add(crossHorizontal);

    const crossVertical = new THREE.Mesh(crossBarGeometry, redMaterial);
    crossVertical.position.set(0, -0.58, 0.315);
    crossVertical.rotation.z = Math.PI / 2;
    drone.add(crossVertical);

    const propellers: THREE.Mesh[] = [];
    const armAngles = [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];

    armAngles.forEach((angle) => {
      const arm = new THREE.Mesh(armGeometry, darkMaterial);
      arm.rotation.y = angle;
      arm.castShadow = true;
      drone.add(arm);

      const motorX = Math.cos(angle) * 1.42;
      const motorZ = Math.sin(angle) * 1.42;
      const motor = new THREE.Mesh(motorGeometry, accentMaterial);
      motor.position.set(motorX, 0, motorZ);
      motor.castShadow = true;
      drone.add(motor);

      const propeller = new THREE.Mesh(propGeometry, propMaterial);
      propeller.position.set(motorX, 0.14, motorZ);
      propeller.rotation.y = angle;
      drone.add(propeller);
      propellers.push(propeller);
    });

    drone.position.set(3.1, 1.65, -0.35);
    scene.add(drone);

    const terrainGroup = new THREE.Group();
    const terrainMaterial = new THREE.MeshStandardMaterial({
      color: "#164e48",
      roughness: 0.88,
      metalness: 0.05,
    });
    const hillGeometry = new THREE.ConeGeometry(1, 0.9, 5);

    for (let x = -6; x <= 6; x += 1.35) {
      for (let z = -8; z <= 4; z += 1.35) {
        const height = 0.35 + ((Math.sin(x * 1.9 + z) + 1) / 2) * 0.75;
        const hill = new THREE.Mesh(hillGeometry, terrainMaterial);
        hill.position.set(x, -1.35 + height * 0.18, z);
        hill.scale.setScalar(height);
        hill.rotation.y = x + z;
        hill.receiveShadow = true;
        terrainGroup.add(hill);
      }
    }

    const routeMaterial = new THREE.LineBasicMaterial({
      color: "#5eead4",
      transparent: true,
      opacity: 0.72,
    });
    const routeGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-4.8, -0.64, -4.2),
      new THREE.Vector3(-2.5, -0.35, -2.2),
      new THREE.Vector3(0.2, -0.18, -1.4),
      new THREE.Vector3(2.7, -0.42, 0.4),
      new THREE.Vector3(4.8, -0.58, 2.1),
    ]);
    terrainGroup.add(new THREE.Line(routeGeometry, routeMaterial));
    scene.add(terrainGroup);

    const particleCount = 180;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);

    for (let index = 0; index < particleCount; index += 1) {
      particlePositions[index * 3] = (Math.random() - 0.5) * 18;
      particlePositions[index * 3 + 1] = Math.random() * 8 - 0.5;
      particlePositions[index * 3 + 2] = (Math.random() - 0.5) * 16;
    }

    particleGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(particlePositions, 3),
    );
    const particleMaterial = new THREE.PointsMaterial({
      color: "#a7f3d0",
      size: 0.035,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const cameraPositions = [
      new THREE.Vector3(0, 3.1, 10.5),
      new THREE.Vector3(-4.6, 1.35, 5.6),
      new THREE.Vector3(0.2, 8.8, 1.2),
    ];
    const cameraTargets = [
      new THREE.Vector3(1.5, 1.1, -0.35),
      new THREE.Vector3(1.8, 1.05, -0.8),
      new THREE.Vector3(0, -0.75, -1.2),
    ];
    const desiredPosition = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    const setSize = () => {
      const { innerWidth, innerHeight } = window;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
    };

    const updateScroll = () => {
      const scrollableHeight = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1,
      );
      scroll.target = Math.min(window.scrollY / scrollableHeight, 1);
    };

    const updateMouse = (event: MouseEvent) => {
      mouse.x = (event.clientX / window.innerWidth - 0.5) * 2;
      mouse.y = (event.clientY / window.innerHeight - 0.5) * 2;
    };

    const interpolateShot = (progress: number) => {
      const scaled = progress * (cameraPositions.length - 1);
      const index = Math.min(Math.floor(scaled), cameraPositions.length - 2);
      const local = scaled - index;
      const eased = local * local * (3 - 2 * local);

      desiredPosition.lerpVectors(
        cameraPositions[index],
        cameraPositions[index + 1],
        eased,
      );
      desiredTarget.lerpVectors(cameraTargets[index], cameraTargets[index + 1], eased);
    };

    setSize();
    updateScroll();

    if (isReducedMotion) {
      interpolateShot(0.18);
      camera.position.copy(desiredPosition);
      camera.lookAt(desiredTarget);
      propellers.forEach((propeller, index) => {
        propeller.rotation.y = armAngles[index] + Math.PI / 5;
      });
      renderer.render(scene, camera);
      readyTimeout = window.setTimeout(() => {
        if (!disposed) {
          setSceneReady(true);
        }
      }, 0);
    } else {
      const animate = () => {
        const elapsed = (window.performance.now() - startedAt) / 1000;
        scroll.current += (scroll.target - scroll.current) * 0.075;
        interpolateShot(scroll.current);

        const parallaxX = isTouchDevice ? Math.sin(elapsed * 0.28) * 0.32 : mouse.x * 0.55;
        const parallaxY = isTouchDevice ? Math.cos(elapsed * 0.22) * 0.18 : -mouse.y * 0.28;

        camera.position.lerp(
          desiredPosition.set(
            desiredPosition.x + parallaxX,
            desiredPosition.y + parallaxY,
            desiredPosition.z,
          ),
          0.045,
        );
        lookTarget.lerp(desiredTarget, 0.075);
        camera.lookAt(lookTarget);

        drone.position.y = 1.65 + Math.sin(elapsed * 1.45) * 0.13;
        drone.rotation.y = Math.sin(elapsed * 0.52) * 0.12;
        drone.rotation.z = Math.sin(elapsed * 0.9) * 0.025;
        propellers.forEach((propeller, index) => {
          propeller.rotation.y += index % 2 === 0 ? 0.42 : -0.42;
        });
        particles.rotation.y = elapsed * 0.018;
        particles.position.y = Math.sin(elapsed * 0.36) * 0.08;

        renderer.render(scene, camera);

        if (!disposed) {
          animationFrame = window.requestAnimationFrame(animate);
        }
      };

      animationFrame = window.requestAnimationFrame(animate);
      readyTimeout = window.setTimeout(() => {
        if (!disposed) {
          setSceneReady(true);
        }
      }, 180);
    }

    window.addEventListener("resize", setSize);
    window.addEventListener("scroll", updateScroll, { passive: true });

    if (!isTouchDevice) {
      window.addEventListener("mousemove", updateMouse);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      window.clearTimeout(readyTimeout);
      window.removeEventListener("resize", setSize);
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("mousemove", updateMouse);
      root.removeChild(renderer.domElement);

      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();

      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.Points ||
          object instanceof THREE.Line
        ) {
          geometries.add(object.geometry);
          const material = object.material;

          if (Array.isArray(material)) {
            material.forEach((item) => materials.add(item));
          } else {
            materials.add(material);
          }
        }
      });

      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    const observers = sectionRefs.current.map((element, index) => {
      if (!element) {
        return null;
      }

      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            setVisibleSteps((current) => {
              const next = [...current];
              next[index] = true;
              return next;
            });
            observer.disconnect();
          }
        },
        { threshold: 0.35 },
      );

      observer.observe(element);
      return observer;
    });

    return () => {
      observers.forEach((observer) => observer?.disconnect());
    };
  }, []);

  useEffect(() => {
    const element = statsRef.current;

    if (!element) {
      return;
    }

    let animationFrame = 0;
    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          return;
        }

        observer.disconnect();

        if (reduceMotionQuery.matches) {
          setCounts({
            deliveries: stats[0].value,
            minutes: stats[1].value,
            clinics: stats[2].value,
          });
          return;
        }

        const startedAt = performance.now();
        const duration = 1500;

        const tick = (now: number) => {
          const progress = Math.min((now - startedAt) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);

          setCounts({
            deliveries: stats[0].value * eased,
            minutes: stats[1].value * eased,
            clinics: stats[2].value * eased,
          });

          if (progress < 1) {
            animationFrame = window.requestAnimationFrame(tick);
          }
        };

        animationFrame = window.requestAnimationFrame(tick);
      },
      { threshold: 0.45 },
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#061617] text-white">
      <div
        ref={canvasRef}
        className="fixed inset-0 z-0 bg-[radial-gradient(circle_at_50%_35%,rgba(45,212,191,0.28),rgba(6,22,23,0)_34%),linear-gradient(180deg,#061617_0%,#082321_54%,#03100f_100%)]"
        aria-hidden="true"
      />

      <div
        className={`pointer-events-none fixed inset-0 z-20 grid place-items-center bg-[#061617] transition-opacity duration-700 ${
          sceneReady ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="h-12 w-12 rounded-full border border-teal-200/20 border-t-teal-200 motion-safe:animate-spin" />
      </div>

      <section className="relative z-10 flex min-h-screen items-center px-6 py-28 sm:px-10 lg:px-16">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#061617] via-[#061617]/78 to-transparent" />
        <div className="relative max-w-4xl">
          <h1 className="max-w-4xl text-6xl font-semibold leading-[0.95] tracking-tight text-white sm:text-7xl lg:text-8xl">
            Zephyr
          </h1>
          <p className="mt-7 max-w-2xl text-2xl font-medium leading-tight text-teal-50 sm:text-4xl">
            Critical supplies across West Africa in under 45 minutes.
          </p>
          <p className="mt-6 max-w-xl text-base leading-8 text-slate-200 sm:text-lg">
            Drone corridors for blood, vaccines, and medication, built for clinics
            where every minute has a pulse.
          </p>
          <div className="mt-10 flex flex-col gap-4 sm:flex-row">
            <a
              href="#request"
              className="inline-flex items-center justify-center rounded-full bg-teal-200 px-6 py-4 text-base font-semibold text-[#061617] transition hover:bg-white"
            >
              Request a delivery corridor
            </a>
            <a
              href="#how"
              className="inline-flex items-center justify-center rounded-full border border-white/20 bg-white/10 px-6 py-4 text-base font-semibold text-white backdrop-blur transition hover:bg-white/15"
            >
              See how it works
            </a>
          </div>
        </div>
      </section>

      <section id="how" className="relative z-10 px-6 py-28 sm:px-10 lg:px-16">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-200">
              How it works
            </p>
            <h2 className="mt-4 text-4xl font-semibold tracking-tight sm:text-6xl">
              Designed for the hour that decides the outcome.
            </h2>
          </div>
          <div className="mt-16 grid gap-5 md:grid-cols-3">
            {steps.map((step, index) => (
              <div
                key={step.title}
                ref={(element) => {
                  sectionRefs.current[index] = element;
                }}
                className={`rounded-lg border border-white/12 bg-white/[0.07] p-7 shadow-2xl shadow-black/20 backdrop-blur transition duration-700 ${
                  visibleSteps[index]
                    ? "translate-y-0 opacity-100"
                    : "translate-y-10 opacity-0"
                }`}
              >
                <span className="text-sm font-semibold text-teal-200">
                  {step.eyebrow}
                </span>
                <h3 className="mt-8 text-2xl font-semibold leading-tight">
                  {step.title}
                </h3>
                <p className="mt-5 text-base leading-7 text-slate-200">
                  {step.copy}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="relative z-10 px-6 py-28 sm:px-10 lg:px-16">
        <div
          ref={statsRef}
          className="mx-auto grid max-w-6xl gap-5 rounded-lg border border-teal-100/15 bg-[#082321]/75 p-5 shadow-2xl shadow-black/25 backdrop-blur md:grid-cols-3 md:p-8"
        >
          {stats.map((stat) => {
            const liveStat = statMap.get(stat.key) ?? stat;

            return (
              <div key={stat.key} className="p-5">
                <p className="text-5xl font-semibold tracking-tight text-teal-100 sm:text-6xl">
                  {formatStat(stat.key, counts[stat.key])}
                  <span className="text-3xl text-teal-200">{liveStat.suffix}</span>
                </p>
                <p className="mt-4 text-sm font-medium uppercase tracking-[0.2em] text-slate-300">
                  {liveStat.label}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="relative z-10 px-6 py-28 sm:px-10 lg:px-16">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-teal-200">
              Coverage
            </p>
            <h2 className="mt-4 text-4xl font-semibold tracking-tight sm:text-6xl">
              A regional network, tuned for local realities.
            </h2>
            <p className="mt-6 text-lg leading-8 text-slate-200">
              Zephyr hubs connect dense urban clinics, peri-urban health centers,
              and hard-to-reach facilities through verified flight corridors.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {regions.map((region, index) => (
              <div
                key={region}
                className="flex items-center justify-between rounded-lg border border-white/12 bg-white/[0.07] px-5 py-4 backdrop-blur"
              >
                <span className="font-medium">{region}</span>
                <span className="h-2.5 w-2.5 rounded-full bg-teal-200 shadow-[0_0_24px_rgba(153,246,228,0.8)]" />
                <span className="sr-only">Region {index + 1}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="request"
        className="relative z-10 flex min-h-[70vh] items-end px-6 py-16 sm:px-10 lg:px-16"
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 border-t border-white/15 pt-12 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h2 className="text-4xl font-semibold tracking-tight sm:text-6xl">
              Put lifesaving inventory within flying distance.
            </h2>
            <p className="mt-6 text-lg leading-8 text-slate-200">
              Build a corridor for your clinic network, emergency program, or
              regional health operation.
            </p>
          </div>
          <a
            href="mailto:corridors@flyzephyr.example"
            className="inline-flex items-center justify-center rounded-full bg-white px-6 py-4 text-base font-semibold text-[#061617] transition hover:bg-teal-100"
          >
            Start with Zephyr
          </a>
        </div>
      </section>

      <footer className="relative z-10 flex flex-col gap-3 border-t border-white/10 px-6 py-8 text-sm text-slate-300 sm:flex-row sm:items-center sm:justify-between sm:px-10 lg:px-16">
        <span>Zephyr medical drone logistics</span>
        <span>West Africa corridors - under 45 minutes</span>
      </footer>
    </main>
  );
}
