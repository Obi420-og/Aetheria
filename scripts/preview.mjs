// Aetheria — capture README/preview screenshots with the locally installed
// Chrome plus the lightweight playwright-core driver (no bundled browser).
// Usage: node scripts/preview.mjs
// Override the browser with CHROME_PATH=/path/to/chrome. Uses debug query flags
// (?demo=1 / ?scene= / ?autoplay=1) which are inert unless explicitly passed.

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'preview');
mkdirSync(OUT, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || null;
}

const executablePath = findChrome();
if (!executablePath) {
  console.error('No Chrome/Chromium found. Set CHROME_PATH and retry.');
  process.exit(1);
}

const { server, url } = await startServer(0);
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'],
});

let errors = 0;
async function openPage(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('pageerror', (err) => {
    errors++;
    console.error('PAGE ERROR:', err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors++;
      console.error('CONSOLE ERROR:', msg.text());
    }
  });
  await page.goto(`${url}${query}`, { waitUntil: 'load' });
  return page;
}

async function shot(page, name, wait = 1300) {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: join(OUT, name) });
  console.log(`wrote preview/${name}`);
}

// Main menu.
let page = await openPage('?demo=1&scene=menu');
await shot(page, 'menu.png', 1500);
await page.close();

// Route select.
page = await openPage('?demo=1&scene=levels');
await shot(page, 'levels.png');
await page.close();

// Garage.
page = await openPage('?demo=1&scene=garage');
await shot(page, 'garage.png');
await page.close();

// Gameplay — demo vehicle + autopilot, after a short clip has been driven.
page = await openPage('?demo=1&scene=play&level=cinder_flats&autoplay=1');
await page.waitForTimeout(700);
await page.mouse.click(640, 400); // gesture: unlock audio (and the test driver)
await shot(page, 'play.png', 4200);
await page.close();

// Results — fresh save, teleport near the gate so the first-clear flow triggers.
page = await openPage('?fresh=1&scene=play&level=cinder_flats');
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const s = window.__aetheria.engine.scene;
  s.world.vehicle.x = s.world.finishX - 3;
  s.world.vehicle.y = s.level.terrain.heightAt(s.world.vehicle.x) + 1.2;
  s.world.vehicle.vx = 25;
  s.world.vehicle.vy = 2;
});
await shot(page, 'results.png', 3200);
await page.close();

// Systems Lab and Settings.
page = await openPage('?scene=lab');
await shot(page, 'lab.png');
await page.close();
page = await openPage('?scene=settings');
await shot(page, 'settings.png');
await page.close();

await browser.close();
server.close();
if (errors) {
  console.error(`${errors} browser error(s) during preview capture`);
  process.exitCode = 1;
} else {
  console.log('Preview screenshots captured.');
}
