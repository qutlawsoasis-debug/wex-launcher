<!--
  HomeScene — lightweight real-time WebGL 3D voxel terrain with dense atmospheric fog.
  Zero external assets, zero dependencies, capped DPR for low GPU usage.
  Automatically pauses when the game is running or Reduce Motion is enabled.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { launch } from '../../shell/launch.svelte';

  let canvas = $state<HTMLCanvasElement | null>(null);

  const VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uMVP;
    uniform mat4 uModel;
    varying vec3 vNorm;
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = uModel * vec4(aPos, 1.0);
      vWorldPos = wp.xyz;
      vNorm = mat3(uModel) * aNorm;
      gl_Position = uMVP * wp;
    }
  `;

  const FS = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vWorldPos;
    uniform vec3 uCamPos;
    uniform vec3 uFogColor;
    uniform float uTime;

    void main() {
      vec3 n = normalize(vNorm);
      // Crisp moonlight directional rim + cool ambient fill
      vec3 lightDir = normalize(vec3(0.45, 0.72, 0.35));
      vec3 rimDir = normalize(vec3(-0.6, 0.35, -0.7));
      float diff = max(dot(n, lightDir), 0.0);
      float rim = pow(max(dot(n, rimDir), 0.0), 2.0) * 0.38;
      float up = max(n.y, 0.0) * 0.25;

      // Subtle height-based tonal variation (strictly monochrome slate)
      float h = clamp((vWorldPos.y + 3.5) / 8.5, 0.0, 1.0);
      vec3 baseCol = mix(vec3(0.055, 0.058, 0.068), vec3(0.16, 0.17, 0.20), h);
      vec3 lit = baseCol * (0.42 + diff * 1.15 + up) + vec3(0.18, 0.20, 0.25) * rim;

      // Distance + low-lying rolling mist fog
      float dist = length(vWorldPos - uCamPos);
      float distFog = 1.0 - exp(-pow(dist * 0.036, 1.65));
      float mistWave = sin(vWorldPos.x * 0.14 + uTime * 0.22) * cos(vWorldPos.z * 0.12 - uTime * 0.17) * 0.45;
      float heightFog = clamp(1.0 - (vWorldPos.y + 2.6 + mistWave) / 5.2, 0.0, 1.0);
      float fog = clamp(max(distFog, heightFog * 0.72), 0.0, 1.0);

      vec3 col = mix(lit, uFogColor, fog);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function hash2(x: number, z: number): number {
    const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return s - Math.floor(s);
  }

  function terrainHeight(x: number, z: number): number {
    // Calm valley directly in the center for the hero title, stepped voxel ridges around it.
    const dist = Math.hypot(x, z * 0.9);
    const valley = Math.min(1, Math.max(0, (dist - 4.5) / 14.0));
    const ridge =
      Math.sin(x * 0.22) * Math.cos(z * 0.19) * 2.2 +
      Math.sin(x * 0.45 + 1.4) * Math.sin(z * 0.41) * 1.1 +
      Math.cos((x + z) * 0.11) * 1.8 +
      (hash2(x, z) - 0.5) * 0.45;
    return Math.round((ridge * valley + valley * 2.2 - 3.6) * 2) / 2;
  }

  function buildVoxelMesh(): { pos: Float32Array; norm: Float32Array; count: number } {
    const pos: number[] = [];
    const norm: number[] = [];

    const pushFace = (
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      x2: number, y2: number, z2: number,
      x3: number, y3: number, z3: number,
      nx: number, ny: number, nz: number
    ) => {
      pos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x0, y0, z0, x2, y2, z2, x3, y3, z3);
      for (let i = 0; i < 6; i++) norm.push(nx, ny, nz);
    };

    const size = 19;
    const step = 1.65;
    const half = step * 0.49;

    for (let gx = -size; gx <= size; gx++) {
      for (let gz = -size; gz <= size; gz++) {
        // Skip very far corners for crisp round horizon & fewer vertices
        if (Math.hypot(gx, gz) > size + 1.5) continue;
        const h = terrainHeight(gx, gz);
        const cx = gx * step;
        const cz = gz * step;
        const top = h;
        const bot = -6.5;

        // Top face
        pushFace(
          cx - half, top, cz - half,
          cx - half, top, cz + half,
          cx + half, top, cz + half,
          cx + half, top, cz - half,
          0, 1, 0
        );
        // Front (+Z)
        pushFace(
          cx - half, bot, cz + half,
          cx + half, bot, cz + half,
          cx + half, top, cz + half,
          cx - half, top, cz + half,
          0, 0, 1
        );
        // Back (-Z)
        pushFace(
          cx + half, bot, cz - half,
          cx - half, bot, cz - half,
          cx - half, top, cz - half,
          cx + half, top, cz - half,
          0, 0, -1
        );
        // Right (+X)
        pushFace(
          cx + half, bot, cz + half,
          cx + half, bot, cz - half,
          cx + half, top, cz - half,
          cx + half, top, cz + half,
          1, 0, 0
        );
        // Left (-X)
        pushFace(
          cx - half, bot, cz - half,
          cx - half, bot, cz + half,
          cx - half, top, cz + half,
          cx - half, top, cz - half,
          -1, 0, 0
        );
      }
    }

    return {
      pos: new Float32Array(pos),
      norm: new Float32Array(norm),
      count: pos.length / 3,
    };
  }

  function mat4Perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
    const f = 1.0 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye: number[], target: number[], up: number[]): Float32Array {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    const zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    const xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  }

  function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        o[j * 4 + i] =
          a[i] * b[j * 4] +
          a[4 + i] * b[j * 4 + 1] +
          a[8 + i] * b[j * 4 + 2] +
          a[12 + i] * b[j * 4 + 3];
      }
    }
    return o;
  }

  onMount(() => {
    const c = canvas;
    if (!c) return;
    const gl = c.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
    if (!gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VS);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const mesh = buildVoxelMesh();
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.norm, gl.STATIC_DRAW);
    const aNorm = gl.getAttribLocation(prog, 'aNorm');
    gl.enableVertexAttribArray(aNorm);
    gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 0, 0);

    const uMVP = gl.getUniformLocation(prog, 'uMVP');
    const uModel = gl.getUniformLocation(prog, 'uModel');
    const uCamPos = gl.getUniformLocation(prog, 'uCamPos');
    const uFogColor = gl.getUniformLocation(prog, 'uFogColor');
    const uTime = gl.getUniformLocation(prog, 'uTime');

    const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    // Matches --base #09090b
    const fogR = 9 / 255, fogG = 9 / 255, fogB = 11 / 255;
    gl.clearColor(fogR, fogG, fogB, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    let w = 1, h = 1;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = c.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width * dpr));
      h = Math.max(1, Math.round(rect.height * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      gl.viewport(0, 0, w, h);
    };
    resize();

    let mx = 0, my = 0, smx = 0, smy = 0;
    const onMove = (e: MouseEvent) => {
      mx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      my = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('resize', resize, { passive: true });

    const start = performance.now();
    let raf = 0;
    let alive = true;

    const renderFrame = (now: number) => {
      if (!alive) return;
      const reduced = document.documentElement.dataset.reduceMotion === 'true';
      const paused = launch.phase === 'running' || document.documentElement.classList.contains('app-idle');

      if (!paused) {
        const t = reduced ? 0 : (now - start) * 0.001;
        smx += (mx - smx) * 0.04;
        smy += (my - smy) * 0.04;

        const angle = t * 0.06 + smx * 0.22;
        const radius = 21.5;
        const camX = Math.sin(angle) * radius;
        const camZ = Math.cos(angle) * radius;
        const camY = 5.4 + Math.sin(t * 0.18) * 0.45 - smy * 0.9;
        const eye = [camX, camY, camZ];
        const target = [0, -0.6, 0];

        const proj = mat4Perspective((46 * Math.PI) / 180, w / h, 0.2, 95);
        const view = mat4LookAt(eye, target, [0, 1, 0]);
        const mvp = mat4Mul(proj, view);

        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(uMVP, false, mvp);
        gl.uniformMatrix4fv(uModel, false, identity);
        gl.uniform3f(uCamPos, eye[0], eye[1], eye[2]);
        gl.uniform3f(uFogColor, fogR, fogG, fogB);
        gl.uniform1f(uTime, t);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }

      if (!reduced) {
        raf = requestAnimationFrame(renderFrame);
      }
    };

    raf = requestAnimationFrame(renderFrame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(posBuf);
      gl.deleteBuffer(normBuf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  });
</script>

<canvas class="scene" bind:this={canvas} aria-hidden="true"></canvas>

<style>
  .scene {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    z-index: 0;
    pointer-events: none;
    display: block;
  }
</style>
