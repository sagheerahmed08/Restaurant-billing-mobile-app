import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tapLight } from '@/lib/haptics';

const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/**
 * Fallback mark displayed immediately before WebGL initializes (or if WebGL is
 * disabled), preserving exact dimensions so header layout never shifts.
 */
const DigiDineFallback = ({ visible }) => (
  <div
    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 pointer-events-none ${
      visible ? 'opacity-100' : 'opacity-0'
    }`}
    aria-hidden="true"
  >
    <div className="inline-flex items-center gap-2.5 select-none">
      <span className="text-[32px] sm:text-[36px] font-bold tracking-[-0.04em] leading-none text-[#F8F5F0] drop-shadow-[0_4px_16px_rgba(0,0,0,0.55)]">
        digidine
      </span>
      <span className="w-7 h-9 rounded-md border border-[#FFF4E5]/40 bg-[#F8F5F0]/95 p-1 flex flex-col justify-between shadow-[0_6px_18px_rgba(0,0,0,0.5)]">
        <span className="h-2 rounded-[2px] bg-[#F5A65B]" />
        <span className="h-2 rounded-[2px] bg-[#F5A65B]" />
        <span className="h-2 rounded-[2px] bg-[#F5A65B]" />
      </span>
    </div>
  </div>
);

const DigiDineLogo3D = ({ reduceMotion = false }) => {
  const containerRef = useRef(null);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const spinVelocityRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const baseUrl = import.meta.env.BASE_URL || './';
    const modelUrl = `${baseUrl}digidine_3d.glb`;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    // Warm ivory-and-amber key lighting tuned to stand out cleanly over the dark backdrop.
    const hemi = new THREE.HemisphereLight(0xf8fbff, 0x1a233a, 1.45);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e9, 2.35);
    keyLight.position.set(-2.5, 3.2, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.35);
    rimLight.position.set(3.5, -1.8, 3.0);
    scene.add(rimLight);

    const sweepLight = new THREE.PointLight(0xf5a65b, 4.0, 14);
    sweepLight.position.set(-2.4, 0.6, 3.0);
    scene.add(sweepLight);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const pearlMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F6F8FF'),
      roughness: 0.24,
      metalness: 0.14,
      emissive: new THREE.Color('#1E3A8A'),
      emissiveIntensity: 0.16,
    });
    const amberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F5A65B'),
      roughness: 0.28,
      metalness: 0.24,
      emissive: new THREE.Color('#92400E'),
      emissiveIntensity: 0.16,
    });
    const detailMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#0C101B'),
      roughness: 0.38,
      metalness: 0.1,
    });

    let rackUnitsMesh = null;
    let rackUnitsBaseZ = 0;
    let disposed = false;

    const fitCamera = () => {
      const width = container.clientWidth || 288;
      const height = container.clientHeight || 96;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Fit normalized model width (3.4) and height (~0.95) with generous margin for 3D tilt.
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const distV = (1.18 / 2) / Math.tan(vFovRad / 2);
      const distH = (3.85 / 2) / (Math.tan(vFovRad / 2) * camera.aspect);
      camera.position.set(0, 0.02, Math.max(distV, distH));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };

    fitCamera();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitCamera) : null;
    ro?.observe(container);

    let rafId = 0;
    let modelLoaded = false;
    const pointerSmoothed = { x: 0, y: 0 };
    let spinAngle = 0;
    const startTime = performance.now();

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;
        model.traverse((child) => {
          if (!child.isMesh) return;
          if (child.name === 'rack_units') {
            child.material = amberMat;
            rackUnitsMesh = child;
            rackUnitsBaseZ = child.position.z;
          } else if (child.name === 'rack_details') {
            child.material = detailMat;
          } else {
            child.material = pearlMat;
          }
        });

        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        model.position.sub(center);

        const targetWidth = 3.4;
        const normScale = size.x > 0 ? targetWidth / size.x : 1;
        model.scale.setScalar(normScale);
        pivot.add(model);

        modelLoaded = true;
        if (reduceMotion) {
          pivot.rotation.set(0.06, -0.1, 0);
          renderer.render(scene, camera);
        }
        setReady(true);
      },
      undefined,
      () => {
        if (!disposed) setWebglFailed(true);
      },
    );

    let lastTick = performance.now();
    const renderFrame = (now) => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderFrame);
      if (document.hidden || !modelLoaded) return;

      const dt = Math.min((now - lastTick) / 1000, 0.05);
      lastTick = now;
      const elapsed = (now - startTime) / 1000;

      if (!reduceMotion) {
        const enterRaw = Math.min(elapsed / 0.85, 1);
        const enter = easeOutBack(enterRaw);
        const scale = 0.84 + 0.16 * enter;
        pivot.scale.setScalar(scale);

        // Smooth interactive click spin impulse + pointer tilt + gentle ambient sway
        if (Math.abs(spinVelocityRef.current) > 0.001) {
          spinAngle += spinVelocityRef.current * dt;
          spinVelocityRef.current *= Math.pow(0.04, dt);
        } else {
          spinAngle *= Math.pow(0.05, dt);
        }

        pointerSmoothed.x += (pointerTargetRef.current.x - pointerSmoothed.x) * Math.min(1, dt * 6);
        pointerSmoothed.y += (pointerTargetRef.current.y - pointerSmoothed.y) * Math.min(1, dt * 6);

        const enterYaw = (1 - enter) * -0.45;
        const ambientYaw = Math.sin(elapsed * 1.1) * 0.14;
        const ambientPitch = Math.cos(elapsed * 0.85) * 0.05;

        pivot.rotation.y = enterYaw + ambientYaw + pointerSmoothed.x * 0.28 + spinAngle;
        pivot.rotation.x = 0.05 + ambientPitch - pointerSmoothed.y * 0.18;
        pivot.position.y = Math.sin(elapsed * 1.65) * 0.035;

        sweepLight.position.x = Math.sin(elapsed * 0.95) * 2.8;
        if (rackUnitsMesh) {
          rackUnitsMesh.position.z = rackUnitsBaseZ + (Math.sin(elapsed * 2.1) * 0.5 + 0.5) * 0.018;
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      pivot.traverse((child) => {
        if (child.isMesh && child.geometry) child.geometry.dispose();
      });
      pearlMat.dispose();
      amberMat.dispose();
      detailMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reduceMotion]);

  const handlePointerMove = (e) => {
    if (reduceMotion || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    pointerTargetRef.current = {
      x: Math.max(-1, Math.min(1, nx)),
      y: Math.max(-1, Math.min(1, ny)),
    };
  };

  const resetPointer = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
  };

  const triggerSpin = () => {
    if (reduceMotion) return;
    tapLight();
    spinVelocityRef.current = 11.5;
  };

  return (
    <div
      className="relative mx-auto w-64 sm:w-72 h-[84px] sm:h-[96px] mb-1.5 cursor-pointer select-none touch-manipulation"
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
      onClick={triggerSpin}
      role="img"
      aria-label="DigiDine"
    >
      <DigiDineFallback visible={webglFailed || !ready} />
      {!webglFailed && (
        <div
          ref={containerRef}
          className={`w-full h-full transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
};

export default DigiDineLogo3D;
