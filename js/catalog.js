// Catálogo local de productos de tienda de barrio colombiana.
// DATOS DE EJEMPLO: los precios son referencias aproximadas para probar; el tendero siempre los ajusta.
// Los códigos de barras son CÓDIGOS DEMO (prefijo 770 + relleno, con dígito de control válido), no son
// los códigos reales de las marcas.

export const CATEGORIES = [
  { id: 'todo', label: 'Todo', emoji: '🛒' },
  { id: 'frutas', label: 'Frutas y verduras', emoji: '🍅' },
  { id: 'panaderia', label: 'Panadería', emoji: '🥖' },
  { id: 'despensa', label: 'Despensa', emoji: '🍚' },
  { id: 'lacteos', label: 'Lácteos', emoji: '🥛' },
  { id: 'combos', label: 'Combos', emoji: '🧺' },
];

export function catLabel(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Despensa';
}
export function catEmoji(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.emoji : '🛒';
}

// Dígito de control EAN/UPC (módulo 10). body = todos los dígitos menos el último.
export function checkDigit(body) {
  const d = String(body).split('').map(Number);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const fromRight = d.length - i; // 1 = dígito más a la derecha del cuerpo
    sum += d[i] * (fromRight % 2 === 1 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}
const ean13 = (body12) => body12 + checkDigit(body12);

// hue: tono HSL típico (0-360); sat/light: rangos 0-1 típicos. Solo para la sugerencia por color.
export const CATALOG = [
  { id: 'leche', code: ean13('770990000011'), name: 'Leche Alquería 1 L', category: 'lacteos', emoji: '🥛', price: 4600, perishable: true, keywords: ['leche', 'alqueria', 'lacteo'] },
  { id: 'arroz', code: ean13('770990000028'), name: 'Arroz Diana 500 g', category: 'despensa', emoji: '🍚', price: 3200, perishable: false, keywords: ['arroz', 'diana'] },
  { id: 'pan-tajado', code: ean13('770990000035'), name: 'Pan tajado Bimbo', category: 'panaderia', emoji: '🍞', price: 7800, perishable: true, keywords: ['pan tajado', 'bimbo', 'molde'] },
  { id: 'aceite', code: ean13('770990000042'), name: 'Aceite Gourmet 1 L', category: 'despensa', emoji: '🫒', price: 13500, perishable: false, keywords: ['aceite', 'gourmet'] },
  { id: 'cafe', code: ean13('770990000059'), name: 'Café Sello Rojo 250 g', category: 'despensa', emoji: '☕', price: 10500, perishable: false, keywords: ['cafe', 'sello rojo'] },
  { id: 'huevos', code: ean13('770990000066'), name: 'Huevos AA (unidad)', category: 'despensa', emoji: '🥚', price: 700, perishable: true, unitWord: 'und', keywords: ['huevo', 'huevos', 'aa'] },
  { id: 'tomate', code: null, name: 'Tomate chonto (kg)', category: 'frutas', emoji: '🍅', price: 4800, perishable: true, unitWord: 'kg', keywords: ['tomate', 'chonto'], hue: 6, sat: [0.5, 1], light: [0.25, 0.55] },
  { id: 'cebolla', code: null, name: 'Cebolla cabezona (kg)', category: 'frutas', emoji: '🧅', price: 3500, perishable: true, unitWord: 'kg', keywords: ['cebolla', 'cabezona'], hue: 28, sat: [0.4, 0.75], light: [0.4, 0.65] },
  { id: 'banano', code: null, name: 'Banano (kg)', category: 'frutas', emoji: '🍌', price: 3000, perishable: true, unitWord: 'kg', keywords: ['banano', 'guineo'], hue: 50, sat: [0.65, 1], light: [0.45, 0.7] },
  { id: 'platano', code: null, name: 'Plátano maduro (unidad)', category: 'frutas', emoji: '🍌', price: 1200, perishable: true, unitWord: 'und', keywords: ['platano', 'maduro'], hue: 44, sat: [0.5, 0.9], light: [0.3, 0.55] },
  { id: 'aguacate', code: null, name: 'Aguacate Hass (unidad)', category: 'frutas', emoji: '🥑', price: 2500, perishable: true, unitWord: 'und', keywords: ['aguacate', 'hass'], hue: 100, sat: [0.2, 0.6], light: [0.12, 0.35] },
  { id: 'limon', code: null, name: 'Limón Tahití (kg)', category: 'frutas', emoji: '🍋', price: 4500, perishable: true, unitWord: 'kg', keywords: ['limon', 'tahiti'], hue: 85, sat: [0.55, 0.95], light: [0.35, 0.6] },
  { id: 'papa', code: null, name: 'Papa pastusa (kg)', category: 'frutas', emoji: '🥔', price: 2800, perishable: false, unitWord: 'kg', keywords: ['papa', 'pastusa'], hue: 36, sat: [0.25, 0.5], light: [0.5, 0.72] },
  { id: 'mango', code: null, name: 'Mango de azúcar (kg)', category: 'frutas', emoji: '🥭', price: 4500, perishable: true, unitWord: 'kg', keywords: ['mango'], hue: 32, sat: [0.8, 1], light: [0.45, 0.62] },
  { id: 'pan-frances', code: null, name: 'Pan francés (unidad)', category: 'panaderia', emoji: '🥖', price: 400, perishable: true, unitWord: 'und', keywords: ['pan frances', 'frances'], hue: 30, sat: [0.5, 0.8], light: [0.3, 0.52] },
  { id: 'almojabana', code: null, name: 'Almojábana (unidad)', category: 'panaderia', emoji: '🧀', price: 2200, perishable: true, unitWord: 'und', keywords: ['almojabana'], hue: 40, sat: [0.5, 0.85], light: [0.58, 0.78] },
  { id: 'pan-artesanal', code: null, name: 'Pan artesanal (unidad)', category: 'panaderia', emoji: '🥐', price: 1500, perishable: true, unitWord: 'und', keywords: ['artesanal', 'pan artesanal', 'croissant'], hue: 26, sat: [0.45, 0.75], light: [0.28, 0.5] },
];

export function getProduct(id) {
  return CATALOG.find((p) => p.id === id) || null;
}

export function findByCode(code) {
  if (!code) return null;
  const c = String(code).replace(/\D/g, '').padStart(13, '0');
  return CATALOG.find((p) => p.code && p.code === c) || null;
}

// Productos con código (para el botón "Probar escaneo demo")
export const DEMO_CODES = CATALOG.filter((p) => p.code).map((p) => p.code);

// Productos frescos (sin código) para la lectura visual
export const FRESH = CATALOG.filter((p) => !p.code);
