import * as THREE from 'three';

export interface HumanoidRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  mouthMesh: THREE.Mesh;
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  armLPivot: THREE.Group;
  armRPivot: THREE.Group;
  elbowLPivot: THREE.Group;
  elbowRPivot: THREE.Group;
  legLPivot: THREE.Group;
  legRPivot: THREE.Group;
  kneeLPivot: THREE.Group;
  kneeRPivot: THREE.Group;
  dandaMesh: THREE.Mesh;
  caneMesh: THREE.Mesh;
  gamchaMesh: THREE.Mesh;
  skinMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  topMat: THREE.MeshStandardMaterial;
  bottomMat: THREE.MeshStandardMaterial;
}

/**
 * Realistic sculpted multi-joint 3D humanoid rig used for Player,
 * nearby talking villagers, and Badmash fighters!
 */
export function createHumanoidRig(opts?: {
  skin?: number;
  top?: number;
  bottom?: number;
  hair?: number;
  gamcha?: number;
  bandana?: boolean;
}): HumanoidRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.88;
  root.add(bodyGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: opts?.skin ?? 0x9e6744, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: opts?.hair ?? 0x1a1513, roughness: 0.85 });
  const topMat = new THREE.MeshStandardMaterial({ color: opts?.top ?? 0xe06a24, roughness: 0.8 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: opts?.bottom ?? 0x2f435a, roughness: 0.86 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.85 });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfafafa });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x181312 });
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x5c1f1a });
  const gamchaMat = new THREE.MeshStandardMaterial({ color: opts?.gamcha ?? 0xd93829, roughness: 0.85 });

  // Pelvis / hips
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.22, 12), bottomMat);
  hips.position.y = 0.0;
  hips.scale.set(1.08, 1, 0.78);
  hips.castShadow = true;
  bodyGroup.add(hips);

  // Rounded Kurta/Shirt Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.56, 12), topMat);
  torso.position.y = 0.36;
  torso.scale.set(1.12, 1, 0.76);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Kurta hem
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.16, 12), topMat);
  hem.position.y = 0.04;
  hem.scale.set(1.1, 1, 0.78);
  bodyGroup.add(hem);

  // Collar ring
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.026, 6, 14), topMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.63, 0);
  bodyGroup.add(collar);

  // Gamcha (scarf over shoulder — authentic Bihar look!)
  const gamchaMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.58, 0.045), gamchaMat);
  gamchaMesh.position.set(-0.14, 0.38, 0.15);
  gamchaMesh.rotation.z = -0.14;
  bodyGroup.add(gamchaMesh);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.15, 10), skinMat);
  neck.position.set(0, 0.69, 0);
  bodyGroup.add(neck);

  // Sculpted Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.88, 0);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.08, 0.96);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Hair cap (sculpted)
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hairTop.position.set(0, 0.035, -0.015);
  hairTop.scale.set(0.95, 1.02, 0.98);
  headGroup.add(hairTop);

  // Optional Badmash red bandana
  if (opts?.bandana) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.025, 6, 16), new THREE.MeshStandardMaterial({ color: 0xcc1f1a, roughness: 0.7 }));
    band.rotation.x = Math.PI / 2 - 0.1;
    band.position.y = 0.08;
    headGroup.add(band);
  }

  // Ears
  const earGeo = new THREE.SphereGeometry(0.042, 6, 6);
  const earL = new THREE.Mesh(earGeo, skinMat);
  earL.position.set(0.178, 0.0, 0.0);
  earL.scale.set(0.55, 1.0, 0.8);
  const earR = earL.clone();
  earR.position.x = -0.178;
  headGroup.add(earL, earR);

  // Nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.075, 6), skinMat);
  nose.rotation.x = Math.PI / 2 + 0.1;
  nose.position.set(0, -0.01, 0.195);
  headGroup.add(nose);

  // Eyes (with pupils & blinking scaleY)
  const eyeGeo = new THREE.SphereGeometry(0.026, 8, 6);
  const eyeL = new THREE.Mesh(eyeGeo, eyeWhiteMat);
  eyeL.position.set(0.068, 0.032, 0.168);
  const pL = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), pupilMat);
  pL.position.set(0, 0, 0.018);
  eyeL.add(pL);
  const eyeR = eyeL.clone();
  eyeR.position.x = -0.068;
  headGroup.add(eyeL, eyeR);

  // Eyebrows
  const browGeo = new THREE.BoxGeometry(0.06, 0.014, 0.016);
  const browL = new THREE.Mesh(browGeo, hairMat);
  browL.position.set(0.068, 0.072, 0.172);
  browL.rotation.z = opts?.bandana ? -0.22 : 0.05;
  const browR = browL.clone();
  browR.position.x = -0.068;
  browR.rotation.z = opts?.bandana ? 0.22 : -0.05;
  headGroup.add(browL, browR);

  // Animated Speaking Mouth (scales vertically during dialogue / voice!)
  const mouthMesh = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.022), mouthMat);
  mouthMesh.position.set(0, -0.078, 0.172);
  headGroup.add(mouthMesh);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const buildArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.29, 0.56, 0);
    bodyGroup.add(pivot);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), topMat);
    pivot.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.058, 0.28, 8), topMat);
    upper.position.y = -0.14;
    upper.castShadow = true;
    pivot.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    pivot.add(elbow);

    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.046, 0.26, 8), skinMat);
    fore.position.y = -0.13;
    fore.castShadow = true;
    elbow.add(fore);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), skinMat);
    hand.position.y = -0.27;
    elbow.add(hand);

    return { pivot, elbow };
  };
  const armL = buildArm(1);
  const armR = buildArm(-1);

  // Carved Bamboo Danda (Lathi stick held in right hand!)
  const dandaMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.028, 1.38, 8),
    new THREE.MeshStandardMaterial({ color: '#b58d46', roughness: 0.72 }),
  );
  dandaMesh.position.set(0, -0.26, 0.42);
  dandaMesh.rotation.x = Math.PI / 2 - 0.15;
  dandaMesh.visible = false;
  armR.elbow.add(dandaMesh);

  // Walking cane for Budhapa
  const caneMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.026, 0.94, 7),
    new THREE.MeshStandardMaterial({ color: '#5c3c24', roughness: 0.8 }),
  );
  caneMesh.position.set(0, -0.5, 0.16);
  caneMesh.visible = false;
  armL.elbow.add(caneMesh);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Shoe/Chappal)
  const buildLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.115, -0.05, 0);
    bodyGroup.add(pivot);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.4, 8), bottomMat);
    thigh.position.y = -0.2;
    thigh.castShadow = true;
    pivot.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.4;
    pivot.add(knee);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.36, 8), bottomMat);
    shin.position.y = -0.18;
    shin.castShadow = true;
    knee.add(shin);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.22), shoeMat);
    shoe.position.set(0, -0.39, 0.04);
    shoe.castShadow = true;
    knee.add(shoe);

    return { pivot, knee };
  };
  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  return {
    root,
    bodyGroup,
    headGroup,
    mouthMesh,
    eyeL,
    eyeR,
    armLPivot: armL.pivot,
    armRPivot: armR.pivot,
    elbowLPivot: armL.elbow,
    elbowRPivot: armR.elbow,
    legLPivot: legL.pivot,
    legRPivot: legR.pivot,
    kneeLPivot: legL.knee,
    kneeRPivot: legR.knee,
    dandaMesh,
    caneMesh,
    gamchaMesh,
    skinMat,
    hairMat,
    topMat,
    bottomMat,
  };
}

export function animateBlink(rig: HumanoidRig, elapsed: number, seed = 0): void {
  const cycle = (elapsed + seed) % 4.2;
  const closed = cycle > 4.06 && cycle < 4.18;
  const sy = closed ? 0.14 : 1.0;
  rig.eyeL.scale.y = sy;
  rig.eyeR.scale.y = sy;
}

export function animateMouthTalk(rig: HumanoidRig, talking: boolean, elapsed: number): void {
  if (talking) {
    rig.mouthMesh.scale.y = 1.0 + Math.abs(Math.sin(elapsed * 16.0)) * 2.6;
  } else {
    rig.mouthMesh.scale.y = 0.8;
  }
}
