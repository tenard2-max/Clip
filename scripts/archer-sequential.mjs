/**
 * 한 페이지에서 캐릭터를 연속으로 불러 활쟁이에 세 번 들어간다.
 * 실행: node scripts/archer-sequential.mjs
 * (playwright 가 없으면 /tmp/pw 의 node_modules 를 NODE_PATH 로 넘긴다)
 */
import { chromium, devices } from 'playwright';

const base = process.env.ARCHER_URL || 'http://127.0.0.1:4173/';
const ids = ['q_elf', 'q_wizard', 'v_captain', 'nasa_astro', 'hf_f10', 'q_elf'];

async function openLobby(page) {
  const open = await page.evaluate(() => !document.querySelector('#archerLobby').hidden);
  if (!open) {
    await page.locator('#btnArcher').click({ force: true });
    await page.waitForSelector('#archerLobby:not([hidden])', { timeout: 10000 });
  }
}

async function leaveGame(page) {
  if (!(await page.evaluate(() => document.body.classList.contains('archer-mode')))) return;
  await page.evaluate(() => {
    document.querySelector('#btnArcherExit')?.click();
  });
  await page.waitForFunction(() => !document.body.classList.contains('archer-mode'), null, { timeout: 10000 });
}

async function loadArcher(page, id) {
  await openLobby(page);
  await page.evaluate((cid) => document.querySelector(`[data-archer-char="${cid}"]`).click(), id);
  await page.locator('#btnArcherStart').click({ force: true });
  const result = await page
    .waitForFunction(
      (cid) => {
        const game = window.__armory?.archer;
        const err = document.querySelector('#archerLobbyError');
        if (err && !err.hidden && err.textContent) return { ok: false, reason: err.textContent };
        if (game?.active && game.placeholder === false && game.loadedCharacterId === cid) {
          let verts = 0;
          game.avatar?.traverse?.((obj) => {
            if (obj.isMesh) verts += obj.geometry?.attributes?.position?.count || 0;
          });
          return { ok: verts > 0, verts, avatar: game.avatar?.name || '' };
        }
        return false;
      },
      id,
      { timeout: 90000 },
    )
    .then((handle) => handle.jsonValue());
  if (!result.ok) throw new Error(`${id} 로드 실패: ${result.reason || '모델 없음'}`);
  await leaveGame(page);
  return result;
}

async function loadForge(page, id) {
  await page.evaluate((cid) => document.querySelector(`.char-btn[data-id="${cid}"]`).click(), id);
  const result = await page
    .waitForFunction(
      (cid) => {
        const status = document.querySelector('#status')?.textContent || '';
        if (status.includes('못했습니다') || status.includes('실패')) return { ok: false, status };
        if (window.__armory?.equip?.characterId === cid && /준비됨|완료/.test(status)) {
          let verts = 0;
          window.__armory.equip.root?.traverse?.((obj) => {
            if (obj.isMesh) verts += obj.geometry?.attributes?.position?.count || 0;
          });
          return { ok: verts > 0, verts, status };
        }
        return false;
      },
      id,
      { timeout: 90000 },
    )
    .then((handle) => handle.jsonValue());
  if (!result.ok) throw new Error(`${id} 대장간 실패: ${result.status || ''}`);
  return result;
}

async function runViewport(browser, name, contextOptions) {
  const page = await (await browser.newContext(contextOptions)).newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => /준비됨|완료/.test(document.querySelector('#status')?.textContent || ''), null, {
    timeout: 90000,
  });
  const rounds = [];
  for (let round = 0; round < 3; round += 1) {
    const id = ids[round % ids.length];
    rounds.push({ round, ...(await loadArcher(page, id)) });
  }
  for (const id of ids) rounds.push(await loadArcher(page, id));
  await loadForge(page, 'q_wizard');
  await loadForge(page, 'q_elf');
  await loadForge(page, 'nasa_astro');
  const fatal = errors.filter((item) => !item.includes('favicon'));
  console.log(name, JSON.stringify({ rounds: rounds.length, fatal: fatal.slice(0, 6) }));
  await page.close();
  if (fatal.length) throw new Error(`${name} 페이지 오류: ${fatal[0]}`);
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--disable-dev-shm-usage'],
});
await runViewport(browser, 'desktop', { viewport: { width: 1280, height: 800 } });
await runViewport(browser, 'pixel', { ...devices['Pixel 5'] });
await browser.close();
console.log('sequential ok');
