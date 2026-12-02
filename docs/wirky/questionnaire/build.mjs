// Builds the WIRKY questionnaire PDFs (FR and EN) from questions.json.
// Usage: pnpm docs:questionnaire   (Playwright's Chromium must be installed: pnpm exec playwright install chromium)
// Poppins and the logo are read from the repository, so no network is needed.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const out = resolve(here, '..');
const data = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8'));
const logo = readFileSync(join(root, 'apps/admin/public/wirky-logo.svg'), 'utf8');
const font = (file) =>
  pathToFileURL(join(root, 'node_modules/@expo-google-fonts/poppins', file)).href;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// French typography: a no-break space before ? ! : ; » and after «, so the mark never starts a line.
const frenchSpaces = (s) => s.replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');

function html(source) {
  const fix = source.lang === 'fr' ? frenchSpaces : (s) => s;
  const doc = JSON.parse(JSON.stringify(source), (_k, v) => (typeof v === 'string' ? fix(v) : v));
  let n = 0;
  const zones = doc.zones.map((z) => {
    const first = n + 1;
    n += z.questions.length;
    return { ...z, first, last: n };
  });
  const range = (z) => (z.first === z.last ? `${z.first}` : `${z.first}–${z.last}`);
  return `<!doctype html>
<html lang="${doc.lang}"><head><meta charset="utf-8">
<style>
@font-face { font-family: Poppins; font-weight: 400; src: url(${font('400Regular/Poppins_400Regular.ttf')}); }
@font-face { font-family: Poppins; font-weight: 500; src: url(${font('500Medium/Poppins_500Medium.ttf')}); }
@font-face { font-family: Poppins; font-weight: 600; src: url(${font('600SemiBold/Poppins_600SemiBold.ttf')}); }
@font-face { font-family: Poppins; font-weight: 700; src: url(${font('700Bold/Poppins_700Bold.ttf')}); }
* { box-sizing: border-box; margin: 0; }
body { font-family: Poppins, Arial, sans-serif; color: #171717; font-size: 10pt; line-height: 1.45; }
.hero { background: #171717; color: #f5f5f5; border-radius: 14px; padding: 26px 30px; }
.hero svg { height: 30px; width: auto; display: block; margin-bottom: 18px; }
.hero h1 { font-size: 19pt; font-weight: 700; line-height: 1.2; }
.hero h1 span { color: #fdbb30; }
.hero .sub { color: rgba(255,255,255,.72); margin-top: 6px; }
.hero .meta { margin-top: 12px; color: rgba(255,255,255,.85); font-size: 10pt; display: flex; gap: 24px; }
.hero .meta b { color: #fdbb30; }
.context { background: #fdf1e1; border-radius: 12px; padding: 16px 20px; margin: 16px 0 24px; }
.context p + p { margin-top: 6px; }
h2.small { font-size: 11.5pt; font-weight: 700; margin-bottom: 8px; }
table { width: 100%; border-collapse: collapse; }
.zones th { background: #f4f4f4; color: #5f5270; font-weight: 600; font-size: 9pt; text-align: left; padding: 8px 10px; }
.zones td { padding: 6px 10px; border-bottom: 1px solid #e2e0e6; }
.zones td:first-child { font-weight: 700; width: 60px; }
.zone { margin-top: 22px; }
.zone h2 { display: flex; align-items: center; gap: 10px; font-size: 14pt; font-weight: 700; margin-bottom: 10px; break-after: avoid; }
.zone h2 .letter { width: 28px; height: 28px; border-radius: 14px; background: #fdbb30; display: inline-flex; align-items: center; justify-content: center; font-size: 10pt; }
.zone h2 .badge { background: #171717; color: #fdbb30; font-size: 8.5pt; font-weight: 600; padding: 2px 10px; border-radius: 999px; }
.q thead th { background: #171717; color: #fff; font-size: 9pt; font-weight: 600; text-align: left; padding: 8px 10px; }
.q td { padding: 9px 10px; vertical-align: top; border-bottom: 1px solid #e2e0e6; }
.q tr { break-inside: avoid; }
.q tbody tr:nth-child(even) td { background: #fafafa; }
.q .n { width: 36px; font-weight: 700; }
.q .label { width: 112px; color: #5f5270; font-size: 8.5pt; }
.q .text { width: 50%; }
.q .answer { border-left: 1px dashed #d6d3da; }
.closing { margin-top: 18px; color: #5f5270; font-size: 9.5pt; }
</style></head><body>
<div class="hero">
${logo}
<h1>WIRKY <span>Connect</span> · ${esc(doc.title)}</h1>
<p class="sub">${esc(doc.subtitle)}</p>
<p class="meta"><span><b>${n}</b> ${doc.questionsWord}</span><span><b>${zones.length}</b> ${doc.zonesWord}</span><span>${esc(doc.date)}</span></p>
</div>
<div class="context">${doc.context.map((p) => `<p>${p}</p>`).join('')}</div>
<h2 class="small">${esc(doc.zonesHeading)}</h2>
<table class="zones"><thead><tr>${doc.zonesColumns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
${zones.map((z) => `<tr><td>${z.code}</td><td>${esc(z.topic)}</td><td>${range(z)}</td><td>${z.questions.length}</td></tr>`).join('\n')}
</tbody></table>
${zones
  .map(
    (z) => `<section class="zone">
<h2><span class="letter">${z.code}</span>${esc(z.title)}${z.badge ? ` <span class="badge">${esc(z.badge)}</span>` : ''}</h2>
<table class="q"><thead><tr>${doc.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
${z.questions
  .map(
    (q, i) =>
      `<tr><td class="n">${z.first + i}</td><td class="label">${esc(z.label)}</td><td class="text">${esc(q)}</td><td class="answer"></td></tr>`,
  )
  .join('\n')}
</tbody></table></section>`,
  )
  .join('\n')}
<p class="closing">${esc(doc.closing)}</p>
</body></html>`;
}

const tmp = mkdtempSync(join(tmpdir(), 'wirky-questionnaire-'));
const browser = await chromium.launch();
try {
  for (const doc of Object.values(data)) {
    const file = join(tmp, `${doc.lang}.html`);
    writeFileSync(file, html(doc));
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({
      path: join(out, doc.file),
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-family:Arial,sans-serif;font-size:8px;color:#5f5270;width:100%;padding:0 14mm;display:flex;justify-content:space-between"><span>${esc(doc.footer)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    });
    await page.close();
    console.log(`${doc.file}: ${doc.zones.reduce((s, z) => s + z.questions.length, 0)} questions`);
  }
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
