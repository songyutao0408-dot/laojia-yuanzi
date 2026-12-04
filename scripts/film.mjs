// 电影模式离线渲染（第 21 轮）：按 layout.FILM 的镜头一帧一帧渲染，再用 ffmpeg 合成视频
// 用法：
//   npm run build && node scripts/film.mjs                 渲染全部镜头 → film/laojia-film.mp4
//   node scripts/film.mjs dusk                             只渲染傍晚这个镜头 → film/dusk.mp4
//   node scripts/film.mjs --still dusk 0,5,9.9             只拍静帧（调镜头用）→ film/still-dusk-5.png
// 环境变量：FILM_W / FILM_H 画面尺寸（默认 1920 × 804，2.39:1 宽银幕），FILM_SS=2 超采样（按两倍尺寸渲染再缩小，更细腻、更慢）
// 依赖本机已装的 playwright 和 ffmpeg（不写进 package.json）
import { createRequire } from 'node:module';
import { execSync, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { preview } from 'vite';
import { FILM } from '../src/layout.js';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}

const args = process.argv.slice(2);
const stillMode = args[0] === '--still';
const names = stillMode ? [args[1]] : args.length ? args : FILM.shots.map((s) => s.id);
const stillTimes = stillMode ? (args[2] || '0,5').split(',').map(Number) : [];
const W = Number(process.env.FILM_W || 1920);
const H = Number(process.env.FILM_H || 804);
const SS = Number(process.env.FILM_SS || 1);
const OUT = 'film';
mkdirSync(OUT, { recursive: true });

const server = await preview({ preview: { port: 4174, strictPort: false } });
const base = server.resolvedUrls.local[0];
const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SS });
page.setDefaultTimeout(600000);
page.on('pageerror', (e) => console.error('pageerror:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));

async function open(name, extra = '') {
  await page.goto(`${base}?film=${name}&quality=high&music=off${extra}`, { waitUntil: 'commit', timeout: 120000 });
  await page.waitForFunction(() => window.__sceneReady === true && !!window.__film && document.getElementById('loading')?.classList.contains('done'), null, { timeout: 600000 });
}
/** 走到第 i 帧，把画布读成 PNG（同一个任务里读，不依赖 preserveDrawingBuffer） */
async function grab(i, fps) {
  const url = await page.evaluate(([i, fps]) => {
    window.__film.frame(i, fps);
    return window.__app.engine.renderer.domElement.toDataURL('image/png');
  }, [i, fps]);
  return Buffer.from(url.split(',')[1], 'base64');
}

const t0 = Date.now();
if (stillMode) {
  const name = names[0];
  await open(name, '&render=1');
  const fps = FILM.fps;
  for (let i = -8; i < 0; i++) await grab(i, fps); // 预热：阴影、环境光
  for (const t of stillTimes) {
    const png = await grab(Math.round(t * fps), fps);
    const f = `${OUT}/still-${name}-${t}.png`;
    writeFileSync(f, png);
    console.log(f, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} else {
  const clips = [];
  for (const name of names) {
    const shot = FILM.shots.find((s) => s.id === name);
    if (!shot) throw new Error(`没有这个镜头：${name}`);
    const dir = `${OUT}/frames-${name}`;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await open(name, '&render=1');
    const fps = FILM.fps;
    const n = Math.round(shot.duration * fps);
    for (let i = -8; i < 0; i++) await grab(i, fps);
    for (let i = 0; i < n; i++) {
      writeFileSync(`${dir}/${String(i).padStart(4, '0')}.png`, await grab(i, fps));
      if (i % 24 === 0) console.log(`${name} ${i}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    const clip = `${OUT}/${name}.mp4`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${dir}/%04d.png`, '-vf', `scale=${W}:${H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', clip]);
    clips.push(clip);
    console.log('→', clip);
  }
  // 全部镜头：首尾相接（每个镜头自己已经淡入淡出），配上背景音乐，结尾音乐淡出
  if (clips.length > 1) {
    const list = `${OUT}/clips.txt`;
    writeFileSync(list, clips.map((c) => `file '${path.basename(c)}'`).join('\n'));
    const total = FILM.shots.filter((s) => names.includes(s.id)).reduce((a, s) => a + s.duration, 0);
    const music = 'src/audio/bgm.mp3';
    const out = `${OUT}/laojia-film.mp4`;
    const a = existsSync(music) ? ['-i', music, '-filter_complex', `[1:a]afade=t=in:d=1,afade=t=out:st=${total - 2.5}:d=2.5[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '160k', '-shortest'] : [];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, ...a, '-c:v', 'copy', out]);
    console.log('→', out);
  }
}
await browser.close();
server.httpServer.close();
console.log(`用时 ${((Date.now() - t0) / 1000).toFixed(0)} s`);
