import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/* ── Config ────────────────────────────────────────────────────────────── */
const BASE_MODEL_URL    = "/models/land-model.glb";
const OVERLAY_MODEL_URL = "/models/land-model.glb";
const MASK_RADIUS_FRAC  = 0.2;

export default function MapPage() {
  const mountRef = useRef(null);
  const [loadMsg, setLoadMsg] = useState("Initialising…");

  useEffect(() => {
    const mount = mountRef.current;
    let W = mount.clientWidth;
    let H = mount.clientHeight;

    /* ── Renderer ──────────────────────────────────────────────────────── */
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(W, H);
    renderer.shadowMap.enabled = true;
    renderer.autoClear = false;
    mount.appendChild(renderer.domElement);

    /* ── Scene ─────────────────────────────────────────────────────────── */
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0e1a);
    scene.fog = new THREE.FogExp2(0x0a0e1a, 0.010);

    /* ── Camera ────────────────────────────────────────────────────────── */
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.01, 4000);
    let scrollT = 0;
    const pan = { x: 0, z: 0 };
    let radius = 10;

    function applyCamera() {
      const minY = radius * 1.8, maxY = radius * 3.0;
      const maxZ = radius * 1.6;
      camera.position.set(
        pan.x,
        THREE.MathUtils.lerp(minY, maxY, 1 - scrollT),
        pan.z + THREE.MathUtils.lerp(0, maxZ, scrollT)
      );
      camera.lookAt(pan.x, 0, pan.z);
    }

    /* ── Lighting ──────────────────────────────────────────────────────── */
    scene.add(new THREE.AmbientLight(0x334466, 1.6));
    const sun = new THREE.DirectionalLight(0xffeedd, 2.4);
    sun.position.set(60, 120, 60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0x3366aa, 0.7);
    fill.position.set(-40, 30, -40);
    scene.add(fill);

    /* ── Stars ─────────────────────────────────────────────────────────── */
    const sv = [];
    for (let i = 0; i < 1400; i++)
      sv.push((Math.random() - .5) * 900, Math.random() * 200 + 80, (Math.random() - .5) * 900);
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(sv, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x99bbff, size: 0.35 })));

    /* ── Stencil disk (screen-space) ───────────────────────────────────── */
    const stencilScene  = new THREE.Scene();
    const stencilCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const diskMesh = (() => {
      const geo = new THREE.CircleGeometry(1, 72);
      const mat = new THREE.MeshBasicMaterial({
        colorWrite: false, depthWrite: false,
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilRef: 1,
        stencilZPass: THREE.ReplaceStencilOp,
      });
      return new THREE.Mesh(geo, mat);
    })();
    stencilScene.add(diskMesh);

    function scaleDisk() {
      W = mount.clientWidth; H = mount.clientHeight;
      const shorter = Math.min(W, H);
      diskMesh.scale.set(
        (shorter * MASK_RADIUS_FRAC) / (W / 2),
        (shorter * MASK_RADIUS_FRAC) / (H / 2),
        1
      );
    }
    scaleDisk();

    /* ── Materials ─────────────────────────────────────────────────────── */
    function setBaseMaterials(group) {
      group.traverse(c => {
        if (!c.isMesh) return;
        c.castShadow = true;
        c.receiveShadow = true;
        c.renderOrder = 1;
      });
    }

    const overlayMat = new THREE.MeshStandardMaterial({
      color: 0xff2233, roughness: 0.5, metalness: 0.12,
      stencilWrite: false,
      stencilFunc: THREE.EqualStencilFunc, stencilRef: 1,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.KeepStencilOp,
    });

    function setOverlayMaterials(group) {
      group.traverse(c => {
        if (!c.isMesh) return;
        c.material = overlayMat;
        c.renderOrder = 2;
      });
    }

    /* ── GLTF loading ──────────────────────────────────────────────────── */
    const loader = new GLTFLoader();
    let baseGroup = null, overlayGroup = null, loadCount = 0;

    function onBothLoaded() {
      setLoadMsg(null);

      const box = new THREE.Box3().setFromObject(baseGroup);
      const centre = new THREE.Vector3();
      box.getCenter(centre);
      const size = new THREE.Vector3();
      box.getSize(size);
      radius = Math.max(size.x, size.y, size.z) * 0.5;

      const offset = centre.clone().setY(0);
      baseGroup.position.sub(offset);
      overlayGroup.position.sub(offset);

      applyCamera();
    }

    function makeFallback(color, yOff = 0) {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(10, 1.5, 10),
        new THREE.MeshStandardMaterial({ color })
      );
      mesh.position.y = yOff;
      g.add(mesh);
      return g;
    }

    function tryLoad(url, onSuccess, fallbackColor, yOff = 0) {
      loader.load(
        url,
        onSuccess,
        xhr => { if (xhr.total) setLoadMsg(`${url.split("/").pop()} · ${Math.round(xhr.loaded / xhr.total * 100)}%`); },
        err => {
          console.warn(url, "failed:", err);
          setLoadMsg(`⚠ ${url.split("/").pop()} not found → placeholder`);
          onSuccess({ scene: makeFallback(fallbackColor, yOff) });
        }
      );
    }

    tryLoad(BASE_MODEL_URL, gltf => {
      baseGroup = gltf.scene;
      setBaseMaterials(baseGroup);
      scene.add(baseGroup);
      if (++loadCount === 2) onBothLoaded();
    }, 0x334455);

    tryLoad(OVERLAY_MODEL_URL, gltf => {
      overlayGroup = gltf.scene;
      setOverlayMaterials(overlayGroup);
      scene.add(overlayGroup);
      if (++loadCount === 2) onBothLoaded();
    }, 0xff2233, 0.8);

    /* ── Scroll → zoom/tilt ────────────────────────────────────────────── */
    const onWheel = e => {
      e.preventDefault();
      scrollT = THREE.MathUtils.clamp(scrollT + e.deltaY * 0.001, 0, 1);
      applyCamera();
    };
    mount.addEventListener("wheel", onWheel, { passive: false });

    /* ── Pan (mouse) ───────────────────────────────────────────────────── */
    const PAN_LIMIT = 60;
    let dragging = false, lastM = { x: 0, y: 0 };

    const onMD = e => {
      dragging = true;
      lastM = { x: e.clientX, y: e.clientY };
      mount.style.cursor = "grabbing";
    };

    const onMM = e => {
      if (!dragging) return;
      const spd = radius * 0.004;
      const dx = (e.clientX - lastM.x) * spd;
      const dy = (e.clientY - lastM.y) * spd;
      lastM = { x: e.clientX, y: e.clientY };
      // X: drag right → move right (pan.x increases)   ✓
      // Z: drag down  → move away from camera (pan.z decreases) — FIXED: was +dy, now -dy
      pan.x = THREE.MathUtils.clamp(pan.x + dx, -PAN_LIMIT, PAN_LIMIT);
      pan.z = THREE.MathUtils.clamp(pan.z - dy, -PAN_LIMIT, PAN_LIMIT);
      applyCamera();
    };

    const onMU = () => { dragging = false; mount.style.cursor = "grab"; };

    /* ── Pan (touch) ───────────────────────────────────────────────────── */
    let lastT = null;

    const onTS = e => {
      if (e.touches.length === 1) {
        dragging = true;
        lastT = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };

    const onTM = e => {
      if (!dragging || e.touches.length !== 1) return;
      const spd = radius * 0.004;
      const dx = (e.touches[0].clientX - lastT.x) * spd;
      const dy = (e.touches[0].clientY - lastT.y) * spd;
      lastT = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      pan.x = THREE.MathUtils.clamp(pan.x + dx, -PAN_LIMIT, PAN_LIMIT);
      pan.z = THREE.MathUtils.clamp(pan.z - dy, -PAN_LIMIT, PAN_LIMIT);
      applyCamera();
    };

    const onTE = () => { dragging = false; };

    mount.addEventListener("mousedown", onMD);
    window.addEventListener("mousemove", onMM);
    window.addEventListener("mouseup", onMU);
    mount.addEventListener("touchstart", onTS, { passive: true });
    mount.addEventListener("touchmove", onTM, { passive: true });
    mount.addEventListener("touchend", onTE);
    mount.style.cursor = "grab";

    /* ── Resize ────────────────────────────────────────────────────────── */
    const onResize = () => {
      W = mount.clientWidth; H = mount.clientHeight;
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      renderer.setSize(W, H);
      scaleDisk();
    };
    window.addEventListener("resize", onResize);

    applyCamera();

    /* ── Render loop ───────────────────────────────────────────────────── */
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      renderer.clear(true, true, true);

      // Pass 1 — write stencil disk
      renderer.state.buffers.stencil.setTest(true);
      renderer.state.buffers.stencil.setMask(0xff);
      renderer.state.buffers.stencil.setFunc(THREE.AlwaysStencilFunc, 1, 0xff);
      renderer.state.buffers.stencil.setOp(THREE.KeepStencilOp, THREE.KeepStencilOp, THREE.ReplaceStencilOp);
      renderer.render(stencilScene, stencilCamera);

      // Pass 2 — render scene (overlay reads stencil == 1)
      renderer.render(scene, camera);
      renderer.state.buffers.stencil.setTest(false);
    };
    animate();

    /* ── Cleanup ───────────────────────────────────────────────────────── */
    return () => {
      cancelAnimationFrame(animId);
      mount.removeEventListener("wheel", onWheel);
      mount.removeEventListener("mousedown", onMD);
      window.removeEventListener("mousemove", onMM);
      window.removeEventListener("mouseup", onMU);
      mount.removeEventListener("touchstart", onTS);
      mount.removeEventListener("touchmove", onTM);
      mount.removeEventListener("touchend", onTE);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, []);

  const circDiam = `${MASK_RADIUS_FRAC * 2 * 100}vmin`;

  return (
    /*
      Key layout fix:
      - html/body must have no margin/padding and overflow:hidden (add to index.css or index.html)
      - This root div is fixed inset-0 so it never contributes to document scroll
    */
    <div className="fixed inset-0 overflow-hidden bg-[#0a0e1a]">

      {/* Three.js canvas — fills parent exactly */}
      <div ref={mountRef} className="absolute inset-0" />

      {/* Circular mask border */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none z-10"
        style={{
          width: circDiam,
          height: circDiam,
          border: "1.5px solid rgba(255,80,80,0.6)",
          boxShadow: "0 0 30px 6px rgba(255,40,60,0.15), inset 0 0 20px 4px rgba(255,40,60,0.07)",
        }}
      />

      {/* Circle label */}
      <div
        className="absolute left-1/2 -translate-x-1/2 pointer-events-none z-10 text-[9px] tracking-[0.2em] uppercase font-mono"
        style={{
          top: `calc(50% - ${circDiam} / 2 - 20px)`,
          color: "rgba(255,100,110,0.75)",
        }}
      >
        OVERLAY · CENTER VIEW
      </div>

      {/* HUD */}
      <div className="absolute inset-0 pointer-events-none z-[5] font-mono">

        {/* Title */}
        <div className="absolute top-7 left-8">
          <div className="text-lg font-bold text-white mb-1">MAP VIEWER</div>
          <div className="text-[10px] tracking-[0.18em] opacity-50 text-[rgba(100,180,255,0.9)]">
            GLTF · DUAL LAYER · STENCIL
          </div>
        </div>

        {/* Compass */}
        <div className="absolute top-6 right-8 flex flex-col items-center gap-0.5 text-[10px] text-[rgba(100,180,255,0.7)]">
          <span className="text-base text-white">N</span>
          <div className="w-[30px] h-[30px] rounded-full border border-[rgba(100,180,255,0.3)] flex items-center justify-center">
            <div style={{
              width: 0, height: 0,
              borderLeft: "5px solid transparent",
              borderRight: "5px solid transparent",
              borderBottom: "14px solid rgba(255,80,80,0.85)",
            }} />
          </div>
          <span className="opacity-40">S</span>
        </div>

        {/* Legend */}
        <div className="absolute bottom-20 left-8 rounded bg-[rgba(10,14,26,0.72)] border border-[rgba(100,180,255,0.14)] px-3.5 py-2.5 flex flex-col gap-1.5">
          {[
            ["#aabbcc", "Base  (base.glb)"],
            ["#ff2233", "Overlay  (overlay.glb)"],
          ].map(([c, l]) => (
            <div key={l} className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: c }} />
              <span className="text-[9px] tracking-[0.1em] text-[rgba(180,210,255,0.6)]">{l}</span>
            </div>
          ))}
        </div>

        {/* Controls bar */}
        <div className="absolute bottom-7 left-1/2 -translate-x-1/2 rounded bg-[rgba(10,14,26,0.75)] border border-[rgba(100,180,255,0.16)] px-5 py-2 flex gap-7">
          {[["SCROLL", "Zoom · Tilt"], ["DRAG", "Pan Scene"]].map(([k, v]) => (
            <div key={k} className="text-center">
              <div className="text-[9px] tracking-[0.15em] text-[rgba(100,180,255,0.45)]">{k}</div>
              <div className="text-[10px] mt-0.5 text-[rgba(255,255,255,0.65)]">{v}</div>
            </div>
          ))}
        </div>

        {/* Corner brackets */}
        {[
          "top-3 left-3 border-t-2 border-l-2",
          "top-3 right-3 border-t-2 border-r-2",
          "bottom-3 left-3 border-b-2 border-l-2",
          "bottom-3 right-3 border-b-2 border-r-2",
        ].map((cls, i) => (
          <div key={i} className={`absolute w-[18px] h-[18px] border-[rgba(100,180,255,0.22)] ${cls}`} />
        ))}
      </div>

      {/* Loading overlay */}
      {loadMsg && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[rgba(10,14,26,0.85)] font-mono gap-3.5">
          <div
            className="w-9 h-9 rounded-full border-2 border-[rgba(100,180,255,0.18)] border-t-[rgba(100,180,255,0.85)]"
            style={{ animation: "spin 0.85s linear infinite" }}
          />
          <div className="text-[11px] tracking-[0.2em] text-[rgba(100,180,255,0.9)]">{loadMsg}</div>
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      )}
    </div>
  );
}