"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

// Animated indigo 3D background — floating wireframe polyhedra + drifting
// particles, gently reacting to the pointer. Purely decorative, sits behind
// the UI (pointer-events: none) and is tuned to stay light and readable.
export default function ThreeBackground() {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.z = 14;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0); // transparent — page gradient shows through
    mount.appendChild(renderer.domElement);

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.DirectionalLight(0x6366f1, 1.1);
    key.position.set(6, 8, 10);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x818cf8, 0.7);
    rim.position.set(-8, -4, 6);
    scene.add(rim);

    // Floating shapes
    const group = new THREE.Group();
    scene.add(group);
    const palette = [0x818cf8, 0xa5b4fc, 0x6366f1, 0xc7d2fe];
    const geoms = [
      new THREE.IcosahedronGeometry(1.5, 0),
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.DodecahedronGeometry(1.3, 0),
      new THREE.TorusGeometry(1.1, 0.32, 10, 22),
    ];
    const shapes = [];
    const COUNT = 8;
    for (let i = 0; i < COUNT; i++) {
      const color = palette[i % palette.length];
      const g = geoms[i % geoms.length];
      // Wireframe only — no solid fill, so nothing smudges behind the cards.
      const wire = new THREE.LineSegments(
        new THREE.WireframeGeometry(g),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.32 })
      );
      const mesh = new THREE.Group();
      mesh.add(wire);
      const s = 0.6 + Math.random() * 1.0;
      mesh.scale.setScalar(s);
      // Spread wide and push well back so they stay faint and out of the way.
      mesh.position.set((Math.random() - 0.5) * 34, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 10 - 9);
      mesh.userData = {
        rx: (Math.random() - 0.5) * 0.004,
        ry: (Math.random() - 0.5) * 0.004,
        floatSpeed: 0.3 + Math.random() * 0.6,
        floatAmp: 0.4 + Math.random() * 0.6,
        baseY: mesh.position.y,
        phase: Math.random() * Math.PI * 2,
      };
      group.add(mesh);
      shapes.push(mesh);
    }

    // Particle field
    const pCount = 180;
    const positions = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 40;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20 - 4;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({ color: 0xa5b4fc, size: 0.06, transparent: true, opacity: 0.35 })
    );
    scene.add(particles);

    // Pointer parallax
    const target = { x: 0, y: 0 };
    const onPointer = (e) => {
      target.x = (e.clientX / window.innerWidth - 0.5) * 2;
      target.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointer);

    const onResize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let raf;
    let running = true;
    const onVisibility = () => {
      running = !document.hidden;
      if (running) tick();
    };
    document.addEventListener("visibilitychange", onVisibility);

    function tick() {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      for (const m of shapes) {
        m.rotation.x += m.userData.rx;
        m.rotation.y += m.userData.ry;
        m.position.y = m.userData.baseY + Math.sin(t * m.userData.floatSpeed + m.userData.phase) * m.userData.floatAmp;
      }
      particles.rotation.y = t * 0.02;
      group.rotation.y += (target.x * 0.4 - group.rotation.y) * 0.03;
      group.rotation.x += (target.y * 0.25 - group.rotation.x) * 0.03;
      renderer.render(scene, camera);
    }
    tick();

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      renderer.dispose();
      geoms.forEach((g) => g.dispose());
      pGeo.dispose();
      shapes.forEach((m) => m.children.forEach((c) => c.material && c.material.dispose()));
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="bg3d" ref={mountRef} aria-hidden="true" />;
}
