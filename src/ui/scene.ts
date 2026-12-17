import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { AU, DAY, MU_SUN, PLANETS, PLANET_NAMES, planetState, type PlanetName } from "../core/ephemeris";
import type { Transfer } from "../core/mission";
import { propagate } from "../core/twobody";
import type { Vec3 } from "../core/vec";

/** Ecliptic km to scene units (1 AU), with ecliptic north pointing up. */
const toScene = (r: Vec3) => new THREE.Vector3(r[0] / AU, r[2] / AU, -r[1] / AU);

export class SolarScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.01, 200);
  private controls: OrbitControls;
  private planets = new Map<PlanetName, THREE.Mesh>();
  private arc = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffc857 }));
  private craft = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  private transfer: Transfer | null = null;
  private from: PlanetName = "Earth";

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x10131c);
    host.append(this.renderer.domElement);
    this.camera.position.set(0.4, 2.9, 2.9);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.minDistance = 0.4;
    this.controls.maxDistance = 40;

    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffe2a0 })));
    this.scene.add(new THREE.PointLight(0xfff1d6, 4, 0, 0.6), new THREE.AmbientLight(0x8892b0, 0.7));
    for (const name of PLANET_NAMES) {
      const size = 0.016 * (PLANETS[name].radius / 6378) ** 0.4;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(size * 1.8, 32, 24), new THREE.MeshStandardMaterial({ color: PLANETS[name].color, roughness: 0.9 }));
      this.planets.set(name, mesh);
      this.scene.add(mesh, this.orbitLine(name));
    }
    this.arc.frustumCulled = false;
    this.scene.add(this.arc, this.craft);
    this.craft.visible = false;
    new ResizeObserver(() => this.resize()).observe(host);
    this.renderer.setAnimationLoop(() => { this.controls.update(); this.renderer.render(this.scene, this.camera); });
  }

  private orbitLine(name: PlanetName) {
    const period = 365.25 * PLANETS[name].elements[0]! ** 1.5;
    const points = Array.from({ length: 257 }, (_, i) => toScene(planetState(name, 9500 + (period * i) / 256).r));
    return new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: PLANETS[name].color, transparent: true, opacity: 0.35 }));
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setTransfer(from: PlanetName, t: Transfer | null) {
    this.from = from;
    this.transfer = t;
    this.arc.visible = this.craft.visible = !!t;
    if (!t) return;
    const start = { r: planetState(from, t.depart).r, v: t.v1 };
    const points = Array.from({ length: 201 }, (_, i) => toScene(propagate(start, (t.tofDays * DAY * i) / 200, MU_SUN).r));
    this.arc.geometry.dispose();
    this.arc.geometry = new THREE.BufferGeometry().setFromPoints(points);
  }

  setTime(days: number) {
    for (const [name, mesh] of this.planets) mesh.position.copy(toScene(planetState(name, days).r));
    const t = this.transfer;
    if (!t) return;
    const dt = Math.max(0, Math.min(t.tofDays, days - t.depart)) * DAY;
    this.craft.position.copy(toScene(propagate({ r: planetState(this.from, t.depart).r, v: t.v1 }, dt, MU_SUN).r));
  }

  frame(outerAu: number) {
    this.camera.position.set(0.25 * outerAu, 1.85 * outerAu, 1.85 * outerAu);
    this.controls.target.set(0, 0, 0);
  }
}
