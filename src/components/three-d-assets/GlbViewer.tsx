"use client";

// ---------------------------------------------------------------------------
// The machine itself, once its Three.js model has landed (the 3d-builds route A
// output: one named node per part, extras { explode_mm }). Drag to spin; the
// steel ruler's `explode` (0..1) slides every part out along its own offset, or
// straight out from the centre when a part has none.
//
// Loaded only when a GLB exists, client-only, and it stops drawing when it is
// off screen. Without WebGL it says so and the pictures stay.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";

export default function GlbViewer({ url, explode, title }: { url: string; explode: number; title: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const e = useRef(explode);
  const [failed, setFailed] = useState("");
  e.current = explode;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let stop = false;
    let cleanup = () => {};
    (async () => {
      try {
        const THREE = await import("three");
        const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
        const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
        const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
        if (stop) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
        el.appendChild(renderer.domElement);
        const scene = new THREE.Scene();
        // Metal only shows what it reflects: with lamps alone, dark anodised parts render almost black.
        // A soft studio room gives every machine something to reflect.
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.95;
        const pmrem = new THREE.PMREMGenerator(renderer);
        const studio = pmrem.fromScene(new RoomEnvironment(), 0.04);
        pmrem.dispose();
        scene.environment = studio.texture;
        scene.environmentIntensity = 0.7;
        scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7a8a, 0.25));
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(3, 5, 4);
        scene.add(key);
        const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 200);
        const controls = new OrbitControls(cam, renderer.domElement);
        controls.enableDamping = true;
        controls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        controls.autoRotateSpeed = 0.8;

        const gltf = await new GLTFLoader().loadAsync(url);
        if (stop) return;
        const root = gltf.scene;
        scene.add(root);
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3()).length() || 1;
        const center = box.getCenter(new THREE.Vector3());
        root.position.sub(center);
        cam.position.set(size * 0.9, size * 0.55, size * 0.9);
        controls.target.set(0, 0, 0);

        // Each part's home and its way out.
        const parts = root.children.map((o) => {
          const ex = (o.userData?.explode_mm as number[] | undefined) ?? null;
          const home = o.position.clone();
          const dir = ex ? new THREE.Vector3(ex[0], ex[1], ex[2]).multiplyScalar(0.001) : home.clone().normalize().multiplyScalar(size * 0.25);
          return { o, home, dir };
        });
        // A wide explode flies parts well past the assembled box, so the camera backs off with it
        // (and comes back in as the ruler closes), keeping every part in frame. A manual zoom is kept:
        // only the ratio is applied.
        // Measured on the real exploded box (fully out, then put back), never from the file's origin.
        for (const p of parts) p.o.position.copy(p.home).add(p.dir);
        const outBox = new THREE.Box3().setFromObject(root);
        for (const p of parts) p.o.position.copy(p.home);
        const outCenter = outBox.getCenter(new THREE.Vector3());
        // The bounding sphere of the exploded box vs the assembled one: an orbiting camera sees any side.
        const spread = Math.max(1, outBox.getSize(new THREE.Vector3()).length() / size);
        const target = new THREE.Vector3();
        let fit = 1;

        let visible = true;
        const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting));
        io.observe(el);
        let shown = 0;
        renderer.setAnimationLoop(() => {
          if (!visible) return;
          const w = el.clientWidth, h = el.clientHeight;
          if (renderer.domElement.width !== Math.round(w * renderer.getPixelRatio())) {
            renderer.setSize(w, h, false);
            cam.aspect = w / Math.max(1, h);
            cam.updateProjectionMatrix();
          }
          shown += (e.current - shown) * 0.12;
          for (const p of parts) p.o.position.copy(p.home).addScaledVector(p.dir, shown);
          const want = 1 + (spread - 1) * shown;
          if (Math.abs(want - fit) > 1e-4) {
            // Keep the camera's offset from the target (so a manual orbit or zoom is kept), scale it,
            // and slide the target toward the exploded box's centre.
            const offset = cam.position.clone().sub(target).multiplyScalar(want / fit);
            target.copy(outCenter).multiplyScalar(shown);
            cam.position.copy(target).add(offset);
            controls.target.copy(target);
            fit = want;
          }
          controls.update();
          renderer.render(scene, cam);
        });
        cleanup = () => {
          io.disconnect();
          renderer.setAnimationLoop(null);
          controls.dispose();
          studio.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
      } catch (err) {
        reportCaught(err, "3d-assets/glb");
        if (!stop) setFailed("The 3D model couldn't open in this browser, so the pictures are shown instead.");
      }
    })();
    return () => {
      stop = true;
      cleanup();
    };
  }, [url]);

  return (
    <div ref={host} style={{ position: "absolute", inset: 0 }} aria-label={`${title}, in 3D. Drag to spin.`} role="img">
      {failed && <span className="tda-boom-note">{failed}</span>}
    </div>
  );
}
