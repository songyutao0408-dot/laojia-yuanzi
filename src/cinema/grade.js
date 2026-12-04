import * as THREE from 'three';

/**
 * 电影模式的调色（在 OutputPass 之后，sRGB 空间）：
 * - 轻微 S 曲线加对比、饱和度微调
 * - 分离色调：暗部往 lift 颜色偏（傍晚偏暖褐、夜里偏蓝），亮部乘 gain
 * - 暗角、胶片颗粒（每帧变）
 * - 宽银幕黑边（bars = 目标画幅，比如 2.39；画面本身已经是这个比例时不出黑边）
 * - fade：0 全黑 → 1 正常（镜头之间淡入淡出）
 */
export const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    aspect: { value: 16 / 9 },
    bars: { value: 2.39 },
    contrast: { value: 0.18 },
    saturation: { value: 1.04 },
    lift: { value: new THREE.Vector3(0.025, 0.012, -0.004) },
    gain: { value: new THREE.Vector3(1.02, 1.0, 0.96) },
    vignette: { value: 0.32 },
    grain: { value: 0.035 },
    fade: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, aspect, bars, contrast, saturation, vignette, grain, fade;
    uniform vec3 lift, gain;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, saturation);
      c += lift * (1.0 - l) * (1.0 - l);
      c *= mix(vec3(1.0), gain, l);
      vec2 d = vUv - 0.5;
      d.x *= aspect / 1.6;
      c *= 1.0 - vignette * smoothstep(0.25, 0.85, length(d));
      float n = hash(vUv * vec2(1931.0, 1171.0) + fract(time * 7.13)) - 0.5;
      c += n * grain * (1.0 - l * 0.6);
      // 宽银幕黑边：画面比目标画幅“高”时，上下各裁一条
      float h = clamp(aspect / bars, 0.0, 1.0);
      float y = abs(vUv.y - 0.5) * 2.0;
      c *= step(y, h);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0) * fade, 1.0);
    }`,
};
