/** Capture live desktop and mobile UI evidence; start the frontend and backend first.
 * Run from frontend: node scripts/visual-preflight.js
 * VISUAL_BASE_URL overrides http://127.0.0.1:4173.
 */
import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const baseURL = process.env.VISUAL_BASE_URL || 'http://127.0.0.1:4173';
const outputRoot = join(root, 'visual-preflight-output');
await mkdir(outputRoot, { recursive: true });
const output = await mkdtemp(join(outputRoot, 'capture-'));
const browser = await chromium.launch({ channel: 'chromium' });

try {
  for (const [device, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } })) {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      for (const [name, path, ready] of [
        ['overview', '/', 'text=Stored applications'],
        ['intake', '/demand/intake', 'text=Submit intake'],
        ['unknown', '/unknown', 'text=Workspace unavailable'],
      ]) {
        await page.goto(new URL(path, baseURL).href, { waitUntil: 'domcontentloaded' });
        await page.locator(ready).first().waitFor({ state: 'visible' });
        await page.evaluate(() => document.fonts.ready);
        let accessibility;
        if (page.accessibility && typeof page.accessibility.snapshot === 'function') {
          accessibility = await page.accessibility.snapshot();
        } else if (typeof page.locator('body').ariaSnapshot === 'function') {
          accessibility = await page.locator('body').ariaSnapshot();
        } else {
          accessibility = 'Accessibility snapshot API unavailable in this Playwright version.';
        }
        const visual = await page.evaluate(() => {
          const styles = {};
          for (const selector of ['body', 'main', 'h1', 'h2', 'button', 'a', 'input']) {
            const element = document.querySelector(selector);
            if (!element) continue;
            const css = getComputedStyle(element);
            styles[selector] = Object.fromEntries(['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'color', 'backgroundColor', 'display', 'width', 'margin', 'padding'].map((property) => [property, css[property]]));
          }
          return {
            viewport: { width: innerWidth, height: innerHeight },
            overflow: { documentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth, hasHorizontalOverflow: document.documentElement.scrollWidth > innerWidth },
            fonts: { status: document.fonts.status, faces: [...document.fonts].map((font) => ({ family: font.family, weight: font.weight, style: font.style, status: font.status })) },
            styles,
          };
        });
        const prefix = join(output, `${device}-${name}`);
        await writeFile(`${prefix}.txt`, `URL: ${page.url()}\n\nACCESSIBILITY\n${typeof accessibility === 'string' ? accessibility : JSON.stringify(accessibility, null, 2)}\n\nCOMPUTED STYLES, FONTS AND OVERFLOW\n${JSON.stringify(visual, null, 2)}\n`);
        await writeFile(`${prefix}.html`, await page.content());
        await page.screenshot({ path: `${prefix}.png`, fullPage: true });
      }
    } finally {
      await context.close();
    }
  }
  console.log(`Visual preflight evidence written to ${output}`);
} finally {
  await browser.close();
}
