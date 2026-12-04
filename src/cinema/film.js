import * as THREE from 'three';
import { FILM } from '../layout.js';

/**
 * 电影模式（第 21 轮）：?film=dusk|night|all
 * - 接管相机，按 layout.FILM 里每个镜头的关键帧慢慢移动；all = 几个镜头依次放，中间淡出淡入，循环
 * - 隐藏界面；后期加泛光、调色、暗角、颗粒、宽银幕黑边（lighting/postfx.js 的 film 选项）
 * - 阴影贴图加大到 4096，阴影范围收紧到院子
 * - &ft=秒：停在这个时刻（看静帧、调镜头用）
 * - &render=1：离线逐帧渲染（scripts/film.mjs 用）。把 performance.now 换成可控的“虚拟时钟”，
 *   停掉自动循环，脚本每次调 __film.frame(i) 走一帧、截一张图；所有按真实时间走的动画（叶子、炊烟、秋千、人）都跟着虚拟时钟，帧与帧之间严格等间隔
 */
export function createFilm({ engine, lighting, postfx, scene, hooks }, which, opts = {}) {
  const shots = which === 'all' ? FILM.shots : FILM.shots.filter((s) => s.id === which);
  if (!shots.length) return null;
  const { camera } = engine;
  document.body.classList.add('film');

  // 阴影：加大贴图、收紧范围（院子 15 × 18 m）
  const sun = lighting.sun;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -13; sc.right = 13; sc.top = 13; sc.bottom = -13;
  sc.updateProjectionMatrix();
  sun.shadow.radius = 2;
  sun.shadow.map?.dispose();
  sun.shadow.map = null;

  // 虚拟时钟
  const realNow = performance.now.bind(performance);
  let virtual = null;
  if (opts.render) {
    performance.now = () => virtual ?? realNow();
    engine.pause();
  }

  const curves = shots.map((s) => ({
    pos: new THREE.CatmullRomCurve3(s.keys.map((k) => new THREE.Vector3(...k.pos)), false, 'centripetal'),
    look: new THREE.CatmullRomCurve3(s.keys.map((k) => new THREE.Vector3(...k.look)), false, 'centripetal'),
  }));
  const FADE = 0.8; // 淡入淡出秒数
  const total = shots.reduce((a, s) => a + s.duration, 0);
  let active = -1;
  const look = new THREE.Vector3();

  function applyShot(i) {
    const s = shots[i];
    active = i;
    lighting.setTime(s.time);
    if (s.fog) {
      scene.fog.near = s.fog.near;
      scene.fog.far = s.fog.far;
    }
    if (postfx.bloom && s.bloom) [postfx.bloom.strength, postfx.bloom.radius, postfx.bloom.threshold] = s.bloom;
    const night = s.time > 2.5;
    if (postfx.grade) {
      const u = postfx.grade.uniforms;
      u.lift.value.set(...(night ? [-0.006, 0.0, 0.022] : [0.03, 0.014, -0.004]));
      u.gain.value.set(...(night ? [1.04, 1.0, 0.98] : [1.03, 1.0, 0.95]));
      u.saturation.value = night ? 0.95 : 1.06;
    }
    hooks.setLamp?.(!!s.lamp);
    hooks.setTV?.(!!s.tv);
    for (const name of ['father', 'mother', 'boys']) {
      const o = scene.getObjectByName(name);
      if (o) o.visible = !s.hide?.includes(name);
    }
    camera.fov = s.fov ?? 40;
    camera.updateProjectionMatrix();
  }

  /** 镜头内时刻 → 相机 */
  function place(i, t) {
    const s = shots[i];
    const u = THREE.MathUtils.clamp(t / s.duration, 0, 1);
    const e = u - Math.sin(2 * Math.PI * u) / (2 * Math.PI) * 0.6; // 两头缓一点，但中间别停
    curves[i].pos.getPoint(e, camera.position);
    curves[i].look.getPoint(e, look);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    if (postfx.grade) {
      const f = Math.min(1, t / FADE, (s.duration - t) / FADE);
      postfx.grade.uniforms.fade.value = shots.length > 1 || opts.render ? THREE.MathUtils.smoothstep(f, 0, 1) : 1;
    }
  }

  /** 整条片子的时刻 → 哪个镜头的第几秒 */
  function locate(T) {
    let t = ((T % total) + total) % total;
    for (let i = 0; i < shots.length; i++) {
      if (t < shots[i].duration || i === shots.length - 1) return [i, Math.min(t, shots[i].duration)];
      t -= shots[i].duration;
    }
    return [0, 0];
  }

  let start = realNow();
  const freeze = opts.ft != null ? Number(opts.ft) : null;
  function update() {
    const T = freeze ?? (opts.render ? (virtual - base) / 1000 : (realNow() - start) / 1000);
    const [i, t] = locate(T);
    if (i !== active) applyShot(i);
    place(i, t);
    if (postfx.grade) postfx.grade.uniforms.time.value = T;
  }
  // 相机要在 views.update 之后再摆（main.js 里 film 的 update 最后注册）
  engine.onUpdate(update);

  const base = realNow();
  applyShot(0);
  return {
    shots,
    total,
    update,
    /** 离线渲染：走到第 i 帧（fps 帧每秒），返回这帧在片子里的时刻 */
    frame(i, fps = FILM.fps) {
      virtual = base + (i * 1000) / fps;
      engine.step();
      return (virtual - base) / 1000;
    },
    restart() {
      start = realNow();
    },
  };
}
