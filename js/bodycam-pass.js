import * as THREE from 'three';

export const BodycamShader = {
  uniforms: {
    tDiffuse:      { value: null },
    uTime:         { value: 0.0 },
    uAspect:       { value: 1.0 },
    uFisheye:      { value: 0.45 },
    uCA:           { value: 0.0030 },
    uExposure:     { value: 1.08 },
    uBlackCrush:   { value: 0.035 },
    uGrain:        { value: 0.075 },
    uBitrate:      { value: 0.32 },
    uMotionVel:    { value: new THREE.Vector2(0, 0) },
    uMotionBlurOn: { value: 0.0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    precision highp float;
    varying vec2 vUv;

    uniform sampler2D tDiffuse;
    uniform float uTime, uAspect, uFisheye, uCA;
    uniform float uExposure, uBlackCrush, uGrain, uBitrate, uMotionBlurOn;
    uniform vec2  uMotionVel;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    vec3 aces_tonemap(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    vec2 fisheye_uv(vec2 uv, float k) {
      vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
      float r2 = dot(p, p);
      float r2_max = 0.25 * (uAspect*uAspect + 1.0);
      float k2 = k * 0.30;
      float zoom = 1.0 / max(1.0 + k*r2_max + k2*r2_max*r2_max, 0.001);
      return p * (1.0 + k*r2 + k2*r2*r2) * zoom / vec2(uAspect, 1.0) + 0.5;
    }

    void main() {
      vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0);
      float sr2 = dot(sp, sp);

      vec2 wuv = fisheye_uv(vUv, uFisheye);
      vec2 ed = abs(wuv - 0.5) * 2.0;
      float clip = 1.0 - smoothstep(1.0, 1.02, max(ed.x, ed.y));

      vec2 ca_off = (wuv - 0.5) * (uCA * sr2);
      vec3 col;
      col.r = texture2D(tDiffuse, clamp(wuv + ca_off, 0.001, 0.999)).r;
      col.g = texture2D(tDiffuse, clamp(wuv,          0.001, 0.999)).g;
      col.b = texture2D(tDiffuse, clamp(wuv - ca_off, 0.001, 0.999)).b;

      if (uMotionBlurOn > 0.5 && length(uMotionVel) > 0.0006) {
        vec3 s1 = texture2D(tDiffuse, clamp(wuv + uMotionVel*0.4, 0.001, 0.999)).rgb;
        vec3 s2 = texture2D(tDiffuse, clamp(wuv - uMotionVel*0.4, 0.001, 0.999)).rgb;
        col = col*0.5 + s1*0.25 + s2*0.25;
      }

      col = max(col, 0.0) * uExposure;
      col = aces_tonemap(col);
      col = pow(max(col, vec3(0.00001)), vec3(1.0 / 2.2));

      col = clamp((col - uBlackCrush) / max(0.93 - uBlackCrush, 0.1), 0.0, 1.0);
      col = mix(col, col*col*(3.0 - 2.0*col), 0.52);

      float pl = luma(col);
      float dark_w = 1.0 - smoothstep(0.05, 0.68, pl);
      float ts = floor(uTime * 24.0);
      vec2 gc = vUv * vec2(uAspect * 540.0, 540.0);
      float nl = hash12(floor(gc) + vec2(ts*17.3, ts*31.7)) - 0.5;
      vec3 nc = vec3(
        hash12(floor(gc*0.58) + vec2(ts*11.1, 3.7)) - 0.5,
        hash12(floor(gc*0.58) + vec2(5.3, ts*19.9)) - 0.5,
        hash12(floor(gc*0.58) + vec2(ts*23.4, 9.2)) - 0.5
      );
      col += (vec3(nl) * 0.80 + nc * 0.40) * uGrain * (0.42 + 1.45 * dark_w);

      if (uBitrate > 0.001) {
        float lv = mix(64.0, 24.0, uBitrate);
        vec3 q = floor(clamp(col, 0.0, 1.0) * lv + 0.5) / lv;
        col = mix(col, q, uBitrate * (0.28 + 0.35 * dark_w));
      }

      col *= (1.0 - smoothstep(0.36, 1.28, sr2) * 0.42) * clip;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};