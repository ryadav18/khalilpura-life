import * as THREE from 'three';

export function createSkyDome(): { mesh: THREE.Mesh; uniforms: Record<string, THREE.IUniform> } {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.7).normalize() },
    uTopColor: { value: new THREE.Color('#2d6cb5') },
    uHorizonColor: { value: new THREE.Color('#f7d3a3') },
    uNightAmount: { value: 0 },
    uCloudCover: { value: 0.25 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform float uNightAmount;
      uniform float uCloudCover;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sDir), 0.0);

        // Rayleigh-inspired vertical sky gradient + subtle warm horizon haze band
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));
        float horizonGlow = exp(-h * 7.5) * (0.28 + 0.42 * pow(sunDot, 2.0)) * (1.0 - uNightAmount * 0.85);
        col += vec3(1.0, 0.72, 0.42) * horizonGlow * 0.35;

        // Sun glow, Mie scattering halo & crisp solar disk
        float sunGlow = pow(sunDot, 10.0) * (1.0 - uNightAmount * 0.9) * (1.0 - uCloudCover * 0.6);
        float sunMie = pow(sunDot, 42.0) * (1.0 - uNightAmount * 0.92) * (1.0 - uCloudCover * 0.7);
        float sunDisk = smoothstep(0.9968, 0.9989, sunDot) * (1.0 - uNightAmount) * (1.0 - uCloudCover * 0.85);
        col += vec3(1.0, 0.68, 0.32) * sunGlow * 0.55;
        col += vec3(1.0, 0.88, 0.62) * sunMie * 0.65;
        col += vec3(1.0, 0.96, 0.86) * sunDisk * 2.3;

        // Moon opposite sun
        vec3 moonDir = -sDir;
        float moonDot = max(dot(dir, moonDir), 0.0);
        float moonDisk = smoothstep(0.9972, 0.9986, moonDot) * uNightAmount * (1.0 - uCloudCover * 0.7);
        float moonHalo = pow(moonDot, 20.0) * uNightAmount * 0.38;
        col += vec3(0.75, 0.86, 1.0) * moonHalo + vec3(0.94, 0.97, 1.0) * moonDisk * 1.35;

        // Multi-layered clouds: high wispy cirrus + puffy lower cumulus with silver-lining!
        if (dir.y > 0.025) {
          float horizonFade = smoothstep(0.025, 0.24, dir.y);
          // High cirrus streaks
          vec2 uvHigh = dir.xz / (dir.y + 0.26) * 1.45 + vec2(uTime * 0.006, -uTime * 0.002);
          float cirrus = fbm(uvHigh * vec2(1.0, 2.2));
          float cirrusMask = smoothstep(0.58 - uCloudCover * 0.22, 0.88, cirrus) * (1.0 - uNightAmount * 0.6);
          vec3 cirrusCol = mix(vec3(0.97, 0.96, 0.95), vec3(1.0, 0.76, 0.54), pow(sunDot, 3.0) * 0.65);
          col = mix(col, cirrusCol, cirrusMask * horizonFade * 0.34);

          // Lower cumulus layer with warm sunlit top / cool shadowed underside
          vec2 uvLow = dir.xz / (dir.y + 0.17) * 1.9 + vec2(uTime * 0.013, uTime * 0.005);
          float c1 = fbm(uvLow);
          float cLight = fbm(uvLow + sDir.xz * 0.08);
          float density = smoothstep(0.66 - uCloudCover * 0.44, 0.90 - uCloudCover * 0.24, c1);
          float lit = clamp((c1 - cLight) * 2.8 + 0.62, 0.15, 1.0);
          vec3 baseDark = mix(vec3(0.64, 0.70, 0.78), vec3(0.32, 0.37, 0.44), uCloudCover * 0.8);
          vec3 baseBright = mix(vec3(0.99, 0.97, 0.93), vec3(0.56, 0.60, 0.66), uCloudCover * 0.62);
          vec3 cloudCol = mix(baseDark, baseBright, lit);
          // Warm sunrise/sunset golden silver-lining
          float rim = pow(sunDot, 3.5) * (1.0 - uNightAmount);
          cloudCol += vec3(1.0, 0.62, 0.32) * rim * 0.45 * (1.15 - density * 0.4);
          cloudCol = mix(cloudCol, vec3(0.11, 0.15, 0.24), uNightAmount * 0.86);
          col = mix(col, cloudCol, density * horizonFade * 0.86);
        }

        // Twinkling stars, faint Milky Way & occasional shooting star at night
        if (uNightAmount > 0.05 && dir.y > 0.06) {
          float milky = exp(-pow(abs(dir.x * 0.6 + dir.z * 0.8), 2.0) * 14.0) * smoothstep(0.1, 0.7, dir.y);
          col += vec3(0.14, 0.18, 0.28) * milky * uNightAmount * (1.0 - uCloudCover * 0.9) * 0.55;
          vec2 starUv = floor(dir.xz / (dir.y + 0.12) * 145.0);
          float s = hash(starUv);
          if (s > 0.9935) {
            float twinkle = 0.55 + 0.45 * sin(uTime * 2.8 + s * 110.0);
            col += vec3(0.93, 0.96, 1.0) * twinkle * uNightAmount * (1.0 - uCloudCover * 0.88) * smoothstep(0.06, 0.32, dir.y);
          }
          // Periodic shooting star streaking across zenith
          float meteorPhase = fract(uTime * 0.075);
          if (meteorPhase < 0.08 && dir.y > 0.22) {
            float mt = meteorPhase / 0.08;
            vec2 head = vec2(-0.45 + mt * 0.9, 0.62 - mt * 0.36);
            vec2 pSky = dir.xy;
            vec2 seg = pSky - head;
            float along = clamp(dot(seg, normalize(vec2(-0.9, 0.36))), 0.0, 0.16);
            float perp = length(seg - normalize(vec2(-0.9, 0.36)) * along);
            float trail = smoothstep(0.008, 0.0, perp) * (1.0 - along / 0.16) * (1.0 - mt * 0.6);
            col += vec3(1.0, 0.97, 0.88) * trail * uNightAmount * (1.0 - uCloudCover * 0.9) * 1.45;
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Enlarged radius (540m) cleanly encloses the entire 640x640 village corner diagonal (452m)!
  const geo = new THREE.SphereGeometry(540, 32, 20);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function createPokharWater(rx: number, rz: number): {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
} {
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5).normalize() },
    uSkyColor: { value: new THREE.Color('#6ca8db') },
    uHorizonColor: { value: new THREE.Color('#f7d5a2') },
    uRainAmount: { value: 0 },
    uNightAmount: { value: 0 },
    uPlanarRefl: { value: null as THREE.Texture | null },
    uUsePlanar: { value: 0.0 },
    uTexMatrix: { value: new THREE.Matrix4() },
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainAmount;
      uniform mat4 uTexMatrix;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vReflUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float amp = 0.045 + uRainAmount * 0.045;
        pos.z += sin(pos.x * 0.45 + uTime * 2.1) * cos(pos.y * 0.4 + uTime * 1.6) * amp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vReflUv = uTexMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform float uRainAmount;
      uniform float uNightAmount;
      uniform sampler2D uPlanarRefl;
      uniform float uUsePlanar;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying vec4 vReflUv;

      float wave(vec2 p) {
        float w = sin(p.x * 1.45 + uTime * 1.65) * 0.45;
        w += sin(p.y * 1.95 - uTime * 1.35) * 0.42;
        w += cos((p.x + p.y) * 1.25 + uTime * 2.1) * 0.28;
        w += sin((p.x * 2.8 - p.y * 2.1) + uTime * 2.6) * 0.14;
        return w;
      }

      void main() {
        vec2 centered = vUv * 2.0 - 1.0;
        float dist = length(centered);
        if (dist > 1.0) discard;

        vec2 p = vWorldPos.xz * 0.42;
        float eps = 0.075;
        float h0 = wave(p);
        float hx = wave(p + vec2(eps, 0.0));
        float hz = wave(p + vec2(0.0, eps));
        float waveAmp = 0.30 + uRainAmount * 0.38;
        vec3 normal = normalize(vec3((h0 - hx) * waveAmp, 1.0, (h0 - hz) * waveAmp));

        // Raindrop concentric ripples on pond surface
        float ripple = 0.0;
        if (uRainAmount > 0.05) {
          vec2 cell = floor(vWorldPos.xz * 0.7);
          vec2 f = fract(vWorldPos.xz * 0.7) - 0.5;
          float t = fract(uTime * 1.35 + fract(sin(dot(cell, vec2(12.9, 78.2))) * 437.5));
          float r = abs(length(f) - t * 0.46);
          ripple = smoothstep(0.055, 0.0, r) * (1.0 - t) * uRainAmount * 0.42;
        }

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.5);

        // Authentic rural Bihar pokhar depth absorption (warm muddy-olive shallows -> deep emerald-teal center)
        vec3 shallowCol = vec3(0.28, 0.36, 0.24);
        vec3 midCol = vec3(0.11, 0.31, 0.29);
        vec3 deepCol = vec3(0.05, 0.19, 0.24);
        vec3 waterCol = mix(deepCol, midCol, smoothstep(0.15, 0.65, dist));
        waterCol = mix(waterCol, shallowCol, smoothstep(0.62, 0.98, dist));
        // Subtle sunlit shallow caustics dancing near shoreline during daylight
        float caustic = sin(p.x * 5.2 + uTime * 1.9 + h0 * 2.1) * cos(p.y * 4.8 - uTime * 1.6);
        float cMask = smoothstep(0.55, 0.92, dist) * (1.0 - smoothstep(0.92, 1.0, dist)) * (1.0 - uNightAmount * 0.9) * (1.0 - uRainAmount * 0.7);
        waterCol += vec3(0.24, 0.32, 0.22) * max(0.0, caustic) * cMask * 0.45;
        waterCol *= (1.0 - uNightAmount * 0.68);

        // Dynamic sky + live PLANAR Reflector mirror distorted by ripples!
        vec3 reflDir = reflect(-viewDir, normal);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(reflDir.y * 1.65, 0.0, 1.0));
        vec3 bankRefl = mix(vec3(0.14, 0.25, 0.13) * (1.0 - uNightAmount * 0.7), skyRefl, smoothstep(0.96, 0.42, dist));
        if (uUsePlanar > 0.5 && vReflUv.w > 0.001) {
          vec2 projUv = vReflUv.xy / vReflUv.w;
          projUv += normal.xz * (0.045 + uRainAmount * 0.035);
          projUv = clamp(projUv, 0.005, 0.995);
          vec3 mirrorCol = texture2D(uPlanarRefl, projUv).rgb;
          bankRefl = mix(bankRefl, mirrorCol, 0.76);
        }
        vec3 col = mix(waterCol, bankRefl, clamp(0.28 + fresnel * 0.7, 0.0, 0.93));

        // Subtle animated sun/moon sparkle path across ripples
        vec3 lightDir = uNightAmount > 0.5 ? -normalize(uSunDir) : normalize(uSunDir);
        vec3 halfVec = normalize(lightDir + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 72.0) * (1.0 - uRainAmount * 0.68);
        float broadSpec = pow(max(dot(normal, halfVec), 0.0), 16.0) * (1.0 - uRainAmount * 0.6) * 0.22;
        vec3 glintCol = uNightAmount > 0.5 ? vec3(0.70, 0.83, 1.0) * 0.9 : vec3(1.0, 0.88, 0.60) * 1.45;
        col += glintCol * (spec + broadSpec);

        // Warm ghat diya reflection shimmer at dusk/night (aligned with POKHAR_CENTER ghat at 60, -38)
        float ghatDist = length(vWorldPos.xz - vec2(60.0, -38.0));
        float lampRefl = exp(-ghatDist * 0.08) * uNightAmount * (0.58 + 0.22 * sin(uTime * 4.2 + p.y * 3.0));
        col += vec3(1.0, 0.66, 0.24) * lampRefl * 0.62;

        col += vec3(0.86, 0.93, 0.99) * ripple;

        // Soft shoreline foam/edge feathering
        float edgeWet = smoothstep(0.92, 0.99, dist) * 0.14 * (1.0 - uNightAmount * 0.7);
        col += vec3(0.76, 0.78, 0.68) * edgeWet;
        float alpha = smoothstep(1.0, 0.82, dist) * 0.68;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2, 48, 36);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.08;
  return { mesh, uniforms };
}
