import * as THREE from 'three';
import { getCharacterTextures } from './characterTextures';

export interface HumanoidRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  spinePivot: THREE.Group;
  chestGroup: THREE.Group;
  neckPivot: THREE.Group;
  headGroup: THREE.Group;
  mouthMesh: THREE.Mesh;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  upperLidL: THREE.Mesh;
  upperLidR: THREE.Mesh;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  elbowLPivot: THREE.Group;
  elbowRPivot: THREE.Group;
  wristLPivot: THREE.Group;
  wristRPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
  kneeLPivot: THREE.Group;
  kneeRPivot: THREE.Group;
  ankleLPivot: THREE.Group;
  ankleRPivot: THREE.Group;
  dandaMesh: THREE.Group;
  caneMesh: THREE.Group;
  gamchaMesh: THREE.Mesh;
  beltMesh: THREE.Group;
  mustacheMesh: THREE.Group;
  beardMesh: THREE.Mesh;
  hairBack: THREE.Mesh;
  shadowBlob: THREE.Mesh;
  skinMat: THREE.MeshStandardMaterial;
  faceMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  topMat: THREE.MeshStandardMaterial;
  bottomMat: THREE.MeshStandardMaterial;
}

function makeSculptedCranium(radius: number, wSeg: number, hSeg: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, wSeg, hSeg);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / radius;
    const ny = y / radius;
    const nz = z / radius;

    // Realistic oval skull proportions
    x *= 0.88;
    y *= 1.12;
    z *= 0.96;

    // Gently flatten temples
    if (ny > 0.05 && ny < 0.65 && Math.abs(nx) > 0.72) {
      x *= 0.94;
    }

    // Taper lower jaw and sculpt chin forward/down
    if (ny < -0.1) {
      const jawT = Math.min(1, (-ny - 0.1) / 0.85);
      x *= 1.0 - jawT * 0.28;
      if (nz > 0) {
        z += jawT * 0.014 * (1 - Math.abs(nx) * 0.6);
      } else {
        z *= 1.0 - jawT * 0.22;
      }
      y -= jawT * 0.008 * Math.max(0, nz);
    }

    // Subtle cheekbones
    if (ny > -0.22 && ny < 0.08 && nz > 0.35 && Math.abs(nx) > 0.32 && Math.abs(nx) < 0.85) {
      z += 0.008;
      x *= 1.03;
    }

    // Subtle brow ridge & gently recessed eye sockets
    if (nz > 0.45) {
      if (ny > 0.24 && ny < 0.46 && Math.abs(nx) < 0.68) {
        z += 0.007;
      } else if (ny > 0.04 && ny < 0.22 && Math.abs(nx) > 0.16 && Math.abs(nx) < 0.56) {
        z -= 0.009;
      }
    }

    // Slight occipital curve at back of skull
    if (nz < -0.3 && ny > 0.0 && ny < 0.65) {
      z -= 0.011;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeLatheTorso(seg: number): THREE.LatheGeometry {
  // Bottom hem (y = -0.05) -> waist -> ribcage -> broad chest -> shoulder base (y = 0.50)
  const pts = [
    new THREE.Vector2(0.01, -0.05),
    new THREE.Vector2(0.205, -0.045), // kurta bottom flare
    new THREE.Vector2(0.195, 0.03),
    new THREE.Vector2(0.172, 0.12),   // natural waist
    new THREE.Vector2(0.184, 0.24),   // lower ribs
    new THREE.Vector2(0.212, 0.35),   // chest / pectorals
    new THREE.Vector2(0.222, 0.42),   // upper chest / shoulder shelf
    new THREE.Vector2(0.192, 0.47),   // clavicle slope
    new THREE.Vector2(0.102, 0.495),  // neck base
    new THREE.Vector2(0.01, 0.50),
  ];
  const geo = new THREE.LatheGeometry(pts, seg);
  geo.scale(1.16, 1.0, 0.72); // Wider side-to-side, flatter front-to-back
  geo.computeVertexNormals();
  return geo;
}

function makeLatheHips(seg: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.01, -0.10),
    new THREE.Vector2(0.155, -0.095),
    new THREE.Vector2(0.192, -0.02),
    new THREE.Vector2(0.195, 0.06),
    new THREE.Vector2(0.176, 0.115),
    new THREE.Vector2(0.01, 0.12),
  ];
  const geo = new THREE.LatheGeometry(pts, seg);
  geo.scale(1.12, 1.0, 0.76);
  geo.computeVertexNormals();
  return geo;
}

function makeLatheLimb(topR: number, midR: number, botR: number, len: number, seg: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.008, -len),
    new THREE.Vector2(botR, -len + 0.02),
    new THREE.Vector2(midR, -len * 0.48),
    new THREE.Vector2(topR, -0.02),
    new THREE.Vector2(0.008, 0.0),
  ];
  const geo = new THREE.LatheGeometry(pts, seg);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Upgraded v5.0.0 Realistic Multi-Joint Sculpted Humanoid Rig.
 * Used at full 'hero' detail for the Player, and efficient 'npc' detail for nearby villagers & Badmash fighters.
 */
export function createHumanoidRig(opts?: {
  skin?: number;
  top?: number;
  bottom?: number;
  hair?: number;
  gamcha?: number;
  bandana?: boolean;
  detail?: 'hero' | 'npc';
}): HumanoidRig {
  const isHero = opts?.detail === 'hero';
  const seg = isHero ? 16 : 10;
  const ct = getCharacterTextures();

  const root = new THREE.Group();

  // Soft grounded contact shadow blob so feet feel physically anchored even under flat ambient/no-shadow presets
  const shadowMat = new THREE.MeshBasicMaterial({
    map: ct.contactShadowMap,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  const shadowBlob = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), shadowMat);
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.018;
  root.add(shadowBlob);

  // Pelvis root at exact hip height (0.90m for 1.73m adult proportions)
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.90;
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({
    color: opts?.skin ?? 0xa86f49,
    map: ct.skinMap,
    bumpMap: ct.skinBump,
    bumpScale: isHero ? 0.006 : 0.003,
    roughness: 0.58,
    metalness: 0.02,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    color: opts?.skin ?? 0xa86f49,
    map: ct.faceYoungMap,
    bumpMap: ct.skinBump,
    bumpScale: isHero ? 0.008 : 0.004,
    roughness: 0.56,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts?.hair ?? 0x1c1512,
    map: ct.hairMap,
    bumpMap: ct.hairBump,
    bumpScale: 0.018,
    roughness: 0.68,
    metalness: 0.06,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: opts?.top ?? 0xe06a24,
    map: ct.kurtaMap,
    bumpMap: ct.fabricBump,
    bumpScale: 0.014,
    roughness: 0.84,
    metalness: 0.0,
  });
  const bottomMat = new THREE.MeshStandardMaterial({
    color: opts?.bottom ?? 0x2f435a,
    map: ct.bottomMap,
    bumpMap: ct.bottomBump,
    bumpScale: 0.012,
    roughness: 0.88,
    metalness: 0.0,
  });
  const gamchaMat = new THREE.MeshStandardMaterial({
    color: opts?.gamcha ?? 0xe84232,
    map: ct.gamchaMap,
    bumpMap: ct.fabricBump,
    bumpScale: 0.012,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ct.leatherMap,
    roughness: 0.72,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x211b17, roughness: 0.92 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f2, roughness: 0.18 });
  const irisMat = new THREE.MeshBasicMaterial({ color: 0x3b2214 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x120d0a });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x8f4e42, roughness: 0.52 });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x4a1614 });
  const buttonMat = new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.35, metalness: 0.1 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xd0d5dd, roughness: 0.25, metalness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a23d, roughness: 0.32, metalness: 0.78 });

  // Sculpted Pelvis / Hips
  const hips = new THREE.Mesh(makeLatheHips(seg), bottomMat);
  hips.castShadow = true;
  hips.receiveShadow = true;
  bodyGroup.add(hips);

  // Leather Belt & Brass Buckle
  const beltMesh = new THREE.Group();
  beltMesh.position.y = 0.095;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 6, seg), shoeMat);
  strap.rotation.x = Math.PI / 2;
  strap.scale.set(1.06, 0.74, 1);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.018), brassMat);
  buckle.position.set(0, 0, 0.145);
  beltMesh.add(strap, buckle);
  beltMesh.visible = false;
  bodyGroup.add(beltMesh);

  // Spine -> Chest articulation group (allows natural counter-twist while walking/running/punching!)
  const spinePivot = new THREE.Group();
  spinePivot.position.y = 0.09;
  bodyGroup.add(spinePivot);

  const chestGroup = new THREE.Group();
  spinePivot.add(chestGroup);

  // Sculpted Kurta / Shirt Torso
  const torso = new THREE.Mesh(makeLatheTorso(seg), topMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  chestGroup.add(torso);

  // Subtle Kurta bottom skirt hem with slight side contour (covers waist naturally)
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.218, 0.20, seg, 1, false),
    topMat,
  );
  skirt.position.y = -0.10;
  skirt.scale.set(1.13, 1, 0.74);
  skirt.castShadow = true;
  chestGroup.add(skirt);

  // Mandarin Kurta Collar + Front Placket + 3 Buttons + Chest Pocket
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.02, 7, seg), topMat);
  collar.rotation.x = Math.PI / 2 + 0.08;
  collar.position.set(0, 0.495, 0.008);
  chestGroup.add(collar);

  const placketMat = new THREE.MeshStandardMaterial({
    color: opts?.top ?? 0xe06a24,
    roughness: 0.9,
  });
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.016), placketMat);
  placket.position.set(0, 0.37, 0.155);
  placket.rotation.x = -0.06;
  chestGroup.add(placket);
  for (let i = 0; i < 3; i++) {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), buttonMat);
    btn.position.set(0, 0.44 - i * 0.062, 0.166);
    chestGroup.add(btn);
  }
  if (isHero) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.098, 0.012), placketMat);
    pocket.position.set(0.095, 0.34, 0.152);
    pocket.rotation.y = 0.28;
    chestGroup.add(pocket);
    const pocketLip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.014, 0.016), buttonMat);
    pocketLip.position.set(0.095, 0.386, 0.154);
    pocketLip.rotation.y = 0.28;
    chestGroup.add(pocketLip);
  }

  // Draped Curved Bihar Gamcha over left shoulder!
  const gamchaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.145, 0.08, 0.175),
    new THREE.Vector3(-0.135, 0.26, 0.172),
    new THREE.Vector3(-0.145, 0.455, 0.10),
    new THREE.Vector3(-0.148, 0.49, 0.0),
    new THREE.Vector3(-0.138, 0.435, -0.12),
    new THREE.Vector3(-0.122, 0.23, -0.165),
    new THREE.Vector3(-0.11, 0.02, -0.158),
  ]);
  const gamchaGeo = new THREE.TubeGeometry(gamchaCurve, isHero ? 20 : 12, 0.044, 5, false);
  gamchaGeo.scale(1.22, 1.0, 0.42);
  const gamchaMesh = new THREE.Mesh(gamchaGeo, gamchaMat);
  gamchaMesh.castShadow = isHero;
  chestGroup.add(gamchaMesh);

  // Neck Pivot (slight forward natural head posture)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.49, 0.006);
  chestGroup.add(neckPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.078, 0.145, isHero ? 14 : 10), skinMat);
  neck.position.set(0, 0.055, 0.0);
  neck.castShadow = true;
  neckPivot.add(neck);

  // Sculpted Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.145, 0.01);
  neckPivot.add(headGroup);

  const craniumGeo = makeSculptedCranium(0.148, isHero ? 24 : 14, isHero ? 20 : 12);
  const cranium = new THREE.Mesh(craniumGeo, faceMat);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  // Layered Realistic Hair (crown + swept front locks + temple sideburns + back nape volume!)
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.156, isHero ? 20 : 12, isHero ? 14 : 9, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hairCrown.position.set(0, 0.022, -0.014);
  hairCrown.scale.set(0.92, 1.08, 1.0);
  hairCrown.castShadow = true;
  headGroup.add(hairCrown);

  // Back hair / nape coverage
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.146, isHero ? 16 : 10, 10, Math.PI * 0.72, Math.PI * 1.56, Math.PI * 0.2, Math.PI * 0.58),
    hairMat,
  );
  hairBack.position.set(0, 0.005, -0.022);
  hairBack.scale.set(0.93, 1.02, 0.94);
  headGroup.add(hairBack);

  // Swept front hair volume / subtle side part quiff
  const quiff = new THREE.Mesh(
    new THREE.SphereGeometry(0.088, isHero ? 14 : 8, 8),
    hairMat,
  );
  quiff.position.set(-0.018, 0.118, 0.072);
  quiff.scale.set(1.22, 0.58, 0.85);
  quiff.rotation.set(-0.18, 0.12, -0.14);
  headGroup.add(quiff);

  if (isHero) {
    const lockR = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 8), hairMat);
    lockR.position.set(0.056, 0.105, 0.085);
    lockR.scale.set(1.0, 0.45, 0.76);
    lockR.rotation.z = 0.22;
    headGroup.add(lockR);
  }

  // Sideburns
  const sbGeo = new THREE.BoxGeometry(0.022, 0.072, 0.032);
  const sbL = new THREE.Mesh(sbGeo, hairMat);
  sbL.position.set(0.125, -0.005, 0.022);
  const sbR = sbL.clone();
  sbR.position.x = -0.125;
  headGroup.add(sbL, sbR);

  // Optional Badmash red bandana with knot tail behind head
  if (opts?.bandana) {
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xcc1f1a, roughness: 0.72 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.02, 6, 18), bandMat);
    band.rotation.x = Math.PI / 2 - 0.08;
    band.position.y = 0.064;
    band.scale.set(0.92, 1.0, 1.0);
    headGroup.add(band);
    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 5), bandMat);
    knot.position.set(0.02, 0.04, -0.17);
    knot.rotation.x = -1.2;
    knot.rotation.z = -0.3;
    headGroup.add(knot);
  }

  // Ears with subtle outer rim
  const buildEar = (side: 1 | -1) => {
    const eg = new THREE.Group();
    eg.position.set(side * 0.132, 0.0, -0.005);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), skinMat);
    outer.scale.set(0.45, 1.08, 0.75);
    eg.add(outer);
    if (isHero) {
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), lipMat);
      inner.position.set(side * 0.006, 0, 0.004);
      inner.scale.set(0.32, 0.75, 0.45);
      eg.add(inner);
    }
    headGroup.add(eg);
  };
  buildEar(1);
  buildEar(-1);

  // Sculpted Nose (bridge + rounded tip + subtle nostrils)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.002, 0.136);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.056, 0.026), skinMat);
  bridge.position.set(0, 0.012, 0.004);
  bridge.rotation.x = -0.22;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), skinMat);
  tip.position.set(0, -0.015, 0.014);
  tip.scale.set(1.05, 0.85, 1.0);
  noseGroup.add(bridge, tip);
  if (isHero) {
    const nGeo = new THREE.SphereGeometry(0.012, 6, 6);
    const nL = new THREE.Mesh(nGeo, skinMat);
    nL.position.set(0.015, -0.019, 0.006);
    const nR = nL.clone();
    nR.position.x = -0.015;
    noseGroup.add(nL, nR);
  }
  headGroup.add(noseGroup);

  // Detailed Eyes (Sclera + Iris + Pupil + Specular Catchlight + Eyelid blink!)
  const buildEye = (side: 1 | -1) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), eyeWhiteMat);
    eye.position.set(side * 0.048, 0.026, 0.123);
    eye.scale.set(1.12, 0.82, 0.68);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 8, 6), irisMat);
    iris.position.set(0, 0, 0.0125);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0068, 6, 6), pupilMat);
    pupil.position.set(0, 0, 0.018);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.003, 5, 5), catchlightMat);
    glint.position.set(0.004, 0.004, 0.022);
    eye.add(iris, pupil, glint);
    headGroup.add(eye);

    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.0245, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.44), skinMat);
    lid.position.set(side * 0.048, 0.032, 0.123);
    lid.scale.set(1.14, 0.82, 0.72);
    lid.rotation.x = -0.35; // Rest open; animateBlink tilts down smoothly!
    headGroup.add(lid);
    return { eye, lid };
  };
  const eyeLeft = buildEye(1);
  const eyeRight = buildEye(-1);

  // Arched sculpted eyebrows
  const buildBrow = (side: 1 | -1) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.011, 0.016), hairMat);
    brow.position.set(side * 0.049, 0.058, 0.129);
    brow.rotation.z = opts?.bandana ? side * -0.22 : side * 0.08;
    brow.rotation.y = side * -0.24;
    headGroup.add(brow);
  };
  buildBrow(1);
  buildBrow(-1);

  // Lips & Speaking Mouth Cavity
  const mouthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.018), mouthMat);
  mouthMesh.position.set(0, -0.068, 0.124);
  const upperLip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.01, 0.02), lipMat);
  upperLip.position.set(0, -0.061, 0.126);
  const lowerLip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.011, 0.021), lipMat);
  lowerLip.position.set(0, -0.075, 0.125);
  headGroup.add(mouthMesh, upperLip, lowerLip);

  // Classic Indian trimmed Mustache (toggled per life stage!)
  const mustacheMesh = new THREE.Group();
  const muL = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.016), hairMat);
  muL.position.set(0.016, -0.046, 0.132);
  muL.rotation.z = -0.18;
  const muR = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.016), hairMat);
  muR.position.set(-0.016, -0.046, 0.132);
  muR.rotation.z = 0.18;
  mustacheMesh.add(muL, muR);
  mustacheMesh.visible = false;
  headGroup.add(mustacheMesh);

  // Optional neat Jaw Beard (visible for Grihastha / white beard for Budhapa!)
  const beardMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.118, isHero ? 14 : 10, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.56, Math.PI * 0.44),
    hairMat,
  );
  beardMesh.position.set(0, -0.042, 0.034);
  beardMesh.scale.set(0.88, 0.96, 0.92);
  beardMesh.visible = false;
  headGroup.add(beardMesh);

  // Articulated Arms (Clavicle/Shoulder -> Upper Sleeve -> Elbow -> Forearm -> Wrist -> Sculpted Hand!)
  const buildArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.238, 0.435, 0);
    chestGroup.add(pivot);

    // Rounded deltoid shoulder cap
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, isHero ? 12 : 8, 8), topMat);
    shoulder.castShadow = true;
    pivot.add(shoulder);

    // Upper sleeve (Lathe tapered)
    const upper = new THREE.Mesh(makeLatheLimb(0.061, 0.056, 0.052, 0.29, seg > 12 ? 12 : 8), topMat);
    upper.castShadow = true;
    pivot.add(upper);

    // Rolled kurta cuff ring above elbow
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.01, 5, 10), topMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.27;
    pivot.add(cuff);

    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    pivot.add(elbow);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), skinMat);
    elbow.add(elbowCap);

    // Anatomically sculpted forearm (slightly thicker near elbow, tapers cleanly to wrist)
    const fore = new THREE.Mesh(makeLatheLimb(0.048, 0.044, 0.035, 0.26, seg > 12 ? 10 : 8), skinMat);
    fore.castShadow = true;
    elbow.add(fore);

    // Steel kada bracelet on right wrist (authentic Arwal/Bihar touch!)
    if (isHero && side === -1) {
      const kada = new THREE.Mesh(new THREE.TorusGeometry(0.037, 0.0055, 6, 12), metalMat);
      kada.rotation.x = Math.PI / 2;
      kada.position.y = -0.23;
      elbow.add(kada);
    }

    const wrist = new THREE.Group();
    wrist.position.y = -0.26;
    elbow.add(wrist);

    // Sculpted palm + opposable thumb + curled finger silhouette!
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.068, 0.026), skinMat);
    palm.position.y = -0.034;
    wrist.add(palm);

    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.046, 0.022), skinMat);
    fingers.position.set(0, -0.078, 0.006);
    fingers.rotation.x = 0.26;
    wrist.add(fingers);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.032, 3, 5), skinMat);
    thumb.position.set(side * -0.034, -0.036, 0.014);
    thumb.rotation.z = side * 0.55;
    thumb.rotation.x = -0.28;
    wrist.add(thumb);

    return { pivot, elbow, wrist };
  };
  const armL = buildArm(1);
  const armR = buildArm(-1);

  // Authentic segmented Bamboo Lathi (Danda) with glossy node rings & grip wrap
  const dandaMesh = new THREE.Group();
  const dandaMat = new THREE.MeshStandardMaterial({
    map: ct.bambooMap,
    color: 0xffffff,
    roughness: 0.62,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.026, 1.38, 10), dandaMat);
  shaft.castShadow = true;
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.85 }),
  );
  grip.position.y = -0.35;
  dandaMesh.add(shaft, grip);
  dandaMesh.position.set(0, -0.26, 0.42);
  dandaMesh.rotation.x = Math.PI / 2 - 0.15;
  dandaMesh.visible = false;
  armR.elbow.add(dandaMesh);

  // Curved Wooden Walking Cane for Budhapa
  const caneMesh = new THREE.Group();
  const caneMat = new THREE.MeshStandardMaterial({ color: 0x5c3a22, roughness: 0.72 });
  const caneShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.92, 8), caneMat);
  const caneHook = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 6, 12, Math.PI), caneMat);
  caneHook.position.set(0, 0.46, 0.055);
  caneHook.rotation.y = Math.PI / 2;
  caneMesh.add(caneShaft, caneHook);
  caneMesh.position.set(0, -0.49, 0.14);
  caneMesh.visible = false;
  armL.elbow.add(caneMesh);

  // Articulated Legs (Hip -> Thigh -> Knee -> Calf/Shin -> Ankle -> Chappal/Leather Sandal!)
  const buildLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.105, -0.03, 0);
    bodyGroup.add(pivot);

    // Sculpted thigh
    const thigh = new THREE.Mesh(makeLatheLimb(0.088, 0.078, 0.064, 0.41, seg > 12 ? 12 : 8), bottomMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    pivot.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.41;
    pivot.add(knee);

    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), bottomMat);
    knee.add(kneeCap);

    // Tapered calf/shin with natural muscle contour
    const shin = new THREE.Mesh(makeLatheLimb(0.062, 0.066, 0.044, 0.40, seg > 12 ? 12 : 8), bottomMat);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    // Ankle pivot with bare ankle skin + realistic leather chappal/sandal
    const ankle = new THREE.Group();
    ankle.position.y = -0.40;
    knee.add(ankle);

    const skinAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.041, 0.048, 8), skinMat);
    skinAnkle.position.y = 0.008;
    ankle.add(skinAnkle);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.026, 0.225), soleMat);
    sole.position.set(0, -0.047, 0.046);
    sole.castShadow = true;
    const upperFoot = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.036, 0.14), skinMat);
    upperFoot.position.set(0, -0.022, 0.062);
    const sandalStrap1 = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.034), shoeMat);
    sandalStrap1.position.set(0, -0.014, 0.075);
    const sandalStrap2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.03), shoeMat);
    sandalStrap2.position.set(0, -0.008, 0.022);
    ankle.add(sole, upperFoot, sandalStrap1, sandalStrap2);

    return { pivot, knee, ankle };
  };
  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  return {
    root,
    bodyGroup,
    spinePivot,
    chestGroup,
    neckPivot,
    headGroup,
    mouthMesh,
    upperLip,
    lowerLip,
    eyeL: eyeLeft.eye,
    eyeR: eyeRight.eye,
    upperLidL: eyeLeft.lid,
    upperLidR: eyeRight.lid,
    armLPivot: armL.pivot,
    armRPivot: armR.pivot,
    elbowLPivot: armL.elbow,
    elbowRPivot: armR.elbow,
    wristLPivot: armL.wrist,
    wristRPivot: armR.wrist,
    legLPivot: legL.pivot,
    legRPivot: legR.pivot,
    kneeLPivot: legL.knee,
    kneeRPivot: legR.knee,
    ankleLPivot: legL.ankle,
    ankleRPivot: legR.ankle,
    dandaMesh,
    caneMesh,
    gamchaMesh,
    beltMesh,
    mustacheMesh,
    beardMesh,
    hairBack,
    shadowBlob,
    skinMat,
    faceMat,
    hairMat,
    topMat,
    bottomMat,
  };
}

export function animateBlink(rig: HumanoidRig, elapsed: number, seed = 0): void {
  const cycle = (elapsed + seed) % 4.3;
  // Smooth eyelid drop rather than abrupt eyeball squash!
  const blinkAmt = cycle > 4.08 && cycle < 4.24 ? Math.sin(((cycle - 4.08) / 0.16) * Math.PI) : 0;
  rig.upperLidL.rotation.x = -0.35 + blinkAmt * 0.72;
  rig.upperLidR.rotation.x = -0.35 + blinkAmt * 0.72;
  rig.eyeL.scale.y = 0.82 * (1 - blinkAmt * 0.75);
  rig.eyeR.scale.y = 0.82 * (1 - blinkAmt * 0.75);
}

export function animateMouthTalk(rig: HumanoidRig, talking: boolean, elapsed: number): void {
  if (talking) {
    const open = Math.abs(Math.sin(elapsed * 15.0)) * 0.65 + Math.abs(Math.sin(elapsed * 9.5)) * 0.35;
    rig.mouthMesh.scale.y = 1.0 + open * 2.2;
    rig.lowerLip.position.y = -0.075 - open * 0.011;
    rig.upperLip.position.y = -0.061 + open * 0.004;
  } else {
    rig.mouthMesh.scale.y = 0.6;
    rig.lowerLip.position.y = -0.075;
    rig.upperLip.position.y = -0.061;
  }
}
