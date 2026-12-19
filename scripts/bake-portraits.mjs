import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { CHARACTERS } from '../src/catalog.js';

const OUT = path.resolve('public/portraits');
const PAGE = 'http://127.0.0.1:5173/scripts/bake-portraits.html';
fs.mkdirSync(OUT, { recursive: true });

function modelPath(file) {
  return path.join('public/models/characters', file);
}

const jobs = CHARACTERS.map((character) => {
  const file = modelPath(character.file);
  const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
  return { ...character, size };
}).sort((a, b) => a.size - b.size);

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  protocolTimeout: 180000,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
});

let page = null;
let sinceRestart = 0;

async function openPage() {
  if (page) await page.close().catch(() => {});
  page = await browser.newPage();
  page.setDefaultTimeout(120000);
  await page.goto(PAGE, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => window.portraitReady === true, { timeout: 30000 });
  sinceRestart = 0;
}

async function renderOne(character) {
  const url = `http://127.0.0.1:5173/models/characters/${character.file.split('/').map(encodeURIComponent).join('/')}`;
  const dataUrl = await page.evaluate(async (modelUrl) => {
    return window.renderPortrait(modelUrl);
  }, url);
  if (!dataUrl?.startsWith('data:image/webp')) throw new Error('이미지가 비었습니다');
  const body = Buffer.from(dataUrl.split(',')[1], 'base64');
  if (body.length < 400) throw new Error(`이미지가 너무 작음 ${body.length}`);
  fs.writeFileSync(path.join(OUT, `${character.id}.webp`), body);
  return body.length;
}

await openPage();
let ok = 0;
let failed = 0;
for (const character of jobs) {
  if (!character.size) {
    failed += 1;
    console.log('MISSING', character.id, character.file);
    continue;
  }
  if (sinceRestart >= 12) await openPage();
  const started = Date.now();
  try {
    const bytes = await renderOne(character);
    ok += 1;
    sinceRestart += 1;
    console.log('ok', character.id, `${(bytes / 1024).toFixed(1)}KB`, `${((Date.now() - started) / 1000).toFixed(1)}s`);
  } catch (err) {
    console.log('retry', character.id, String(err?.message || err).split('\n')[0]);
    try {
      await openPage();
      const bytes = await renderOne(character);
      ok += 1;
      sinceRestart += 1;
      console.log('ok', character.id, `${(bytes / 1024).toFixed(1)}KB`, 'retry');
    } catch (again) {
      failed += 1;
      console.log('FAIL', character.id, String(again?.message || again).split('\n')[0]);
    }
  }
}

await browser.close();
console.log('done', ok, 'fail', failed, 'of', jobs.length);
if (failed) process.exitCode = 1;
