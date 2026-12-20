import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { SSRPass } from 'three/addons/postprocessing/SSRPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BodycamShader } from './bodycam-pass.js';
import { DroneController } from './drone.js';
import { TouchControls } from './touch-controls.js';
import { Hud } from './hud.js';
import { PRESETS, calcSunDir, createSky } from './sky-presets.js';

const canvas = document.getElementById('canvas');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
  alpha: false,
  stencil: false,
});
const maxPR = Math.min(window.devicePixelRatio || 1, 2.0);
renderer.setPixelRatio(maxPR);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8899aa);
scene.fog = new THREE.Fog(0x99a8b8, 350, 2000);

const camera = new THREE.PerspectiveCamera(82, window.innerWidth / window.innerHeight, 0.2, 5000);
camera.rotation.order = 'YXZ';

const sky = createSky();
scene.add(sky.mesh);

const hemi = new THREE.HemisphereLight(0xbfd0e0, 0x445544, 1.0);
scene.add(hemi);

const ambient = new THREE.AmbientLight(0x303040, 0.5);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xffe4b8, 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(512, 512);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun);
scene.add(sun.target);

const droneLamp = new THREE.SpotLight(0xdff1ff, 12, 65, Math.PI / 4.5, 0.6, 1.4);
droneLamp.castShadow = false;
scene.add(droneLamp);
const droneLampTarget = new THREE.Object3D();
scene.add(droneLampTarget);
droneLamp.target = droneLampTarget;

const droneFill = new THREE.PointLight(0xcfe6ff, 3, 16, 2.0);
scene.add(droneFill);

// ---------------- 环境反射光（IBL） ----------------
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileCubemapShader();

const envSkyScene = new THREE.Scene();
const envSkyMesh = new THREE.Mesh(sky.mesh.geometry, sky.mesh.material);
envSkyMesh.frustumCulled = false;
envSkyScene.add(envSkyMesh);

const envCache = new Array(PRESETS.length).fill(null);
let envPresetIdx = -1;

function updateEnvironment(presetIdx) {
  if (envPresetIdx === presetIdx && envCache[presetIdx]) {
    scene.environment = envCache[presetIdx].texture;
    return;
  }
  if (!envCache[presetIdx]) {
    const rt = pmremGenerator.fromScene(envSkyScene, 0, 1, 4000);
    envCache[presetIdx] = rt;
  }
  envPresetIdx = presetIdx;
  scene.environment = envCache[presetIdx].texture;
}

// ---------------- SSR：物体之间互相反射 ----------------
const dummySSR = new THREE.Mesh(
  new THREE.BoxGeometry(0.01, 0.01, 0.01),
  new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 1 })
);
dummySSR.visible = false;
scene.add(dummySSR);

const ssrSelects = new Set();

// 用实际绘制缓冲区尺寸初始化，避免高像素比手机按半分辨率渲染发糊
const _initBuf = renderer.getDrawingBufferSize(new THREE.Vector2());
const ssrPass = new SSRPass({
  renderer,
  scene,
  camera,
  width: _initBuf.x,
  height: _initBuf.y,
  selects: [dummySSR],
  bouncing: false,
});
ssrPass.threshold = 0.08;
ssrPass.maxDistance = 220;
ssrPass.opacity = 0.55;

// 后期管线
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(ssrPass);

const ENABLE_SSAO = true;
let ssaoPass = null;
if (ENABLE_SSAO) {
  ssaoPass = new SSAOPass(scene, camera, _initBuf.x, _initBuf.y);
  ssaoPass.kernelRadius = 12;
  ssaoPass.minDistance = 0.0005;
  ssaoPass.maxDistance = 0.2;
  ssaoPass.output = SSAOPass.OUTPUT.Default;
  composer.addPass(ssaoPass);
}

const fxaaPass = new ShaderPass(FXAAShader);
function updateFxaaResolution() {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  fxaaPass.material.uniforms['resolution'].value.set(1 / size.x, 1 / size.y);
}
updateFxaaResolution();
composer.addPass(fxaaPass);

const bodycamPass = new ShaderPass(BodycamShader);
bodycamPass.uniforms.uFisheye.value  = 0.45;
bodycamPass.uniforms.uCA.value       = 0.0030;
bodycamPass.uniforms.uGrain.value    = 0.075;
bodycamPass.uniforms.uBitrate.value  = 0.32;
bodycamPass.uniforms.uExposure.value = 1.08;
composer.addPass(bodycamPass);

// 确保所有 pass 按设备像素比初始化一次
composer.setSize(window.innerWidth, window.innerHeight);

const groundGeo = new THREE.PlaneGeometry(4000, 4000);
groundGeo.rotateX(-Math.PI / 2);
const groundMat = new THREE.MeshStandardMaterial({
  color: 0x3a4036,
  roughness: 0.85,
  metalness: 0.05,
  envMapIntensity: 1.6,
});
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.position.y = -0.2;
ground.receiveShadow = true;
scene.add(ground);

const drone = new DroneController(camera);
const touch = new TouchControls();
new Hud();

let presetIdx = 0;
let sceneCenter = new THREE.Vector3(0, 100, 0);
let sceneRadius = 400;

let lodEntries = [];
let lodFrame = 0;

function collectLodEntries(root) {
  root.updateMatrixWorld(true);
  const list = [];
  root.traverse((c) => {
    if (!c.isMesh) return;
    const box = new THREE.Box3().setFromObject(c);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    list.push({
      mesh: c,
      center: sphere.center.clone(),
      radius: Math.max(sphere.radius, 0.001),
    });
    c.frustumCulled = true;
  });
  return list;
}

function updateLodVisibility() {
  if (!lodEntries.length) return;
  for (const e of lodEntries) {
    const d = camera.position.distanceTo(e.center);
    const ratio = e.radius / Math.max(d, 1.0);
    e.mesh.visible = ratio > 0.0018 && d < 1800;
  }
}

function applyPreset(idx) {
  presetIdx = ((idx % PRESETS.length) + PRESETS.length) % PRESETS.length;
  const p = PRESETS[presetIdx];
  const dir = calcSunDir(p.sun_elev, p.sun_az);

  sun.color.copy(p.sun_color);
  sun.intensity = p.sun_strength * 1.5;
  sun.position.copy(sceneCenter).addScaledVector(dir, sceneRadius * 2.2);
  sun.target.position.copy(sceneCenter);

  const d = sceneRadius;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = d * 5;
  sun.shadow.camera.updateProjectionMatrix();

  hemi.color.setHex(p.hemi_sky);
  hemi.groundColor.setHex(p.hemi_ground);
  hemi.intensity = p.hemi_intensity;
  ambient.color.setHex(p.ambient);
  ambient.intensity = p.ambient_intensity;

  const fogColorObj = new THREE.Color(p.fog_color);
  scene.background.copy(fogColorObj);
  scene.fog.color.copy(fogColorObj);
  scene.fog.near = 350;
  scene.fog.far = 2200;

  sky.uniforms.uSunDir.value.copy(dir);
  sky.uniforms.uSunColor.value.set(p.sun_color.r, p.sun_color.g, p.sun_color.b);
  sky.uniforms.uSunStrength.value = p.sun_strength;
  sky.uniforms.uSkyZenith.value.copy(p.sky_zenith);
  sky.uniforms.uSkyHorizon.value.copy(p.sky_horizon);
  sky.uniforms.uFogColor.value.set(fogColorObj.r, fogColorObj.g, fogColorObj.b);

  bodycamPass.uniforms.uBlackCrush.value = (presetIdx === 2) ? 0.02 : 0.035;
  bodycamPass.uniforms.uExposure.value = (presetIdx === 2) ? 1.35 : 1.08;

  updateEnvironment(presetIdx);
  renderer.shadowMap.needsUpdate = true;
}

const btnTime = document.getElementById('btn-time');
if (btnTime) {
  btnTime.addEventListener('click', () => applyPreset(presetIdx + 1));
  btnTime.addEventListener('touchstart', (e) => {
    e.preventDefault();
    applyPreset(presetIdx + 1);
  }, { passive: false });
}

const btnFull = document.getElementById('btn-full');
function toggleFullscreen() {
  const el = document.documentElement;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (!fsEl) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      const p = req.call(el);
      if (p && p.catch) p.catch(() => {});
    }
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) exit.call(document);
  }
}
if (btnFull) {
  btnFull.addEventListener('click', toggleFullscreen);
  btnFull.addEventListener('touchstart', (e) => {
    e.preventDefault();
    toggleFullscreen();
  }, { passive: false });
}

window.addEventListener('keydown', (e) => {
  if (e.key === '1') applyPreset(0);
  if (e.key === '2') applyPreset(1);
  if (e.key === '3') applyPreset(2);
  if (e.key.toLowerCase() === 'l') {
    const on = !droneLamp.visible;
    droneLamp.visible = on;
    droneFill.visible = on;
  }
});

const loadingEl = document.getElementById('loading');
if (loadingEl) {
  loadingEl.style.display = 'none';
}

// ---------------- 材质分类 ----------------
function classifyMaterial(mat) {
  const name = ((mat && mat.name) || '').toLowerCase();
  const color = (mat && mat.color) ? mat.color : null;

  if (/(metal|steel|iron|aluminum|rail|frame|pipe|chrome|silver|zinc|roof_metal|corrugat)/.test(name)) {
    return { metalness: 0.95, roughness: 0.28, envMapIntensity: 1.4 };
  }
  if (/(glass|window|water|river|pool|mirror)/.test(name)) {
    return { metalness: 0.25, roughness: 0.08, envMapIntensity: 1.6 };
  }

  const isGreen =
    /(grass|leaf|leaves|tree|plant|green|veg|foliage|forest|hedge|lawn)/.test(name) ||
    (color && color.g > color.r * 1.12 && color.g > color.b * 1.04);

  if (isGreen) {
    return { metalness: 0.0, roughness: 0.92, envMapIntensity: 0.3 };
  }

  if (color) {
    const maxC = Math.max(color.r, color.g, color.b);
    const minC = Math.min(color.r, color.g, color.b);
    const isWhiteish = minC > 0.5 && (maxC - minC) < 0.2;
    if (isWhiteish) {
      return { metalness: 0.85, roughness: 0.32, envMapIntensity: 0.9 };
    }
  }

  if (mat && typeof mat.metalness === 'number' && mat.metalness > 0.5) {
    return {
      metalness: 0.9,
      roughness: Math.min(typeof mat.roughness === 'number' ? mat.roughness : 0.35, 0.45),
      envMapIntensity: 1.2,
    };
  }

  return { metalness: 0.04, roughness: 0.82, envMapIntensity: 0.9 };
}

function tuneMaterial(mat) {
  if (!mat) return;
  if (Array.isArray(mat)) {
    mat.forEach(tuneMaterial);
    return;
  }
  const p = classifyMaterial(mat);
  if ('metalness' in mat) mat.metalness = p.metalness;
  if ('roughness' in mat) mat.roughness = p.roughness;
  if ('envMapIntensity' in mat) mat.envMapIntensity = p.envMapIntensity;
  mat.needsUpdate = true;
}

function prepareObject(obj, keepMaterials) {
  const defaultMat = new THREE.MeshStandardMaterial({
    color: 0xd0c8b8,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.9,
  });

  const tuned = new Set();

  obj.traverse((c) => {
    if (!c.isMesh) return;

    if (!keepMaterials || !c.material) {
      c.material = defaultMat;
    }

    const mats = Array.isArray(c.material) ? c.material : [c.material];
    let hasMetal = false;
    for (const m of mats) {
      if (m && !tuned.has(m)) {
        tuneMaterial(m);
        tuned.add(m);
      }
      if (m && typeof m.metalness === 'number' && m.metalness >= 0.5) {
        hasMetal = true;
      }
    }

    if (hasMetal) {
      ssrSelects.add(c);
    }

    c.castShadow = true;
    c.receiveShadow = true;
    c.frustumCulled = true;
  });
}

function normalizeAndAdd(obj) {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const maxHoriz = Math.max(size.x, size.z, 1e-4);
  const scale = 520 / maxHoriz;

  const wrapper = new THREE.Group();
  wrapper.add(obj);
  wrapper.scale.setScalar(scale);
  wrapper.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale
  );
  scene.add(wrapper);
  wrapper.updateMatrixWorld(true);

  return {
    rawSize: size,
    rawCenter: center,
    scale,
    normHeight: size.y * scale,
    wrapper,
  };
}

function placeCameraDefault(normHeight) {
  ground.position.set(0, -0.2, 0);
  const h = Math.max(normHeight, 60);
  sceneCenter.set(0, h * 0.4, 0);
  sceneRadius = 420;

  drone.position.set(0, h * 0.85 + 50, 420);
  drone.velocity.set(0, 0, 0);
  drone.yaw = 0;
  drone.gimbalPitch = -17 * Math.PI / 180;
  drone.curPitch = 0;
  drone.curRoll = 0;
  drone.camera.rotation.order = 'YXZ';
}

function onMapLoaded(obj, keepMaterials) {
  prepareObject(obj, keepMaterials);
  const info = normalizeAndAdd(obj);
  lodEntries = collectLodEntries(info.wrapper);
  placeCameraDefault(info.normHeight);
  applyPreset(0);
  renderer.shadowMap.needsUpdate = true;

  ssrPass.selects = Array.from(ssrSelects);
}

function loadGLB(onFail) {
  const loader = new GLTFLoader();
  loader.load(
    'assets/map.glb',
    (gltf) => onMapLoaded(gltf.scene, true),
    undefined,
    (err) => {
      console.warn('map.glb load failed:', err);
      onFail();
    }
  );
}

function loadOBJ(onFail) {
  const loader = new OBJLoader();
  loader.load(
    'assets/map.obj',
    (obj) => onMapLoaded(obj, false),
    undefined,
    (err) => {
      console.warn('map.obj load failed:', err);
      onFail();
    }
  );
}

function buildFallback() {
  const matWall = new THREE.MeshStandardMaterial({
    color: 0xb0a890,
    roughness: 0.82,
    metalness: 0.04,
    envMapIntensity: 0.9,
  });
  const matRoof = new THREE.MeshStandardMaterial({
    color: 0x8a8478,
    roughness: 0.9,
    metalness: 0.05,
    envMapIntensity: 1.2,
  });
  const root = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const w = 20 + Math.random() * 20;
    const h = 20 + Math.random() * 30;
    const d = 20 + Math.random() * 20;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matWall);
    b.position.set(-80 + i * 18, h / 2, -60 + (i % 4) * 30);
    b.castShadow = true;
    b.receiveShadow = true;
    root.add(b);

    const r = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 2, d * 1.05), matRoof);
    r.position.set(b.position.x, h + 1, b.position.z);
    r.castShadow = true;
    r.receiveShadow = true;
    root.add(r);
  }
  scene.add(root);
  root.updateMatrixWorld(true);
  lodEntries = collectLodEntries(root);
  placeCameraDefault(80);
  applyPreset(0);
  renderer.shadowMap.needsUpdate = true;
  ssrPass.selects = Array.from(ssrSelects);
}

function loadMap() {
  loadGLB(() => {
    loadOBJ(() => {
      buildFallback();
    });
  });
}

loadMap();

const clock = new THREE.Clock();
let elapsed = 0;
const _fwdDir = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  const look = touch.consumeLook();
  const input = {
    move:  touch.input.move,
    up:    touch.input.up,
    boost: touch.input.boost,
    look,
  };

  drone.update(dt, input);

  camera.getWorldDirection(_fwdDir);
  droneLamp.position.copy(camera.position).addScaledVector(_fwdDir, 0.3);
  droneLampTarget.position.copy(camera.position).addScaledVector(_fwdDir, 20);
  droneFill.position.copy(camera.position);
  droneFill.position.y -= 0.4;

  sky.mesh.position.copy(camera.position);
  sky.uniforms.uTime.value = elapsed;

  bodycamPass.uniforms.uTime.value   = elapsed;
  bodycamPass.uniforms.uAspect.value = window.innerWidth / window.innerHeight;

  lodFrame++;
  if ((lodFrame & 7) === 0) {
    updateLodVisibility();
  }

  composer.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  updateFxaaResolution();
  bodycamPass.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
});

animate();