// Renders the demo illustrations (prisma/seed-assets/src/*.svg) to PNG for the seed. Run after editing an SVG:
//   node apps/api/scripts/render-seed-illustrations.mjs
// The PNGs are committed: the seed only reads them. Illustrations only, never photos of real people.
import { chromium } from 'playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'seed-assets');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
for (const file of readdirSync(join(dir, 'src')).filter((f) => f.endsWith('.svg'))) {
  const svg = readFileSync(join(dir, 'src', file), 'utf8');
  await page.setContent(
    `<html><body style="margin:0">${svg.replace('<svg ', '<svg width="1200" height="675" ')}</body></html>`,
  );
  await page.screenshot({
    path: join(dir, file.replace(/\.svg$/, '.png')),
    clip: { x: 0, y: 0, width: 1200, height: 675 },
  });
  console.log('rendered', file);
}
await browser.close();
