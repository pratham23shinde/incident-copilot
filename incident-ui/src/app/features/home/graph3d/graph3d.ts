import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import type * as THREE from 'three';
import { IncidentService } from '../../../core/incident.service';
import type { Health, ServiceHealth } from '../../../core/models';

/** Layout on the same 1000 x 470 map the console topology uses, so both views show the same shape. */
const POSITIONS: Record<string, { x: number; y: number }> = {
  gateway: { x: 110, y: 200 },
  'checkout-api': { x: 360, y: 200 },
  payments: { x: 610, y: 90 },
  inventory: { x: 610, y: 310 },
  ledger: { x: 860, y: 90 },
  'postgres-orders': { x: 860, y: 310 },
  kafka: { x: 360, y: 400 },
  notifications: { x: 610, y: 400 },
};

const HEALTH_COLOR: Record<Health, number> = { healthy: 0x3fcf8e, degraded: 0xf5a524, down: 0xff5f57 };
const ROOT_COLOR = 0xff7a45;
const HOME_POS = { x: 6.8, y: 3.2, z: 8.4 };
const HOME_TARGET = { x: 0, y: -0.2, z: 0 };
const FOCUS_DISTANCE = 6.4;

interface GraphService extends ServiceHealth {
  inTrail: boolean;
  root: boolean;
  calledBy: string[];
}

interface Model {
  services: GraphService[];
  trailed: boolean;
  rootName: string | null;
  caption: string;
}

interface NodeView {
  mesh: THREE.Mesh;
  mat: THREE.MeshPhysicalMaterial;
  base: THREE.Vector3;
  index: number;
  born: number;
  hover: number;
  hovered: boolean;
  root: boolean;
  dim: boolean;
  color: number;
}

interface Tween {
  t0: number;
  dur: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

interface Ctx {
  THREE: typeof THREE;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: { update: () => void; target: THREE.Vector3; autoRotate: boolean; minDistance: number };
  nodes: Map<string, NodeView>;
  pos: Map<string, THREE.Vector3>;
  edges: THREE.Group;
  pulses: THREE.Group;
  pulseList: Array<{ mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; phase: number }>;
  glow: THREE.Sprite;
  tween: Tween | null;
  clock: number;
  raycaster: THREE.Raycaster;
  focus: (name: string | null) => void;
  draw: () => void;
  reduced: boolean;
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutBack = (x: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

@Component({
  selector: 'app-graph3d',
  templateUrl: './graph3d.html',
  styleUrl: './graph3d.scss',
  imports: [DecimalPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Graph3d {
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly store = inject(IncidentService);

  protected readonly unsupported = signal(false);
  protected readonly pickedId = signal<string | null>(null);
  protected readonly selected = signal<string | null>(null);
  protected readonly hovered = signal<string | null>(null);

  protected readonly open = computed(() => this.store.incidents().filter((i) => i.status !== 'resolved'));
  protected readonly current = computed(() => this.open().find((i) => i.id === this.pickedId()) ?? this.open()[0] ?? null);

  /** The live model the scene is drawn from: services, their health, and the incident's trail. */
  protected readonly model = computed<Model>(() => {
    const inc = this.current();
    const trail = new Set<string>([...(inc?.services ?? []), ...(inc?.rootCause ? [inc.rootCause] : [])]);
    const services = this.store.services();
    const graphServices: GraphService[] = services.map((s) => ({
      ...s,
      inTrail: trail.has(s.name),
      root: s.name === inc?.rootCause,
      calledBy: services.filter((o) => o.dependsOn.includes(s.name)).map((o) => o.name),
    }));
    return {
      services: graphServices,
      trailed: trail.size > 0,
      rootName: inc?.rootCause ?? null,
      caption: this.captionFor(inc?.rootCause ?? null, inc?.services ?? []),
    };
  });

  protected readonly labels = computed(() => this.model().services.map((s) => s.name));
  protected readonly selectedService = computed(() => this.model().services.find((s) => s.name === this.selected()) ?? null);

  private ctx: Ctx | null = null;

  constructor() {
    // Whenever the live data changes, the scene follows: colours, dimming, links and pulses.
    effect(() => {
      const m = this.model();
      if (this.ctx) this.apply(this.ctx, m);
    });
    afterNextRender(() => {
      void this.init();
    });
  }

  protected pick(id: string): void {
    this.pickedId.set(id);
    this.select(null);
  }

  /** Selects a service: the camera flies to it and its card opens. null returns to the overview. */
  protected select(name: string | null): void {
    this.selected.set(name);
    this.ctx?.focus(name);
  }

  protected quiet(name: string): boolean {
    const m = this.model();
    return m.trailed && !m.services.find((s) => s.name === name)?.inTrail;
  }

  protected isLit(name: string): boolean {
    const m = this.model();
    return !m.trailed || !!m.services.find((s) => s.name === name)?.inTrail;
  }

  private captionFor(root: string | null, services: string[]): string {
    if (!this.open().length) return 'No open incidents. Every service is quiet.';
    const others = services.filter((s) => s !== root);
    return root ? `Root cause ${root}${others.length ? ' · affecting ' + others.join(', ') : ''}` : 'Tracing the cause. No root service named yet.';
  }

  /** Services without a fixed place sit on a ring so every one still shows. */
  private place(name: string, index: number, count: number): { x: number; y: number; z: number } {
    const p = POSITIONS[name];
    if (p) {
      const z = (((name.length * 37) % 9) / 9) * 2.2 - 1.1;
      return { x: (p.x - 500) / 110, y: (235 - p.y) / 110, z };
    }
    const a = (index / Math.max(count, 1)) * Math.PI * 2;
    return { x: Math.cos(a) * 3.2, y: 0, z: Math.sin(a) * 3.2 };
  }

  private async init(): Promise<void> {
    const container = this.host().nativeElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const [THREE, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/controls/OrbitControls.js'),
      import('three/examples/jsm/environments/RoomEnvironment.js'),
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
    renderer.toneMappingExposure = 1.15;
    const canvas = renderer.domElement;
    canvas.className = 'gl';
    container.prepend(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0d0d0f, 0.045);
    // Real reflections: a studio environment that the glossy materials pick up.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(HOME_POS.x, HOME_POS.y, HOME_POS.z);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 22;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.5;
    controls.target.set(HOME_TARGET.x, HOME_TARGET.y, HOME_TARGET.z);

    let resume: number | undefined;
    let focusedName: string | null = null;
    controls.addEventListener('start', () => {
      if (ctx.tween) ctx.tween = null;
      controls.autoRotate = false;
      window.clearTimeout(resume);
    });
    controls.addEventListener('end', () => {
      if (focusedName) return;
      resume = window.setTimeout(() => (controls.autoRotate = !reduced), 3500);
    });

    scene.add(new THREE.AmbientLight(0xffffff, 0.25));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 7, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x7fb0ff, 0.8);
    rim.position.set(-6, 2, -4);
    scene.add(rim);

    const dustGeo = new THREE.BufferGeometry();
    const dust = new Float32Array(240 * 3);
    for (let i = 0; i < dust.length; i++) dust[i] = (Math.random() - 0.5) * 22;
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
    scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x8a8780, size: 0.03, transparent: true, opacity: 0.5 })));

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 128;
    const g = glowCanvas.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,122,69,0.9)');
      grad.addColorStop(1, 'rgba(255,122,69,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(glowCanvas), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    glow.scale.setScalar(1.9);
    glow.visible = false;
    scene.add(glow);

    const edges = new THREE.Group();
    const pulses = new THREE.Group();
    scene.add(edges, pulses);

    const ctx: Ctx = {
      THREE,
      scene,
      camera,
      renderer,
      controls,
      nodes: new Map(),
      pos: new Map(),
      edges,
      pulses,
      pulseList: [],
      glow,
      tween: null,
      clock: 0,
      raycaster: new THREE.Raycaster(),
      focus: () => undefined,
      draw: () => undefined,
      reduced,
    };

    // Camera fly-to: the view eases to a node, or back to the overview.
    ctx.focus = (name: string | null) => {
      focusedName = name && ctx.pos.has(name) ? name : null;
      const from = camera.position.clone();
      const fromTarget = controls.target.clone();
      let toTarget: THREE.Vector3;
      let toPos: THREE.Vector3;
      if (name && ctx.pos.has(name)) {
        toTarget = ctx.pos.get(name)!.clone();
        const dir = from.clone().sub(fromTarget).normalize();
        toPos = toTarget.clone().add(dir.multiplyScalar(FOCUS_DISTANCE));
        controls.autoRotate = false;
      } else {
        toTarget = new THREE.Vector3(HOME_TARGET.x, HOME_TARGET.y, HOME_TARGET.z);
        toPos = new THREE.Vector3(HOME_POS.x, HOME_POS.y, HOME_POS.z);
        controls.autoRotate = !reduced;
      }
      ctx.tween = { t0: performance.now(), dur: reduced ? 1 : 950, fromPos: from, toPos, fromTarget, toTarget };
      if (!running) {
        running = true;
        frame = requestAnimationFrame(loop);
      }
    };

    const labelEls = () => Array.from(container.querySelectorAll<HTMLElement>('.lbl'));
    const project = new THREE.Vector3();
    const draw = () => {
      renderer.render(scene, camera);
      const w = container.clientWidth;
      const h = container.clientHeight;
      for (const el of labelEls()) {
        const p = ctx.pos.get(el.dataset['name'] ?? '');
        if (!p) continue;
        project.copy(p).project(camera);
        const x = (project.x * 0.5 + 0.5) * w;
        const y = (-project.y * 0.5 + 0.5) * h;
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -190%)`;
        el.style.opacity = project.z > 1 ? '0' : '';
      }
    };
    ctx.draw = draw;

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

    let frame = 0;
    let running = false;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const t = now / 1000;
      ctx.clock = t;

      if (ctx.tween) {
        const tw = ctx.tween;
        const p = Math.min(1, (now - tw.t0) / tw.dur);
        const e = easeInOut(p);
        camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
        controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
        if (p >= 1) ctx.tween = null;
      }

      for (const n of ctx.nodes.values()) {
        const grow = reduced ? 1 : easeOutBack(Math.min(1, Math.max(0, (t - n.born - n.index * 0.07) / 0.8)));
        n.hover += ((n.hovered ? 1 : 0) - n.hover) * 0.14;
        const base = n.root ? 1.4 : 1;
        n.mesh.scale.setScalar(Math.max(0.001, grow * base * (1 + n.hover * 0.22)));
        n.mesh.position.set(n.base.x, n.base.y + (reduced ? 0 : Math.sin(t * 1.2 + n.index) * 0.04), n.base.z);
        n.mat.emissiveIntensity = (n.root ? 0.45 : n.dim ? 0.05 : 0.2) + n.hover * 0.5;
      }

      for (const p of ctx.pulseList) {
        const u = reduced ? 0.5 : (t * 0.22 + p.phase) % 1;
        p.mesh.position.lerpVectors(p.from, p.to, u);
      }
      if (!reduced) glow.scale.setScalar(1.9 + Math.sin(t * 2.2) * 0.1);
      controls.update();
      draw();

      // Keep looping while anything moves: a tween, a node still growing, or auto-rotate.
      if (!ctx.tween && !controls.autoRotate && !visibleAndAnimating(t) && !dragging) {
        running = false;
        cancelAnimationFrame(frame);
      }
    };

    /** True while a node is still on its way in, so the loop keeps going during the entrance. */
    const visibleAndAnimating = (t: number) => [...ctx.nodes.values()].some((n) => t - n.born < 1.6 + n.index * 0.07);

    let dragging = false;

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

    const pointerNdc = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    const pickNode = (e: PointerEvent): string | null => {
      ctx.raycaster.setFromCamera(pointerNdc(e), camera);
      const hit = ctx.raycaster.intersectObjects(Array.from(ctx.nodes.values()).map((n) => n.mesh))[0];
      return hit ? (hit.object.userData['name'] as string) : null;
    };

    // Hover: the node under the pointer grows and glows, its label lights, and the cursor says "click".
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY };
      dragging = true;
      if (!running) {
        running = true;
        frame = requestAnimationFrame(loop);
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (down) return;
      const name = pickNode(e);
      canvas.style.cursor = name ? 'pointer' : 'grab';
      for (const [n, v] of ctx.nodes) v.hovered = n === name;
      if (name !== this.hovered()) this.zone.run(() => this.hovered.set(name));
      if (!running) {
        running = true;
        frame = requestAnimationFrame(loop);
      }
    });
    canvas.addEventListener('pointerleave', () => {
      for (const v of ctx.nodes.values()) v.hovered = false;
      this.zone.run(() => this.hovered.set(null));
    });
    canvas.addEventListener('pointerup', (e) => {
      dragging = false;
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
        down = null;
        return;
      }
      const name = pickNode(e);
      down = null;
      // A click on a node selects it; a click on empty space returns to the overview.
      this.zone.run(() => this.select(name === this.selected() ? null : name));
    });
    controls.addEventListener('change', () => {
      if (!running) draw();
    });

    this.ctx = ctx;
    this.apply(ctx, this.model());
    if (!running) {
      running = true;
      frame = requestAnimationFrame(loop);
    }

    this.destroyRef.onDestroy(() => {
      running = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(resume);
      io.disconnect();
      observer.disconnect();
      controls.dispose();
      pmrem.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      canvas.remove();
      this.ctx = null;
    });
  }

  /** Brings the scene in line with the live model. Called on start and whenever the data changes. */
  private apply(c: Ctx, m: Model): void {
    const { THREE } = c;
    const count = m.services.length;
    const trail = new Set(m.services.filter((s) => s.inTrail).map((s) => s.name));

    const seen = new Set<string>();
    m.services.forEach((s, i) => {
      seen.add(s.name);
      const p = this.place(s.name, i, count);
      const base = new THREE.Vector3(p.x, p.y, p.z);
      let node = c.nodes.get(s.name);
      if (!node) {
        const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.28, metalness: 0.05, clearcoat: 0.9, clearcoatRoughness: 0.15 });
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 28), mat);
        mesh.userData['name'] = s.name;
        mesh.scale.setScalar(0.001);
        c.scene.add(mesh);
        node = { mesh, mat, base, index: i, born: c.clock, hover: 0, hovered: false, root: false, dim: false, color: 0 };
        c.nodes.set(s.name, node);
      }
      node.base.copy(base);
      node.index = i;
      c.pos.set(s.name, base.clone());
      node.root = s.root;
      node.dim = m.trailed && !s.inTrail;
      node.color = HEALTH_COLOR[s.health];
      node.mat.color.setHex(node.color);
      node.mat.emissive.setHex(s.root ? ROOT_COLOR : node.color);
      node.mat.transparent = node.dim;
      node.mat.opacity = node.dim ? 0.28 : 1;
      node.mesh.userData['name'] = s.name;
    });
    for (const [name, node] of c.nodes) {
      if (seen.has(name)) continue;
      c.scene.remove(node.mesh);
      node.mesh.geometry.dispose();
      node.mat.dispose();
      c.nodes.delete(name);
      c.pos.delete(name);
    }

    // Links: a tube per dependency. Links inside the trail are lit; the rest stay quiet.
    c.edges.clear();
    c.pulses.clear();
    c.pulseList = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const s of m.services) {
      for (const dep of s.dependsOn) {
        const a = c.pos.get(s.name);
        const b = c.pos.get(dep);
        if (!a || !b) continue;
        const hot = m.trailed && trail.has(s.name) && trail.has(dep);
        const dim = m.trailed && !hot;
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const r = hot ? 0.05 : 0.03;
        const mat = new THREE.MeshPhysicalMaterial({
          color: hot ? ROOT_COLOR : 0x5a5a60,
          emissive: hot ? ROOT_COLOR : 0x000000,
          emissiveIntensity: hot ? 0.6 : 0,
          transparent: dim,
          opacity: dim ? 0.25 : 1,
          roughness: 0.35,
          clearcoat: 0.5,
        });
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
        tube.position.copy(a).add(b).multiplyScalar(0.5);
        tube.quaternion.setFromUnitVectors(up, dir.normalize());
        c.edges.add(tube);

        // Impact travels from the dependency back toward its caller on lit links.
        if (hot) {
          [0, 0.5].forEach((phase) => {
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb08a }));
            c.pulses.add(mesh);
            c.pulseList.push({ mesh, from: b.clone(), to: a.clone(), phase });
          });
        }
      }
    }

    const root = m.services.find((s) => s.root);
    c.glow.visible = !!root;
    if (root) c.glow.position.copy(c.pos.get(root.name)!);
    c.draw();
  }
}
