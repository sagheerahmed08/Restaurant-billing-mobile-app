import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const DIGIDINE_BLUE = '#01117A';
const DIGIDINE_BLUE_MID = '#1D32A8';

const MiniPlateBadge = () => (
  <span
    className="w-[14px] h-[18px] rounded-[4px] p-[2px] inline-flex flex-col justify-between shrink-0 align-middle"
    style={{
      background: `linear-gradient(180deg, ${DIGIDINE_BLUE_MID} 0%, ${DIGIDINE_BLUE} 100%)`,
    }}
  >
    {[0, 1, 2].map((slot) => (
      <span
        key={slot}
        className="w-full h-[3px] rounded-[1.5px]"
        style={{ backgroundColor: '#F5F8FF' }}
      />
    ))}
  </span>
);

const DigiDine2DFallback = ({ fillPercent, visible }) => {
  const clamped = Math.max(0, Math.min(100, fillPercent));

  const renderMark = (filled) => (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5 select-none">
      <span
        className="text-[44px] sm:text-[54px] font-extrabold tracking-[-0.045em] leading-none"
        style={{
          color: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.16)',
          backgroundImage: filled
            ? `linear-gradient(135deg, ${DIGIDINE_BLUE} 0%, ${DIGIDINE_BLUE_MID} 100%)`
            : undefined,
          WebkitBackgroundClip: filled ? 'text' : undefined,
          WebkitTextFillColor: filled ? 'transparent' : undefined,
        }}
      >
        digidin
      </span>

      <span
        className="w-8 sm:w-9 h-12 sm:h-14 rounded-lg p-[3px] flex flex-col justify-between shrink-0"
        style={{
          background: filled
            ? `linear-gradient(180deg, ${DIGIDINE_BLUE_MID} 0%, ${DIGIDINE_BLUE} 100%)`
            : 'rgba(1, 17, 122, 0.14)',
        }}
      >
        {[0, 1, 2].map((slot) => (
          <span
            key={slot}
            className="w-full h-[11px] sm:h-[13px] rounded-[3px] flex items-center justify-center gap-[2px]"
            style={{
              backgroundColor: filled ? '#F5F8FF' : 'rgba(255, 255, 255, 0.55)',
            }}
          >
            <span
              className="w-[1.5px] h-[6px] rounded-full"
              style={{ backgroundColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
            <span
              className="w-[6px] h-[6px] rounded-full border-[1.5px]"
              style={{ borderColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
            <span
              className="w-[1.5px] h-[6px] rounded-full"
              style={{ backgroundColor: filled ? DIGIDINE_BLUE : 'rgba(1, 17, 122, 0.25)' }}
            />
          </span>
        ))}
      </span>
    </div>
  );

  return (
    <div
      className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 pointer-events-none ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="relative inline-block">
        <div aria-hidden="true">{renderMark(false)}</div>
        <div
          className="absolute inset-0 overflow-hidden"
          style={{
            clipPath: `inset(0 ${100 - clamped}% 0 0)`,
            WebkitClipPath: `inset(0 ${100 - clamped}% 0 0)`,
          }}
        >
          {renderMark(true)}
        </div>
      </div>
    </div>
  );
};

const Digitize2DFallback = ({ visible }) => (
  <div
    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 pointer-events-none ${
      visible ? 'opacity-100' : 'opacity-0'
    }`}
    aria-hidden="true"
  >
    <span className="inline-flex items-center gap-1 text-sm font-extrabold tracking-[-0.03em] text-[#01117A]/90">
      <span>digitiz</span>
      <MiniPlateBadge />
    </span>
  </div>
);

/**
 * Renders a `.glb` brand model with bright sky-studio lighting. When
 * `fillRatioRef` is provided, injects a smooth left-to-right shader wipe so the
 * 3D mesh itself fills from muted ice-frost to saturated DigiDine royal blue.
 */
const GlbBrandMark = ({
  modelFile,
  targetWidth = 3.4,
  fillRatioRef = null,
  reduceMotion = false,
  onReadyChange,
  onFailed,
  defaultAspect = 3,
}) => {
  const containerRef = useRef(null);
  const readyCbRef = useRef(onReadyChange);
  const failedCbRef = useRef(onFailed);
  readyCbRef.current = onReadyChange;
  failedCbRef.current = onFailed;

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
      failedCbRef.current?.();
      return undefined;
    }

    const baseUrl = import.meta.env.BASE_URL || './';
    const modelUrl = `${baseUrl}${modelFile}`;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, defaultAspect, 0.1, 50);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x93a7e1, 1.6);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(-2.2, 3.0, 5.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.1);
    rimLight.position.set(3.2, -1.5, 3.0);
    scene.add(rimLight);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const fillUniforms = [];
    const clonedMaterials = [];
    let boundsX = { min: -targetWidth / 2, max: targetWidth / 2 };
    let disposed = false;
    let modelLoaded = false;

    const fitCamera = () => {
      const width = container.clientWidth || 280;
      const height = container.clientHeight || Math.round(width / defaultAspect);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const distV = (1.12 / 2) / Math.tan(vFovRad / 2);
      const distH = ((targetWidth + 0.35) / 2) / (Math.tan(vFovRad / 2) * camera.aspect);
      camera.position.set(0, 0.02, Math.max(distV, distH));
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };

    fitCamera();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fitCamera) : null;
    ro?.observe(container);

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (disposed) return;
        const model = gltf.scene;

        const box = new THREE.Box3().setFromObject(model);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        model.position.sub(center);

        const normScale = size.x > 0 ? targetWidth / size.x : 1;
        model.scale.setScalar(normScale);
        pivot.add(model);

        pivot.updateMatrixWorld(true);
        const normBox = new THREE.Box3().setFromObject(pivot);
        boundsX = { min: normBox.min.x, max: normBox.max.x };

        const materialMap = new Map();
        model.traverse((child) => {
          if (!child.isMesh || !child.material) return;
          const srcMat = child.material;
          let targetMat = materialMap.get(srcMat);
          if (!targetMat) {
            targetMat = srcMat.clone();
            if (fillRatioRef) {
              const isPlateTile = child.name === 'rack_units';
              const uFill = { value: fillRatioRef.current };
              const uMinX = { value: boundsX.min };
              const uMaxX = { value: boundsX.max };
              const uUnfilled = {
                value: new THREE.Color(isPlateTile ? '#E3ECFC' : '#C3D2F2'),
              };
              fillUniforms.push(uFill);

              targetMat.customProgramCacheKey = () => 'digidine-left-to-right-fill';
              targetMat.onBeforeCompile = (shader) => {
                shader.uniforms.uFill = uFill;
                shader.uniforms.uMinX = uMinX;
                shader.uniforms.uMaxX = uMaxX;
                shader.uniforms.uUnfilled = uUnfilled;

                shader.vertexShader = shader.vertexShader
                  .replace('#include <common>', '#include <common>\nvarying float vFillX;')
                  .replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>\nvFillX = (modelMatrix * vec4(transformed, 1.0)).x;',
                  );

                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    '#include <common>',
                    '#include <common>\nuniform float uFill;\nuniform float uMinX;\nuniform float uMaxX;\nuniform vec3 uUnfilled;\nvarying float vFillX;',
                  )
                  .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
                    float normX = clamp((vFillX - uMinX) / max(0.0001, uMaxX - uMinX), 0.0, 1.0);
                    float edge = smoothstep(uFill - 0.015, uFill + 0.015, normX);
                    if (uFill <= 0.001) edge = 1.0;
                    if (uFill >= 0.999) edge = 0.0;
                    diffuseColor.rgb = mix(diffuseColor.rgb, uUnfilled, edge);`,
                  );
              };
              targetMat.needsUpdate = true;
            }
            materialMap.set(srcMat, targetMat);
            clonedMaterials.push(targetMat);
          }
          child.material = targetMat;
        });

        modelLoaded = true;
        pivot.rotation.set(0.05, -0.08, 0);
        renderer.render(scene, camera);
        readyCbRef.current?.(true);
      },
      undefined,
      () => {
        if (!disposed) failedCbRef.current?.();
      },
    );

    let rafId = 0;
    const startTime = performance.now();

    const renderLoop = (now) => {
      if (disposed) return;
      rafId = requestAnimationFrame(renderLoop);
      if (!modelLoaded || document.hidden) return;

      const elapsed = (now - startTime) / 1000;
      if (fillRatioRef) {
        for (let i = 0; i < fillUniforms.length; i += 1) {
          fillUniforms[i].value = fillRatioRef.current;
        }
      }
      if (!reduceMotion) {
        pivot.rotation.y = -0.08 + Math.sin(elapsed * 1.2) * 0.08;
        pivot.rotation.x = 0.05 + Math.cos(elapsed * 0.9) * 0.03;
      }
      renderer.render(scene, camera);
    };

    if (fillRatioRef || !reduceMotion) {
      rafId = requestAnimationFrame(renderLoop);
    }

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      pivot.traverse((child) => {
        if (child.isMesh && child.geometry) child.geometry.dispose();
      });
      clonedMaterials.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [modelFile, targetWidth, fillRatioRef, reduceMotion, defaultAspect]);

  return <div ref={containerRef} className="w-full h-full" />;
};

/**
 * Unified DigiDine opening & session-loading screen. Displays only the 3D
 * DigiDine logo filling left-to-right (0% -> 100%) and `a product of` + 3D
 * Digitize lockup pinned at the very bottom center.
 */
const AppLoadingScreen = ({ isLoading = true, progressHint = 0, onReady }) => {
  const [displayProgress, setDisplayProgress] = useState(() =>
    isLoading ? Math.max(8, Math.min(95, progressHint)) : 100,
  );
  const [mainReady, setMainReady] = useState(false);
  const [mainFailed, setMainFailed] = useState(false);
  const [footerReady, setFooterReady] = useState(false);
  const [footerFailed, setFooterFailed] = useState(false);
  const [reduceMotion] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
  );

  const progressRef = useRef(displayProgress);
  const fillRatioRef = useRef(displayProgress / 100);
  const hintRef = useRef(progressHint);
  const onReadyRef = useRef(onReady);
  const completedRef = useRef(false);

  hintRef.current = progressHint;
  onReadyRef.current = onReady;

  useEffect(() => {
    progressRef.current = displayProgress;
    fillRatioRef.current = Math.max(0, Math.min(1, displayProgress / 100));
  }, [displayProgress]);

  useEffect(() => {
    if (isLoading) {
      completedRef.current = false;
    }
  }, [isLoading]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onReadyRef.current?.();
    };

    if (reduceMotion) {
      const next = isLoading ? Math.max(20, Math.min(95, hintRef.current)) : 100;
      setDisplayProgress(next);
      fillRatioRef.current = next / 100;
      if (!isLoading) finish();
      return undefined;
    }

    let frameId;
    let doneTimer;
    let bgFallbackTimer;
    let lastTime = performance.now();

    if (!isLoading) {
      bgFallbackTimer = setTimeout(() => {
        progressRef.current = 100;
        fillRatioRef.current = 1;
        setDisplayProgress(100);
        finish();
      }, 240);
    }

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cur = progressRef.current;
      let next = cur;

      if (isLoading) {
        const floorTarget = Math.min(95, Math.max(cur, hintRef.current));
        const creepTarget = Math.max(floorTarget, Math.min(95, cur + dt * 42));
        next = cur + (creepTarget - cur) * Math.min(1, dt * 12);
        if (next > 95) next = 95;
      } else {
        const step = Math.max(dt * 680, (100 - cur) * Math.min(1, dt * 20));
        next = Math.min(100, cur + step);
      }

      progressRef.current = next;
      fillRatioRef.current = next / 100;
      setDisplayProgress(next);

      if (!isLoading && next >= 99.6) {
        progressRef.current = 100;
        fillRatioRef.current = 1;
        setDisplayProgress(100);
        doneTimer = setTimeout(finish, 45);
        return;
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
      if (doneTimer) clearTimeout(doneTimer);
      if (bgFallbackTimer) clearTimeout(bgFallbackTimer);
    };
  }, [isLoading, reduceMotion]);

  const rounded = Math.round(displayProgress);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={rounded}
      aria-busy={isLoading}
      aria-label={`Loading digidine, ${rounded}%`}
      className="relative min-h-screen w-full overflow-hidden flex flex-col items-center px-6 pt-[env(safe-area-inset-top)] pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))] select-none"
      style={{
        background: 'linear-gradient(180deg, #EAF0FD 0%, #D9E4FA 68%, #93A7E1 100%)',
      }}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-10 left-[14%] w-40 h-40 rounded-full bg-[#93A7E1]/30 blur-2xl" />
        <div className="absolute top-[22%] right-[10%] w-48 h-48 rounded-full bg-white/55 blur-2xl" />
        <div className="absolute bottom-[18%] left-[8%] w-56 h-56 rounded-full bg-[#93A7E1]/25 blur-3xl" />
        <div className="absolute -bottom-12 right-[18%] w-44 h-44 rounded-full bg-[#6F86D6]/25 blur-2xl" />
      </div>

      {/* Centered 3D DigiDine logo filling left-to-right */}
      <div className="relative z-10 flex-1 w-full flex items-center justify-center">
        <div className="relative w-72 sm:w-80 h-[96px] sm:h-[112px]">
          <DigiDine2DFallback fillPercent={displayProgress} visible={mainFailed || !mainReady} />
          {!mainFailed && (
            <div className={`w-full h-full transition-opacity duration-200 ${mainReady ? 'opacity-100' : 'opacity-0'}`}>
              <GlbBrandMark
                modelFile="digidine_3d.glb"
                targetWidth={3.4}
                fillRatioRef={fillRatioRef}
                reduceMotion={reduceMotion}
                onReadyChange={setMainReady}
                onFailed={() => setMainFailed(true)}
                defaultAspect={3}
              />
            </div>
          )}
        </div>
      </div>

      {/* Very bottom centered "a product of" + 3D digitize mark */}
      <div
        className="relative z-10 mt-auto flex flex-col items-center gap-0.5 text-center"
        aria-hidden="true"
      >
        <span className="text-[11px] font-medium tracking-wide text-[#01117A]/60 leading-none">
          a product of
        </span>
        <div className="relative w-32 sm:w-36 h-9 sm:h-10">
          <Digitize2DFallback visible={footerFailed || !footerReady} />
          {!footerFailed && (
            <div className={`w-full h-full transition-opacity duration-200 ${footerReady ? 'opacity-100' : 'opacity-0'}`}>
              <GlbBrandMark
                modelFile="digitize_3d.glb"
                targetWidth={3.1}
                reduceMotion={reduceMotion}
                onReadyChange={setFooterReady}
                onFailed={() => setFooterFailed(true)}
                defaultAspect={3.4}
              />
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default AppLoadingScreen;
