// E2E móvil con Chrome headless: flujos reales + capturas. Uso: node tools/e2e.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
let puppeteer;
for (const p of ['puppeteer-core', '/tmp/pwshot/node_modules/puppeteer-core', '/workspace/node_modules/puppeteer-core']) { try { puppeteer = require(p); break; } catch (e) {} }
if (!puppeteer) throw new Error('Falta puppeteer-core');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'review'); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { s.writeHead(404); return s.end('404'); } s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); }).listen(0);
const BASE = `http://localhost:${srv.address().port}/`; // localhost = contexto seguro (getUserMedia)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/openfoodfacts|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
const click = async (sel) => { await page.waitForSelector(sel, { visible: true }); await page.click(sel); await sleep(120); };
const txt = (sel) => page.$eval(sel, (e) => e.textContent);
const results = [];
const ok = (n, c) => { results.push([n, !!c]); console.log(c ? '  ✓' : '  ✗', n); };

await page.goto(BASE + 'index.html', { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'load' });
await page.waitForSelector('.promo');
ok('Vecino: feed con promos Hoy y Esta semana', (await page.$$eval('.sec', (s) => s.map((x) => x.textContent)).then((a) => a.some((t) => t.includes('Hoy')) && a.some((t) => t.includes('Esta semana')))));
ok('Vecino: etiqueta "Datos de ejemplo" visible', (await page.$$eval('.tag.ej', (e) => e.length)) >= 8);
// filtros / búsqueda / favoritos
await click('[data-cat="lacteos"]'); ok('Filtro Lácteos', (await page.$$eval('.promo', (e) => e.length)) >= 1 && (await page.$$eval('.promo .prod', (e) => e.every((x) => /Leche/.test(x.textContent)))));
await click('[data-cat="todo"]'); await page.type('#q', 'pan'); ok('Búsqueda "pan"', (await page.$$eval('.promo', (e) => e.length)) >= 1);
await page.$eval('#q', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); });
await click('.fav'); ok('Favorito', (await page.$$eval('.fav.on', (e) => e.length)) === 1);
await click('[data-scope="fav"]'); ok('Filtro favoritas', (await page.$$eval('.promo', (e) => e.length)) === 1); await click('[data-scope="all"]');
// WhatsApp (solo vista previa)
await page.evaluate(() => { window.__opened = 0; window.open = () => { window.__opened++; }; });
await click('.ask'); await page.waitForSelector('#waSheet:not([hidden])');
ok('WhatsApp: vista previa con mensaje y sin envío automático', (await page.$eval('#waText', (e) => e.value)).includes('Quiero apartar') && (await page.evaluate(() => window.__opened)) === 0 && (await page.$eval('#waOpen', (a) => a.href)).startsWith('https://wa.me/'));
await click('#waPlus'); await click('#waMode [data-mode="pedir"]'); ok('WhatsApp: cantidad y modo', (await page.$eval('#waText', (e) => e.value)).includes('2 ×') && (await page.$eval('#waText', (e) => e.value)).includes('domicilio'));
await click('#waClose');
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
await page.setViewport({ width: 390, height: 2400, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(300);
await page.screenshot({ path: path.join(out, 'vecino_promos.png') });
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

// ---- Tendero
await click('#roleTendero'); await page.waitForSelector('#view-tendero:not([hidden])');
// cámara: abrir getUserMedia falso
await click('#openCam'); await click('#camStart'); await sleep(900);
ok('Cámara: getUserMedia abre el stream (environment)', await page.evaluate(() => !!document.getElementById('camVideo').srcObject) && !(await page.$eval('#camSnap', (b) => b.disabled)));
ok('Cámara: aviso sobre lectura de códigos', (await txt('#camStatus')).length > 10);
await click('#camSnap'); await sleep(600);
ok('Foto desde la cámara adjunta + lectura visual visible', !(await page.$eval('#camResult', (e) => e.hidden)) && !(await page.$eval('#rVisual', (e) => e.hidden)) && (await page.$eval('#rThumb img', (i) => i.src.startsWith('data:image'))));
await click('#camStart'); // apagar
// escaneo demo (catálogo local)
await click('#demoScan'); await sleep(400);
ok('Escaneo demo: nombre, categoría, precio rellenados', (await page.$eval('#rName', (e) => e.value)).includes('Leche') && (await page.$eval('#rCat', (e) => e.value)) === 'lacteos' && Number(await page.$eval('#rPrice', (e) => e.value)) === 4600 && (await txt('#rSource')).includes('demo'));
// foto demo (tomate)
await click('#demoPhoto'); await sleep(400);
ok('Foto demo: lectura visual sugiere Tomate chonto y prellena', (await page.$eval('#rName', (e) => e.value)).includes('Tomate') && (await page.$eval('#rCat', (e) => e.value)) === 'frutas' && (await page.$eval('#rThumb img', (i) => i.src.startsWith('data:image'))));
await click('#rAdd'); await sleep(200);
ok('Agregar a catálogo guarda foto', await page.evaluate(() => { const i = JSON.parse(localStorage.getItem('mitienda.v1')).inventory[0]; return i.name.includes('Tomate') && i.photo.startsWith('data:image'); }));
// archivo (input capture) con la foto del tomate
const tomatoB64 = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 220; const x = c.getContext('2d'); x.fillStyle = '#f1e8d8'; x.fillRect(0, 0, 300, 220); x.fillStyle = 'hsl(30,75%,52%)'; x.beginPath(); x.ellipse(150, 120, 80, 70, 0, 0, 7); x.fill(); return c.toDataURL('image/png').split(',')[1]; });
fs.writeFileSync('/tmp/mtb_mango.png', Buffer.from(tomatoB64, 'base64'));
const fi = await page.$('#camFile'); await fi.uploadFile('/tmp/mtb_mango.png'); await sleep(800);
ok('Input file capture=environment: foto adjunta y sugerencia de color naranja (mango/cebolla)', !(await page.$eval('#rVisual', (e) => e.hidden)) && /Mango|Cebolla|Pan|Papa/.test(await txt('#rVisualChips')));
ok('input file tiene capture=environment', await page.$eval('#camFile', (e) => e.getAttribute('capture') === 'environment' && e.accept === 'image/*'));
// código manual: inválido y real en Open Food Facts (puede no haber internet)
await page.$eval('#codeInput', (e) => { e.value = ''; }); await page.type('#codeInput', '1234567890123'); await click('#codeGo'); await sleep(300);
ok('Código inválido: mensaje claro', /verificación|no pasa/i.test(await txt('#camStatus')));
await page.$eval('#codeInput', (e) => { e.value = ''; }); await page.type('#codeInput', '3017620422003'); await click('#codeGo'); await sleep(5500);
const offRes = { src: await txt('#rSource'), name: await page.$eval('#rName', (e) => e.value) };
console.log('   Open Food Facts real →', JSON.stringify(offRes));
// código local manual → agregar y crear promo
await page.$eval('#codeInput', (e) => { e.value = ''; });
const arroz = await page.evaluate(() => window.__app && true); 
await click('#demoScan'); await sleep(300); // 2.º demo = Arroz Diana
ok('Demo avanza al siguiente producto', (await page.$eval('#rName', (e) => e.value)).includes('Arroz'));
await click('#rAddPromo'); await sleep(600);
ok('Agregar y crear promo: llena el generador', (await page.$eval('#fName', (e) => e.value)).includes('Arroz') && Number(await page.$eval('#fPrice', (e) => e.value)) === 3200 && (await page.$$eval('.opt', (e) => e.length)) === 3);
// IA: elegir meta vencer con tomate desde inventario
await click('[data-inv="1"]'); // Tomate con foto (Arroz quedó primero)
await click('[data-goal="vencer"]'); await sleep(200);
ok('Generador: tomate con foto adjunta', await page.$eval('#formPhotoImg', (i) => i.src.startsWith('data:image')) && (await page.$$eval('.opt', (e) => e.length)) === 3 && (await page.$$eval('.opt .chk.ok', (e) => e.length)) === 3);
await page.evaluate(() => window.scrollTo(0, 0));
await page.evaluate(() => document.getElementById('options').scrollIntoView());
await sleep(300);
// captura: arriba formulario con foto y opciones
await sleep(3500); // que se vaya el aviso
await page.setViewport({ width: 390, height: 1700, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(300);
await page.evaluate(() => { const el = document.getElementById('promoForm'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 215); });
await sleep(250);
await page.screenshot({ path: path.join(out, 'tendero_ia.png') });
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.evaluate(() => window.scrollTo(0, 0)); await sleep(150);
await page.screenshot({ path: path.join(out, 'tendero_camara_form.png') });
// publicar → vecino
await page.evaluate(() => document.querySelector('.opt [data-publish]').scrollIntoView({ block: 'center' }));
await click('.opt.rec [data-publish]'); await sleep(200);
await click('#roleVecino'); await sleep(250);
ok('Publicar en Tendero → aparece al instante en Vecino con foto y sin etiqueta de ejemplo', await page.evaluate(() => { const c = document.querySelector('.promo .tag.live'); return !!c && !!c.closest('.promo').querySelector('img') && c.closest('.promo').querySelector('.prod').textContent.includes('Tomate'); }));
// plan semanal
await click('#roleTendero'); await click('[data-tab="plan"]');
ok('Plan semanal: 7 días', (await page.$$eval('.day', (e) => e.length)) === 7);
await click('[data-type="fruver"]'); await click('.day.today [data-activate]'); await sleep(200);
ok('Plan: activar hoy publica', await page.evaluate(() => JSON.parse(localStorage.getItem('mitienda.v1')).promos.some((p) => p.id.startsWith('plan-fruver'))));
await click('.day [data-edit]'); await sleep(300);
ok('Plan: editar abre el creador con el producto', (await page.$eval('#fName', (e) => e.value)).length > 3 && !(await page.$eval('#tab-crear', (e) => e.hidden)));
// mi tienda
await click('[data-tab="tienda"]'); ok('Mi tienda: catálogo y promos listados', (await page.$$eval('#invList .inv', (e) => e.length)) >= 2 && (await page.$$eval('#myPromos .inv', (e) => e.length)) >= 2);
// scroll horizontal
ok('Sin desbordamiento horizontal en móvil', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
ok('Sin errores de consola/JS', errors.length === 0);
if (errors.length) console.log(errors);
await browser.close(); srv.close();
const bad = results.filter((r) => !r[1]); console.log(`\nE2E: ${results.length - bad.length}/${results.length} OK`); process.exit(bad.length ? 1 : 0);
