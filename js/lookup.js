// Lectura de productos: validación de códigos, búsqueda (catálogo local + Open Food Facts) y lectura visual local.
import { findByCode, FRESH, CATALOG } from './catalog.js';
import { defaultCost } from './engine.js';

export const OFF_URL = (code) =>
  `https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,quantity,categories_tags,image_front_small_url`;

// Extrae el código de lo que lea el escáner (EAN-13, EAN-8, UPC-A o QR con dígitos)
export function normalizeCode(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (/^\d{8}$|^\d{12,13}$/.test(s)) return s;
  const m = s.match(/\d{13}|\d{12}|\d{8}/);
  return m ? m[0] : null;
}

export function isValidEAN(code) {
  const s = String(code || '');
  if (!/^\d+$/.test(s) || ![8, 12, 13].includes(s.length)) return false;
  const body = s.slice(0, -1);
  const d = body.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < d.length; i++) sum += d[i] * ((d.length - i) % 2 === 1 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(s.slice(-1));
}

export function mapOffCategory(tags = []) {
  const t = tags.join(' ').toLowerCase();
  if (/dairies|milks|cheeses|yogurts|butters|creams/.test(t)) return 'lacteos';
  if (/breads|bakery|pastries|viennoiseries|sliced-breads/.test(t)) return 'panaderia';
  if (/fruits|vegetables|fresh-/.test(t)) return 'frutas';
  return 'despensa';
}

function fromCatalog(p, code) {
  return {
    found: true, source: 'local', sourceLabel: 'Catálogo local (datos de ejemplo)', code, name: p.name, category: p.category,
    emoji: p.emoji, price: p.price, cost: null, suggestedCost: defaultCost(p.price, p.category), perishable: p.perishable, photoUrl: null,
  };
}

// 1) catálogo local del barrio (instantáneo, funciona sin internet)  2) Open Food Facts (gratis, sin clave)
export async function lookupBarcode(raw, { fetchFn, timeoutMs = 4500 } = {}) {
  const code = normalizeCode(raw);
  if (!code) return { found: false, source: 'none', error: 'formato', message: 'No pude leer un código de 8, 12 o 13 dígitos.' };
  const checksumOk = isValidEAN(code);
  const local = findByCode(code);
  if (local) return fromCatalog(local, code);
  if (!checksumOk) return { found: false, source: 'none', code, error: 'checksum', message: 'El código no pasa la verificación: revisa que lo escribiste bien.' };
  const f = fetchFn || (typeof fetch === 'function' ? fetch : null);
  if (f) {
    try {
      const ctl = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
      const res = await f(OFF_URL(code), ctl ? { signal: ctl.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.status === 1 && data.product && data.product.product_name) {
          const pr = data.product;
          const name = [pr.product_name, pr.brands ? pr.brands.split(',')[0].trim() : '', pr.quantity || ''].filter(Boolean).join(' · ');
          const category = mapOffCategory(pr.categories_tags);
          return {
            found: true, source: 'off', sourceLabel: 'Open Food Facts (base pública gratuita)', code, name, category, emoji: null,
            price: null, cost: null, suggestedCost: null, perishable: null, photoUrl: pr.image_front_small_url || null,
            message: 'Open Food Facts no trae precios: escribe tu precio de venta.',
          };
        }
      }
    } catch (e) { /* sin internet o tiempo agotado: seguimos con "no encontrado" */ }
  }
  return { found: false, source: 'none', code, error: 'no-encontrado', message: 'No encontré este código en el catálogo local ni en Open Food Facts. Escribe el nombre y el precio.' };
}

// ---------- Lectura visual local (sin enviar la foto a ningún servidor) ----------
export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2; const d = mx - mn;
  let h = 0; let s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s, l };
}

// Sugerencias por color dominante. Es una pista, no una certeza: el tendero confirma con 1 toque.
export function suggestFromColor(rgb, max = 3) {
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const out = [];
  for (const p of FRESH) {
    const dh = Math.min(Math.abs(h - p.hue), 360 - Math.abs(h - p.hue));
    let score = 1 - dh / 40;
    if (s < p.sat[0] || s > p.sat[1]) score -= 0.25;
    if (l < p.light[0] || l > p.light[1]) score -= 0.25;
    if (score > 0.15) out.push({ id: p.id, name: p.name, category: p.category, emoji: p.emoji, price: p.price, score: Math.round(score * 100) / 100 });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}

const strip = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Sugerencias por nombre escrito (autocompletar del catálogo local)
export function suggestFromText(text, max = 5) {
  const q = strip(text || '').trim();
  if (q.length < 2) return [];
  return CATALOG.filter((p) => strip(p.name).includes(q) || p.keywords.some((k) => strip(k).includes(q) || q.includes(strip(k))))
    .slice(0, max)
    .map((p) => ({ id: p.id, name: p.name, category: p.category, emoji: p.emoji, price: p.price }));
}

// Estructura de producto lista para el inventario del tendero
export function makeInventoryItem({ name, category, price, cost, code = null, photo = null, source = 'manual', emoji = null, perishable = null }) {
  const p = Number(price);
  const c = Number(cost);
  return {
    id: `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: String(name || '').trim(), category: category || 'despensa', emoji, price: p > 0 ? p : null,
    cost: c > 0 ? c : null, costIsDefault: !(c > 0), code, photo, source, perishable, createdAt: Date.now(),
  };
}
