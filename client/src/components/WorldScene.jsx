import { useEffect, useRef } from 'react';
import * as THREE from 'three';

// The community as a 3D world: each cluster of people is one chapter of the story.
// The camera flies through the clusters, driven by the same timeline clock (`scrollRef.current.t`) that
// drives the DOM scenes, so the 3D world and the screens can never drift apart.
const SPACING = 26;      // distance between clusters
const SIDE_OFFSET = 3.4; // hero: push the cluster to the right of the headline
const PALETTE = { light: [0x4f46ff, 0x0b8f6f, 0xf08a24], dark: [0x8f88ff, 0x34d3a6, 0xf4a64f] };
const BG = { light: 0xf4f6fb, dark: 0x0a0f1f };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export default function WorldScene({ scrollRef, mids, dark, still = false, lite = false }) {
  const host = useRef(null);
  const api = useRef({});

  // Build once
  useEffect(() => {
    const el = host.current;
    const clusters = mids.length;
    const perCluster = lite ? 26 : 46;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, el.clientWidth / Math.max(1, el.clientHeight), 0.1, 160);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !lite, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1.25 : 1.75));
    renderer.setSize(el.clientWidth, el.clientHeight);
    el.appendChild(renderer.domElement);
    scene.fog = new THREE.Fog(BG.light, 22, 74);

    // deterministic layout so the world is the same on every load
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const nodes = []; const verts = [];
    for (let c = 0; c < clusters; c++) {
      const pts = [];
      for (let i = 0; i < perCluster; i++) {
        const r = 4.5 + rnd() * 3.2, phi = Math.acos(2 * rnd() - 1), th = rnd() * Math.PI * 2;
        const p = new THREE.Vector3(r * Math.sin(phi) * Math.cos(th), r * Math.sin(phi) * Math.sin(th), r * Math.cos(phi) - c * SPACING);
        pts.push(p); nodes.push({ p, s: 0.12 + rnd() * 0.2, k: i % 3 });
      }
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (pts[i].distanceTo(pts[j]) < 3.7) verts.push(pts[i], pts[j]);
    }
    // a few long "help" links between neighbouring clusters, so the world reads as one connected network
    for (let c = 0; c < clusters - 1; c++) for (let n = 0; n < 5; n++) {
      const a = nodes[c * perCluster + Math.floor(rnd() * perCluster)].p, b = nodes[(c + 1) * perCluster + Math.floor(rnd() * perCluster)].p;
      verts.push(a, b);
    }

    const dotGeo = new THREE.SphereGeometry(1, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const dots = new THREE.InstancedMesh(dotGeo, dotMat, nodes.length);
    const m4 = new THREE.Object3D();
    nodes.forEach((n, i) => { m4.position.copy(n.p); m4.scale.setScalar(n.s); m4.updateMatrix(); dots.setMatrixAt(i, m4.matrix); });
    scene.add(dots);
    const lineGeo = new THREE.BufferGeometry().setFromPoints(verts);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x4f46ff, transparent: true, opacity: 0.22 });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    scene.add(lines);

    const paint = (mode) => {
      const pal = PALETTE[mode]; const c = new THREE.Color();
      nodes.forEach((n, i) => dots.setColorAt(i, c.set(pal[n.k])));
      dots.instanceColor.needsUpdate = true;
      lineMat.color.set(pal[0]); lineMat.opacity = mode === 'dark' ? 0.38 : 0.22;
      scene.fog.color.set(BG[mode]);
    };
    paint('light');

    const mouse = { x: 0, y: 0 };
    const onMove = (e) => { mouse.x = (e.clientX / window.innerWidth - 0.5) * 2; mouse.y = (e.clientY / window.innerHeight - 0.5) * 2; };
    window.addEventListener('mousemove', onMove);
    const resize = () => { const w = el.clientWidth, h = Math.max(1, el.clientHeight); camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); };
    const ro = new ResizeObserver(resize); ro.observe(el);

    // Camera position from the shared timeline clock: it rests at each cluster, then flies through to the next.
    const place = (t, time) => {
      let k = 0; for (let i = 0; i < mids.length - 1; i++) if (t >= mids[i]) k = i;
      const last = k >= mids.length - 1;
      const frac = last ? 0 : (t - mids[k]) / (mids[k + 1] - mids[k]);
      const s = last ? 0 : smooth(0.3, 0.85, frac);
      const pos = k + s;
      const bell = Math.sin(Math.PI * s);
      const wide = el.clientWidth > 760;
      const heroShift = 1 - smooth(0, mids[1] - 1.6, t);          // cluster sits right of the headline at first
      camera.position.set((wide ? -SIDE_OFFSET : 0) * heroShift + mouse.x * 0.5, (wide ? 0 : 2.6 * heroShift) + -mouse.y * 0.35 + Math.sin(time * 0.5) * 0.15, 14 - pos * SPACING);
      camera.rotation.z = Math.sin(t * 0.4) * 0.03 * (0.4 + bell);
      camera.fov = 55 + 20 * bell;               // field-of-view punch while flying through = speed
      camera.updateProjectionMatrix();
      dots.rotation.z = lines.rotation.z = 0;
    };

    let raf; const clock = new THREE.Clock();
    const frame = () => {
      const t = scrollRef?.current?.t || 0;
      place(t, clock.getElapsedTime());
      renderer.render(scene, camera);
    };
    const loop = () => { frame(); raf = requestAnimationFrame(loop); };
    api.current = { paint, frame, start: () => { if (!raf) loop(); }, stop: () => { cancelAnimationFrame(raf); raf = 0; } };

    if (still) frame(); else loop();

    // pause when off-screen
    const io = new IntersectionObserver(([e]) => { if (still) return; e.isIntersecting ? api.current.start() : api.current.stop(); }, { threshold: 0 });
    io.observe(el);

    return () => {
      cancelAnimationFrame(raf); raf = 0; io.disconnect(); ro.disconnect();
      window.removeEventListener('mousemove', onMove);
      dotGeo.dispose(); dotMat.dispose(); lineGeo.dispose(); lineMat.dispose(); dots.dispose(); renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [mids, still, lite, scrollRef]);

  // Recolour when the theme changes (no rebuild)
  useEffect(() => { api.current.paint?.(dark ? 'dark' : 'light'); if (still) api.current.frame?.(); }, [dark, still]);

  return <div ref={host} className="lp-world" aria-hidden="true" />;
}
