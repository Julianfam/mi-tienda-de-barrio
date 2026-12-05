// Pruebas de Mi tienda de barrio: margen, generador, perecederos, códigos de barras, catálogo, foto e integridad del build.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as E from '../js/engine.js';
import * as C from '../js/catalog.js';
import * as L from '../js/lookup.js';
import { createStore } from '../js/store.js';
import { buildSeedPromos } from '../js/seed.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0; const fails = [];
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fails.push(name); console.log('  ✗', name, '\n     ', e.message); }
}
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
// Martes 1 dic 2026, 5:20 pm (hora local de la máquina)
const NOW = new Date(2026, 11, 1, 17, 20).getTime();

console.log('— Margen y costo —');
await t('marginPct básico', () => { assert.equal(E.marginPct(1000, 800), 20); assert.equal(E.marginPct(4600, 3588), 22); assert.equal(E.marginPct(0, 5), 0); });
await t('margen negativo cuando se vende bajo costo', () => assert.ok(E.marginPct(800, 1000) < 0));
await t('defaultCost usa fracción por categoría y es menor al precio', () => {
  for (const c of ['frutas', 'panaderia', 'despensa', 'lacteos', 'combos']) { const k = E.defaultCost(10000, c); assert.ok(k > 0 && k < 10000, c); }
  assert.equal(E.defaultCost(10000, 'frutas'), 6800);
});
await t('floorPrice deja al menos el margen mínimo', () => {
  for (const cost of [333, 1000, 2790, 8123]) for (const u of [1, 2, 3]) { const p = E.floorPrice(cost, u); assert.ok(E.marginPct(p, cost * u) >= E.MIN_MARGIN, `${cost}x${u}`); assert.equal(p % 50, 0); }
});
await t('cop formatea pesos colombianos', () => { assert.equal(E.cop(4600), '$4.600'); assert.equal(E.cop(1234567), '$1.234.567'); assert.equal(E.cop(-850), '-$850'); });

console.log('— Perecedero vs normal —');
await t('categorías perecederas', () => {
  assert.ok(E.isPerishable('frutas')); assert.ok(E.isPerishable('panaderia')); assert.ok(E.isPerishable('lacteos'));
  assert.ok(!E.isPerishable('despensa')); assert.ok(!E.isPerishable('despensa', false)); assert.ok(E.isPerishable('despensa', true));
});
await t('producto normal: ninguna opción baja del costo ni del margen mínimo, aunque pidan liquidar', () => {
  const r = E.generatePromos({ name: 'Arroz', category: 'despensa', price: 3200, cost: 2700, goal: 'vencer', liquidate: true, now: NOW });
  assert.equal(r.liquidate, false);
  for (const o of r.options) { assert.ok(!o.liquidation); assert.ok(o.promoPrice >= o.packCost, o.key); assert.ok(o.marginPct >= E.MIN_MARGIN || o.noRoom, o.key); }
});
await t('perecedero sin liquidar sigue protegido', () => {
  const r = E.generatePromos({ name: 'Tomate', category: 'frutas', price: 4800, cost: 3000, goal: 'vencer', liquidate: false, now: NOW });
  for (const o of r.options) { assert.ok(!o.liquidation); assert.ok(o.marginPct >= E.MIN_MARGIN, `${o.key} ${o.marginPct}`); }
});
await t('perecedero + vencer + liquidar: opción explícita con pérdida controlada (≥85% del costo)', () => {
  const r = E.generatePromos({ name: 'Tomate', category: 'frutas', price: 4800, cost: 3600, goal: 'vencer', liquidate: true, now: NOW });
  assert.equal(r.liquidate, true);
  const liq = r.options.filter((o) => o.liquidation); assert.equal(liq.length, 1);
  const o = liq[0]; assert.ok(o.profitPerPack < 0 && o.marginPct < 0); assert.ok(o.promoPrice >= o.packCost * E.LIQUIDATION_RECOVERY - 50); assert.ok(o.promoPrice < o.regularTotal);
  // las otras dos siguen protegidas
  r.options.filter((x) => !x.liquidation).forEach((x) => assert.ok(x.marginPct >= E.MIN_MARGIN));
});
await t('costo ≥ precio: avisa y no inventa descuento', () => {
  const r = E.generatePromos({ name: 'X', category: 'despensa', price: 1000, cost: 1200, goal: 'floja', now: NOW });
  assert.ok(r.warnings.length >= 1); assert.ok(r.options.every((o) => o.promoPrice >= o.packCost || o.noRoom)); assert.equal(r.options[0].promoPrice, 1000);
});

console.log('— Generador diario y semanal —');
await t('siempre 3 opciones: directo, lleva, combo; una recomendada', () => {
  for (const goal of Object.keys(E.GOALS)) {
    const r = E.generatePromos({ name: 'Leche Alquería 1 L', id: 'leche', category: 'lacteos', price: 4600, goal, now: NOW });
    assert.deepEqual(r.options.map((o) => o.key), ['directo', 'lleva', 'combo']);
    assert.equal(r.options.filter((o) => o.recommended).length, 1, goal);
    assert.equal(r.options.find((o) => o.recommended).key, r.recommendedKey);
  }
});
await t('costo opcional con default inteligente marcado', () => {
  const r = E.generatePromos({ name: 'Pan', category: 'panaderia', price: 2000, goal: 'floja', now: NOW });
  assert.equal(r.costIsDefault, true); assert.equal(r.cost, E.defaultCost(2000, 'panaderia'));
  const r2 = E.generatePromos({ name: 'Pan', category: 'panaderia', price: 2000, cost: 900, goal: 'floja', now: NOW });
  assert.equal(r2.costIsDefault, false); assert.equal(r2.cost, 900);
});
await t('la matemática de cada opción es consistente (margen, ganancia, estimado)', () => {
  const r = E.generatePromos({ name: 'Café', category: 'despensa', price: 10500, cost: 8000, goal: 'ticket', expectedUnits: 12, now: NOW });
  for (const o of r.options) {
    assert.equal(o.profitPerPack, o.promoPrice - o.packCost);
    assert.equal(o.marginPct, E.marginPct(o.promoPrice, o.packCost));
    assert.equal(o.estProfit, o.estPacks * o.profitPerPack);
    assert.equal(o.estPacks, Math.ceil(12 / o.mainUnits));
    assert.ok(o.promoPrice <= o.regularTotal); assert.equal(o.promoPrice % 50, 0);
  }
});
await t('opciones traen horas, texto para app y para estado de WhatsApp', () => {
  const r = E.generatePromos({ name: 'Tomate chonto (kg)', category: 'frutas', price: 4800, goal: 'vencer', now: NOW, shopName: 'Doña Rosa' });
  for (const o of r.options) { assert.ok(o.hours.length > 5); assert.ok(o.copyApp.includes(E.cop(o.promoPrice))); assert.ok(o.copyWhatsApp.includes('Doña Rosa')); assert.ok(o.copyWhatsApp.includes(E.cop(o.promoPrice))); }
});
await t('alcance diario vence hoy; semanal vence el domingo', () => {
  const d = E.generatePromos({ name: 'A', category: 'despensa', price: 2000, goal: 'floja', scope: 'daily', now: NOW });
  const w = E.generatePromos({ name: 'A', category: 'despensa', price: 2000, goal: 'floja', scope: 'weekly', now: NOW });
  assert.equal(new Date(d.window.endsAt).getDate(), 1); assert.equal(new Date(d.window.endsAt).getHours(), 21);
  assert.equal(new Date(w.window.endsAt).getDay(), 0); assert.equal(new Date(w.window.endsAt).getDate(), 6);
  assert.equal(E.generatePromos({ name: 'A', category: 'despensa', price: 2000, goal: 'finde', now: NOW }).scope, 'weekly');
});
await t('promoStatus: activa, urgente, programada y terminada', () => {
  const base = { startsAt: NOW - 1000, endsAt: NOW + 3 * 3600000 };
  assert.equal(E.promoStatus(base, NOW).state, 'active'); assert.match(E.promoStatus(base, NOW).text, /3 h/);
  assert.ok(E.promoStatus({ startsAt: NOW - 1, endsAt: NOW + 30 * 60000 }, NOW).urgent);
  assert.equal(E.promoStatus({ startsAt: NOW + 1e6, endsAt: NOW + 2e6 }, NOW).state, 'scheduled');
  assert.equal(E.promoStatus({ startsAt: NOW - 2e6, endsAt: NOW - 1 }, NOW).state, 'expired');
  assert.match(E.promoStatus({ startsAt: NOW, endsAt: NOW + 4 * 86400000 }, NOW).text, /4 días/);
});
await t('mensaje de WhatsApp: solo texto, con total y modo', () => {
  const p = { shopName: 'Tienda Doña Rosa', title: '25% menos', product: 'Leche', promoPrice: 3500 };
  const m = E.whatsappMessage({ promo: p, qty: 2, name: 'Andra', mode: 'apartar' });
  assert.ok(m.includes('Tienda Doña Rosa') && m.includes('2 ×') && m.includes('$7.000') && m.includes('Andra') && m.includes('apartar'));
  assert.ok(E.whatsappMessage({ promo: p, mode: 'pedir' }).includes('domicilio'));
  assert.match(E.waLink('57 300 123 4567', 'hola'), /^https:\/\/wa\.me\/573001234567\?text=hola$/);
});

console.log('— Planificador semanal —');
for (const type of Object.keys(E.SHOP_TYPES)) {
  await t(`plan "${type}": 7 días (lun a dom), margen protegido, fechas próximas`, () => {
    const plan = E.weeklyPlan(type, NOW);
    assert.equal(plan.length, 7);
    assert.deepEqual(plan.map((d) => d.dow), [1, 2, 3, 4, 5, 6, 0]);
    for (const d of plan) {
      assert.ok(d.theme && d.product && d.option);
      assert.ok(d.option.marginPct >= E.MIN_MARGIN, `${d.theme} ${d.option.marginPct}`); assert.ok(!d.option.liquidation);
      assert.ok(d.date >= new Date(2026, 11, 1).getTime() && d.date < new Date(2026, 11, 8).getTime());
      assert.ok(d.window.endsAt > d.window.startsAt);
    }
    assert.equal(plan.filter((d) => d.isToday).length, 1); // hoy es martes
    assert.equal(plan.find((d) => d.isToday).dayName, 'martes');
    assert.equal(new Set(plan.map((d) => d.dayName)).size, 7);
  });
}
await t('sábado de fin de semana cubre sábado y domingo', () => {
  const sat = E.weeklyPlan('tienda', NOW).find((d) => d.dow === 6);
  assert.equal(sat.goal, 'finde'); assert.equal(new Date(sat.window.endsAt).getDay(), 0);
});

console.log('— Catálogo local y códigos —');
await t('códigos demo: EAN-13 válidos, únicos y con los productos pedidos', () => {
  assert.ok(C.DEMO_CODES.length >= 6); assert.equal(new Set(C.DEMO_CODES).size, C.DEMO_CODES.length);
  C.DEMO_CODES.forEach((c) => { assert.equal(c.length, 13); assert.ok(L.isValidEAN(c), c); });
  const names = C.CATALOG.map((p) => p.name).join('|');
  for (const n of ['Leche Alquería', 'Arroz Diana', 'Pan tajado Bimbo', 'Aceite Gourmet', 'Café Sello Rojo', 'Huevos AA', 'Tomate chonto']) assert.ok(names.includes(n), n);
});
await t('checksum EAN-13 / EAN-8 / UPC-A', () => {
  assert.ok(L.isValidEAN('4006381333931')); assert.ok(!L.isValidEAN('4006381333932'));
  assert.ok(L.isValidEAN('96385074')); assert.ok(L.isValidEAN('036000291452')); assert.ok(!L.isValidEAN('12345'));
});
await t('normalizeCode saca dígitos de QR/espacios', () => {
  assert.equal(L.normalizeCode(' 7709900000114 '), '7709900000114'); assert.equal(L.normalizeCode('https://x.co/p/4006381333931?a=1'), '4006381333931'); assert.equal(L.normalizeCode('hola'), null);
});

console.log('— Búsqueda por código: catálogo local + Open Food Facts —');
const noNet = () => { throw new Error('sin red'); };
await t('catálogo local primero (sin tocar la red)', async () => {
  let calls = 0; const r = await L.lookupBarcode(C.getProduct('leche').code, { fetchFn: () => { calls++; return noNet(); } });
  assert.equal(r.found, true); assert.equal(r.source, 'local'); assert.match(r.name, /Leche Alquería/); assert.equal(r.category, 'lacteos'); assert.equal(r.price, 4600); assert.ok(r.suggestedCost > 0 && r.suggestedCost < 4600); assert.equal(calls, 0);
});
await t('UPC-A de 12 dígitos válido consulta Open Food Facts; recortar un EAN-13 nunca da falso positivo local', async () => {
  const p = C.getProduct('arroz'); assert.equal(C.findByCode(p.code.slice(1)), null);
  let url = null; const r = await L.lookupBarcode('036000291452', { fetchFn: async (u) => { url = u; return { ok: true, json: async () => ({ status: 0 }) }; } });
  assert.ok(url.includes('/036000291452.json')); assert.equal(r.found, false);
});
await t('Open Food Facts: usa la URL v2 y mapea nombre y categoría', async () => {
  let url = null;
  const fake = async (u) => { url = u; return { ok: true, json: async () => ({ status: 1, product: { product_name: 'Yogur natural', brands: 'Alpina, Otra', quantity: '1 L', categories_tags: ['en:dairies', 'en:yogurts'], image_front_small_url: 'https://images.openfoodfacts.org/x.jpg' } }) }; };
  const r = await L.lookupBarcode('4006381333931', { fetchFn: fake });
  assert.ok(url.startsWith('https://world.openfoodfacts.org/api/v2/product/4006381333931.json'));
  assert.equal(r.found, true); assert.equal(r.source, 'off'); assert.equal(r.name, 'Yogur natural · Alpina · 1 L'); assert.equal(r.category, 'lacteos'); assert.equal(r.price, null); assert.ok(r.photoUrl.includes('openfoodfacts')); assert.match(r.sourceLabel, /Open Food Facts/);
});
await t('mapeo de categorías de Open Food Facts', () => {
  assert.equal(L.mapOffCategory(['en:breads']), 'panaderia'); assert.equal(L.mapOffCategory(['en:fruits']), 'frutas'); assert.equal(L.mapOffCategory(['en:snacks']), 'despensa'); assert.equal(L.mapOffCategory([]), 'despensa');
});
await t('sin internet o producto no existe → "no encontrado" sin romperse', async () => {
  const a = await L.lookupBarcode('4006381333931', { fetchFn: noNet }); assert.equal(a.found, false); assert.equal(a.error, 'no-encontrado');
  const b = await L.lookupBarcode('4006381333931', { fetchFn: async () => ({ ok: true, json: async () => ({ status: 0 }) }) }); assert.equal(b.found, false);
  const c = await L.lookupBarcode('4006381333931', { fetchFn: async () => ({ ok: false }) }); assert.equal(c.found, false);
});
await t('código inválido: no llama a la red', async () => {
  let calls = 0; const f = async () => { calls++; return { ok: false }; };
  assert.equal((await L.lookupBarcode('hola', { fetchFn: f })).error, 'formato');
  assert.equal((await L.lookupBarcode('4006381333932', { fetchFn: f })).error, 'checksum'); assert.equal(calls, 0);
});
await t('si falla Open Food Facts, el código demo del catálogo sigue funcionando (modo offline)', async () => {
  for (const code of C.DEMO_CODES) { const r = await L.lookupBarcode(code, { fetchFn: noNet }); assert.equal(r.found, true, code); assert.ok(r.name && r.category && r.price > 0); }
});

console.log('— Lectura visual local y foto —');
await t('rgb→hsl', () => { const h = L.rgbToHsl(255, 0, 0); assert.equal(Math.round(h.h), 0); assert.equal(h.s, 1); });
await t('color rojo → tomate primero; amarillo → banano/plátano; verde oscuro → aguacate; dorado → pan', () => {
  assert.equal(L.suggestFromColor({ r: 200, g: 50, b: 45 })[0].id, 'tomate');
  assert.ok(['banano', 'platano'].includes(L.suggestFromColor({ r: 240, g: 205, b: 60 })[0].id));
  assert.equal(L.suggestFromColor({ r: 70, g: 90, b: 40 })[0].id, 'aguacate');
  assert.equal(L.suggestFromColor({ r: 160, g: 100, b: 55 })[0].category, 'panaderia');
  L.suggestFromColor({ r: 200, g: 50, b: 45 }).forEach((s) => { assert.ok(s.name && s.category && s.price > 0); });
});
await t('suggestFromText autocompleta sin tildes', () => {
  assert.equal(L.suggestFromText('almojab')[0].id, 'almojabana'); assert.equal(L.suggestFromText('cafe')[0].id, 'cafe'); assert.deepEqual(L.suggestFromText('x'), []);
});
await t('foto se adjunta al producto (inventario) y viaja a la promo publicada', () => {
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const st = createStore(memStorage());
  const item = L.makeInventoryItem({ name: 'Tomate chonto (kg)', category: 'frutas', price: 4800, photo, source: 'foto', emoji: '🍅' });
  assert.equal(item.photo, photo); assert.equal(item.cost, null); assert.equal(item.costIsDefault, true);
  const out = st.addInventory(item); assert.ok(out.ok); assert.equal(st.get().inventory[0].photo, photo);
  const res = E.generatePromos({ name: item.name, category: item.category, price: item.price, goal: 'vencer', now: NOW });
  const promo = E.promoFromOption(res.options[0], { name: item.name, category: item.category, emoji: item.emoji, photo: st.get().inventory[0].photo, scope: 'daily', window: res.window });
  assert.equal(promo.photo, photo); st.addPromo(promo);
  assert.equal(st.get().promos[0].photo, photo);
});
await t('inventario: mismo código o nombre actualiza, no duplica; precio y costo llegan al generador', () => {
  const st = createStore(memStorage());
  const leche = C.getProduct('leche');
  st.addInventory(L.makeInventoryItem({ name: leche.name, category: leche.category, price: leche.price, code: leche.code, source: 'local' }));
  const again = st.addInventory(L.makeInventoryItem({ name: leche.name, category: leche.category, price: 4800, code: leche.code, source: 'local' }));
  assert.equal(st.get().inventory.length, 1); assert.equal(again.updated, true); assert.equal(st.get().inventory[0].price, 4800);
  const it = st.get().inventory[0];
  const r = E.generatePromos({ name: it.name, category: it.category, price: it.price, cost: it.cost, goal: 'floja', now: NOW });
  assert.equal(r.price, 4800); assert.equal(r.category, 'lacteos'); assert.equal(r.costIsDefault, true);
});
await t('foto + producto manual sin código también se guardan', () => {
  const st = createStore(memStorage()); st.addInventory(L.makeInventoryItem({ name: 'Pan artesanal', category: 'panaderia', price: 1500, photo: 'data:image/jpeg;base64,AAAA', source: 'foto' }));
  assert.equal(st.get().inventory[0].code, null); assert.ok(st.get().inventory[0].photo.startsWith('data:image'));
});

console.log('— Store compartido (vecino ↔ tendero) —');
await t('lo que publica el tendero persiste y lo ve el vecino al recargar', () => {
  const ms = memStorage(); const a = createStore(ms);
  const res = E.generatePromos({ name: 'Leche', category: 'lacteos', price: 4600, goal: 'vencer', now: NOW });
  a.addPromo(E.promoFromOption(res.options[0], { name: 'Leche', category: 'lacteos', shopName: 'Mi tienda', scope: 'daily', window: res.window }));
  const b = createStore(ms); assert.equal(b.get().promos.length, 1); assert.equal(b.get().promos[0].ejemplo, false);
  assert.equal(E.promoStatus(b.get().promos[0], NOW).state, 'active');
  b.endPromo(b.get().promos[0].id, NOW + 1); assert.equal(E.promoStatus(b.get().promos[0], NOW + 5).state, 'expired');
});
await t('favoritos y rol', () => { const s = createStore(memStorage()); s.toggleFav('x'); assert.deepEqual(s.get().favorites, ['x']); s.toggleFav('x'); assert.deepEqual(s.get().favorites, []); s.setRole('tendero'); assert.equal(s.get().role, 'tendero'); });
await t('promos de ejemplo: siempre activas, marcadas como ejemplo, con margen protegido', () => {
  const seeds = buildSeedPromos(NOW);
  assert.ok(seeds.length >= 8); assert.ok(seeds.some((p) => p.scope === 'daily') && seeds.some((p) => p.scope === 'weekly'));
  for (const p of seeds) { assert.equal(p.ejemplo, true); assert.equal(E.promoStatus(p, NOW).state, 'active'); assert.ok(p.marginPct >= E.MIN_MARGIN, p.title); }
  for (const cat of ['frutas', 'panaderia', 'despensa', 'lacteos']) assert.ok(seeds.some((p) => p.category === cat), cat);
  assert.ok(seeds.some((p) => p.optionKey === 'combo'));
});

console.log('— Integridad del build (HTML / JS / DOM) —');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
await t('index.html: es-lang, viewport móvil, ids únicos', () => {
  assert.match(html, /<html lang="es">/); assert.match(html, /name="viewport" content="width=device-width/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]); assert.equal(ids.length, new Set(ids).size, 'ids duplicados');
});
await t('todo getElementById / $() de app.js existe en index.html', () => {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...appJs.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]));
  const missing = [...used].filter((i) => !ids.has(i)); assert.deepEqual(missing, []);
});
await t('scripts y CSS referenciados existen; los imports relativos resuelven', () => {
  for (const m of html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, m[1])), m[1]);
  for (const f of fs.readdirSync(path.join(root, 'js'))) {
    const src = fs.readFileSync(path.join(root, 'js', f), 'utf8');
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) assert.ok(fs.existsSync(path.join(root, 'js', m[1])), `${f} → ${m[1]}`);
  }
});
await t('sintaxis válida en todos los .js', () => {
  for (const f of fs.readdirSync(path.join(root, 'js'))) execFileSync(process.execPath, ['--check', path.join(root, 'js', f)]);
});
await t('interfaz pedida: roles, filtros, búsqueda, cámara, demo, WhatsApp vista previa, plan semanal', () => {
  for (const s of ['Vista Vecino', 'Vista Tendero', 'Datos de ejemplo', 'Asistente IA de promos', 'Agregar producto con cámara', 'Probar escaneo demo', 'Lectura visual por IA', 'Plan semanal', 'No se envía nada', 'capture="environment"', 'accept="image/*"', 'type="search"']) assert.ok(html.includes(s), s);
  for (const c of ['Todo', 'Frutas y verduras', 'Panadería', 'Despensa', 'Lácteos', 'Combos']) assert.ok(C.CATEGORIES.some((x) => x.label === c), c);
  for (const s of ['Hoy', 'Esta semana']) assert.ok(html.includes(s) || appJs.includes(s), s);
  assert.match(appJs, /facingMode:\s*\{\s*ideal:\s*'environment'/); assert.match(appJs, /BarcodeDetector/);
  for (const f of ['ean_13', 'ean_8', 'upc_a', 'qr_code']) assert.ok(appJs.includes(f), f);
});
await t('cero costo: solo se llama a Open Food Facts; sin claves ni otras APIs; WhatsApp solo por enlace', () => {
  const all = fs.readdirSync(path.join(root, 'js')).map((f) => fs.readFileSync(path.join(root, 'js', f), 'utf8')).join('\n') + html;
  const hosts = new Set([...all.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase())); hosts.delete('www.w3.org');
  assert.deepEqual([...hosts].sort(), ['wa.me', 'world.openfoodfacts.org']);
  assert.ok(!/api[_-]?key|authorization|bearer/i.test(all)); assert.ok(!/XMLHttpRequest|sendBeacon/.test(all));
  assert.equal((appJs.match(/\bfetch\(/g) || []).length, 0); // fetch solo vive en lookup.js
  assert.ok(!/window\.open|location\.href\s*=/.test(appJs), 'nada abre WhatsApp automáticamente');
});
await t('v0.1 declara el motor local de reglas y datos de ejemplo', () => {
  assert.ok(html.includes('Motor local de reglas') && html.includes('listo para conectar a un modelo IA'));
});

console.log(`\n${pass} pruebas OK, ${fails.length} fallidas`);
if (fails.length) { console.log('FALLARON:', fails.join(' | ')); process.exit(1); }
