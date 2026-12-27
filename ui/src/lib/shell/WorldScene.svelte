<!--
  WorldScene — persistent real-time Three.js viewer for the Blender Minecraft scene
  (/models/wex_scene.glb). Stays mounted across every route so switching tabs in Dock
  smoothly flies the camera between the named Blender cameras:
    home     -> Cam_Home
    build:*  -> Cam_Builds
    servers  -> Cam_Servers
    friends  -> Cam_Friends
    wardrobe -> Cam_Wardrobe
    options  -> Cam_Settings
  Pauses rendering automatically while the game is running or Reduce Motion is enabled.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
  import { router, buildIdOf } from './router.svelte';
  import { launch } from './launch.svelte';

  const CAMERA_FOR_ROUTE: Record<string, string> = {
    home: 'Cam_Home',
    builds: 'Cam_Builds',
    servers: 'Cam_Servers',
    friends: 'Cam_Friends',
    wardrobe: 'Cam_Wardrobe',
    options: 'Cam_Settings',
  };

  interface CamPreset {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    fov: number;
  }

  let canvas = $state<HTMLCanvasElement | null>(null);
  let loaded = $state(false);

  const isHome = $derived(router.route === 'home');
  const activeCamName = $derived.by(() => {
    if (buildIdOf(router.route) !== null) return CAMERA_FOR_ROUTE.builds;
    return CAMERA_FOR_ROUTE[router.route] ?? CAMERA_FOR_ROUTE.home;
  });

  // Shared mutable target read by the rAF loop.
  let targetCamName = CAMERA_FOR_ROUTE.home;
  let onTargetChanged: (() => void) | null = null;

  $effect(() => {
    const next = activeCamName;
    if (next !== targetCamName) {
      targetCamName = next;
      onTargetChanged?.();
    }
  });

  function isCutoutName(name: string): boolean {
    const n = name.toLowerCase();
    return (
      n.includes('leaves') ||
      n.includes('short_grass') ||
      n.includes('fern') ||
      n.includes('poppy') ||
      n.includes('chain') ||
      n.includes('campfire_fire')
    );
  }

  function isEmissiveName(name: string): boolean {
    const n = name.toLowerCase();
    return (
      n.includes('lantern') ||
      n.includes('campfire_fire') ||
      n.includes('portal') ||
      n.includes('moon')
    );
  }

  onMount(() => {
    const c = canvas;
    if (!c) return;

    const renderer = new THREE.WebGLRenderer({
      canvas: c,
      alpha: false,
      antialias: true,
      powerPreference: 'default',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const skyColor = new THREE.Color(0x05070e);
    const scene = new THREE.Scene();
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(0x05070e, 0.028);

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 160);
    // Sensible initial framing matching Cam_Home (glTF Y-up) while GLB streams in
    camera.position.set(6.5, 7.2, 16.8);
    camera.lookAt(-0.5, 2.2, -2.2);

    // Moody twilight fill so night contrast matches the Blender render.
    const hemi = new THREE.HemisphereLight(0x6e88b8, 0x161922, 0.42);
    scene.add(hemi);

    const moon = new THREE.DirectionalLight(0xaac4f2, 0.68);
    moon.position.set(-14, 22, -16);
    scene.add(moon);

    const rim = new THREE.DirectionalLight(0x3f5b8a, 0.25);
    rim.position.set(16, 10, 18);
    scene.add(rim);

    const presets = new Map<string, CamPreset>();
    const curPos = camera.position.clone();
    const curQuat = camera.quaternion.clone();
    let curFov = camera.fov;

    let tgtPos = curPos.clone();
    let tgtQuat = curQuat.clone();
    let tgtFov = curFov;

    const applyTarget = (snap = false) => {
      const p = presets.get(targetCamName) ?? presets.get('Cam_Home');
      if (!p) return;
      tgtPos = p.pos.clone();
      tgtQuat = p.quat.clone();
      tgtFov = p.fov;
      if (snap) {
        curPos.copy(tgtPos);
        curQuat.copy(tgtQuat);
        curFov = tgtFov;
        camera.position.copy(curPos);
        camera.quaternion.copy(curQuat);
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();

    let mx = 0;
    let my = 0;
    let smx = 0;
    let smy = 0;
    const onMove = (e: MouseEvent) => {
      mx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      my = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('resize', resize, { passive: true });

    let alive = true;
    let raf = 0;
    let lastTime = performance.now();
    let needsSingleFrame = false;

    const renderSingleFrame = () => {
      if (!alive) return;
      renderer.render(scene, camera);
    };

    onTargetChanged = () => {
      const reduced = document.documentElement.dataset.reduceMotion === 'true';
      applyTarget(reduced);
      if (reduced) {
        needsSingleFrame = true;
        renderSingleFrame();
      }
    };

    const loader = new GLTFLoader();
    loader.load(
      '/models/wex_scene.glb',
      (gltf) => {
        if (!alive) return;
        const root = gltf.scene;
        root.updateMatrixWorld(true);

        // Extract named Blender cameras exported in glTF (Y-up already converted).
        const extractCamera = (obj: THREE.Object3D) => {
          if (obj instanceof THREE.PerspectiveCamera && obj.name.startsWith('Cam_')) {
            const pos = new THREE.Vector3();
            const quat = new THREE.Quaternion();
            const scale = new THREE.Vector3();
            obj.matrixWorld.decompose(pos, quat, scale);
            presets.set(obj.name, { pos, quat, fov: obj.fov });
          }
        };
        gltf.cameras.forEach(extractCamera);
        root.traverse(extractCamera);

        // Enforce crisp Minecraft pixel filtering, alpha cutouts, and clean light intensities.
        root.traverse((obj) => {
          if (obj instanceof THREE.Light) {
            // Blender exports physical candela/watt values that can blow out Three.js exposure.
            if (obj instanceof THREE.PointLight) {
              obj.intensity = Math.min(obj.intensity * 0.12, 18);
              obj.distance = Math.max(obj.distance || 0, 14);
              obj.decay = 2;
            } else if (obj instanceof THREE.SpotLight) {
              obj.intensity = Math.min(obj.intensity * 0.12, 18);
            } else if (obj instanceof THREE.DirectionalLight) {
              obj.intensity = Math.min(obj.intensity * 0.25, 1.4);
            }
          }

          if (!(obj instanceof THREE.Mesh)) return;
          const objName = obj.name || '';
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const label = `${objName} ${mat.name || ''}`;
            const lower = label.toLowerCase();

            // Crisp nearest-neighbor magnification keeps authentic Minecraft pixel art.
            for (const tex of [mat.map, mat.emissiveMap, mat.normalMap, mat.roughnessMap]) {
              if (!tex) continue;
              tex.magFilter = THREE.NearestFilter;
              tex.minFilter = THREE.NearestFilter;
              tex.generateMipmaps = false;
              tex.anisotropy = 1;
              tex.needsUpdate = true;
            }

            if (isCutoutName(label)) {
              mat.alphaTest = 0.45;
              mat.transparent = false;
              mat.depthWrite = true;
              mat.side = THREE.DoubleSide;
            } else if (lower.includes('water')) {
              mat.transparent = true;
              mat.opacity = 0.78;
              mat.roughness = 0.22;
              mat.metalness = 0.08;
            } else if (isEmissiveName(label)) {
              if (lower.includes('portal')) {
                mat.emissive = new THREE.Color(0x6b4eff);
                mat.emissiveIntensity = 0.9;
                mat.roughness = 0.9;
                mat.metalness = 0;
              } else if (lower.includes('campfire_fire')) {
                mat.emissive = new THREE.Color(0xff9a3c);
                mat.emissiveIntensity = 1.15;
                mat.side = THREE.DoubleSide;
              } else if (lower.includes('lantern')) {
                mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 1.3);
              }
            } else {
              mat.roughness = Math.max(mat.roughness ?? 0.85, 0.82);
              mat.metalness = 0;
            }
            mat.needsUpdate = true;
          }
        });

        scene.add(root);
        targetCamName = activeCamName;
        applyTarget(true);
        loaded = true;
        renderSingleFrame();
      },
      undefined,
      () => {
        // Silent fallback to calm dark twilight background if model fails to load.
      }
    );

    const parallaxOffset = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const upVec = new THREE.Vector3();

    const animate = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(animate);

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const reduced = document.documentElement.dataset.reduceMotion === 'true';
      const paused =
        launch.phase === 'running' ||
        document.documentElement.classList.contains('app-idle');
      if (paused) return;

      if (reduced) {
        if (needsSingleFrame) {
          needsSingleFrame = false;
          renderer.render(scene, camera);
        }
        return;
      }

      // Smooth camera fly-through across tabs (ease-out exponential).
      const alpha = 1 - Math.exp(-3.2 * dt);
      curPos.lerp(tgtPos, alpha);
      curQuat.slerp(tgtQuat, alpha);
      curFov += (tgtFov - curFov) * alpha;

      // Subtle mouse parallax (stronger on Home, gentler behind subpage UI).
      smx += (mx - smx) * 0.04;
      smy += (my - smy) * 0.04;
      const strength = router.route === 'home' ? 0.35 : 0.14;

      rightVec.set(1, 0, 0).applyQuaternion(curQuat);
      upVec.set(0, 1, 0).applyQuaternion(curQuat);
      parallaxOffset
        .copy(rightVec)
        .multiplyScalar(smx * strength)
        .addScaledVector(upVec, -smy * strength * 0.6);

      camera.position.copy(curPos).add(parallaxOffset);
      camera.quaternion.copy(curQuat);
      if (Math.abs(camera.fov - curFov) > 0.01) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      renderer.render(scene, camera);
    };

    raf = requestAnimationFrame(animate);

    return () => {
      alive = false;
      onTargetChanged = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('resize', resize);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m) m.dispose();
          }
        }
      });
      renderer.dispose();
    };
  });
</script>

<div class="world" class:loaded class:sub={!isHome} aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
  <div class="scrim"></div>
</div>

<style>
  .world {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    overflow: hidden;
    background: #0a0e18;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 480ms ease-out;
  }
  .world.loaded canvas {
    opacity: 1;
  }

  .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to bottom,
      rgba(5, 7, 14, 0.34) 0%,
      rgba(5, 7, 14, 0.14) 35%,
      rgba(5, 7, 14, 0.18) 72%,
      rgba(5, 7, 14, 0.72) 100%
    );
    transition: background-color 420ms ease, backdrop-filter 420ms ease;
  }
  .world.sub .scrim {
    background: rgba(9, 9, 11, 0.48);
    backdrop-filter: blur(4px);
  }
</style>
