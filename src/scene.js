import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const DURATION = 12;
const TAU = Math.PI * 2;
const FRONT_ANGLE = -Math.PI / 2;
const SKY = 0x080b12;
const SEED = 20261222;

function mulberry32(seed) {
  return function random() {
    let a = (seed += 0x6d2b79f5);
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeContactShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(0,0,0,0.72)');
  gradient.addColorStop(0.45, 'rgba(0,0,0,0.34)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.1),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.8 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.018, 0.08);
  return shadow;
}

function makeStage() {
  const group = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x171b25, metalness: 0.72, roughness: 0.3 });
  const edgeMetal = new THREE.MeshStandardMaterial({ color: 0x292630, metalness: 0.8, roughness: 0.26 });
  const goldLight = new THREE.MeshStandardMaterial({
    color: 0xd9ae62, emissive: 0xc18a37, emissiveIntensity: 2.3, metalness: 0.35, roughness: 0.28,
  });

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(2.78, 2.9, 0.18, 96), edgeMetal);
  lower.position.y = -0.25;
  lower.receiveShadow = true;
  group.add(lower);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(2.38, 2.52, 0.24, 96), darkMetal);
  upper.position.y = -0.1;
  upper.receiveShadow = true;
  group.add(upper);

  for (const [radius, y, tube] of [[2.42, 0.025, 0.025], [2.78, -0.15, 0.018], [1.72, 0.028, 0.009]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 128), goldLight);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }

  const radialMaterial = new THREE.MeshBasicMaterial({ color: 0x7c643e, transparent: true, opacity: 0.32 });
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * TAU;
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.006, 0.28), radialMaterial);
    marker.position.set(Math.sin(angle) * 2.13, 0.032, Math.cos(angle) * 2.13);
    marker.rotation.y = angle;
    group.add(marker);
  }
  return group;
}

function makeBackdrop() {
  const group = new THREE.Group();
  const archColors = [0xb78a4a, 0x61527e, 0x334760];
  archColors.forEach((color, index) => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.54 - index * 0.09 });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.45 + index * 0.34, 0.025, 6, 96, Math.PI), material);
    arch.position.set(0, 0.08, -3.4 - index * 0.18);
    group.add(arch);
  });

  const trussMaterial = new THREE.MeshStandardMaterial({ color: 0x242b38, metalness: 0.82, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const column = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.2, 0.1), trussMaterial);
    column.position.set(side * 3.48, 1.8, -3.4);
    group.add(column);
    for (let i = 0; i < 7; i += 1) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.04), trussMaterial);
      rung.position.set(side * 3.48, i * 0.56, -3.38);
      rung.rotation.z = (i % 2 ? 1 : -1) * 0.55;
      group.add(rung);
    }
  }

  const random = mulberry32(SEED + 11);
  const silhouetteMaterial = new THREE.MeshBasicMaterial({ color: 0x101724 });
  for (let i = 0; i < 20; i += 1) {
    const width = 1.8 + random() * 3.2;
    const height = 2 + random() * 6;
    const block = new THREE.Mesh(new THREE.BoxGeometry(width, height, 1.5), silhouetteMaterial);
    block.position.set((i - 9.5) * 2.4, height / 2 - 0.4, -17 - random() * 8);
    group.add(block);
  }
  return group;
}

function makeAudience() {
  const random = mulberry32(SEED + 29);
  const count = 84;
  const geometry = new THREE.CylinderGeometry(0.014, 0.022, 0.52, 5);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const seeds = [];
  const dummy = new THREE.Object3D();
  const gold = new THREE.Color(0xe9b85f);
  const blue = new THREE.Color(0x658ec4);
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 ? 1 : -1;
    seeds.push({
      x: side * (2.15 + random() * 4.4),
      z: 2.1 + random() * 5.5,
      y: -0.2 + random() * 0.32,
      scale: 0.65 + random() * 0.8,
      phase: random() * TAU,
      turns: 2 + Math.floor(random() * 3),
    });
    mesh.setColorAt(i, random() > 0.27 ? gold : blue);
  }
  mesh.instanceColor.needsUpdate = true;
  return {
    mesh,
    update(phase, energy) {
      seeds.forEach((seed, index) => {
        dummy.position.set(seed.x, seed.y + 0.26 * seed.scale, seed.z);
        dummy.scale.set(1, seed.scale, 1);
        dummy.rotation.set(0, 0, Math.sin(phase * seed.turns + seed.phase) * (0.12 + energy * 0.24));
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function makeParticles() {
  const random = mulberry32(SEED + 47);
  const count = 240;
  const positions = new Float32Array(count * 3);
  const seeds = [];
  for (let i = 0; i < count; i += 1) {
    seeds.push({
      angle: random() * TAU,
      radius: 1.2 + random() * 4.4,
      height: 0.25 + random() * 3.8,
      amplitude: 0.08 + random() * 0.38,
      offset: random() * TAU,
      turns: 1 + Math.floor(random() * 3),
      drift: random() * 0.4,
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xf2c576, size: 0.035, transparent: true, opacity: 0.62,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  return {
    points,
    update(phase, energy) {
      seeds.forEach((seed, index) => {
        const angle = seed.angle + phase * seed.turns;
        positions[index * 3] = Math.cos(angle) * (seed.radius + Math.sin(phase * 2 + seed.offset) * seed.drift);
        positions[index * 3 + 1] = seed.height + Math.sin(phase * (seed.turns + 1) + seed.offset) * seed.amplitude;
        positions[index * 3 + 2] = Math.sin(angle) * seed.radius - 0.7;
      });
      geometry.attributes.position.needsUpdate = true;
      material.opacity = 0.42 + energy * 0.5;
      material.size = 0.03 + energy * 0.025;
    },
  };
}

function makeBeam(color, side) {
  const group = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1.18, 4.7, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.045, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  cone.position.y = -2.35;
  group.add(cone);
  group.position.set(side * 2.75, 4.85, -1.15);
  return group;
}

export function createStage({ canvas, wrap, poster, status, onActivate = () => {} }) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power',
    });
  } catch {
    status.textContent = '当前浏览器无法启用三维显示，已保留静态预览';
    document.body.dataset.model = 'fallback';
    window.__SCENE_READY__ = true;
    window.__seek = () => {};
    window.__play = () => {};
    return {
      setEnergy() {}, resetCamera() {}, setEffects() {}, setSessionActive() {}, get effectsEnabled() { return false; },
    };
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 13, 38);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  const defaultCamera = new THREE.Vector3(0, 3.25, 7.7);
  const defaultTarget = new THREE.Vector3(0, 1.48, 0);
  camera.position.copy(defaultCamera);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(defaultTarget);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.75;
  controls.minDistance = 5.2;
  controls.maxDistance = 11;
  controls.minPolarAngle = 0.82;
  controls.maxPolarAngle = 1.62;
  controls.minAzimuthAngle = -1.05;
  controls.maxAzimuthAngle = 1.05;

  scene.add(new THREE.HemisphereLight(0xfff4df, 0x191a29, 1.65));
  const key = new THREE.DirectionalLight(0xffe6bf, 3.1);
  key.position.set(3.8, 6.5, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -2;
  key.shadow.bias = -0.0003;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xa9c7ff, 1.25);
  fill.position.set(-4.5, 3, 3.5);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xd4b3ff, 1.8);
  rim.position.set(-1.5, 4.5, -4);
  scene.add(rim);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(80, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x0e121c, roughness: 0.96, metalness: 0.08 }),
  );
  ground.position.y = -0.36;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(makeBackdrop());
  scene.add(makeStage());
  scene.add(makeContactShadow());

  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  const audience = makeAudience();
  const particles = makeParticles();
  const leftBeam = makeBeam(0xe9b968, -1);
  const rightBeam = makeBeam(0x8d78d2, 1);
  fxGroup.add(audience.mesh, particles.points, leftBeam, rightBeam);

  const spotlights = [-1, 1].map((side) => {
    const light = new THREE.SpotLight(side < 0 ? 0xffcf7b : 0xa58be8, 42, 15, 0.34, 0.72, 1.25);
    light.position.set(side * 3.1, 5.1, -0.9);
    light.target.position.set(0, 1.1, 0);
    scene.add(light, light.target);
    return light;
  });

  const motionGroup = new THREE.Group();
  motionGroup.rotation.y = FRONT_ANGLE;
  scene.add(motionGroup);
  let modelReady = false;
  let renderedTriangles = 0;
  let effectsEnabled = true;
  let sessionActive = false;
  let currentEnergy = 0;
  let isPlaying = false;
  let paused = false;
  let simT = 0;
  let acc = 0;
  let frameCount = 0;
  const clock = new THREE.Clock();
  const STEP = 1 / 60;

  function resize() {
    const width = Math.max(1, wrap.clientWidth);
    const height = Math.max(1, wrap.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (paused) renderer.render(scene, camera);
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(wrap);
  resize();

  function sample(t, deterministic = false) {
    const wrapped = ((t % DURATION) + DURATION) % DURATION;
    const phase = (wrapped / DURATION) * TAU;
    const energy = deterministic || reducedMotion ? 0 : currentEnergy;
    const motionScale = reducedMotion ? 0 : 1;
    const beat = (1 - Math.cos(phase * 8)) * 0.5;

    motionGroup.position.x = !sessionActive && wrap.clientWidth >= 850 ? 1.2 : 0;
    motionGroup.position.y = 0.02 + motionScale * ((1 - Math.cos(phase * 2)) * 0.012 + energy * beat * 0.075);
    motionGroup.rotation.y = FRONT_ANGLE + motionScale * Math.sin(phase * 2) * (0.024 + energy * 0.075);
    motionGroup.rotation.z = motionScale * Math.sin(phase * 4) * (0.009 + energy * 0.035);
    motionGroup.rotation.x = motionScale * Math.sin(phase * 2) * energy * 0.012;
    const scale = 1 + motionScale * energy * beat * 0.018;
    motionGroup.scale.setScalar(scale);

    leftBeam.rotation.z = -0.22 + Math.sin(phase * 2) * (0.2 + energy * 0.12);
    rightBeam.rotation.z = 0.22 - Math.sin(phase * 2 + Math.PI / 2) * (0.2 + energy * 0.12);
    leftBeam.rotation.x = Math.sin(phase) * 0.08;
    rightBeam.rotation.x = -Math.sin(phase) * 0.08;
    leftBeam.children[0].material.opacity = 0.035 + energy * 0.075;
    rightBeam.children[0].material.opacity = 0.03 + energy * 0.07;
    spotlights.forEach((light, index) => {
      const side = index === 0 ? -1 : 1;
      light.target.position.x = side * Math.sin(phase * 2 + index * Math.PI / 2) * 1.15;
      light.intensity = 34 + energy * 48;
      light.target.updateMatrixWorld();
    });
    audience.update(phase, isPlaying && !deterministic ? energy : 0);
    particles.update(phase, energy);
  }

  function updateDebug() {
    document.body.dataset.drawCalls = String(renderer.info.render.calls);
    document.body.dataset.triangles = String(renderer.info.render.triangles);
  }

  function draw() {
    controls.update();
    renderer.render(scene, camera);
    frameCount += 1;
    if (frameCount % 30 === 0 || paused) updateDebug();
  }

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (document.hidden) return;
    if (!paused) {
      acc += dt;
      while (acc >= STEP) {
        acc -= STEP;
        simT += STEP;
      }
      currentEnergy *= 0.94;
      sample(simT);
    }
    draw();
  });

  function resetCamera(render = true) {
    camera.position.copy(defaultCamera);
    controls.target.copy(defaultTarget);
    controls.update();
    if (render) renderer.render(scene, camera);
  }

  window.__seek = (value) => {
    const numeric = Number(value);
    paused = true;
    acc = 0;
    simT = Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
    resetCamera(false);
    sample(simT, true);
    draw();
  };
  window.__play = () => {
    paused = false;
    clock.getDelta();
  };
  window.__SCENE_READY__ = false;
  window.__LIVE_DEBUG__ = {
    get modelReady() { return modelReady; },
    get effectsEnabled() { return effectsEnabled; },
    get energy() { return currentEnergy; },
    get triangles() { return renderedTriangles; },
    get drawCalls() { return renderer.info.render.calls; },
    get paused() { return paused; },
    get simTime() { return simT; },
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerStart = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button === 0) pointerStart = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointerStart) return;
    const distance = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
    pointerStart = null;
    if (distance > 7 || !modelReady) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.intersectObject(motionGroup, true).length) onActivate();
  });

  new GLTFLoader().load('./xue-style-1.gltf', (gltf) => {
    const fitGroup = new THREE.Group();
    fitGroup.add(gltf.scene);
    const bounds = new THREE.Box3().setFromObject(fitGroup);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 3.05 / Math.max(size.y, 0.001);
    fitGroup.scale.setScalar(scale);
    fitGroup.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    motionGroup.add(fitGroup);
    gltf.scene.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = false;
      object.frustumCulled = true;
      if (object.material) object.material.envMapIntensity = 0.65;
      const geometry = object.geometry;
      renderedTriangles += geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
    });
    modelReady = true;
    poster.hidden = true;
    status.textContent = '舞台就绪 · 点击歌手播放 / 暂停';
    document.body.dataset.model = 'ready';
    document.body.dataset.modelTriangles = String(Math.round(renderedTriangles));
    sample(simT, true);
    controls.update();
    renderer.render(scene, camera);
    updateDebug();
    window.__SCENE_READY__ = true;
    const timeParam = new URLSearchParams(location.search).get('t');
    if (timeParam !== null) window.__seek(timeParam);
  }, undefined, () => {
    status.textContent = '三维模型加载失败，已显示静态预览';
    document.body.dataset.model = 'fallback';
    window.__SCENE_READY__ = true;
  });

  sample(0, true);
  draw();
  const timeParam = new URLSearchParams(location.search).get('t');
  if (timeParam !== null) window.__seek(timeParam);

  return {
    setEnergy(energy, playing) {
      const safeEnergy = Math.max(0, Math.min(1, Number(energy) || 0));
      currentEnergy = Math.max(currentEnergy * 0.72, safeEnergy);
      isPlaying = Boolean(playing);
    },
    resetCamera,
    setSessionActive(active) {
      sessionActive = Boolean(active);
      if (paused) {
        sample(simT, true);
        draw();
      }
    },
    setEffects(enabled) {
      effectsEnabled = Boolean(enabled);
      fxGroup.visible = effectsEnabled;
      spotlights.forEach((light) => { light.visible = effectsEnabled; });
      if (paused) draw();
    },
    get effectsEnabled() { return effectsEnabled; },
  };
}
