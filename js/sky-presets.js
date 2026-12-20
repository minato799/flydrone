import * as THREE from 'three';

export const PRESETS = [
  {
    name: 'CARMEL SUNLIGHT',
    sun_elev: 44.0,
    sun_az: 35.0,
    sun_color: new THREE.Color(1.62, 1.54, 1.40),
    sun_strength: 1.08,
    sky_zenith: new THREE.Vector3(0.18, 0.33, 0.56),
    sky_horizon: new THREE.Vector3(0.62, 0.71, 0.82),
    hemi_sky: 0xbfd0e0,
    hemi_ground: 0x445544,
    hemi_intensity: 1.0,
    ambient: 0x303040,
    ambient_intensity: 0.5,
    fog_color: 0x99a8b8,
    fog_density: 0.0012,
  },
  {
    name: 'GOLDEN HOUR',
    sun_elev: 15.0,
    sun_az: 68.0,
    sun_color: new THREE.Color(2.20, 1.24, 0.60),
    sun_strength: 1.18,
    sky_zenith: new THREE.Vector3(0.09, 0.14, 0.30),
    sky_horizon: new THREE.Vector3(0.76, 0.46, 0.32),
    hemi_sky: 0xd8b090,
    hemi_ground: 0x5a3a28,
    hemi_intensity: 0.85,
    ambient: 0x3a2418,
    ambient_intensity: 0.45,
    fog_color: 0xa06e5c,
    fog_density: 0.0020,
  },
  {
    name: 'BLUE HOUR NIGHT',
    sun_elev: 22.0,
    sun_az: -110.0,
    sun_color: new THREE.Color(0.26, 0.40, 0.68),
    sun_strength: 0.28,
    sky_zenith: new THREE.Vector3(0.025, 0.045, 0.105),
    sky_horizon: new THREE.Vector3(0.08, 0.14, 0.26),
    hemi_sky: 0x2a3a5a,
    hemi_ground: 0x10141c,
    hemi_intensity: 0.45,
    ambient: 0x101828,
    ambient_intensity: 0.25,
    fog_color: 0x121f38,
    fog_density: 0.0026,
  },
];

export function calcSunDir(elevDeg, azDeg) {
  const elev = elevDeg * Math.PI / 180;
  const az = azDeg * Math.PI / 180;
  return new THREE.Vector3(
    Math.cos(elev) * Math.cos(az),
    Math.sin(elev),
    Math.cos(elev) * Math.sin(az)
  ).normalize();
}

export function createSky() {
  const uniforms = {
    uSunDir:      { value: new THREE.Vector3(0.5, 0.7, 0.5) },
    uSunColor:    { value: new THREE.Vector3(1.6, 1.5, 1.4) },
    uSunStrength: { value: 1.0 },
    uSkyZenith:   { value: new THREE.Vector3(0.18, 0.33, 0.56) },
    uSkyHorizon:  { value: new THREE.Vector3(0.62, 0.71, 0.82) },
    uFogColor:    { value: new THREE.Vector3(0.58, 0.65, 0.72) },
    uTime:        { value: 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vDir;

      uniform vec3 uSunDir, uSunColor, uSkyZenith, uSkyHorizon, uFogColor;
      uniform float uSunStrength, uTime;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir + vec3(0.0, 1e-6, 0.0));
        vec3 L = normalize(uSunDir + vec3(0.0, 1e-6, 0.0));

        float elev = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(max(elev, 0.0001), 0.58));
        sky = mix(uFogColor, sky, smoothstep(0.0, 0.14, dir.y));

        float sunDot = max(dot(dir, L), 0.0);
        float sunHalo = pow(max(sunDot, 0.0001), 9.0) * 0.48 * uSunStrength;
        float sunDisc = smoothstep(0.9982, 0.9994, sunDot) * 3.8 * uSunStrength;
        sky += uSunColor * (sunHalo + sunDisc);

        if (dir.y > 0.02) {
          vec2 cuv = dir.xz / (dir.y + 0.22) * 1.15 + vec2(uTime * 0.009, uTime * 0.004);
          float c = fbm(cuv);
          float cloud = smoothstep(0.46, 0.78, c) * smoothstep(0.02, 0.24, dir.y);
          vec3 cloudShade = mix(uSkyZenith * 0.95, uSkyHorizon * 1.05, 0.45);
          vec3 cloudLit = uSkyHorizon * 1.05 + uSunColor * (0.35 + 0.65 * pow(max(sunDot, 0.0001), 3.0)) * 0.55 * uSunStrength;
          vec3 cloudCol = mix(cloudShade, cloudLit, smoothstep(0.45, 0.85, c));
          sky = mix(sky, cloudCol, cloud * 0.68);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, uniforms };
}