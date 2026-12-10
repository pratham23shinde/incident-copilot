import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, NgZone, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import type * as THREE from 'three';

interface Part {
  id: string;
  title: string;
  body: string;
  tech: string[];
  /** Label height above the part's centre. */
  top: number;
}

const PARTS: Part[] = [
  { id: 'sources', title: 'Alerts and logs', body: 'Pager alerts, log lines and metrics from your systems. Simulated in this build. Lines fall into the store as they arrive.', tech: ['Pager', 'Log shipper', 'Metrics'], top: 1.6 },
  { id: 'seam', title: 'The seam', body: 'One interface for a real alert source. Swapping the simulator for it does not change the console.', tech: ['Java interface'], top: 1.2 },
  { id: 'service', title: 'Incident service', body: 'Holds every incident in one place behind a single lock, runs the copilot and writes the timeline. The lights show it working.', tech: ['Spring Boot 3.5', 'Java 21', 'In-memory state'], top: 1.9 },
  { id: 'copilot', title: 'Copilot', body: 'Reads every warning and error line in order, and writes a claim only when a log line supports it.', tech: ['Rule-based analyser', 'Cited claims'], top: 1.5 },
  { id: 'stream', title: 'Live stream', body: 'Server-sent events push each change to the console. After a dropped connection, the console re-reads the full state.', tech: ['SSE', 'Keep-alive 15 s'], top: 1.1 },
  { id: 'console', title: 'Command console', body: 'Reads a snapshot, follows the stream, and sends status changes back to the service. The bars are live.', tech: ['Angular 22', 'Signals', 'Lazy routes'], top: 1.6 },
];

const ORDER = ['sources', 'seam', 'service', 'stream', 'console'];
const TOUR_STEP_MS = 2600;
/** Depth matters: the outer parts sit nearer the viewer, so they come out of the screen. */
const POS: Record<string, [number, number, number]> = {
  sources: [-5.9, 0, 2.2],
  seam: [-3.1, 0, 0.6],
  service: [0, 0, 0],
  copilot: [0, 3.25, -0.5],
  stream: [3.0, 0, 0.4],
  console: [5.9, 0.15, 2.2],
};

interface Port {
  p: [number, number, number];
  n: [number, number, number];
}

interface Ctx {
  focus: (id: string | null) => void;
}

const easeInOutSine = (p: number) => -(Math.cos(Math.PI * p) - 1) / 2;
const easeOutBack = (x: number) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

@Component({
  selector: 'app-flow3d',
  templateUrl: './flow3d.html',
  styleUrl: './flow3d.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Flow3d {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly parts = PARTS;
  protected readonly unsupported = signal(false);
  protected readonly ready = signal(false);
  protected readonly selected = signal<string | null>(null);
  protected readonly touring = signal(false);
  protected readonly detail = computed(() => PARTS.find((p) => p.id === this.selected()) ?? null);

  private ctx: Ctx | null = null;
  private tourId = 0;

  constructor() {
    afterNextRender(() => {
      void this.init();
    });
  }

  protected select(id: string | null): void {
    this.selected.set(id);
    this.ctx?.focus(id);
  }

  protected async tour(): Promise<void> {
    const run = ++this.tourId;
    this.touring.set(true);
    for (const id of ORDER) {
      if (run !== this.tourId) return;
      this.zone.run(() => this.selected.set(id));
      this.ctx?.focus(id);
      await new Promise((r) => setTimeout(r, TOUR_STEP_MS));
    }
    if (run === this.tourId) {
      this.zone.run(() => {
        this.selected.set(null);
        this.touring.set(false);
      });
      this.ctx?.focus(null);
    }
  }

  protected stopTour(): void {
    this.tourId++;
    this.touring.set(false);
  }

  private async init(): Promise<void> {
    const container = this.host().nativeElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const [THREE, { OrbitControls }, { RoomEnvironment }, { RoundedBoxGeometry }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
      import('three/examples/jsm/environments/RoomEnvironment.js'),
      import('three/examples/jsm/geometries/RoundedBoxGeometry.js'),
    ]);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      this.unsupported.set(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    const canvas = renderer.domElement;
    canvas.className = 'gl';
    container.prepend(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b0b0d, 24, 44);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 0.9;
    pmrem.dispose();

    // Everything lives under one root, so the whole system can lean slightly with the pointer.
    const root = new THREE.Group();
    scene.add(root);

    // Light: a warm key from the front-left, a cool rim behind, and a warm fill that lifts the near parts.
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-4, 9, 9);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc2ff, 1.1);
    rim.position.set(8, 4, -8);
    scene.add(rim);
    const warm = new THREE.PointLight(0xff7a45, 9, 16, 2);
    warm.position.set(0, -0.6, 4.5);
    scene.add(warm);
    const cool = new THREE.PointLight(0x9fc2ff, 5, 14, 2);
    cool.position.set(-5, 3.5, 5);
    scene.add(cool);

    const HOME_POS = new THREE.Vector3(0, 2.2, 15.2);
    const HOME_T = new THREE.Vector3(0, 1.2, 0);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    camera.position.copy(HOME_POS);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.minDistance = 5;
    controls.maxDistance = 26;
    controls.target.copy(HOME_T);
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.2;
    let resume: number | undefined;
    controls.addEventListener('start', () => {
      tween = null;
      controls.autoRotate = false;
      window.clearTimeout(resume);
    });
    controls.addEventListener('end', () => {
      resume = window.setTimeout(() => {
        if (!tween && !this.selected()) controls.autoRotate = !reduced;
      }, 4500);
    });

    // ---- materials ----
    const graphite = new THREE.MeshPhysicalMaterial({ color: 0x18191e, metalness: 0.75, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.12 });
    const steel = new THREE.MeshPhysicalMaterial({ color: 0x8a8f99, metalness: 1, roughness: 0.18, clearcoat: 0.6 });
    const accent = new THREE.MeshPhysicalMaterial({ color: 0x2a1a13, metalness: 0.5, roughness: 0.25, clearcoat: 1, emissive: 0xff7a45, emissiveIntensity: 0.15 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1c2130, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.45, clearcoat: 1, clearcoatRoughness: 0.03 });
    const basic = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false });
    const orange = 0xff7a45;
    const blue = 0x9fc2ff;

    const glowTexture = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.2, 'rgba(255,255,255,0.7)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    const glowSprite = (color: number, size: number) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.scale.setScalar(size);
      return s;
    };

    // A light band that runs along each wire: the flow you can see.
    const flowTexture = (color: string) => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 16;
      const g = c.getContext('2d')!;
      const grad = g.createLinearGradient(0, 0, 512, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.4, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, color);
      grad.addColorStop(0.6, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, 16);
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(3, 1);
      return tex;
    };

    // Per-frame animations, one per part, run from the loop.
    const animators: Array<(t: number, dt: number) => void> = [];
    const groups = new Map<string, THREE.Group>();
    const ports = new Map<string, Record<string, Port>>();
    const P = (id: string, key: string, p: [number, number, number], n: [number, number, number]) => {
      const base = POS[id];
      (ports.get(id) ?? ports.set(id, {}).get(id)!)[key] = { p: [base[0] + p[0], base[1] + p[1], base[2] + p[2]], n };
    };
    const group = (id: string) => {
      const g = new THREE.Group();
      g.position.set(...POS[id]);
      g.userData['id'] = id;
      g.scale.setScalar(0.001);
      root.add(g);
      groups.set(id, g);
      return g;
    };

    // ---- Alerts and logs: a log store. Lines fall into it, and each disc pulses in turn. ----
    {
      const g = group('sources');
      const discMats: THREE.MeshBasicMaterial[] = [];
      for (let i = 0; i < 3; i++) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.42, 64), graphite);
        disc.position.y = (i - 1) * 0.5;
        g.add(disc);
        const m = basic(blue, 0.9);
        discMats.push(m);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.02, 12, 96), m);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = disc.position.y + 0.21;
        g.add(ring);
      }
      // Falling log lines: thin lit strips that drop into the store and fade out.
      const lines: Array<{ mesh: THREE.Mesh; phase: number; x: number; z: number }> = [];
      for (let i = 0; i < 14; i++) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.03), basic(i % 4 === 0 ? orange : blue, 0.9));
        g.add(mesh);
        lines.push({ mesh, phase: i / 14, x: Math.sin(i * 2.3) * 0.35, z: Math.cos(i * 1.7) * 0.25 });
      }
      // An alert pulse that rises out of the store.
      const pulse = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.82, 64), basic(orange, 0.6));
      pulse.rotation.x = -Math.PI / 2;
      g.add(pulse);

      animators.push((t) => {
        discMats.forEach((m, i) => (m.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 - i * 0.9))));
        for (const l of lines) {
          const f = (l.phase + t * 0.22) % 1;
          l.mesh.position.set(l.x, 1.55 - f * 2.9, l.z);
          l.mesh.lookAt(camera.position);
          (l.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, f * 6) * (1 - f) * 1.1;
        }
        const f = (t * 0.3) % 1;
        pulse.position.y = 1.0 + f * 0.9;
        pulse.scale.setScalar(1 + f * 0.8);
        (pulse.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - f);
      });
      P('sources', 'out', [0.86, 0, 0], [1, 0, 0]);
    }

    // ---- The seam: a ring gate. Light segments circle inside it, so the gate reads as active. ----
    {
      const g = group('seam');
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.11, 24, 96), steel);
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.6, 64), basic(blue, 0.1));
      inner.rotation.y = Math.PI / 2;
      g.add(inner);
      const spin = new THREE.Group();
      spin.rotation.y = Math.PI / 2;
      g.add(spin);
      const dashes: THREE.Mesh[] = [];
      for (let i = 0; i < 8; i++) {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), basic(blue, 0.95));
        const a = (i / 8) * Math.PI * 2;
        d.position.set(Math.cos(a) * 0.58, Math.sin(a) * 0.58, 0);
        d.rotation.z = a + Math.PI / 2;
        spin.add(d);
        dashes.push(d);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), basic(blue));
      g.add(core);
      animators.push((t) => {
        spin.rotation.z = t * 0.9;
        dashes.forEach((d, i) => ((d.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.6 * Math.max(0, Math.sin(t * 3 - i * 0.8))));
        core.scale.setScalar(1 + 0.25 * Math.sin(t * 4));
      });
      P('seam', 'in', [-0.84, 0, 0], [-1, 0, 0]);
      P('seam', 'out', [0.84, 0, 0], [1, 0, 0]);
    }

    // ---- Incident service: slots light in sequence, a status strip changes colour, and a ring pulses across the front. ----
    {
      const g = group('service');
      const body = new THREE.Mesh(new RoundedBoxGeometry(2.5, 2.2, 1.5, 8, 0.2), accent);
      g.add(body);
      const slotMats: THREE.MeshStandardMaterial[] = [];
      for (let i = 0; i < 6; i++) {
        const m = new THREE.MeshStandardMaterial({ color: 0x17181c, emissive: orange, emissiveIntensity: 0.1, roughness: 0.4, metalness: 0.5 });
        slotMats.push(m);
        const slot = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.07, 0.06, 2, 0.02), m);
        slot.position.set(0, -0.7 + i * 0.28, 0.78);
        g.add(slot);
      }
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.8, 0.04), basic(orange));
      strip.position.set(1.12, 0, 0.78);
      g.add(strip);
      const frontRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.9, 80), basic(orange, 0.5));
      frontRing.position.set(0, 0, 0.8);
      g.add(frontRing);
      animators.push((t) => {
        slotMats.forEach((m, i) => (m.emissiveIntensity = 0.15 + 1.4 * Math.max(0, Math.sin(t * 3.2 - i * 0.7))));
        const amber = Math.max(0, Math.sin(t * 0.8));
        (strip.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.48 + 0.25 * amber, 0.27 * (1 - amber));
        const f = (t * 0.6) % 1;
        frontRing.scale.setScalar(0.6 + f * 1.4);
        (frontRing.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - f);
      });
      P('service', 'in', [-1.25, 0, 0], [-1, 0, 0]);
      P('service', 'out', [1.25, 0, 0], [1, 0, 0]);
      P('service', 'up1', [-0.32, 1.1, 0], [0, 1, 0]);
      P('service', 'up2', [0.32, 1.1, 0], [0, 1, 0]);
      P('service', 'back', [0, -1.1, 0], [0, -1, 0]);
    }

    // ---- Copilot: a faceted crystal that turns, a wireframe shell turning the other way, and three readings orbiting it. ----
    {
      const g = group('copilot');
      const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0x1b2433, metalness: 0.2, roughness: 0.12, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.4, flatShading: true, emissive: blue, emissiveIntensity: 0.08 });
      const crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), crystalMat);
      const pivot = new THREE.Group();
      pivot.add(crystal);
      g.add(pivot);
      const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.97, 1), new THREE.MeshBasicMaterial({ color: blue, wireframe: true, transparent: true, opacity: 0.3, depthWrite: false }));
      g.add(shell);
      const orbit = new THREE.Group();
      orbit.rotation.x = 0.5;
      g.add(orbit);
      const readings: THREE.Sprite[] = [];
      for (let i = 0; i < 3; i++) {
        const color = i === 1 ? orange : blue;
        const holder = new THREE.Group();
        holder.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), basic(color)));
        const s = glowSprite(color, 0.32);
        holder.add(s);
        holder.position.set(1.45, 0, 0);
        const wrap = new THREE.Group();
        wrap.rotation.z = (i / 3) * Math.PI * 2;
        wrap.add(holder);
        orbit.add(wrap);
        readings.push(s);
      }
      P('copilot', 'down1', [-0.3, -0.86, 0], [0, -1, 0]);
      P('copilot', 'down2', [0.3, -0.86, 0], [0, -1, 0]);
      animators.push((t) => {
        pivot.rotation.y = t * 0.45;
        pivot.rotation.x = Math.sin(t * 0.6) * 0.18;
        shell.rotation.y = -t * 0.3;
        shell.rotation.z = t * 0.12;
        orbit.rotation.z = t * 0.7;
        crystal.scale.setScalar(1 + 0.035 * Math.sin(t * 1.6));
        crystalMat.emissiveIntensity = 0.08 + 0.12 * (0.5 + 0.5 * Math.sin(t * 1.6));
        readings.forEach((s, i) => s.scale.setScalar(0.3 + 0.1 * Math.sin(t * 4 + i)));
      });
      P('copilot', 'orbit', [0, 0, 0], [0, 0, 1]);
    }

    // ---- Live stream: a broadcast node. Rings expand, the emitter breathes, and sparks leave it upward. ----
    const streamRings: THREE.Mesh[] = [];
    {
      const g = group('stream');
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.7, 48), graphite);
      pedestal.position.y = -0.35;
      g.add(pedestal);
      const emitterMat = new THREE.MeshPhysicalMaterial({ color: 0x20160f, metalness: 0.3, roughness: 0.2, clearcoat: 1, emissive: orange, emissiveIntensity: 0.4 });
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 48, 32), emitterMat));
      for (let i = 0; i < 2; i++) {
        const r = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.56, 64), basic(orange, 0.6));
        r.rotation.y = Math.PI / 2;
        g.add(r);
        streamRings.push(r);
      }
      const sparks: Array<{ mesh: THREE.Sprite; phase: number; a: number }> = [];
      for (let i = 0; i < 8; i++) {
        const s = glowSprite(orange, 0.14);
        g.add(s);
        sparks.push({ mesh: s, phase: i / 8, a: (i / 8) * Math.PI * 2 });
      }
      animators.push((t) => {
        emitterMat.emissiveIntensity = 0.3 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.5));
        streamRings.forEach((r, i) => {
          const f = reduced ? 0.3 : (t * 0.55 + i * 0.5) % 1;
          r.scale.setScalar(1 + f * 2.4);
          (r.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - f);
        });
        sparks.forEach((sp) => {
          const f = (sp.phase + t * 0.5) % 1;
          sp.mesh.position.set(Math.cos(sp.a) * 0.2 * (1 + f), 0.3 + f * 1.1, Math.sin(sp.a) * 0.2);
          sp.mesh.scale.setScalar(0.14 * (1 - f * 0.6));
          (sp.mesh.material as THREE.SpriteMaterial).opacity = 1 - f;
        });
      });
      P('stream', 'in', [-0.6, 0, 0], [-1, 0, 0]);
      P('stream', 'out', [0.6, 0, 0], [1, 0, 0]);
    }

    // ---- Command console: a glass panel whose bars, trend and scan line move in real time. ----
    {
      const g = group('console');
      g.add(new THREE.Mesh(new RoundedBoxGeometry(2.0, 1.3, 0.06, 6, 0.05), glass));
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 330;
      const ctx2 = c.getContext('2d')!;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.84, 1.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      screen.position.z = 0.04;
      g.add(screen);
      let lastDraw = -1;
      const drawScreen = (t: number) => {
        ctx2.clearRect(0, 0, 512, 330);
        ctx2.fillStyle = 'rgba(12,14,20,0.82)';
        ctx2.fillRect(0, 0, 512, 330);
        for (let i = 0; i < 6; i++) {
          const v = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.1));
          const grad = ctx2.createLinearGradient(0, 330 - v * 220, 0, 330);
          grad.addColorStop(0, i === 2 ? '#ff7a45' : '#9fc2ff');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx2.fillStyle = grad;
          ctx2.fillRect(34 + i * 78, 330 - v * 220, 44, v * 220);
        }
        ctx2.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx2.lineWidth = 3;
        ctx2.beginPath();
        for (let x = 0; x <= 512; x += 8) {
          const y = 150 + Math.sin(x * 0.02 - t * 2.2) * 30 + Math.sin(x * 0.007 + t) * 18;
          if (x === 0) ctx2.moveTo(x, y);
          else ctx2.lineTo(x, y);
        }
        ctx2.stroke();
        const scanY = ((t * 0.5) % 1) * 330;
        const scan = ctx2.createLinearGradient(0, scanY - 20, 0, scanY + 4);
        scan.addColorStop(0, 'rgba(159,194,255,0)');
        scan.addColorStop(1, 'rgba(159,194,255,0.35)');
        ctx2.fillStyle = scan;
        ctx2.fillRect(0, scanY - 20, 512, 24);
        tex.needsUpdate = true;
      };
      animators.push((t) => {
        if (reduced) {
          if (lastDraw < 0) drawScreen(0);
          lastDraw = 0;
          return;
        }
        // About 24 redraws a second: smooth enough to read as live.
        if (t - lastDraw > 1 / 24) {
          lastDraw = t;
          drawScreen(t);
        }
      });
      P('console', 'in', [-1.0, 0, 0], [-1, 0, 0]);
      P('console', 'back', [0, -0.66, 0], [0, -1, 0]);
    }

    // ---- wires: each leaves its port straight out of the face and arrives straight into the next one ----
    const wires: Array<{ curve: THREE.CubicBezierCurve3; tex: THREE.CanvasTexture; length: number }> = [];
    const packets: Array<{ mesh: THREE.Mesh; glow: THREE.Sprite; wire: (typeof wires)[number]; phase: number }> = [];
    const V = (a: [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);
    const wire = (a: Port, b: Port, color: number, lift = 0) => {
      const A = V(a.p);
      const B = V(b.p);
      const na = V(a.n);
      const nb = V(b.n);
      const k = Math.min(2.2, Math.max(0.35, A.distanceTo(B) * 0.45));
      const up = new THREE.Vector3(0, lift, 0);
      const curve = new THREE.CubicBezierCurve3(A, A.clone().addScaledVector(na, k).add(up), B.clone().addScaledVector(nb, k).add(up), B);
      const tex = flowTexture(color === orange ? 'rgba(255,150,100,1)' : 'rgba(190,215,255,1)');
      root.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(curve, 128, 0.04, 14, false),
          new THREE.MeshPhysicalMaterial({ color: 0x2c2d33, metalness: 0.9, roughness: 0.28, clearcoat: 0.7, emissive: color, emissiveMap: tex, emissiveIntensity: 1.8 }),
        ),
      );
      for (const [pt, n] of [[A, na], [B, nb]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.018, 12, 36), basic(color, 0.95));
        ring.position.copy(pt);
        ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize());
        root.add(ring);
      }
      const w = { curve, tex, length: curve.getLength() };
      wires.push(w);
      for (const phase of [0, 0.5]) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), basic(color));
        const glow = glowSprite(color, 0.7);
        mesh.add(glow);
        root.add(mesh);
        packets.push({ mesh, glow, wire: w, phase });
      }
    };

    const pt = (id: string, key: string): Port => ports.get(id)![key];
    wire(pt('sources', 'out'), pt('seam', 'in'), orange);
    wire(pt('seam', 'out'), pt('service', 'in'), orange);
    wire(pt('service', 'out'), pt('stream', 'in'), orange);
    wire(pt('stream', 'out'), pt('console', 'in'), orange);
    wire(pt('service', 'up1'), pt('copilot', 'down1'), blue);
    wire(pt('copilot', 'down2'), pt('service', 'up2'), blue);
    wire(pt('console', 'back'), pt('service', 'back'), blue, -0.2);

    // ---- camera: one tween, eased in and out ----
    let tween: null | { t0: number; dur: number; fromPos: THREE.Vector3; toPos: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3 } = null;
    const ctx: Ctx = {
      focus: (id: string | null) => {
        const from = camera.position.clone();
        const fromT = controls.target.clone();
        let toT: THREE.Vector3;
        let toPos: THREE.Vector3;
        if (id) {
          toT = V(POS[id]).add(new THREE.Vector3(0, 0.6, 0));
          toPos = toT.clone().add(new THREE.Vector3(0.25, 0.4, 1).setLength(9.5));
          controls.autoRotate = false;
        } else {
          toT = HOME_T.clone();
          toPos = HOME_POS.clone();
          controls.autoRotate = !reduced;
        }
        tween = { t0: performance.now(), dur: reduced ? 1 : 1500, fromPos: from, toPos, fromT, toT };
        if (!running) {
          running = true;
          frame = requestAnimationFrame(loop);
        }
      },
    };
    this.ctx = ctx;

    // ---- labels follow each part through the root's current pose ----
    const project = new THREE.Vector3();
    const draw = () => {
      renderer.render(scene, camera);
      const w = container.clientWidth;
      const h = container.clientHeight;
      for (const el of Array.from(container.querySelectorAll<HTMLElement>('.lbl'))) {
        const id = el.dataset['id'] ?? '';
        const part = PARTS.find((p) => p.id === id)!;
        const base = POS[id];
        project.set(base[0], base[1] + part.top, base[2]).applyMatrix4(root.matrixWorld).project(camera);
        el.style.transform = `translate(${((project.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-project.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%, -100%)`;
        el.style.opacity = project.z > 1 ? '0' : '';
      }
    };

    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // Pointer parallax: the system leans toward the cursor, so the depth reads as real.
    let px = 0;
    let py = 0;
    const onMove = (e: PointerEvent) => {
      const r = container.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width) * 2 - 1;
      py = ((e.clientY - r.top) / r.height) * 2 - 1;
    };
    if (!reduced) container.addEventListener('pointermove', onMove);

    let frame = 0;
    let running = false;
    const birth = performance.now() / 1000;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const t = now / 1000;
      const dt = Math.min(0.05, Math.max(0, t - (loop as unknown as { last?: number }).last! || 0));
      (loop as unknown as { last?: number }).last = t;

      if (tween) {
        const tw = tween;
        const p = Math.min(1, (now - tw.t0) / tw.dur);
        const e = easeInOutSine(p);
        camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
        controls.target.lerpVectors(tw.fromT, tw.toT, e);
        if (p >= 1) tween = null;
      }

      // Parts grow in one after another, then ease to the size of the selected one.
      const sel = this.selected();
      ORDER.concat(['copilot']).forEach((id, i) => {
        const g = groups.get(id);
        if (!g) return;
        const grow = reduced ? 1 : easeOutBack(Math.min(1, Math.max(0, (t - (birth + 0.15 + i * 0.12)) / 0.9)));
        g.scale.setScalar(Math.max(0.001, grow * (id === sel ? 1.03 : 1)));
      });
      for (const a of animators) a(t, dt);

      for (const w of wires) w.tex.offset.x = reduced ? 0 : -t * 0.5;
      for (const pk of packets) {
        const speed = 1.6 / pk.wire.length;
        const u = reduced ? pk.phase : (pk.phase + t * speed + 1) % 1;
        pk.mesh.position.copy(pk.wire.curve.getPointAt(u));
        pk.glow.scale.setScalar(0.7 + Math.sin(t * 6 + pk.phase * 10) * 0.08);
      }

      root.rotation.x += ((reduced ? 0 : py * 0.07) - root.rotation.x) * 0.06;
      root.rotation.y += ((reduced ? 0 : px * 0.16) - root.rotation.y) * 0.06;

      controls.update();
      draw();
    };

    // ---- pointer: hover is a pointer cursor; a click selects the part under it ----
    const raycaster = new THREE.Raycaster();
    const idUnder = (obj: THREE.Object3D | null): string | null => {
      let o: THREE.Object3D | null = obj;
      while (o) {
        if (o.userData['id']) return o.userData['id'] as string;
        o = o.parent;
      }
      return null;
    };
    const pickAt = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = raycaster.intersectObjects(Array.from(groups.values()), true)[0];
      return hit ? idUnder(hit.object) : null;
    };
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointermove', (e) => {
      if (down) return;
      canvas.style.cursor = pickAt(e) ? 'pointer' : 'grab';
    });
    canvas.addEventListener('pointerup', (e) => {
      const moved = !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
      down = null;
      if (moved) return;
      const id = pickAt(e);
      this.stopTour();
      this.zone.run(() => this.selected.set(id === this.selected() ? null : id));
      ctx.focus(this.selected());
    });

    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !running) {
        running = true;
        frame = requestAnimationFrame(loop);
      } else if (!entry.isIntersecting && running) {
        running = false;
        cancelAnimationFrame(frame);
      }
    });
    io.observe(container);
    controls.addEventListener('change', () => {
      if (!running) draw();
    });

    this.zone.run(() => this.ready.set(true));
    resize();
    running = true;
    frame = requestAnimationFrame(loop);

    this.destroyRef.onDestroy(() => {
      running = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(resume);
      this.tourId++;
      io.disconnect();
      observer.disconnect();
      container.removeEventListener('pointermove', onMove);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      glowTexture.dispose();
      renderer.dispose();
      canvas.remove();
      this.ctx = null;
    });
  }
}
