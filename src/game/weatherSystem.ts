import * as THREE from 'three';
import type { WeatherType } from './types';

/**
 * Dynamic Weather, Day-Night Lighting, Rain, Dust, Fireflies, Chimney Smoke,
 * Birds Overhead & Wet-Ground Reflection Controller for Khalilpura.
 */
export class WeatherSystem {
  public readonly group = new THREE.Group();
  private rainLines: THREE.LineSegments;
  private rainCount = 900;
  private activeRainCount = 900;
  private rainPos: Float32Array;
  private dustPoints: THREE.Points;
  private dustPos: Float32Array;
  private fireflies: THREE.Points;
  private fireflyBase: Float32Array;
  private smokeParticles: THREE.Points;
  private smokePos: Float32Array;
  private smokeLife: Float32Array;
  private smokeSources: THREE.Vector3[];
  private birds: THREE.Mesh[] = [];
  private lightningFlash = 0;

  public setRainCap(count: number): void {
    this.activeRainCount = Math.min(this.rainCount, Math.max(120, count));
    this.rainLines.geometry.setDrawRange(0, this.activeRainCount * 2);
  }

  constructor(smokeSources: THREE.Vector3[]) {
    this.smokeSources = smokeSources;

    // Rain streaks
    this.rainPos = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      this.resetRainDrop(i, 0, 0);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: '#c8e0f5', transparent: true, opacity: 0.55 });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // Dust motes for Aandhi (warm Arwal summer breeze)
    const dCount = 320;
    this.dustPos = new Float32Array(dCount * 3);
    for (let i = 0; i < dCount; i++) {
      this.dustPos[i * 3] = (Math.random() - 0.5) * 90;
      this.dustPos[i * 3 + 1] = 0.6 + Math.random() * 14;
      this.dustPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: '#d9a76a', size: 0.45, transparent: true, opacity: 0.55 }),
    );
    this.dustPoints.visible = false;
    this.group.add(this.dustPoints);

    // Soft radial sprite texture so steam/smoke & fireflies never render as flat squares!
    const puffCanvas = document.createElement('canvas');
    puffCanvas.width = 64;
    puffCanvas.height = 64;
    const pctx = puffCanvas.getContext('2d')!;
    const pg = pctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    pg.addColorStop(0, 'rgba(255,255,255,0.92)');
    pg.addColorStop(0.45, 'rgba(255,255,255,0.42)');
    pg.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 64, 64);
    const puffTex = new THREE.CanvasTexture(puffCanvas);

    // Fireflies (jugnu) around village pond & trees at dusk/night
    const fCount = 90;
    const fPos = new Float32Array(fCount * 3);
    this.fireflyBase = new Float32Array(fCount * 3);
    for (let i = 0; i < fCount; i++) {
      const fx = i < 45 ? 82 + (Math.random() - 0.5) * 70 : (Math.random() - 0.5) * 180;
      const fz = i < 45 ? -32 + (Math.random() - 0.5) * 55 : (Math.random() - 0.5) * 160;
      const fy = 0.8 + Math.random() * 3.2;
      fPos[i * 3] = this.fireflyBase[i * 3] = fx;
      fPos[i * 3 + 1] = this.fireflyBase[i * 3 + 1] = fy;
      fPos[i * 3 + 2] = this.fireflyBase[i * 3 + 2] = fz;
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    this.fireflies = new THREE.Points(
      fGeo,
      new THREE.PointsMaterial({
        map: puffTex,
        color: '#e9ff70',
        size: 0.65,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.group.add(this.fireflies);

    // Chulha / cooking smoke plumes (soft wispy puffs!)
    const sCount = Math.max(12, smokeSources.length * 8);
    this.smokePos = new Float32Array(sCount * 3);
    this.smokeLife = new Float32Array(sCount);
    for (let i = 0; i < sCount; i++) {
      const src = smokeSources[i % smokeSources.length] || new THREE.Vector3(-24, 1, 19);
      this.smokePos[i * 3] = src.x;
      this.smokePos[i * 3 + 1] = src.y + Math.random() * 5;
      this.smokePos[i * 3 + 2] = src.z;
      this.smokeLife[i] = Math.random();
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    this.smokeParticles = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({
        map: puffTex,
        color: '#ded7cb',
        size: 2.3,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.group.add(this.smokeParticles);

    // Flocks of village birds gliding overhead during daytime
    const birdMat = new THREE.MeshBasicMaterial({ color: '#2b2824', side: THREE.DoubleSide });
    const birdGeo = new THREE.BufferGeometry();
    birdGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([0, 0, 0.25, -0.7, 0.12, -0.2, 0, 0, -0.25, 0, 0, 0.25, 0, 0, -0.25, 0.7, 0.12, -0.2]), 3),
    );
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(birdGeo, birdMat);
      b.userData = {
        angle: (i / 14) * Math.PI * 2,
        rad: 38 + (i % 4) * 18,
        height: 22 + (i % 5) * 4.5,
        speed: 0.12 + (i % 3) * 0.04,
      };
      this.birds.push(b);
      this.group.add(b);
    }
  }

  private resetRainDrop(i: number, px: number, pz: number): void {
    const x = px + (Math.random() - 0.5) * 58;
    const y = 1 + Math.random() * 24;
    const z = pz + (Math.random() - 0.5) * 58;
    this.rainPos[i * 6] = x;
    this.rainPos[i * 6 + 1] = y;
    this.rainPos[i * 6 + 2] = z;
    this.rainPos[i * 6 + 3] = x + 0.12;
    this.rainPos[i * 6 + 4] = y - 1.35;
    this.rainPos[i * 6 + 5] = z;
  }

  public update(
    dt: number,
    elapsed: number,
    timeOfDay: number,
    weather: WeatherType,
    playerX: number,
    playerZ: number,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    skyUniforms: Record<string, THREE.IUniform>,
    waterUniforms: Record<string, THREE.IUniform>,
    windowGlowMat: THREE.MeshStandardMaterial,
    nightLights: THREE.PointLight[],
    groundMat: THREE.MeshStandardMaterial,
    roadMat: THREE.MeshStandardMaterial,
    galiMat: THREE.MeshStandardMaterial,
    flags: THREE.Mesh[],
  ): void {
    // Orbital sun angle (6:00 sunrise east -> 12:00 zenith -> 18:00 sunset west)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunDir = new THREE.Vector3(sunX, sunY, 0.38).normalize();

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.14) / 0.48, 0, 1);
    const sunsetFactor = Math.exp(-Math.pow((sunY - 0.09) / 0.22, 2));
    const nightAmount = 1 - dayFactor;

    // Sky & Fog colors per time phase (rich golden Bihar sunrise/sunset!)
    let topCol = new THREE.Color('#091328').lerp(new THREE.Color('#276ec2'), dayFactor);
    let horCol = new THREE.Color('#14213e').lerp(new THREE.Color('#d2e6f7'), dayFactor);
    horCol.lerp(new THREE.Color('#ff9447'), sunsetFactor * 0.92);
    topCol.lerp(new THREE.Color('#6a4f86'), sunsetFactor * 0.46);

    let cloudCover = 0.24;
    let rainAmount = 0;
    let fogDensity = 0.0020 + nightAmount * 0.0012;

    if (weather === 'badal') {
      cloudCover = 0.82;
      topCol.lerp(new THREE.Color('#6f7b85'), dayFactor * 0.72);
      horCol.lerp(new THREE.Color('#9ea8b0'), dayFactor * 0.7);
      fogDensity = 0.0036;
    } else if (weather === 'barish') {
      cloudCover = 0.96;
      rainAmount = 1.0;
      topCol.lerp(new THREE.Color('#3d4954'), 0.78);
      horCol.lerp(new THREE.Color('#697782'), 0.78);
      fogDensity = 0.0062;
    } else if (weather === 'kohra') {
      cloudCover = 0.5;
      horCol.lerp(new THREE.Color('#dcd7c9'), dayFactor * 0.82 + 0.12);
      fogDensity = 0.0155;
    } else if (weather === 'aandhi') {
      cloudCover = 0.65;
      topCol.lerp(new THREE.Color('#a67e53'), dayFactor * 0.6);
      horCol.lerp(new THREE.Color('#d1a36b'), dayFactor * 0.75);
      fogDensity = 0.0095;
    }

    // Subtle lightning flash during Barish
    if (weather === 'barish') {
      if (Math.random() < dt * 0.12) this.lightningFlash = 1.0;
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
    } else {
      this.lightningFlash = 0;
    }

    // Apply sky uniforms
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uTopColor.value.copy(topCol);
    skyUniforms.uHorizonColor.value.copy(horCol);
    skyUniforms.uNightAmount.value = nightAmount;
    skyUniforms.uCloudCover.value = cloudCover;

    // Water reflection uniforms
    waterUniforms.uTime.value = elapsed;
    waterUniforms.uSunDir.value.copy(sunDir);
    waterUniforms.uSkyColor.value.copy(topCol);
    waterUniforms.uHorizonColor.value.copy(horCol);
    waterUniforms.uRainAmount.value = rainAmount;
    waterUniforms.uNightAmount.value = nightAmount;

    // Fog
    if (!scene.fog || !(scene.fog instanceof THREE.FogExp2)) {
      scene.fog = new THREE.FogExp2(horCol, fogDensity);
    } else {
      scene.fog.color.copy(horCol);
      scene.fog.density = fogDensity;
    }
    scene.background = horCol;

    // Sun / Moon Light (keep longer crisp golden-hour shadows at dawn/dusk!)
    sunLight.position.set(
      playerX + (nightAmount > 0.5 ? -sunDir.x : sunDir.x) * 88,
      Math.max(18, Math.abs(sunY) * 95),
      playerZ + sunDir.z * 88,
    );
    sunLight.target.position.set(playerX, 0, playerZ);
    sunLight.target.updateMatrixWorld();

    const sunColor = new THREE.Color('#fff5dc').lerp(new THREE.Color('#ff8e3c'), sunsetFactor * 0.9);
    if (nightAmount > 0.55) {
      sunLight.color.set('#8ab3ff');
      sunLight.intensity = 0.58 + this.lightningFlash * 2.4;
    } else {
      sunLight.color.copy(sunColor);
      sunLight.intensity =
        THREE.MathUtils.lerp(0.75, 2.35, dayFactor) *
          (weather === 'barish' ? 0.52 : weather === 'badal' ? 0.72 : weather === 'kohra' ? 0.68 : 1.0) +
        this.lightningFlash * 2.8;
    }

    // Cool sky fill vs warm rural Bihar earth bounce
    hemiLight.color.copy(topCol).lerp(new THREE.Color('#d8eaff'), 0.34);
    hemiLight.groundColor.set(nightAmount > 0.5 ? '#1c1a18' : sunsetFactor > 0.4 ? '#8c6140' : '#6c644b');
    hemiLight.intensity = THREE.MathUtils.lerp(0.45, 1.08, dayFactor);

    // Night window glow & street lights
    const lampStrength = THREE.MathUtils.clamp((nightAmount - 0.15) * 1.4, 0, 1);
    windowGlowMat.emissiveIntensity = lampStrength * 1.5;
    for (const nl of nightLights) {
      nl.intensity = lampStrength * 26;
    }

    // Wet glossy rain reflection on Pakki Sadak, Kharanja Galis & Soil!
    const targetRoadRough = weather === 'barish' ? 0.16 : 0.88;
    const targetGaliRough = weather === 'barish' ? 0.22 : 0.9;
    const targetGroundRough = weather === 'barish' ? 0.42 : 0.94;
    roadMat.roughness = THREE.MathUtils.lerp(roadMat.roughness, targetRoadRough, dt * 1.5);
    roadMat.metalness = THREE.MathUtils.lerp(roadMat.metalness, weather === 'barish' ? 0.48 : 0.04, dt * 1.5);
    galiMat.roughness = THREE.MathUtils.lerp(galiMat.roughness, targetGaliRough, dt * 1.5);
    galiMat.metalness = THREE.MathUtils.lerp(galiMat.metalness, weather === 'barish' ? 0.36 : 0.03, dt * 1.5);
    groundMat.roughness = THREE.MathUtils.lerp(groundMat.roughness, targetGroundRough, dt * 1.5);

    // Update Rain particles
    this.rainLines.visible = weather === 'barish';
    if (this.rainLines.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        this.rainPos[i * 6 + 1] -= 34 * dt;
        this.rainPos[i * 6 + 4] -= 34 * dt;
        if (this.rainPos[i * 6 + 1] < 0) {
          this.resetRainDrop(i, playerX, playerZ);
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }

    // Update Dust particles (Aandhi)
    this.dustPoints.visible = weather === 'aandhi';
    if (this.dustPoints.visible) {
      for (let i = 0; i < this.dustPos.length / 3; i++) {
        this.dustPos[i * 3] += 18 * dt;
        this.dustPos[i * 3 + 2] += 4 * dt;
        if (this.dustPos[i * 3] - playerX > 45) this.dustPos[i * 3] = playerX - 45;
        if (this.dustPos[i * 3 + 2] - playerZ > 45) this.dustPos[i * 3 + 2] = playerZ - 45;
      }
      this.dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Update Fireflies at dusk/night
    this.fireflies.visible = nightAmount > 0.25 && weather !== 'barish';
    if (this.fireflies.visible) {
      const fp = this.fireflies.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < fp.length / 3; i++) {
        fp[i * 3] = this.fireflyBase[i * 3] + Math.sin(elapsed * 0.9 + i) * 2.2;
        fp[i * 3 + 1] = this.fireflyBase[i * 3 + 1] + Math.cos(elapsed * 1.4 + i * 2) * 0.65;
        fp[i * 3 + 2] = this.fireflyBase[i * 3 + 2] + Math.sin(elapsed * 0.7 + i * 3) * 2.2;
      }
      this.fireflies.geometry.attributes.position.needsUpdate = true;
    }

    // Update cooking smoke plumes rising from Chulhas & Chai stall
    for (let i = 0; i < this.smokeLife.length; i++) {
      this.smokeLife[i] += dt * 0.28;
      if (this.smokeLife[i] > 1) {
        this.smokeLife[i] = 0;
        const src = this.smokeSources[i % this.smokeSources.length] || new THREE.Vector3(-24, 1, 19);
        this.smokePos[i * 3] = src.x + (Math.random() - 0.5) * 0.4;
        this.smokePos[i * 3 + 1] = src.y;
        this.smokePos[i * 3 + 2] = src.z + (Math.random() - 0.5) * 0.4;
      } else {
        this.smokePos[i * 3] += (weather === 'aandhi' ? 3.2 : 0.45) * dt;
        this.smokePos[i * 3 + 1] += 1.9 * dt;
      }
    }
    this.smokeParticles.geometry.attributes.position.needsUpdate = true;

    // Birds circling overhead in daytime
    for (const b of this.birds) {
      b.visible = dayFactor > 0.3 && weather !== 'barish';
      if (b.visible) {
        const d = b.userData;
        d.angle += d.speed * dt;
        b.position.set(Math.cos(d.angle) * d.rad, d.height + Math.sin(elapsed * 1.2 + d.angle) * 1.2, Math.sin(d.angle) * d.rad);
        b.rotation.y = -d.angle;
        b.rotation.z = Math.sin(elapsed * 8 + d.rad) * 0.25;
      }
    }

    // Flags fluttering in wind
    const windMul = weather === 'aandhi' ? 2.5 : weather === 'barish' ? 1.8 : 1.0;
    for (const fl of flags) {
      fl.rotation.y = Math.sin(elapsed * 4.5 * windMul) * 0.28;
    }
  }
}
