/** Capture public product media without account credentials or production mutations. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const modulePath = process.env.OTP_QA_PLAYWRIGHT_MODULE;
if (!modulePath) throw new Error('Set OTP_QA_PLAYWRIGHT_MODULE to an installed playwright-core entry point.');
const base = process.env.README_CAPTURE_BASE || 'https://min-shakthi.vercel.app';
const output = path.resolve('docs/media/readme');
const recordings = path.resolve('test-results/readme-recording');
await fs.mkdir(output,{ recursive:true }); await fs.mkdir(recordings,{ recursive:true });
const { chromium } = await import(pathToFileURL(modulePath).href);
const browser = await chromium.launch({
  executablePath:process.env.OTP_QA_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless:true,args:['--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({
  viewport:{ width:1440,height:1000 },deviceScaleFactor:1,reducedMotion:'no-preference',
  recordVideo:{ dir:recordings,size:{ width:1440,height:1000 } },
});
const page = await context.newPage();
page.setDefaultTimeout(60000);
const started = Date.now();
const video = page.video();
let startSeconds;
let durationSeconds;
let confirmedDrags = 0;
try {
  await page.goto(base,{ waitUntil:'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('.silk-sheet')?.getAttribute('data-webgl-active') === 'true');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  console.log('Public hero loaded with WebGL active.');
  const hero = await page.locator('.silk-studio-stage').boundingBox();
  assert(hero,'Hero must be visible');
  // Capture a frame directly: the animated cloth is intentionally never stable.
  await page.screenshot({ path:path.join(output,'landing-desktop.png'),clip:{ x:0,y:0,width:1440,height:Math.min(1000,hero.height) } });
  startSeconds = (Date.now()-started)/1000;
  await page.waitForTimeout(1000);
  async function drag(points) {
    let grabbed = false;
    for (const [x,y] of [[640,330],[800,430],[450,410]]) {
      await page.mouse.move(x,y); await page.mouse.down();
      await page.waitForTimeout(150);
      grabbed = await page.locator('.silk-studio-stage').getAttribute('data-dragging') === 'true';
      if (grabbed) break;
      await page.mouse.up();
    }
    assert(grabbed,'The recording must demonstrate a real cloth grab');
    ++confirmedDrags;
    for (const [x,y] of points) {
      await page.mouse.move(x,y,{ steps:4 }); await page.waitForTimeout(450);
    }
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('.silk-studio-stage')?.getAttribute('data-dragging') === 'false');
    await page.mouse.move(1220,850);
    await page.waitForTimeout(3500);
    console.log(`Cloth drag and release ${confirmedDrags} recorded.`);
  }
  await drag([[720,410],[870,555],[950,640]]);
  await drag([[470,440],[300,530],[390,650]]);
  await page.waitForTimeout(1500);
  durationSeconds = (Date.now()-started)/1000-startSeconds;
} finally { await context.close(); await browser.close(); }
assert.equal(confirmedDrags,2);
const source = await video.path();
function ffmpeg(args) {
  const result = spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{ encoding:'utf8',windowsHide:true });
  if (result.status !== 0) throw new Error(`Video conversion failed: ${result.stderr || result.error?.message}`);
}
const mp4 = path.join(output,'silk-cloth-demo.mp4');
ffmpeg(['-ss',String(startSeconds),'-i',source,'-t',String(durationSeconds),'-an','-vf','fps=24','-c:v','libx264','-preset','fast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',mp4]);
ffmpeg(['-ss','0.5','-t','7','-i',mp4,'-filter_complex','fps=8,scale=560:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',path.join(output,'silk-cloth-preview.gif')]);
await fs.writeFile(path.join(output,'capture.json'),JSON.stringify({
  source:base,viewport:{ width:1440,height:1000 },confirmedDrags,durationSeconds,
  motion:'Real WebGL pointer dragging and release; simulation source and timing unchanged',
  video:'silk-cloth-demo.mp4',preview:'silk-cloth-preview.gif',
},null,2)+'\n');
console.log(JSON.stringify({ confirmedDrags,durationSeconds,output,videoBytes:(await fs.stat(mp4)).size }));
