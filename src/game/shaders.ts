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
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));

        // Sun glow & disk
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 12.0) * (1.0 - uNightAmount * 0.9) * (1.0 - uCloudCover * 0.65);
        float sunDisk = smoothstep(0.9965, 0.9988, sunDot) * (1.0 - uNightAmount) * (1.0 - uCloudCover * 0.85);
        col += vec3(1.0, 0.72, 0.36) * sunGlow * 0.65;
        col += vec3(1.0, 0.95, 0.82) * sunDisk * 2.2;

        // Moon opposite sun
        vec3 moonDir = -normalize(uSunDir);
        float moonDot = max(dot(dir, moonDir), 0.0);
        float moonDisk = smoothstep(0.9972, 0.9986, moonDot) * uNightAmount * (1.0 - uCloudCover * 0.7);
        float moonHalo = pow(moonDot, 24.0) * uNightAmount * 0.35;
        col += vec3(0.75, 0.86, 1.0) * moonHalo + vec3(0.92, 0.96, 1.0) * moonDisk * 1.3;

        // Drifting layered clouds
        if (dir.y > 0.03) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.8 + vec2(uTime * 0.012, uTime * 0.005);
          float c = fbm(uv);
          float cloudMask = smoothstep(0.68 - uCloudCover * 0.45, 0.90 - uCloudCover * 0.25, c);
          vec3 cloudCol = mix(vec3(0.96, 0.94, 0.90), vec3(0.42, 0.46, 0.52), uCloudCover * 0.75);
          cloudCol = mix(cloudCol, vec3(0.14, 0.18, 0.26), uNightAmount * 0.85);
          cloudCol += vec3(1.0, 0.65, 0.35) * pow(sunDot, 4.0) * 0.35 * (1.0 - uNightAmount);
          col = mix(col, cloudCol, cloudMask * smoothstep(0.03, 0.25, dir.y) * 0.82);
        }

        // Twinkling stars at night
        if (uNightAmount > 0.05 && dir.y > 0.08) {
          vec2 starUv = floor(dir.xz / (dir.y + 0.12) * 130.0);
          float s = hash(starUv);
          if (s > 0.994) {
            float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + s * 100.0);
            col += vec3(0.92, 0.95, 1.0) * twinkle * uNightAmount * (1.0 - uCloudCover * 0.85) * smoothstep(0.08, 0.35, dir.y);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(390, 28, 18);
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
  };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRainAmount;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float amp = 0.045 + uRainAmount * 0.045;
        pos.z += sin(pos.x * 0.45 + uTime * 2.1) * cos(pos.y * 0.4 + uTime * 1.6) * amp;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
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
      varying vec3 vWorldPos;
      varying vec2 vUv;

      float wave(vec2 p) {
        float w = sin(p.x * 1.4 + uTime * 1.8) * 0.5 + 0.5;
        w += sin(p.y * 1.9 - uTime * 1.4) * 0.5;
        w += cos((p.x + p.y) * 1.2 + uTime * 2.3) * 0.35;
        return w;
      }

      void main() {
        vec2 centered = vUv * 2.0 - 1.0;
        float dist = length(centered);
        if (dist > 1.0) discard;

        vec2 p = vWorldPos.xz * 0.38;
        float eps = 0.08;
        float h0 = wave(p);
        float hx = wave(p + vec2(eps, 0.0));
        float hz = wave(p + vec2(0.0, eps));
        vec3 normal = normalize(vec3((h0 - hx) * (0.28 + uRainAmount * 0.35), 1.0, (h0 - hz) * (0.28 + uRainAmount * 0.35)));

        // Raindrop concentric ripples on pond surface
        float ripple = 0.0;
        if (uRainAmount > 0.05) {
          vec2 cell = floor(vWorldPos.xz * 0.65);
          vec2 f = fract(vWorldPos.xz * 0.65) - 0.5;
          float t = fract(uTime * 1.2 + fract(sin(dot(cell, vec2(12.9, 78.2))) * 437.5));
          float r = abs(length(f) - t * 0.45);
          ripple = smoothstep(0.05, 0.0, r) * (1.0 - t) * uRainAmount * 0.35;
        }

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.8);

        // Pond depth tint (authentic rural Bihar pokhar: muddy-olive edge to jade-teal center)
        vec3 edgeCol = vec3(0.24, 0.34, 0.24);
        vec3 deepCol = vec3(0.09, 0.28, 0.30);
        vec3 waterCol = mix(deepCol, edgeCol, smoothstep(0.35, 0.96, dist));
        waterCol *= (1.0 - uNightAmount * 0.65);

        vec3 reflDir = reflect(-viewDir, normal);
        vec3 skyRefl = mix(uHorizonColor, uSkyColor, clamp(reflDir.y * 1.8, 0.0, 1.0));
        // Subtle green foliage reflection along banks
        vec3 bankRefl = mix(vec3(0.16, 0.26, 0.14), skyRefl, smoothstep(0.95, 0.45, dist));
        vec3 col = mix(waterCol, bankRefl, clamp(0.3 + fresnel * 0.68, 0.0, 0.92));

        // Sun/moon specular glint path
        vec3 lightDir = uNightAmount > 0.5 ? -normalize(uSunDir) : normalize(uSunDir);
        vec3 halfVec = normalize(lightDir + viewDir);
        float spec = pow(max(dot(normal, halfVec), 0.0), 64.0) * (1.0 - uRainAmount * 0.65);
        vec3 glintCol = uNightAmount > 0.5 ? vec3(0.68, 0.8, 1.0) * 0.85 : vec3(1.0, 0.9, 0.65) * 1.35;
        col += glintCol * spec;

        // Warm ghat diya reflection shimmer at dusk/night
        float ghatDist = length(vWorldPos.xz - vec2(58.0, -32.0));
        float lampRefl = exp(-ghatDist * 0.09) * uNightAmount * (0.55 + 0.2 * sin(uTime * 4.0));
        col += vec3(1.0, 0.68, 0.26) * lampRefl * 0.55;

        col += vec3(0.85, 0.92, 0.98) * ripple;

        float alpha = smoothstep(1.0, 0.84, dist) * 0.93;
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
