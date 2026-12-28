<!--
  WorldScene — BSL/Complementary-inspired real-time Three.js viewer for the taiga cottage
  Minecraft scene (/models/wex_scene.glb, with baked Mojang voxel smooth Ambient Occlusion
  in COLOR_0). Features:
    - Real Minecraft vertex AO + directional face shade + PCFSoftShadowMap shadows
    - Dynamic time-of-day lighting, sky dome, stars, clouds & fog driven by PC clock
    - Subtle UnrealBloomPass + additive volumetric lantern halos + warm flickering porch lights
    - Smooth camera fly-throughs across all 6 Blender cameras:
        home -> Cam_Home | build:* -> Cam_Builds | servers -> Cam_Servers
        friends -> Cam_Friends | wardrobe -> Cam_Wardrobe | options -> Cam_Settings
    - Real Minecraft 64x64 player rig (default Steve or user skin) standing on the stone plaza
    - Auto-pauses when Minecraft is running or Reduce Motion is enabled
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
  import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
  import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
  import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
  import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
  import { router, buildIdOf } from './router.svelte';
  import { launch } from './launch.svelte';
  import { worldCharacter } from './worldCharacter.svelte';
  import { createDefaultSkinCanvas } from '../pages/wardrobe/defaultSkin';
  import { toSkinCanvas } from '../pages/wardrobe/skinRig';
  import { wardrobe } from '../pages/wardrobe/wardrobe.svelte';
  import { Book3D, type BookChapter } from './Book3D';
  import { BookDiegeticUI } from './BookDiegeticUI';
  import { EnchantingTable3D } from './EnchantingTable3D';
  import { HomeHero3D } from './HomeHero3D';
  import { getBookSink, registerBookFlip, emitClosedBookHotspot } from './bookBridge';
  import { bookPrefs } from './bookPrefs.svelte';
  import { playBookOpen, playBookClose, playPageFlip } from './bookAudio';
  import { builds } from './builds.svelte';

  interface Props {
    onopenonboarding?: () => void;
  }
  let { onopenonboarding = () => {} }: Props = $props();

  function chapterOf(routeKey: string): BookChapter | null {
    if (
      routeKey === 'builds' ||
      routeKey === 'servers' ||
      routeKey === 'friends' ||
      routeKey === 'wardrobe' ||
      routeKey === 'options'
    ) {
      return routeKey;
    }
    return null;
  }

  const CAMERA_FOR_ROUTE: Record<string, string> = {
    home: 'Cam_Home',
    builds: 'Cam_Builds',
    servers: 'Cam_Servers',
    friends: 'Cam_Friends',
    wardrobe: 'Cam_Wardrobe',
    options: 'Cam_Settings',
  };

  // Exact front/visible lantern positions extracted from taiga_cottage_opt.blend (glTF Y-up).
  const LANTERN_HALOS: Array<[number, number, number]> = [
    [42.01, 20.94, 15.95],
    [39.01, 20.0, 0.95],
    [35.01, 26.0, 10.95],
    [35.01, 31.0, 11.95],
    [35.01, 21.0, 26.95],
    [35.01, 21.0, 34.95],
    [35.01, 21.0, 38.95],
    [40.01, 21.0, 44.95],
    [33.01, 20.0, 6.95],
    [33.01, 20.0, 10.95],
    [33.01, 20.0, 14.95],
    [33.01, 20.0, 18.95],
    [32.01, 17.94, 30.95],
    [31.01, 26.0, 2.95],
    [31.01, 26.0, 6.95],
    [31.01, 26.0, 10.95],
    [30.01, 23.94, -1.05],
    [27.01, 26.0, 14.95],
    [25.01, 26.0, 8.95],
    [23.01, 20.0, 15.95],
    [23.01, 20.0, 8.95],
    [20.01, 20.0, 0.95],
  ];

  // 4 carefully placed warm light pools (covers porch, balcony, red umbrella patio & side gazebo at >2x faster FPS).
  const PORCH_LIGHTS: Array<[number, number, number, number]> = [
    [40.5, 20.6, 13.0, 52],
    [34.5, 26.0, 10.5, 42],
    [37.0, 20.8, 34.0, 48],
    [24.0, 21.5, 10.0, 38],
  ];

  interface CamPreset {
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    fov: number;
  }

  interface MoodStop {
    hour: number;
    skyBot: THREE.Color;
    skyMid: THREE.Color;
    skyTop: THREE.Color;
    fog: THREE.Color;
    fogDensity: number;
    sunColor: THREE.Color;
    sunIntensity: number;
    hemiSky: THREE.Color;
    hemiGround: THREE.Color;
    hemiIntensity: number;
    fillIntensity: number;
    lanternFactor: number;
    starAlpha: number;
    cloudColor: THREE.Color;
    exposure: number;
    bloomStrength: number;
    fireflyAlpha: number;
  }

  const MOOD_STOPS: MoodStop[] = [
    {
      // Deep sapphire shader night — strong warm/cool contrast, crisp shadows, zero blown highlights
      hour: 0,
      skyBot: new THREE.Color(0x28365a),
      skyMid: new THREE.Color(0x121b36),
      skyTop: new THREE.Color(0x070b1a),
      fog: new THREE.Color(0x151f3a),
      fogDensity: 0.0115,
      sunColor: new THREE.Color(0x8eb2f5),
      sunIntensity: 1.55,
      hemiSky: new THREE.Color(0x4e6ca8),
      hemiGround: new THREE.Color(0x181d2b),
      hemiIntensity: 0.44,
      fillIntensity: 0.14,
      lanternFactor: 1.15,
      starAlpha: 1.0,
      cloudColor: new THREE.Color(0x243052),
      exposure: 0.96,
      bloomStrength: 0.30,
      fireflyAlpha: 0.95,
    },
    {
      // Golden-rose sunrise
      hour: 6.0,
      skyBot: new THREE.Color(0xf69a68),
      skyMid: new THREE.Color(0x7c7ba6),
      skyTop: new THREE.Color(0x304982),
      fog: new THREE.Color(0xcf8e76),
      fogDensity: 0.0095,
      sunColor: new THREE.Color(0xffc992),
      sunIntensity: 2.35,
      hemiSky: new THREE.Color(0xc8a4a8),
      hemiGround: new THREE.Color(0x353136),
      hemiIntensity: 0.56,
      fillIntensity: 0.16,
      lanternFactor: 0.65,
      starAlpha: 0.18,
      cloudColor: new THREE.Color(0xffcaa8),
      exposure: 0.94,
      bloomStrength: 0.22,
      fireflyAlpha: 0.3,
    },
    {
      // Crisp bright daylight (balanced, never washed out)
      hour: 10.5,
      skyBot: new THREE.Color(0xc4e2fa),
      skyMid: new THREE.Color(0x70ace8),
      skyTop: new THREE.Color(0x316bc0),
      fog: new THREE.Color(0xaed4f4),
      fogDensity: 0.0058,
      sunColor: new THREE.Color(0xfff1d6),
      sunIntensity: 2.65,
      hemiSky: new THREE.Color(0xbddaff),
      hemiGround: new THREE.Color(0x3f4c3a),
      hemiIntensity: 0.68,
      fillIntensity: 0.18,
      lanternFactor: 0.12,
      starAlpha: 0.0,
      cloudColor: new THREE.Color(0xffffff),
      exposure: 0.88,
      bloomStrength: 0.10,
      fireflyAlpha: 0.0,
    },
    {
      // Midday
      hour: 14.0,
      skyBot: new THREE.Color(0xbce0fc),
      skyMid: new THREE.Color(0x64a2e6),
      skyTop: new THREE.Color(0x2a62ba),
      fog: new THREE.Color(0xa8d0f2),
      fogDensity: 0.0052,
      sunColor: new THREE.Color(0xfff4de),
      sunIntensity: 2.75,
      hemiSky: new THREE.Color(0xc2dcff),
      hemiGround: new THREE.Color(0x42503c),
      hemiIntensity: 0.70,
      fillIntensity: 0.18,
      lanternFactor: 0.08,
      starAlpha: 0.0,
      cloudColor: new THREE.Color(0xffffff),
      exposure: 0.86,
      bloomStrength: 0.08,
      fireflyAlpha: 0.0,
    },
    {
      // Dramatic BSL golden-hour sunset
      hour: 18.5,
      skyBot: new THREE.Color(0xf58442),
      skyMid: new THREE.Color(0x7a4e7a),
      skyTop: new THREE.Color(0x203064),
      fog: new THREE.Color(0xb86852),
      fogDensity: 0.0088,
      sunColor: new THREE.Color(0xffa960),
      sunIntensity: 2.85,
      hemiSky: new THREE.Color(0xe09a80),
      hemiGround: new THREE.Color(0x2c2630),
      hemiIntensity: 0.50,
      fillIntensity: 0.15,
      lanternFactor: 0.88,
      starAlpha: 0.25,
      cloudColor: new THREE.Color(0xffb88c),
      exposure: 0.94,
      bloomStrength: 0.26,
      fireflyAlpha: 0.65,
    },
    {
      // Blue-hour dusk
      hour: 21.0,
      skyBot: new THREE.Color(0x324066),
      skyMid: new THREE.Color(0x16203e),
      skyTop: new THREE.Color(0x090e20),
      fog: new THREE.Color(0x1a2442),
      fogDensity: 0.011,
      sunColor: new THREE.Color(0x92b4f5),
      sunIntensity: 1.6,
      hemiSky: new THREE.Color(0x5270ac),
      hemiGround: new THREE.Color(0x1a2030),
      hemiIntensity: 0.46,
      fillIntensity: 0.14,
      lanternFactor: 1.15,
      starAlpha: 0.92,
      cloudColor: new THREE.Color(0x2a365a),
      exposure: 0.96,
      bloomStrength: 0.30,
      fireflyAlpha: 0.95,
    },
    {
      hour: 24.0,
      skyBot: new THREE.Color(0x28365a),
      skyMid: new THREE.Color(0x121b36),
      skyTop: new THREE.Color(0x070b1a),
      fog: new THREE.Color(0x151f3a),
      fogDensity: 0.0115,
      sunColor: new THREE.Color(0x8eb2f5),
      sunIntensity: 1.55,
      hemiSky: new THREE.Color(0x4e6ca8),
      hemiGround: new THREE.Color(0x181d2b),
      hemiIntensity: 0.44,
      fillIntensity: 0.14,
      lanternFactor: 1.15,
      starAlpha: 1.0,
      cloudColor: new THREE.Color(0x243052),
      exposure: 0.96,
      bloomStrength: 0.30,
      fireflyAlpha: 0.95,
    },
  ];

  function sampleMood(hour: number) {
    const h = ((hour % 24) + 24) % 24;
    let a = MOOD_STOPS[0];
    let b = MOOD_STOPS[MOOD_STOPS.length - 1];
    for (let i = 0; i < MOOD_STOPS.length - 1; i++) {
      if (h >= MOOD_STOPS[i].hour && h <= MOOD_STOPS[i + 1].hour) {
        a = MOOD_STOPS[i];
        b = MOOD_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.hour - a.hour);
    const t = Math.min(1, Math.max(0, (h - a.hour) / span));
    const lerp = (x: number, y: number) => x + (y - x) * t;
    const lc = (c1: THREE.Color, c2: THREE.Color) => c1.clone().lerp(c2, t);
    return {
      skyBot: lc(a.skyBot, b.skyBot),
      skyMid: lc(a.skyMid, b.skyMid),
      skyTop: lc(a.skyTop, b.skyTop),
      fog: lc(a.fog, b.fog),
      fogDensity: lerp(a.fogDensity, b.fogDensity),
      sunColor: lc(a.sunColor, b.sunColor),
      sunIntensity: lerp(a.sunIntensity, b.sunIntensity),
      hemiSky: lc(a.hemiSky, b.hemiSky),
      hemiGround: lc(a.hemiGround, b.hemiGround),
      hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity),
      fillIntensity: lerp(a.fillIntensity, b.fillIntensity),
      lanternFactor: lerp(a.lanternFactor, b.lanternFactor),
      starAlpha: lerp(a.starAlpha, b.starAlpha),
      cloudColor: lc(a.cloudColor, b.cloudColor),
      exposure: lerp(a.exposure, b.exposure),
      bloomStrength: lerp(a.bloomStrength, b.bloomStrength),
      fireflyAlpha: lerp(a.fireflyAlpha, b.fireflyAlpha),
    };
  }

  function currentLocalHour(): number {
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  function createGlowTexture(): THREE.CanvasTexture {
    const size = 64;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255, 224, 150, 0.95)');
    g.addColorStop(0.22, 'rgba(255, 168, 72, 0.55)');
    g.addColorStop(0.55, 'rgba(255, 120, 32, 0.14)');
    g.addColorStop(1.0, 'rgba(255, 90, 12, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const CUTOUT_KEYS = [
    'leaves', 'grass', 'fern', 'flower', 'poppy', 'dandelion', 'orchid', 'tulip',
    'daisy', 'cornflower', 'berry', 'sapling', 'chain', 'lantern', 'torch',
    'campfire', 'vine', 'lily', 'sugar_cane', 'bamboo', 'door', 'trapdoor',
    'ladder', 'bars', 'rail', 'kelp', 'seagrass', 'wheat', 'carrot', 'potato',
    'beetroot', 'rose', 'peony', 'lilac', 'bush', 'mushroom', 'web', 'banner',
    'allium', 'azure', 'coral', 'brewing_stand',
  ];

  const EMISSIVE_KEYS = [
    'lantern', 'glowstone', 'sea_lantern', 'torch', 'campfire_fire',
    'shroomlight', 'jack_o_lantern', 'lava', 'fire_0', 'end_rod',
  ];

  let canvas = $state<HTMLCanvasElement | null>(null);
  let loaded = $state(false);

  const isHome = $derived(router.route === 'home');
  const activeRouteKey = $derived.by(() => {
    if (buildIdOf(router.route) !== null) return 'builds';
    return router.route;
  });
  const activeCamName = $derived.by(() => {
    const ch = chapterOf(activeRouteKey);
    if (bookPrefs.enchantMode && ch !== null && ch !== 'wardrobe') {
      return 'Cam_Enchant';
    }
    return CAMERA_FOR_ROUTE[activeRouteKey] ?? CAMERA_FOR_ROUTE.home;
  });

  let targetCamName = CAMERA_FOR_ROUTE.home;
  let onTargetChanged: (() => void) | null = null;
  let onSkinChanged: ((b64: string | null, slim: boolean) => void) | null = null;
  let onCapeChanged: ((b64: string | null) => void) | null = null;
  let onRouteChapterChanged: ((ch: BookChapter | null, enchant: boolean) => void) | null = null;

  $effect(() => {
    const ch = chapterOf(activeRouteKey);
    onRouteChapterChanged?.(ch, bookPrefs.enchantMode);
  });

  $effect(() => {
    const next = activeCamName;
    if (next !== targetCamName) {
      targetCamName = next;
      onTargetChanged?.();
    }
  });

  $effect(() => {
    const b64 = worldCharacter.skinBase64;
    const slim = worldCharacter.slim;
    onSkinChanged?.(b64, slim);
  });

  $effect(() => {
    const cb64 = worldCharacter.capeBase64;
    onCapeChanged?.(cb64);
  });

  /** Create a UV-mapped cuboid for a standard Minecraft 64x64 skin atlas. */
  function mcBox(
    w: number,
    h: number,
    d: number,
    u: number,
    v: number,
    texW: number,
    texH: number,
    mat: THREE.Material,
    inflate = 0
  ): THREE.Mesh {
    const s = 1 / 16;
    const geo = new THREE.BoxGeometry(
      (w + inflate * 2) * s,
      (h + inflate * 2) * s,
      (d + inflate * 2) * s
    );
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const setFace = (faceIdx: number, x: number, y: number, fw: number, fh: number, flipY = false) => {
      const u0 = x / texW;
      const u1 = (x + fw) / texW;
      const v0 = 1 - (y + fh) / texH;
      const v1 = 1 - y / texH;
      const base = faceIdx * 4;
      if (flipY) {
        uv.setXY(base + 0, u0, v0);
        uv.setXY(base + 1, u1, v0);
        uv.setXY(base + 2, u0, v1);
        uv.setXY(base + 3, u1, v1);
      } else {
        uv.setXY(base + 0, u0, v1);
        uv.setXY(base + 1, u1, v1);
        uv.setXY(base + 2, u0, v0);
        uv.setXY(base + 3, u1, v0);
      }
    };
    setFace(0, u + d + w, v + d, d, h);
    setFace(1, u, v + d, d, h);
    setFace(2, u + d, v, w, d);
    setFace(3, u + d + w, v, w, d, true);
    setFace(4, u + d, v + d, w, h);
    setFace(5, u + d + w + d, v + d, w, h);
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function buildSkinRig(tex: THREE.Texture, slim: boolean): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.94,
      metalness: 0,
      side: THREE.FrontSide,
    });
    const outerMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.94,
      metalness: 0,
      alphaTest: 0.12,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const armW = slim ? 3 : 4;
    const shoulderX = (4 + armW / 2) / 16;

    // Upper body pivot (subtle breathing bob)
    const torsoPivot = new THREE.Group();
    torsoPivot.name = 'Rig_Torso';
    torsoPivot.position.set(0, 12 / 16, 0);
    g.add(torsoPivot);

    const body = mcBox(8, 12, 4, 16, 16, 64, 64, bodyMat);
    body.position.set(0, 6 / 16, 0);
    torsoPivot.add(body);

    const jacket = mcBox(8, 12, 4, 16, 32, 64, 64, outerMat, 0.25);
    jacket.position.set(0, 6 / 16, 0);
    torsoPivot.add(jacket);

    // Neck pivot (head + hat outer layer, lifelike gaze)
    const neckPivot = new THREE.Group();
    neckPivot.name = 'Rig_Neck';
    neckPivot.position.set(0, 12 / 16, 0);
    torsoPivot.add(neckPivot);

    const head = mcBox(8, 8, 8, 0, 0, 64, 64, bodyMat);
    head.position.set(0, 4 / 16, 0);
    neckPivot.add(head);

    const hat = mcBox(8, 8, 8, 32, 0, 64, 64, outerMat, 0.5);
    hat.position.set(0, 4 / 16, 0);
    neckPivot.add(hat);

    // Shoulder pivots with BOTH inner arm AND outer sleeve overlay layers!
    const rArmPivot = new THREE.Group();
    rArmPivot.name = 'Rig_ArmR';
    rArmPivot.position.set(-shoulderX, 11 / 16, 0);
    torsoPivot.add(rArmPivot);
    const rArm = mcBox(armW, 12, 4, 40, 16, 64, 64, bodyMat);
    rArm.position.set(0, -5 / 16, 0);
    rArmPivot.add(rArm);
    const rSleeve = mcBox(armW, 12, 4, 40, 32, 64, 64, outerMat, 0.25);
    rSleeve.position.set(0, -5 / 16, 0);
    rArmPivot.add(rSleeve);

    const lArmPivot = new THREE.Group();
    lArmPivot.name = 'Rig_ArmL';
    lArmPivot.position.set(shoulderX, 11 / 16, 0);
    torsoPivot.add(lArmPivot);
    const lArm = mcBox(armW, 12, 4, 32, 48, 64, 64, bodyMat);
    lArm.position.set(0, -5 / 16, 0);
    lArmPivot.add(lArm);
    const lSleeve = mcBox(armW, 12, 4, 48, 48, 64, 64, outerMat, 0.25);
    lSleeve.position.set(0, -5 / 16, 0);
    lArmPivot.add(lSleeve);

    // Cape anchor at back of shoulders (populated dynamically when cape_base64 is worn)
    const capePivot = new THREE.Group();
    capePivot.name = 'Rig_Cape';
    capePivot.position.set(0, 12 / 16, -2.05 / 16);
    capePivot.rotation.x = 0.08;
    torsoPivot.add(capePivot);

    // Hip pivots flush at ±2/16 (zero gap between legs) with slight relaxed stance + outer pants layers!
    const rLegPivot = new THREE.Group();
    rLegPivot.name = 'Rig_LegR';
    rLegPivot.position.set(-2 / 16, 12 / 16, 0);
    rLegPivot.rotation.z = -0.02;
    rLegPivot.rotation.x = -0.015;
    g.add(rLegPivot);
    const rLeg = mcBox(4, 12, 4, 0, 16, 64, 64, bodyMat);
    rLeg.position.set(0, -6 / 16, 0);
    rLegPivot.add(rLeg);
    const rPants = mcBox(4, 12, 4, 0, 32, 64, 64, outerMat, 0.25);
    rPants.position.set(0, -6 / 16, 0);
    rLegPivot.add(rPants);

    const lLegPivot = new THREE.Group();
    lLegPivot.name = 'Rig_LegL';
    lLegPivot.position.set(2 / 16, 12 / 16, 0);
    lLegPivot.rotation.z = 0.02;
    lLegPivot.rotation.x = 0.015;
    g.add(lLegPivot);
    const lLeg = mcBox(4, 12, 4, 16, 48, 64, 64, bodyMat);
    lLeg.position.set(0, -6 / 16, 0);
    lLegPivot.add(lLeg);
    const lPants = mcBox(4, 12, 4, 0, 48, 64, 64, outerMat, 0.25);
    lPants.position.set(0, -6 / 16, 0);
    lLegPivot.add(lPants);

    // Subtle soft contact shadow disc right under the player's shoes so he feels grounded.
    const shCv = document.createElement('canvas');
    shCv.width = 64;
    shCv.height = 64;
    const shCtx = shCv.getContext('2d')!;
    const shGrad = shCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
    shGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.48)');
    shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
    shGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    shCtx.fillStyle = shGrad;
    shCtx.fillRect(0, 0, 64, 64);
    const shTex = new THREE.CanvasTexture(shCv);
    const shDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 0.90),
      new THREE.MeshBasicMaterial({
        map: shTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shDisc.rotation.x = -Math.PI / 2;
    shDisc.position.set(0, 0.015, 0);
    g.add(shDisc);

    return g;
  }

  onMount(() => {
    const c = canvas;
    if (!c) return;

    void wardrobe.load().then(() => {
      if (!worldCharacter.skinBase64 && wardrobe.state.skin_base64) {
        worldCharacter.skinBase64 = wardrobe.state.skin_base64;
        worldCharacter.slim = wardrobe.state.model === 'Slim';
      }
      if (!worldCharacter.capeBase64 && wardrobe.state.cape_id === 'custom' && wardrobe.state.cape_base64) {
        worldCharacter.capeBase64 = wardrobe.state.cape_base64;
      }
    });

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: c,
        alpha: false,
        antialias: true,
        stencil: false,
        precision: 'highp',
        powerPreference: 'default',
      });
    } catch {
      try {
        renderer = new THREE.WebGLRenderer({
          canvas: c,
          alpha: false,
          antialias: false,
          stencil: false,
          precision: 'highp',
          powerPreference: 'default',
        });
      } catch (err) {
        console.warn('[WorldScene] WebGL unavailable:', err);
        worldCharacter.sceneReady = true;
        return;
      }
    }

    const gl = renderer.getContext();
    let gpuName = '';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(
        dbg
          ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
          : gl.getParameter(gl.RENDERER) ?? ''
      );
    } catch {
      gpuName = '';
    }
    const isWebGL2 = renderer.capabilities.isWebGL2;
    const isSoftware = /swiftshader|warp|basic render|llvmpipe|software|subzero/i.test(gpuName);
    const isAmd = /\bamd\b|radeon|\bati\b/i.test(gpuName);
    const isIntelIgpu = /intel.*(uhd|hd graphics|iris|xe graphics)/i.test(gpuName);
    const canHalfFloatFbo =
      isWebGL2 &&
      (renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float'));
    let forcedMode: string | null = null;
    try {
      forcedMode =
        new URLSearchParams(window.location.search).get('render') ||
        localStorage.getItem('wex_render_mode');
    } catch {
      forcedMode = null;
    }

    type RenderMode = 'composer-msaa' | 'composer-nomsaa' | 'direct';
    let renderMode: RenderMode = 'composer-msaa';
    if (forcedMode === 'direct') {
      renderMode = 'direct';
    } else if (forcedMode === 'nomsaa' && canHalfFloatFbo) {
      renderMode = 'composer-nomsaa';
    } else if (forcedMode === 'msaa' && canHalfFloatFbo) {
      renderMode = 'composer-msaa';
    } else if (isSoftware || !canHalfFloatFbo || isAmd || isIntelIgpu) {
      // AMD Radeon & Intel iGPUs avoid ANGLE D3D11 HalfFloat MSAA FBO bugs and keep crisp hardware MSAA in direct mode.
      renderMode = 'direct';
    }
    console.info('[WorldScene] GPU:', gpuName || 'unknown', 'webgl2:', isWebGL2, 'mode:', renderMode);

    const maxDpr = isSoftware ? 1 : 1.25;
    const shadowSize = isSoftware ? 1024 : 2048;
    const isCompatGpu = isSoftware || isAmd || isIntelIgpu || !isWebGL2;
    const maxAniso = Math.max(1, Math.min(isSoftware ? 2 : 8, renderer.capabilities.getMaxAnisotropy() || 1));
    // Skip NPOT mipmap regeneration on AMD/Intel/software drivers to avoid canvas upload stalls.
    const useBookMipmaps = isWebGL2 && !isCompatGpu;

    const persistGpuDiag = (mode: RenderMode, shadowType: string) => {
      const diag = {
        gpu: gpuName || 'unknown',
        webgl2: isWebGL2,
        amd: isAmd,
        intelIgpu: isIntelIgpu,
        software: isSoftware,
        mode,
        shadowType,
      };
      try {
        (window as unknown as { __wexGpuInfo?: typeof diag }).__wexGpuInfo = diag;
        localStorage.setItem('wex_gpu_diag', JSON.stringify(diag));
      } catch {}
    };

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    // Standard PCFShadowMap avoids wide striped shadow acne seen with PCFSoftShadowMap on AMD/Intel ANGLE D3D11.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Huge FPS & launch boost: re-render shadow map only when GLB loads, lighting ticks, or skin changes.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    persistGpuDiag(renderMode, 'PCF');

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x151f3a, 0.0115);
    scene.fog = fog;
    scene.background = fog.color.clone();

    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400);
    camera.position.set(76, 24.5, 12);
    camera.lookAt(26, 22.0, 8);

    // Separate depth-cleared pass for the 3D leather book: zero tree/wall clipping, zero bloom halo over ink!
    const bookScene = new THREE.Scene();
    const book = new Book3D(maxAniso, useBookMipmaps);
    const diegeticUI = new BookDiegeticUI(book, camera, onopenonboarding);
    bookScene.add(book.group);

    // Physical 3D world-space Home hero anchored permanently in front of Cam_Home (never disappears on route switch!).
    const homeHero = new HomeHero3D(camera, maxAniso, useBookMipmaps);
    homeHero.setAnchor(camera.position, camera.quaternion, camera.fov);
    scene.add(homeHero.mesh);

    let msaaTarget: THREE.WebGLRenderTarget | null = null;
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let bookPass: RenderPass | null = null;
    let runtimeGlCheckFrames = 0;
    let checkedBookPass = false;
    let contextLost = false;
    let lastBloomStrength = 0.20;

    const disposeComposer = () => {
      const targets = new Set<THREE.WebGLRenderTarget>();
      if (msaaTarget) targets.add(msaaTarget);
      if (composer?.renderTarget1) targets.add(composer.renderTarget1);
      if (composer?.renderTarget2) targets.add(composer.renderTarget2);
      targets.forEach((rt) => {
        try {
          rt.dispose();
        } catch {}
      });
      try {
        bloomPass?.dispose();
      } catch {}
      msaaTarget = null;
      composer = null;
      bloomPass = null;
      bookPass = null;
    };

    const fallbackToDirect = (reason: string) => {
      if (renderMode === 'direct') return;
      console.warn('[WorldScene] Falling back to direct WebGL:', reason);
      renderMode = 'direct';
      persistGpuDiag('direct', 'PCF');
      disposeComposer();
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
    };

    if (renderMode !== 'direct') {
      try {
        const samples =
          renderMode === 'composer-msaa'
            ? Math.min(4, (renderer.capabilities as { maxSamples?: number }).maxSamples ?? 4)
            : 0;
        msaaTarget = new THREE.WebGLRenderTarget(
          Math.max(1, window.innerWidth),
          Math.max(1, window.innerHeight),
          {
            type: THREE.HalfFloatType,
            samples,
          }
        );
        composer = new EffectComposer(renderer, msaaTarget);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(
            Math.max(1, Math.floor(window.innerWidth / 2)),
            Math.max(1, Math.floor(window.innerHeight / 2))
          ),
          lastBloomStrength,
          0.55,
          0.92
        );
        composer.addPass(bloomPass);

        bookPass = new RenderPass(bookScene, camera);
        bookPass.clear = false;
        bookPass.clearDepth = true;
        bookPass.enabled = false;
        composer.addPass(bookPass);

        composer.addPass(new OutputPass());
        runtimeGlCheckFrames = 3;
      } catch (err) {
        fallbackToDirect(String(err));
      }
    } else {
      renderer.autoClear = false;
    }

    const drawFrame = () => {
      if (!alive || contextLost) return;
      if (renderMode === 'direct' || !composer) {
        renderer.autoClear = false;
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        if (book.group.visible) {
          renderer.clearDepth();
          renderer.render(bookScene, camera);
        }
        return;
      }
      try {
        const shouldProbe =
          runtimeGlCheckFrames > 0 || (Boolean(bookPass?.enabled) && !checkedBookPass);
        if (shouldProbe) {
          while (gl.getError() !== gl.NO_ERROR) {}
          composer.render();
          const err = gl.getError();
          if (err !== gl.NO_ERROR) {
            fallbackToDirect(`WebGL error 0x${err.toString(16)} during composer.render`);
            drawFrame();
            return;
          }
          if (runtimeGlCheckFrames > 0) runtimeGlCheckFrames--;
          if (bookPass?.enabled) checkedBookPass = true;
        } else {
          composer.render();
        }
      } catch (err) {
        fallbackToDirect(String(err));
        drawFrame();
      }
    };

    const pushBookFrame = (bf: ReturnType<Book3D['update']>) => {
      if (bookPass) bookPass.enabled = book.group.visible;
      getBookSink()?.(
        bf.leftPx,
        bf.topPx,
        bf.widthPx,
        bf.heightPx,
        bf.rotYDeg,
        bf.rotXDeg,
        bf.wingDeg,
        bf.flipping,
        bf.flipDir,
        bf.flipProgress,
        bf.opacity,
        bf.interactive,
        bf.perspPx
      );
      emitClosedBookHotspot({
        leftPx: bf.closedLeftPx,
        topPx: bf.closedTopPx,
        sizePx: bf.closedSizePx,
        visible: bf.closedVisible,
      });
    };

    const CHAPTER_IDX: Record<BookChapter, number> = {
      builds: 0,
      servers: 1,
      friends: 2,
      wardrobe: 3,
      options: 4,
    };
    const activeBuildId = () => buildIdOf(router.route) ?? builds.selectedId ?? builds.list[0]?.id ?? '1.21.1';
    let prevChapter: BookChapter | null = chapterOf(activeRouteKey);
    book.setEnchantMode(bookPrefs.enchantMode);
    diegeticUI.setChapter(prevChapter, activeBuildId());

    onRouteChapterChanged = (ch, enchant) => {
      book.setEnchantMode(enchant);
      if (ch !== prevChapter) {
        if (prevChapter === null && ch !== null) {
          playBookOpen(enchant && ch !== 'wardrobe');
        } else if (prevChapter !== null && ch === null) {
          playBookClose();
        } else if (prevChapter !== null && ch !== null) {
          const dir: 1 | -1 = CHAPTER_IDX[ch] >= CHAPTER_IDX[prevChapter] ? 1 : -1;
          playPageFlip(dir);
        }
        prevChapter = ch;
      }
      diegeticUI.setChapter(ch, activeBuildId());
      if (document.documentElement.dataset.reduceMotion === 'true') {
        const bf = book.snapToTarget(camera, window.innerWidth, window.innerHeight);
        pushBookFrame(bf);
        needsSingleFrame = true;
      } else {
        pushBookFrame(book.update(0, camera, window.innerWidth, window.innerHeight));
      }
    };
    const unregFlip = registerBookFlip((dir) => book.triggerMiniFlip(dir));

    // Custom sky dome gradient shader with crisp sun/moon halo.
    const skyUniforms = {
      uBot: { value: new THREE.Color(0x28365a) },
      uMid: { value: new THREE.Color(0x121b36) },
      uTop: { value: new THREE.Color(0x070b1a) },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.35, -0.7).normalize() },
      uSunColor: { value: new THREE.Color(0x8eb2f5) },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uBot;
        uniform vec3 uMid;
        uniform vec3 uTop;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        void main() {
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 col = h < 0.35
            ? mix(uBot, uMid, smoothstep(0.0, 0.35, h))
            : mix(uMid, uTop, smoothstep(0.35, 0.9, h));
          float sunAmt = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 18.0) * 0.38;
          col += uSunColor * pow(sunAmt, 240.0) * 1.15;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(280, 24, 16), skyMat);
    skyDome.position.set(28, 18, 8);
    scene.add(skyDome);

    // Stars (dusk & night).
    const starPositions = new Float32Array(420 * 3);
    for (let i = 0; i < 420; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.15 + Math.random() * 0.85);
      const r = 240;
      starPositions[i * 3 + 0] = 28 + r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = 18 + r * Math.cos(phi);
      starPositions[i * 3 + 2] = 8 + r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.5,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      fog: false,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Drifting blocky Minecraft clouds.
    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
      fog: true,
    });
    const cloudGeo = new THREE.BoxGeometry(16, 1.8, 10);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set(
        -90 + ((i * 37) % 240),
        74 + (i % 3) * 3.5,
        -90 + ((i * 53) % 220)
      );
      m.scale.set(0.85 + (i % 4) * 0.45, 1, 0.7 + (i % 3) * 0.5);
      cloudGroup.add(m);
    }
    scene.add(cloudGroup);

    // Natural incandescent lantern halos (subtle, never harsh orange blobs).
    const glowTex = createGlowTexture();
    const haloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffcb84,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloSprites: THREE.Sprite[] = LANTERN_HALOS.map(([x, y, z]) => {
      const sp = new THREE.Sprite(haloMat.clone());
      sp.position.set(x, y, z);
      sp.scale.set(3.2, 3.2, 1);
      scene.add(sp);
      return sp;
    });

    // Delicate soft glowing bokeh fireflies (radial sprites, individual twinkle, zero blocky squares!)
    const flyCv = document.createElement('canvas');
    flyCv.width = 64;
    flyCv.height = 64;
    const fCtx = flyCv.getContext('2d')!;
    const fGrad = fCtx.createRadialGradient(32, 32, 0.5, 32, 32, 30);
    fGrad.addColorStop(0.0, 'rgba(255, 244, 198, 1.0)');
    fGrad.addColorStop(0.18, 'rgba(255, 210, 118, 0.78)');
    fGrad.addColorStop(0.45, 'rgba(255, 168, 64, 0.24)');
    fGrad.addColorStop(1.0, 'rgba(255, 130, 32, 0.0)');
    fCtx.fillStyle = fGrad;
    fCtx.fillRect(0, 0, 64, 64);
    const flyTex = new THREE.CanvasTexture(flyCv);
    flyTex.colorSpace = THREE.SRGBColorSpace;
    let curFireflyAlpha = 0.0;

    const flyCount = 34;
    const fireflies = Array.from({ length: flyCount }, (_, i) => {
      const mat = new THREE.SpriteMaterial({
        map: flyTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Sprite(mat);
      const bx = 20 + Math.random() * 40;
      const by = 16.5 + Math.random() * 8.0;
      const bz = -18 + Math.random() * 48;
      sp.position.set(bx, by, bz);
      const size = 0.34 + Math.random() * 0.32;
      sp.scale.set(size, size, 1);
      scene.add(sp);
      return { sp, mat, bx, by, bz, size, phase: i * 1.9 + Math.random() * 3.1, speed: 0.7 + Math.random() * 0.8 };
    });

    // Key lights driven dynamically by local clock.
    const hemi = new THREE.HemisphereLight(0x4e6ca8, 0x181d2b, 0.44);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0x8eb2f5, 1.55);
    sun.position.set(68, 42, -32);
    sun.target.position.set(38, 18, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 150;
    const sc = 52;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    // Tuned per GPU tier to eliminate horizontal grass shadow acne on AMD/Intel ANGLE D3D11.
    sun.shadow.bias = isCompatGpu ? -0.0020 : -0.0012;
    sun.shadow.normalBias = isCompatGpu ? 0.20 : 0.14;
    sun.shadow.radius = 2.0;
    scene.add(sun);
    scene.add(sun.target);

    const fill = new THREE.DirectionalLight(0x6e94d4, 0.14);
    fill.position.set(70, 26, 52);
    scene.add(fill);

    // Warm incandescent pools of light on porch, balcony, steps & gazebo.
    const porchLights = PORCH_LIGHTS.map(([x, y, z, baseIntensity]) => {
      const pl = new THREE.PointLight(0xffbd72, baseIntensity * 0.72, 20, 1.5);
      pl.position.set(x, y, z);
      scene.add(pl);
      return { pl, baseIntensity: baseIntensity * 0.72 };
    });

    // Dedicated soft portrait side-key light for Steve in Wardrobe (sculpts volume without blowing out white skins!).
    const wardrobeLight = new THREE.PointLight(0xffe8cb, 0, 12, 1.8);
    wardrobeLight.position.set(53.0, 17.6, 4.4);
    scene.add(wardrobeLight);

    // Subtle cool rim behind Steve so hair, hat & cape separate cleanly off the porch.
    const wardrobeRim = new THREE.PointLight(0x9dc4ff, 0, 10, 1.8);
    wardrobeRim.position.set(49.0, 17.9, 0.2);
    scene.add(wardrobeRim);

    let curLanternFactor = 1.0;
    const applyTimeOfDay = (hour: number) => {
      const m = sampleMood(hour);
      skyUniforms.uBot.value.copy(m.skyBot);
      skyUniforms.uMid.value.copy(m.skyMid);
      skyUniforms.uTop.value.copy(m.skyTop);
      skyUniforms.uSunColor.value.copy(m.sunColor);
      fog.color.copy(m.fog);
      fog.density = m.fogDensity;
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(m.fog);
      }
      hemi.color.copy(m.hemiSky);
      hemi.groundColor.copy(m.hemiGround);
      hemi.intensity = m.hemiIntensity;
      sun.color.copy(m.sunColor);
      sun.intensity = m.sunIntensity;
      fill.intensity = m.fillIntensity;
      renderer.toneMappingExposure = m.exposure;
      lastBloomStrength = m.bloomStrength * 0.65;
      if (bloomPass) bloomPass.strength = lastBloomStrength;
      starMat.opacity = m.starAlpha;
      cloudMat.color.copy(m.cloudColor);
      cloudMat.opacity = m.starAlpha > 0.5 ? 0.20 : 0.44;
      curFireflyAlpha = m.fireflyAlpha;
      curLanternFactor = m.lanternFactor;

      const isDay = hour >= 5.5 && hour <= 19.5;
      if (isDay) {
        const u = (hour - 5.5) / 14.0;
        const elev = Math.sin(u * Math.PI) * 0.85 + 0.18;
        const az = -0.9 + u * 2.1;
        const dir = new THREE.Vector3(Math.cos(az) * 0.72 + 0.35, elev, Math.sin(az) * 0.85).normalize();
        skyUniforms.uSunDir.value.copy(dir);
        sun.position.copy(sun.target.position).addScaledVector(dir, 95);
      } else {
        // Diagonal moonlight raking across front facade so stairs/roofs cast crisp dimensional shadows.
        const dir = new THREE.Vector3(0.58, 0.46, -0.68).normalize();
        skyUniforms.uSunDir.value.copy(dir);
        sun.position.copy(sun.target.position).addScaledVector(dir, 95);
      }
      book.setLightWarmth(isDay ? 0.35 : 0.72, Math.min(1, curLanternFactor));
      renderer.shadowMap.needsUpdate = true;
    };
    applyTimeOfDay(currentLocalHour());
    const todTimer = window.setInterval(() => applyTimeOfDay(currentLocalHour()), 30000);

    const presets = new Map<string, CamPreset>();
    const enchantTable = new EnchantingTable3D(maxAniso);
    enchantTable.group.position.set(50.8, 15.5, 3.9);
    scene.add(enchantTable.group);

    const tableTopPos = new THREE.Vector3();
    enchantTable.getTableTop(tableTopPos);
    book.setTableAnchor(tableTopPos);

    {
      // Close straight-on shot of the vanilla Enchanting Table: open book hovers right above the glowing diamonds & crimson cloth!
      const enchantPos = new THREE.Vector3(52.34, 16.92, 3.90);
      const lookHelper = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 400);
      lookHelper.position.copy(enchantPos);
      lookHelper.lookAt(50.80, 16.56, 3.90);
      presets.set('Cam_Enchant', { pos: enchantPos, quat: lookHelper.quaternion.clone(), fov: 44 });
    }
    const enchantWardrobeCam = (() => {
      // Frames the Enchanting Table book on the left AND full-body draggable Steve on the right!
      const pos = new THREE.Vector3(54.1, 16.78, 3.05);
      const lookHelper = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 400);
      lookHelper.position.copy(pos);
      lookHelper.lookAt(50.65, 16.50, 3.05);
      return { pos, quat: lookHelper.quaternion.clone(), fov: 45 };
    })();

    let playerRoot: THREE.Object3D | null = null;
    const playerBaseRotY = Math.PI / 2;
    let customRig: THREE.Group | null = null;
    let lastSkinKey = '';

    const applyCapeOnRig = (cb64: string | null) => {
      if (!customRig) return;
      const capePivot = customRig.getObjectByName('Rig_Cape');
      if (!capePivot) return;
      while (capePivot.children.length) {
        const ch = capePivot.children[0];
        capePivot.remove(ch);
        if (ch instanceof THREE.Mesh) {
          ch.geometry?.dispose();
          const m = ch.material;
          if (m instanceof THREE.Material) {
            if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
            m.dispose();
          }
        }
      }
      if (!cb64) return;
      const img = new Image();
      img.onload = () => {
        if (!alive || !customRig || worldCharacter.capeBase64 !== cb64) return;
        const tex = new THREE.Texture(img);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0, side: THREE.FrontSide });
        const capeMesh = mcBox(10, 16, 1, 0, 0, 64, 32, mat);
        // Flip 180° around Y so the front artwork (u=1..11: heart/pickaxe) faces OUTWARD on the player's back!
        capeMesh.rotation.y = Math.PI;
        capeMesh.position.set(0, -8 / 16, -0.5 / 16);
        capePivot.add(capeMesh);
      };
      img.src = `data:image/png;base64,${cb64}`;
    };
    onCapeChanged = applyCapeOnRig;

    const setRigFromCanvas = (cv: HTMLCanvasElement, slim: boolean) => {
      if (!playerRoot) return;
      if (customRig) {
        playerRoot.remove(customRig);
        customRig.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry?.dispose();
            const mat = o.material;
            if (mat instanceof THREE.Material) {
              if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
              mat.dispose();
            }
          }
        });
        customRig = null;
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const rig = buildSkinRig(tex, slim);
      playerRoot.add(rig);
      customRig = rig;
      applyCapeOnRig(worldCharacter.capeBase64);
      renderer.shadowMap.needsUpdate = true;
    };

    const updateSkinOnScene = (b64: string | null, slim: boolean) => {
      if (!playerRoot) return;
      const key = `${b64 ?? 'DEFAULT'}|${slim ? 's' : 'c'}`;
      if (key === lastSkinKey) return;
      lastSkinKey = key;

      if (!b64) {
        setRigFromCanvas(createDefaultSkinCanvas(slim ? 'slim' : 'default'), slim);
        return;
      }

      const img = new Image();
      img.onload = () => {
        if (!alive || !playerRoot || key !== lastSkinKey) return;
        setRigFromCanvas(toSkinCanvas(img), slim);
      };
      img.onerror = () => {
        if (!alive || !playerRoot || key !== lastSkinKey) return;
        setRigFromCanvas(createDefaultSkinCanvas(slim ? 'slim' : 'default'), slim);
      };
      img.src = `data:image/png;base64,${b64}`;
    };
    onSkinChanged = updateSkinOnScene;

    const curPos = camera.position.clone();
    const curQuat = camera.quaternion.clone();
    let curFov = camera.fov;
    let tgtPos = curPos.clone();
    let tgtQuat = curQuat.clone();
    let tgtFov = curFov;
    const flyFromPos = curPos.clone();
    const flyFromQuat = curQuat.clone();
    let flyFromFov = curFov;
    let flyT = 1;
    let flyDur = 1.08;
    let lastCamKey = '';

    const applyTarget = (snap = false) => {
      const p =
        bookPrefs.enchantMode && targetCamName === 'Cam_Wardrobe'
          ? enchantWardrobeCam
          : presets.get(targetCamName) ?? presets.get('Cam_Home');
      if (!p) return;
      const wasHome = lastCamKey === 'Cam_Home';
      const isHomeNext = targetCamName === 'Cam_Home';
      lastCamKey = targetCamName;
      tgtPos = p.pos.clone();
      tgtQuat = p.quat.clone();
      tgtFov = p.fov;
      if (snap) {
        flyT = 1;
        curPos.copy(tgtPos);
        curQuat.copy(tgtQuat);
        curFov = tgtFov;
        camera.position.copy(curPos);
        camera.quaternion.copy(curQuat);
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      } else {
        flyFromPos.copy(curPos);
        flyFromQuat.copy(curQuat);
        flyFromFov = curFov;
        flyT = 0;
        flyDur = wasHome || isHomeNext ? 1.08 : 0.78;
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      if (renderMode !== 'direct' && composer) {
        try {
          composer.setPixelRatio(dpr);
          composer.setSize(w, h);
          bloomPass?.setSize(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
          runtimeGlCheckFrames = Math.max(runtimeGlCheckFrames, 1);
        } catch (err) {
          fallbackToDirect(`resize failed: ${String(err)}`);
        }
      }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      renderer.shadowMap.needsUpdate = true;
      book.markDirty('all');
      checkedBookPass = false;
      runtimeGlCheckFrames = renderMode === 'direct' ? 0 : 2;
      resize();
      needsSingleFrame = true;
      if (document.documentElement.dataset.reduceMotion === 'true') {
        renderSingleFrame(true);
      }
    };
    c.addEventListener('webglcontextlost', onContextLost, false);
    c.addEventListener('webglcontextrestored', onContextRestored, false);
    window.addEventListener('resize', resize, { passive: true });

    let alive = true;
    let raf = 0;
    let lastTime = performance.now();
    let needsSingleFrame = false;

    const renderSingleFrame = (snap = true) => {
      if (!alive || contextLost) return;
      if (snap) {
        const onWard = router.route === 'wardrobe';
        wardrobeLight.intensity = onWard ? 3.4 : 0;
        wardrobeRim.intensity = onWard ? 2.2 : 0;
        if (playerRoot) {
          playerRoot.rotation.y =
            playerBaseRotY + ((onWard ? worldCharacter.turnDeg : -18) * Math.PI) / 180;
        }
        const enchantOpen = bookPrefs.enchantMode && router.route !== 'home';
        enchantTable.group.visible = bookPrefs.enchantMode;
        enchantTable.setOpen(enchantOpen);
        enchantTable.update(0.016);
        const bf = book.snapToTarget(camera, window.innerWidth, window.innerHeight);
        pushBookFrame(bf);
        diegeticUI.update(0, activeBuildId());
        homeHero.update(0);
      }
      drawFrame();
    };

    onTargetChanged = () => {
      const reduced = document.documentElement.dataset.reduceMotion === 'true';
      applyTarget(reduced);
      if (reduced) {
        needsSingleFrame = true;
        renderSingleFrame();
      }
    };

    // Start loading the village GLB immediately on mount to avoid showing an empty gray startup screen.
    const loader = new GLTFLoader();
    loader.load(
      '/models/wex_scene.glb',
      (gltf) => {
        if (!alive) return;
        const root = gltf.scene;
        root.updateMatrixWorld(true);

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

        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          const hasVertexColor = Boolean(obj.geometry?.attributes?.color);

          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
            const lower = (mat.name || '').toLowerCase();

            // Force Mojang voxel smooth Ambient Occlusion baked into COLOR_0!
            if (hasVertexColor) {
              mat.vertexColors = true;
            }

            // Crisp pixel-art up close + smooth mipmaps & anisotropy in the distance (eliminates shimmering/aliasing!).
            const isCutout = CUTOUT_KEYS.some((k) => lower.includes(k));
            for (const tex of [mat.map, mat.emissiveMap, mat.normalMap, mat.roughnessMap]) {
              if (!tex) continue;
              tex.magFilter = THREE.NearestFilter;
              tex.minFilter = isWebGL2
                ? isCutout
                  ? THREE.NearestMipmapLinearFilter
                  : THREE.LinearMipmapLinearFilter
                : THREE.NearestFilter;
              tex.generateMipmaps = isWebGL2;
              tex.anisotropy = isWebGL2 ? maxAniso : 1;
              tex.needsUpdate = true;
            }

            if (lower.includes('wex_umbrella')) {
              mat.roughness = 0.94;
              mat.metalness = 0;
              mat.shadowSide = THREE.FrontSide;
            } else if (lower.includes('water')) {
              mat.transparent = true;
              mat.opacity = 0.72;
              mat.roughness = 0.14;
              mat.metalness = 0.08;
              obj.castShadow = false;
            } else if (lower.includes('glass') && !lower.includes('black_stained_glass')) {
              mat.transparent = true;
              mat.opacity = 0.58;
              mat.roughness = 0.12;
              mat.depthWrite = false;
              obj.castShadow = false;
            } else if (CUTOUT_KEYS.some((k) => lower.includes(k))) {
              mat.alphaTest = 0.45;
              mat.transparent = false;
              mat.depthWrite = true;
              mat.side = THREE.DoubleSide;
            } else {
              mat.roughness = 0.94;
              mat.metalness = 0;
              mat.shadowSide = THREE.FrontSide;
            }

            if (EMISSIVE_KEYS.some((k) => lower.includes(k))) {
              if (mat.map && !mat.emissiveMap) {
                mat.emissiveMap = mat.map;
                mat.emissive = new THREE.Color(0xffc980);
              }
              mat.emissiveIntensity = 2.4;
            }
            mat.needsUpdate = true;
          }
        });

        scene.add(root);

        playerRoot = root.getObjectByName('Wex_Player') ?? null;
        if (!playerRoot) {
          playerRoot = new THREE.Group();
          playerRoot.position.set(50.5, 15.5, 2.0);
          scene.add(playerRoot);
        }
        playerRoot.rotation.set(0, playerBaseRotY, 0);
        updateSkinOnScene(worldCharacter.skinBase64, worldCharacter.slim);

        targetCamName = activeCamName;
        const homePreset = presets.get('Cam_Home');
        if (homePreset) {
          homeHero.setAnchor(homePreset.pos, homePreset.quat, homePreset.fov, tableTopPos);
        }
        applyTarget(true);
        loaded = true;
        renderer.shadowMap.needsUpdate = true;
        renderSingleFrame();
        worldCharacter.sceneReady = true;
        window.setTimeout(() => {
          if (alive) diegeticUI.prewarm(activeBuildId());
        }, 450);
      },
      undefined,
      () => {
        worldCharacter.sceneReady = true;
      }
    );


    const startTime = performance.now();

    const animate = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(animate);

      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const t = (now - startTime) * 0.001;

      const reduced = document.documentElement.dataset.reduceMotion === 'true';
      const paused =
        contextLost ||
        document.hidden ||
        launch.phase === 'running' ||
        document.documentElement.classList.contains('app-idle');
      if (paused) return;

      if (reduced) {
        const bookRedraw = diegeticUI.update(dt, activeBuildId());
        const heroRedraw = homeHero.update(dt);
        let playerMoved = false;
        if (playerRoot && router.route === 'wardrobe') {
          const wantY = playerBaseRotY + (worldCharacter.turnDeg * Math.PI) / 180;
          if (Math.abs(wantY - playerRoot.rotation.y) > 0.001) {
            playerRoot.rotation.y = wantY;
            playerMoved = true;
          }
        }
        if (needsSingleFrame || bookRedraw || heroRedraw || playerMoved) {
          const shouldSnap = needsSingleFrame;
          needsSingleFrame = false;
          renderSingleFrame(shouldSnap);
        }
        return;
      }

      // Silky eased cinematic camera glide (gentle start, smooth cruise, soft settle).
      if (flyT < 1) {
        flyT = Math.min(1, flyT + dt / flyDur);
        const e = flyT < 0.5 ? 4 * flyT * flyT * flyT : 1 - Math.pow(-2 * flyT + 2, 3) / 2;
        curPos.lerpVectors(flyFromPos, tgtPos, e);
        curQuat.slerpQuaternions(flyFromQuat, tgtQuat, e);
        curFov = flyFromFov + (tgtFov - flyFromFov) * e;
      } else {
        curPos.copy(tgtPos);
        curQuat.copy(tgtQuat);
        curFov = tgtFov;
      }

      // Camera stays 100% locked and steady — zero mouse-move wobble or drift.
      camera.position.copy(curPos);
      camera.quaternion.copy(curQuat);
      if (Math.abs(camera.fov - curFov) > 0.01) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      for (const ch of cloudGroup.children) {
        ch.position.x += dt * 0.85;
        if (ch.position.x > 160) ch.position.x = -120;
      }

      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        f.sp.position.set(
          f.bx + Math.sin(t * 0.36 + f.phase) * 1.4,
          f.by + Math.sin(t * 0.52 + f.phase * 1.3) * 0.65,
          f.bz + Math.cos(t * 0.32 + f.phase) * 1.4
        );
        const twinkle = Math.pow(0.5 + 0.5 * Math.sin(t * f.speed + f.phase), 1.8);
        f.mat.opacity = curFireflyAlpha * twinkle * 0.72;
        const s = f.size * (0.78 + twinkle * 0.38);
        f.sp.scale.set(s, s, 1);
      }

      // Flickering warm porch lights + volumetric lantern halos scaled by time of day.
      for (let i = 0; i < porchLights.length; i++) {
        const flick = 0.92 + Math.sin(t * 4.8 + i * 2.1) * 0.05 + Math.cos(t * 8.1 + i) * 0.03;
        porchLights[i].pl.intensity = porchLights[i].baseIntensity * curLanternFactor * flick;
      }
      for (let i = 0; i < haloSprites.length; i++) {
        const flick = 0.94 + Math.sin(t * 4.4 + i * 1.7) * 0.04;
        const sm = haloSprites[i].material as THREE.SpriteMaterial;
        sm.opacity = 0.34 * curLanternFactor * flick;
        const sc = 2.9 + curLanternFactor * 0.75 * flick;
        haloSprites[i].scale.set(sc, sc, 1);
      }

      const onWard = router.route === 'wardrobe';
      // Smoothly fade in gentle portrait key & rim lights (sculpts depth without overexposing white skins!).
      wardrobeLight.intensity += ((onWard ? 3.4 : 0) - wardrobeLight.intensity) * Math.min(1, 6 * dt);
      wardrobeRim.intensity += ((onWard ? 2.2 : 0) - wardrobeRim.intensity) * Math.min(1, 6 * dt);

      if (playerRoot) {
        playerRoot.visible = true;
        const wantY =
          playerBaseRotY +
          ((onWard ? worldCharacter.turnDeg : -18) * Math.PI) / 180;
        playerRoot.rotation.y += (wantY - playerRoot.rotation.y) * Math.min(1, 8 * dt);

        // Lifelike idle breathing, natural arm stance/sway, head gaze & subtle cape flutter!
        const torso = playerRoot.getObjectByName('Rig_Torso');
        const neck = playerRoot.getObjectByName('Rig_Neck');
        const rArm = playerRoot.getObjectByName('Rig_ArmR');
        const lArm = playerRoot.getObjectByName('Rig_ArmL');
        const cape = playerRoot.getObjectByName('Rig_Cape');
        if (torso) torso.position.y = 12 / 16 + Math.sin(t * 2.1) * 0.012;
        if (neck) {
          neck.rotation.y = Math.sin(t * 0.85) * 0.09;
          neck.rotation.x = Math.sin(t * 0.65) * 0.03;
        }
        if (rArm) {
          rArm.rotation.z = -0.055 - Math.sin(t * 2.1) * 0.018;
          rArm.rotation.x = Math.sin(t * 1.4) * 0.04;
        }
        if (lArm) {
          lArm.rotation.z = 0.055 + Math.sin(t * 2.1) * 0.018;
          lArm.rotation.x = -Math.sin(t * 1.4) * 0.04;
        }
        if (cape) {
          cape.rotation.x = 0.09 + Math.sin(t * 1.8) * 0.045;
        }
      }

      const enchantOpen = bookPrefs.enchantMode && router.route !== 'home';
      const enchantPeek = bookPrefs.enchantMode && router.route === 'home' && worldCharacter.enchantHover;
      enchantTable.group.visible = bookPrefs.enchantMode;
      enchantTable.setOpen(enchantOpen);
      enchantTable.setHover(enchantPeek);
      enchantTable.update(dt);
      book.setHoverPeek(enchantPeek);

      const bf = book.update(dt, camera, window.innerWidth, window.innerHeight);
      diegeticUI.update(dt, activeBuildId());
      homeHero.update(dt);
      pushBookFrame(bf);

      drawFrame();
    };

    raf = requestAnimationFrame(animate);

    return () => {
      alive = false;
      window.clearInterval(todTimer);
      onTargetChanged = null;
      onSkinChanged = null;
      onCapeChanged = null;
      onRouteChapterChanged = null;
      unregFlip();
      diegeticUI.dispose();
      scene.remove(homeHero.mesh);
      homeHero.dispose();
      book.dispose();
      enchantTable.dispose();
      cancelAnimationFrame(raf);
      c.removeEventListener('webglcontextlost', onContextLost, false);
      c.removeEventListener('webglcontextrestored', onContextRestored, false);
      window.removeEventListener('resize', resize);
      glowTex.dispose();
      flyTex.dispose();
      haloMat.dispose();
      disposeComposer();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
          if ('geometry' in obj && obj.geometry) obj.geometry.dispose();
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
    background: #10172b;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
    transition: opacity 280ms ease-out;
  }
  .world.loaded canvas {
    opacity: 1;
  }

  .scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to bottom,
      rgba(0, 0, 0, 0.22) 0%,
      transparent 16%,
      transparent 80%,
      rgba(0, 0, 0, 0.54) 100%
    );
    transition: background-color 380ms ease;
  }
  .world.sub .scrim {
    background:
      linear-gradient(
        to bottom,
        rgba(0, 0, 0, 0.28) 0%,
        rgba(0, 0, 0, 0.06) 18%,
        rgba(0, 0, 0, 0.06) 82%,
        rgba(0, 0, 0, 0.52) 100%
      );
  }
</style>
