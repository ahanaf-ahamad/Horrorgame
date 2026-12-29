import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { TimeMood } from './types';

export interface PostFxPipeline {
  composer: EffectComposer;
  setSize: (width: number, height: number, pixelRatio: number) => void;
  setMood: (mood: TimeMood) => void;
  setPs1Mode: (enabled: boolean) => void;
  setQuality: (quality: 'ultra' | 'high' | 'balanced') => void;
  render: (elapsed: number) => void;
  dispose: () => void;
}

const TsukikageGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.36 },
    uGrain: { value: 0.032 },
    uChroma: { value: 0.0007 },
    uContrast: { value: 1.04 },
    uTint: { value: new THREE.Color(0.98, 0.99, 1.02) },
    uPs1Mode: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChroma;
    uniform float uContrast;
    uniform vec3 uTint;
    uniform float uPs1Mode;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Classic 4x4 ordered Bayer threshold matrix (normalized 0..1)
    float bayer4x4(vec2 pos) {
      int x = int(mod(pos.x, 4.0));
      int y = int(mod(pos.y, 4.0));
      int idx = y * 4 + x;
      float m = 0.0;
      if (idx == 0) m = 0.0;
      else if (idx == 1) m = 8.0;
      else if (idx == 2) m = 2.0;
      else if (idx == 3) m = 10.0;
      else if (idx == 4) m = 12.0;
      else if (idx == 5) m = 4.0;
      else if (idx == 6) m = 14.0;
      else if (idx == 7) m = 6.0;
      else if (idx == 8) m = 3.0;
      else if (idx == 9) m = 11.0;
      else if (idx == 10) m = 1.0;
      else if (idx == 11) m = 9.0;
      else if (idx == 12) m = 15.0;
      else if (idx == 13) m = 7.0;
      else if (idx == 14) m = 13.0;
      else m = 5.0;
      return (m + 0.5) / 16.0;
    }

    void main() {
      vec2 uv = vUv;
      vec2 centered = uv - 0.5;
      float r2 = dot(centered, centered);

      // Optional subtle PS1 pixelation snapped to retro aspect grid
      if (uPs1Mode > 0.5) {
        vec2 retroRes = max(vec2(240.0, 135.0), floor(uResolution * 0.35));
        uv = (floor(uv * retroRes) + 0.5) / retroRes;
      }

      // Extremely subtle radial edge chromatic aberration (skip when PS1 mode active)
      float ca = uPs1Mode > 0.5 ? 0.0 : uChroma * r2 * 3.0;
      vec2 offset = centered * ca;
      float r = texture2D(tDiffuse, clamp(uv + offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).g;
      float b = texture2D(tDiffuse, clamp(uv - offset, 0.0, 1.0)).b;
      vec3 col = vec3(r, g, b);

      // Subtle mood tint & gentle S-curve contrast around mid-gray
      col *= uTint;
      col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);

      // Subtle cinematic vignette (heavier at night / basement)
      float vig = 1.0 - smoothstep(0.28, 0.92, sqrt(r2) * 1.48) * uVignette;
      col *= vig;

      // Subtle luminance-weighted 35mm film grain (stronger in midtones/shadows)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float n = hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 197.0) - 0.5;
      float grainMask = mix(1.0, 0.35, clamp(luma * 1.6, 0.0, 1.0));
      col += n * uGrain * grainMask;

      // Optional PS1 ordered 4x4 Bayer dithering + 15-bit color quantization (in perceptual sRGB)
      if (uPs1Mode > 0.5) {
        vec3 srgb = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
        vec2 cell = floor(gl_FragCoord.xy * 0.5);
        float d = (bayer4x4(cell) - 0.5) / 31.0;
        srgb = floor(clamp(srgb + d, 0.0, 1.0) * 31.0 + 0.5) / 31.0;
        col = pow(srgb, vec3(2.2));
      }

      gl_FragColor = vec4(max(vec3(0.0), col), 1.0);
    }
  `,
};

export function createPostFxPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  pixelRatio: number,
): PostFxPipeline {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Subtle practical bloom (vending machine, lanterns, fluorescent tubes, torch lens)
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
    0.16,
    0.42,
    0.94,
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(TsukikageGradeShader);
  gradePass.uniforms.uResolution.value.set(width, height);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const setMood = (mood: TimeMood) => {
    if (mood === 'day') {
      gradePass.uniforms.uVignette.value = 0.22;
      gradePass.uniforms.uGrain.value = 0.02;
      gradePass.uniforms.uContrast.value = 1.02;
      gradePass.uniforms.uTint.value.setRGB(1.02, 1.0, 0.97);
      bloomPass.strength = 0.11;
      bloomPass.threshold = 0.98;
    } else if (mood === 'dusk') {
      gradePass.uniforms.uVignette.value = 0.34;
      gradePass.uniforms.uGrain.value = 0.028;
      gradePass.uniforms.uContrast.value = 1.05;
      gradePass.uniforms.uTint.value.setRGB(1.03, 0.97, 0.99);
      bloomPass.strength = 0.16;
      bloomPass.threshold = 0.9;
    } else if (mood === 'basement') {
      gradePass.uniforms.uVignette.value = 0.48;
      gradePass.uniforms.uGrain.value = 0.044;
      gradePass.uniforms.uContrast.value = 1.08;
      gradePass.uniforms.uTint.value.setRGB(0.95, 0.99, 0.98);
      bloomPass.strength = 0.18;
      bloomPass.threshold = 0.85;
    } else {
      // night
      gradePass.uniforms.uVignette.value = 0.4;
      gradePass.uniforms.uGrain.value = 0.036;
      gradePass.uniforms.uContrast.value = 1.06;
      gradePass.uniforms.uTint.value.setRGB(0.96, 0.98, 1.04);
      bloomPass.strength = 0.19;
      bloomPass.threshold = 0.88;
    }
  };

  const setPs1Mode = (enabled: boolean) => {
    gradePass.uniforms.uPs1Mode.value = enabled ? 1.0 : 0.0;
    bloomPass.enabled = !enabled;
  };

  const setQuality = (quality: 'ultra' | 'high' | 'balanced') => {
    bloomPass.enabled = quality !== 'balanced' && gradePass.uniforms.uPs1Mode.value < 0.5;
  };

  let lastW = width;
  let lastH = height;
  let lastPr = pixelRatio;

  return {
    composer,
    setSize: (w: number, h: number, pr: number) => {
      if (w === lastW && h === lastH && Math.abs(pr - lastPr) < 0.001) return;
      lastW = w;
      lastH = h;
      lastPr = pr;
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      gradePass.uniforms.uResolution.value.set(w, h);
    },
    setMood,
    setPs1Mode,
    setQuality,
    render: (elapsed: number) => {
      gradePass.uniforms.uTime.value = elapsed;
      composer.render();
    },
    dispose: () => {
      bloomPass.dispose();
      composer.dispose();
    },
  };
}
