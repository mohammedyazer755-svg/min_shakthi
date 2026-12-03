import React, { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { SilkClothSimulation } from './clothPhysics';
import {
  paintSilkHeroTexture,
  createSilkWeaveBumpTexture,
  type SilkHeroLayoutMetrics,
} from './silkTexture';

export interface SilkHeroCanvasProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  sheetRef: React.RefObject<HTMLDivElement | null>;
  pavilionImgSrc: string;
  hoveredControlId: string | null;
  isPaused: boolean;
  isDragging: boolean;
  onDraggingChange: (dragging: boolean) => void;
  onWebGLReady: () => void;
  onWebGLFallback: () => void;
  measureLayout: () => SilkHeroLayoutMetrics | null;
}

function getAdaptiveGrid(): { cols: number; rows: number } {
  if (typeof window === 'undefined') return { cols: 24, rows: 16 };
  const w = window.innerWidth;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (w >= 1024 && cores >= 4) return { cols: 48, rows: 30 };
  if (w >= 768 && cores >= 4) return { cols: 36, rows: 24 };
  return { cols: 24, rows: 16 };
}

export const SilkHeroCanvas: React.FC<SilkHeroCanvasProps> = ({
  stageRef,
  sheetRef,
  pavilionImgSrc,
  hoveredControlId,
  isPaused,
  onDraggingChange,
  onWebGLReady,
  onWebGLFallback,
  measureLayout,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const materialRef = useRef<THREE.MeshPhysicalMaterial | null>(null);
  const maxAnisotropyRef = useRef<number>(4);
  const pavilionImgRef = useRef<HTMLImageElement | null>(null);

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const hoveredIdRef = useRef(hoveredControlId);
  hoveredIdRef.current = hoveredControlId;
  const measureLayoutRef = useRef(measureLayout);
  measureLayoutRef.current = measureLayout;
  const onDraggingChangeRef = useRef(onDraggingChange);
  onDraggingChangeRef.current = onDraggingChange;
  const onWebGLReadyRef = useRef(onWebGLReady);
  onWebGLReadyRef.current = onWebGLReady;
  const onWebGLFallbackRef = useRef(onWebGLFallback);
  onWebGLFallbackRef.current = onWebGLFallback;

  const repaintTexture = useCallback(() => {
    const texCanvas = textureCanvasRef.current;
    const sheetTex = sheetTextureRef.current;
    if (!texCanvas || !sheetTex) return;
    const metrics = measureLayoutRef.current();
    if (!metrics) return;

    const resized = paintSilkHeroTexture(
      texCanvas,
      metrics,
      pavilionImgRef.current,
      hoveredIdRef.current
    );

    if (resized && materialRef.current) {
      // Recreate CanvasTexture when dimensions change so WebGL2 immutable storage never blanks out.
      const nextTex = new THREE.CanvasTexture(texCanvas);
      nextTex.colorSpace = THREE.SRGBColorSpace;
      nextTex.anisotropy = maxAnisotropyRef.current;
      nextTex.generateMipmaps = false;
      nextTex.minFilter = THREE.LinearFilter;
      nextTex.magFilter = THREE.LinearFilter;
      nextTex.needsUpdate = true;

      materialRef.current.map = nextTex;
      materialRef.current.needsUpdate = true;
      sheetTex.dispose();
      sheetTextureRef.current = nextTex;
    } else {
      sheetTex.needsUpdate = true;
    }
  }, []);

  // Repaint texture when hovered button state changes
  useEffect(() => {
    repaintTexture();
  }, [hoveredControlId, repaintTexture]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stageEl = stageRef.current;
    const sheetEl = sheetRef.current;
    if (!canvas || !stageEl || !sheetEl) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLFallbackRef.current();
      return;
    }

    const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
    const maxDpr = isCoarse ? 1.25 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();

    const stageRect = stageEl.getBoundingClientRect();
    const sheetRect = sheetEl.getBoundingClientRect();
    const stageW = Math.max(1, stageRect.width);
    const stageH = Math.max(1, stageRect.height);

    const fovDeg = 28;
    const fovRad = THREE.MathUtils.degToRad(fovDeg);
    const camera = new THREE.PerspectiveCamera(fovDeg, stageW / stageH, 0.1, 30);

    // Cloth world dimensions matching sheet aspect ratio
    const clothWorldH = 2.0;
    const sheetAspect = Math.max(0.2, sheetRect.width / Math.max(1, sheetRect.height));
    let clothWorldW = clothWorldH * sheetAspect;

    const grid = getAdaptiveGrid();
    let sim = new SilkClothSimulation({
      cols: grid.cols,
      rows: grid.rows,
      width: clothWorldW,
      height: clothWorldH,
    });

    // Texture canvas & Three.js CanvasTexture
    const texCanvas = document.createElement('canvas');
    textureCanvasRef.current = texCanvas;

    const sheetTexture = new THREE.CanvasTexture(texCanvas);
    sheetTexture.colorSpace = THREE.SRGBColorSpace;
    maxAnisotropyRef.current = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    sheetTexture.anisotropy = maxAnisotropyRef.current;
    sheetTexture.generateMipmaps = false;
    sheetTexture.minFilter = THREE.LinearFilter;
    sheetTexture.magFilter = THREE.LinearFilter;
    sheetTextureRef.current = sheetTexture;

    const weaveBump = createSilkWeaveBumpTexture();

    // Load architectural pavilion image
    const pavilionImg = new Image();
    pavilionImg.decoding = 'async';
    pavilionImg.src = pavilionImgSrc;
    pavilionImgRef.current = pavilionImg;
    pavilionImg.onload = () => {
      repaintTexture();
    };

    // Wait for custom web fonts before final crisp texture paint
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        repaintTexture();
      });
    }

    // Geometry & Physical Silk Material
    let geometry = new THREE.PlaneGeometry(clothWorldW, clothWorldH, grid.cols, grid.rows);
    const material = new THREE.MeshPhysicalMaterial({
      map: sheetTexture,
      bumpMap: weaveBump,
      bumpScale: 0.0007,
      roughness: 0.36,
      metalness: 0.0,
      sheen: 0.72,
      sheenRoughness: 0.28,
      sheenColor: new THREE.Color('#FFFFFF'),
      side: THREE.DoubleSide,
    });
    materialRef.current = material;

    const clothMesh = new THREE.Mesh(geometry, material);
    clothMesh.castShadow = true;
    clothMesh.receiveShadow = true;
    scene.add(clothMesh);

    // Shadow-receiving studio wall plane behind the suspended silk sheet
    const shadowWallGeom = new THREE.PlaneGeometry(12, 8);
    const shadowWallMat = new THREE.ShadowMaterial({
      color: new THREE.Color('#2A0812'),
      opacity: 0.32,
    });
    const shadowWall = new THREE.Mesh(shadowWallGeom, shadowWallMat);
    shadowWall.position.z = -0.34;
    shadowWall.receiveShadow = true;
    scene.add(shadowWall);

    // Balanced studio lighting preserving crisp luminous #FFF4E9 warm ivory
    const ambientLight = new THREE.AmbientLight('#FFFFFF', 0.42);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight('#FFFFFF', '#C6A3AA', 1.38);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFFDF9', 1.72);
    keyLight.position.set(-2.3, 1.9, 2.9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -2.8;
    keyLight.shadow.camera.right = 2.8;
    keyLight.shadow.camera.top = 2.2;
    keyLight.shadow.camera.bottom = -2.2;
    keyLight.shadow.radius = 4;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#F7D7D2', 0.65);
    fillLight.position.set(2.4, 0.3, 2.7);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFF4E9', 0.25);
    rimLight.position.set(0.4, -1.6, -1.5);
    scene.add(rimLight);

    // Align camera and clothMesh so z=0 projects 1:1 onto sheetEl inside stageEl
    const syncViewportProjection = (rebuildMesh = false) => {
      const sRect = stageEl.getBoundingClientRect();
      const shRect = sheetEl.getBoundingClientRect();
      const sW = Math.max(1, sRect.width);
      const sH = Math.max(1, sRect.height);

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(sW, sH, false);
      camera.aspect = sW / sH;
      camera.updateProjectionMatrix();

      const sheetHeightFrac = Math.max(0.2, shRect.height / sH);
      const visibleHAtZ0 = clothWorldH / sheetHeightFrac;
      const cameraZ = visibleHAtZ0 / (2 * Math.tan(fovRad * 0.5));
      camera.position.set(0, 0, cameraZ);
      camera.lookAt(0, 0, 0);

      const stageCenterX = sRect.left + sW * 0.5;
      const stageCenterY = sRect.top + sH * 0.5;
      const sheetCenterX = shRect.left + shRect.width * 0.5;
      const sheetCenterY = shRect.top + shRect.height * 0.5;

      const visibleWAtZ0 = visibleHAtZ0 * (sW / sH);
      const offsetX = ((sheetCenterX - stageCenterX) / sW) * visibleWAtZ0;
      const offsetY = ((stageCenterY - sheetCenterY) / sH) * visibleHAtZ0;
      clothMesh.position.set(offsetX, offsetY, 0);

      const nextAspect = Math.max(0.2, shRect.width / Math.max(1, shRect.height));
      const nextWorldW = clothWorldH * nextAspect;

      if (rebuildMesh && Math.abs(nextWorldW - clothWorldW) > 0.002) {
        clothWorldW = nextWorldW;
        geometry.dispose();
        geometry = new THREE.PlaneGeometry(clothWorldW, clothWorldH, grid.cols, grid.rows);
        clothMesh.geometry = geometry;
        sim = new SilkClothSimulation({
          cols: grid.cols,
          rows: grid.rows,
          width: clothWorldW,
          height: clothWorldH,
        });
        sim.step(1 / 60);
        const posAttr = geometry.attributes['position'] as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(sim.pos);
        posAttr.needsUpdate = true;
        geometry.computeVertexNormals();
      }

      repaintTexture();
      renderer.render(scene, camera);
    };

    const handleFontsLoaded = () => {
      syncViewportProjection(true);
    };

    if (document.fonts) {
      void document.fonts.load('500 72px "Playfair Display"');
      void document.fonts.load('italic 500 72px "Playfair Display"');
      void document.fonts.load('600 14px "Plus Jakarta Sans"');
      document.fonts.load('700 14px "Plus Jakarta Sans"').then(handleFontsLoaded).catch(() => {});
      document.fonts.ready.then(handleFontsLoaded).catch(() => {});
      document.fonts.addEventListener?.('loadingdone', handleFontsLoaded);
    }

    syncViewportProjection(false);
    onWebGLReadyRef.current();

    // Pointer & Drag Raycasting
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const dragIntersect = new THREE.Vector3();

    let activePointerId: number | null = null;
    let lastHoverU = 0.5;
    let lastHoverV = 0.5;
    let lastHoverTime = performance.now();

    const updatePointerNdc = (clientX: number, clientY: number) => {
      const rect = stageEl.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    };

    const releaseGrab = () => {
      if (activePointerId !== null) {
        try {
          if (canvas.hasPointerCapture(activePointerId)) {
            canvas.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore already-released pointer capture
        }
        activePointerId = null;
      }
      if (sim.isGrabbing()) {
        sim.endGrab();
        onDraggingChangeRef.current(false);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (isPausedRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(clothMesh, false);
      if (hits.length === 0) return;

      const hit = hits[0]!;
      const uv = hit.uv;
      if (!uv || uv.y > 0.91) return; // Keep anchored top bar responsive

      activePointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }

      dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), hit.point);
      sim.startGrab(uv.x, uv.y);
      onDraggingChangeRef.current(true);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isPausedRef.current) return;
      updatePointerNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);

      if (sim.isGrabbing() && activePointerId === e.pointerId) {
        if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
          const localPt = clothMesh.worldToLocal(dragIntersect.clone());
          sim.moveGrab(localPt.x, localPt.y);
        }
        return;
      }

      if (e.pointerType === 'mouse') {
        const hits = raycaster.intersectObject(clothMesh, false);
        if (hits.length > 0 && hits[0]!.uv) {
          const now = performance.now();
          const dtMs = Math.max(8, now - lastHoverTime);
          const uv = hits[0]!.uv;
          const velX = ((uv.x - lastHoverU) / dtMs) * 18;
          const velY = ((uv.y - lastHoverV) / dtMs) * 18;
          lastHoverU = uv.x;
          lastHoverV = uv.y;
          lastHoverTime = now;
          sim.applyHoverWake(uv.x, uv.y, velX, velY);
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (activePointerId === e.pointerId) {
        releaseGrab();
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      releaseGrab();
      onWebGLFallbackRef.current();
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointercancel', handlePointerUp);
    canvas.addEventListener('lostpointercapture', releaseGrab);
    canvas.addEventListener('webglcontextlost', handleContextLost);
    window.addEventListener('blur', releaseGrab);

    // ResizeObserver for responsive synchronization
    const resizeObserver = new ResizeObserver(() => {
      syncViewportProjection(true);
    });
    resizeObserver.observe(stageEl);
    resizeObserver.observe(sheetEl);

    // Pause simulation when offscreen or tab hidden
    let isVisible = true;
    let isTabVisible = !document.hidden;

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (!isVisible) releaseGrab();
      },
      { threshold: 0.02 }
    );
    intersectionObserver.observe(stageEl);

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (!isTabVisible) {
        releaseGrab();
      } else {
        lastFrameTime = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Animation loop
    let rafId = 0;
    let lastFrameTime = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = (now - lastFrameTime) / 1000;
      lastFrameTime = now;

      if (!isVisible || !isTabVisible) return;

      if (!isPausedRef.current) {
        sim.step(dt);
        const posAttr = geometry.attributes['position'] as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(sim.pos);
        posAttr.needsUpdate = true;
        geometry.computeVertexNormals();
      }

      renderer.render(scene, camera);
    };

    // Initial render
    sim.step(1 / 60);
    const initPos = geometry.attributes['position'] as THREE.BufferAttribute;
    (initPos.array as Float32Array).set(sim.pos);
    initPos.needsUpdate = true;
    geometry.computeVertexNormals();
    renderer.render(scene, camera);

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      releaseGrab();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.fonts?.removeEventListener?.('loadingdone', handleFontsLoaded);
      window.removeEventListener('blur', releaseGrab);

      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointercancel', handlePointerUp);
      canvas.removeEventListener('lostpointercapture', releaseGrab);
      canvas.removeEventListener('webglcontextlost', handleContextLost);

      geometry.dispose();
      material.dispose();
      materialRef.current = null;
      sheetTextureRef.current?.dispose();
      sheetTextureRef.current = null;
      weaveBump.dispose();
      shadowWallGeom.dispose();
      shadowWallMat.dispose();
      renderer.dispose();
    };
  }, [pavilionImgSrc, repaintTexture, stageRef, sheetRef]);

  return (
    <canvas
      ref={canvasRef}
      className="silk-hero-webgl-canvas"
      aria-hidden="true"
    />
  );
};

export default SilkHeroCanvas;
