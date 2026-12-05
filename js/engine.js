// Motor local de reglas de promos (v0.1). Costo cero: no llama a ningún modelo ni API.
// Está pensado para reemplazarse/complementarse con un modelo IA más adelante: misma entrada, misma salida.
import { getProduct } from './catalog.js';

export const MIN_MARGIN = 8; // % mínimo de margen que protege toda promo normal
export const LIQUIDATION_RECOVERY = 0.85; // en liquidación se recupera al menos 85% del costo (decisión explícita del tendero)

// Costo típico como fracción del precio de venta, por categoría. ESTIMADO: el tendero escribe su costo real.
export const CAT_COST_RATIO = { frutas: 0.68, panaderia: 0.55, despensa: 0.8, lacteos: 0.78, combos: 0.75, todo: 0.78 };
export const PERISHABLE_CATS = ['frutas', 'panaderia', 'lacteos'];

export const GOALS = {
  vencer: { label: 'Mover lo que se vence', emoji: '⏳', discount: 0.25, scope: 'daily', hours: '4:00 pm a 7:00 pm (cuando la gente regresa a casa)' },
  floja: { label: 'Atraer gente en hora floja', emoji: '🕑', discount: 0.15, scope: 'daily', hours: '2:00 pm a 5:00 pm (la tarde tranquila)' },
  ticket: { label: 'Subir el ticket con un combo', emoji: '🧺', discount: 0.1, scope: 'daily', hours: '6:00 pm a 8:00 pm (compra del hogar)' },
  finde: { label: 'Promo de fin de semana', emoji: '🎉', discount: 0.12, scope: 'weekly', hours: 'Sábado y domingo desde las 8:00 am' },
};
const RECOMMENDED = { vencer: 'lleva', floja: 'directo', ticket: 'combo', finde: 'lleva' };

export const COMPLEMENT_BY_PRODUCT = {
  leche: 'pan-tajado', huevos: 'pan-tajado', arroz: 'aceite', aceite: 'arroz', cafe: 'pan-tajado',
  tomate: 'cebolla', cebolla: 'tomate', banano: 'leche', platano: 'huevos', aguacate: 'limon',
  'pan-frances': 'cafe', almojabana: 'cafe', 'pan-artesanal': 'cafe', 'pan-tajado': 'leche',
};
export const COMPLEMENT_BY_CAT = { frutas: 'cebolla', panaderia: 'cafe', despensa: 'aceite', lacteos: 'pan-tajado', combos: 'huevos', todo: 'arroz' };

const r1 = (n) => Math.round(n * 10) / 10;
export const ceil50 = (n) => Math.ceil(n / 50 - 1e-9) * 50;

export function cop(n) {
  const v = Math.round(Math.abs(n));
  return (n < 0 ? '-$' : '$') + String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function marginPct(price, cost) {
  if (!(price > 0)) return 0;
  return r1(((price - cost) / price) * 100);
}
export function defaultCost(price, category) {
  const ratio = CAT_COST_RATIO[category] || CAT_COST_RATIO.todo;
  return Math.round((price * ratio) / 10) * 10;
}
export function isPerishable(category, flag) {
  if (typeof flag === 'boolean') return flag;
  return PERISHABLE_CATS.includes(category);
}
// Precio mínimo (múltiplo de $50) que deja al menos MIN_MARGIN% de margen para `units` unidades
export function floorPrice(cost, units = 1) {
  return ceil50((units * cost) / (1 - MIN_MARGIN / 100));
}

// ---------- Ventanas de tiempo ----------
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const dayName = (i) => DAYS[i % 7];
export const dayShort = (i) => DAYS_SHORT[i % 7];
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const atHour = (t, h, m = 0, s = 0) => { const d = new Date(t); d.setHours(h, m, s, 0); return d.getTime(); };

export function windowFor(scope, now = Date.now(), opts = {}) {
  const d = new Date(now);
  if (opts.date != null) {
    const day = startOfDay(opts.date);
    const isToday = day === startOfDay(now);
    const span = opts.span || 1;
    return {
      startsAt: isToday ? now : atHour(day, 7),
      endsAt: atHour(day + (span - 1) * 86400000 + 3600000 * 12, 21), // 9:00 pm del último día
    };
  }
  if (scope === 'weekly') {
    const toSunday = (7 - d.getDay()) % 7; // 0 si hoy es domingo
    const sunday = startOfDay(now) + toSunday * 86400000;
    return { startsAt: now, endsAt: atHour(sunday + 12 * 3600000, 23, 59, 59) };
  }
  const end = d.getHours() < 20 ? atHour(now, 21) : atHour(now, 23, 59, 59);
  return { startsAt: now, endsAt: end };
}

export function promoStatus(p, now = Date.now()) {
  if (now >= p.endsAt) return { state: 'expired', text: 'Terminó', urgent: false };
  if (now < p.startsAt) {
    const d = new Date(p.startsAt);
    const hh = d.getHours() % 12 || 12;
    const ap = d.getHours() >= 12 ? 'pm' : 'am';
    return { state: 'scheduled', text: `Empieza el ${dayShort(d.getDay())} ${d.getDate()} · ${hh}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`, urgent: false };
  }
  const ms = p.endsAt - now;
  const min = Math.ceil(ms / 60000);
  let text;
  if (min >= 2880) text = `Quedan ${Math.floor(min / 1440)} días`;
  else if (min >= 1440) text = 'Queda 1 día';
  else if (min >= 60) text = `Quedan ${Math.floor(min / 60)} h ${min % 60} min`;
  else text = `Quedan ${min} min`;
  return { state: 'active', text, urgent: min < 120 };
}

// ---------- Generador de promos ----------
function clampInt(v, lo, hi, dflt) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n <= 0) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

export function complementFor(prod) {
  let id = COMPLEMENT_BY_PRODUCT[prod.id] || COMPLEMENT_BY_CAT[prod.category] || 'arroz';
  let c = getProduct(id);
  if (!c || c.id === prod.id || c.name === prod.name) c = getProduct(id === 'arroz' ? 'huevos' : 'arroz');
  return c;
}

function validityText(scope, goal) {
  if (goal === 'finde') return 'Todo el fin de semana (sáb y dom)';
  return scope === 'weekly' ? 'Toda la semana, hasta el domingo' : 'Solo hoy, hasta las 9:00 pm';
}

function makeOption(o, ctx) {
  const profitPerPack = o.promoPrice - o.packCost;
  const estPacks = Math.max(1, Math.ceil(ctx.expected / o.mainUnits));
  const liquidation = !!o.liquidation;
  const margin = marginPct(o.promoPrice, o.packCost);
  const discountPct = o.regularTotal > 0 ? Math.round((1 - o.promoPrice / o.regularTotal) * 100) : 0;
  const when = validityText(ctx.scope, ctx.goalKey);
  const shop = ctx.shopName ? `🏪 *${ctx.shopName}*\n` : '';
  const copyApp = liquidation
    ? `⏳ ${o.title}: ${o.productLine} por ${cop(o.promoPrice)} (antes ${cop(o.regularTotal)}). ${when}.`
    : `🔥 ${o.title}: ${o.productLine} por ${cop(o.promoPrice)} (antes ${cop(o.regularTotal)}). ${when}.`;
  const copyWhatsApp =
    `${shop}${liquidation ? '⏳' : '🔥'} *${o.title}*\n${o.productLine}\n💰 ${cop(o.promoPrice)} (antes ${cop(o.regularTotal)})${discountPct > 0 ? ` · ${discountPct}% menos` : ''}\n` +
    `⏰ ${when} · mejor hora: ${ctx.hours}\n📲 Apártalo por WhatsApp y pasas a recogerlo.`;
  return {
    key: o.key,
    title: o.title,
    packLabel: o.packLabel,
    productLine: o.productLine,
    items: o.items,
    mainUnits: o.mainUnits,
    regularTotal: o.regularTotal,
    promoPrice: o.promoPrice,
    packCost: o.packCost,
    unitCost: o.mainUnits === 1 && o.items.length === 1 ? o.packCost : undefined,
    unitPrice: o.items.length === 1 ? Math.round(o.promoPrice / o.mainUnits) : undefined,
    profitPerPack,
    marginPct: margin,
    regularMarginPct: marginPct(o.regularTotal, o.packCost),
    discountPct,
    estPacks,
    estProfit: estPacks * profitPerPack,
    liquidation,
    noRoom: !!o.noRoom,
    hours: ctx.hours,
    validity: when,
    why: o.why,
    recommended: false,
    copyApp,
    copyWhatsApp,
  };
}

export function generatePromos(inp) {
  const now = inp.now != null ? inp.now : Date.now();
  const price = Number(inp.price);
  if (!(price > 0)) return { error: 'precio', options: [] };
  const name = (inp.name || 'Producto').trim() || 'Producto';
  const category = inp.category && inp.category !== 'todo' ? inp.category : 'despensa';
  const goalKey = GOALS[inp.goal] ? inp.goal : 'floja';
  const g = GOALS[goalKey];
  const scope = inp.scope === 'weekly' || (inp.scope == null && g.scope === 'weekly') ? 'weekly' : 'daily';
  let cost = Number(inp.cost);
  let costIsDefault = false;
  if (!(cost > 0)) { cost = defaultCost(price, category); costIsDefault = true; }
  const perishable = isPerishable(category, inp.perishable);
  const liquidate = !!inp.liquidate && perishable && goalKey === 'vencer';
  const expected = clampInt(inp.expectedUnits, 1, 999, scope === 'weekly' ? 30 : 10);
  const warnings = [];
  const regMargin = marginPct(price, cost);
  if (cost >= price) warnings.push('Tu costo es igual o mayor que el precio normal: no hay margen para bajar el precio. Revisa tus números.');
  else if (regMargin < MIN_MARGIN) warnings.push(`Tu margen normal ya es de ${regMargin}% (menos de ${MIN_MARGIN}%): no bajo el precio, mejor sube con combo.`);
  const hours = scope === 'weekly' && goalKey !== 'finde' ? 'Todo el día; recuérdalo en tu estado a las 7:00 am y a las 5:00 pm' : g.hours;
  const ctx = { expected, scope, goalKey, hours, shopName: inp.shopName };
  const word = inp.unitWord || (/\(kg\)|\bkg\b/i.test(name) ? 'kg' : 'und');

  // 1) Descuento directo seguro
  const f1 = floorPrice(cost);
  let p1 = Math.min(Math.max(ceil50(price * (1 - g.discount)), f1), price);
  const direct = makeOption({
    key: 'directo', title: p1 >= price ? 'Sin descuento seguro' : `${Math.round((1 - p1 / price) * 100)}% menos`, packLabel: '1 unidad',
    productLine: name, items: [{ name, qty: 1 }], mainUnits: 1, regularTotal: price, packCost: cost, promoPrice: p1, noRoom: p1 >= price,
    why: p1 >= price
      ? 'No hay espacio para descontar sin quedar por debajo de tu margen mínimo.'
      : `Descuento del ${Math.round(g.discount * 100)}% pedido por la meta, recortado si hace falta para dejar mínimo ${MIN_MARGIN}% de margen (precio mínimo seguro ${cop(f1)}).`,
  }, ctx);

  // 2) Lleva más (2x / 3x)
  let n = goalKey === 'vencer' ? 3 : 2;
  let discN = goalKey === 'vencer' ? 1 / 3 : goalKey === 'finde' ? 0.12 : 0.1;
  let pN; let liq = false;
  if (liquidate) {
    n = 3;
    pN = Math.min(ceil50(n * cost * LIQUIDATION_RECOVERY), n * price - 50);
    liq = true;
  } else {
    pN = Math.min(Math.max(ceil50(n * price * (1 - discN)), floorPrice(cost, n)), n * price);
  }
  const payTwo = !liq && n === 3 && Math.abs(pN - 2 * price) < 50;
  const take = makeOption({
    key: 'lleva',
    title: liq ? `Liquidación: lleva ${n}` : payTwo ? `Lleva ${n}, paga ${n - 1}` : `Lleva ${n} por ${cop(pN)}`,
    packLabel: `${n} ${word}`, productLine: `${n} × ${name}`, items: [{ name, qty: n }], mainUnits: n,
    regularTotal: n * price, packCost: n * cost, promoPrice: pN, liquidation: liq, noRoom: !liq && pN >= n * price,
    why: liq
      ? `Liquidación decidida por ti: recuperas ~${Math.round(LIQUIDATION_RECOVERY * 100)}% de lo que pagaste (pérdida controlada) en vez de botar el producto.`
      : `Vendes ${n} de una vez. El precio del paquete nunca baja de ${cop(floorPrice(cost, n))} (margen mínimo ${MIN_MARGIN}%).`,
  }, ctx);

  // 3) Combo complementario
  const comp = inp.complement || complementFor({ id: inp.id, category, name });
  const compCost = comp.cost > 0 ? comp.cost : defaultCost(comp.price, comp.category);
  const regC = price + comp.price;
  const costC = cost + compCost;
  const discC = goalKey === 'ticket' ? 0.1 : 0.08;
  const pC = Math.min(Math.max(ceil50(regC * (1 - discC)), floorPrice(costC)), regC);
  const combo = makeOption({
    key: 'combo', title: `Combo ${name.replace(/\s*\((kg|unidad)\)/i, '')} + ${comp.name.replace(/\s*\((kg|unidad)\)/i, '')}`.slice(0, 60),
    packLabel: '1 combo', productLine: `${name} + ${comp.name}`, items: [{ name, qty: 1 }, { name: comp.name, qty: 1 }], mainUnits: 1,
    regularTotal: regC, packCost: costC, promoPrice: pC, noRoom: pC >= regC,
    why: `Vendes dos productos juntos y subes el ticket. Combo con ${Math.round((1 - pC / regC) * 100)}% menos; mínimo seguro ${cop(floorPrice(costC))}. Complemento sugerido: ${comp.name} (precio de referencia de ejemplo).`,
  }, ctx);

  const options = [direct, take, combo];
  const recommendedKey = liquidate ? 'lleva' : RECOMMENDED[goalKey];
  options.forEach((o) => { o.recommended = o.key === recommendedKey; });
  return {
    error: null, name, category, price, cost, costIsDefault, perishable, liquidate, goal: goalKey, scope, expected,
    warnings, hours, window: windowFor(scope, now), options, recommendedKey,
  };
}

// ---------- Promo publicable ----------
let seq = 0;
export function promoFromOption(option, ctx) {
  const win = ctx.window || windowFor(ctx.scope || 'daily', ctx.now);
  return {
    id: ctx.id || `p${Date.now().toString(36)}${(seq++).toString(36)}`,
    shopId: ctx.shopId || 'mia',
    shopName: ctx.shopName || 'Mi tienda',
    ejemplo: !!ctx.ejemplo,
    product: ctx.name,
    category: ctx.category,
    emoji: ctx.emoji || '🛒',
    photo: ctx.photo || null,
    scope: ctx.scope || 'daily',
    optionKey: option.key,
    title: option.title,
    packLabel: option.packLabel,
    regularTotal: option.regularTotal,
    promoPrice: option.promoPrice,
    marginPct: option.marginPct,
    liquidation: option.liquidation,
    hours: option.hours,
    validity: option.validity,
    copyApp: option.copyApp,
    copyWhatsApp: option.copyWhatsApp,
    startsAt: win.startsAt,
    endsAt: win.endsAt,
  };
}

// ---------- WhatsApp (solo vista previa; nunca se envía solo) ----------
export function whatsappMessage({ promo, qty = 1, name = '', mode = 'apartar' }) {
  const q = Math.max(1, Math.round(qty));
  const who = name.trim() ? `Soy ${name.trim()}.` : 'Soy un vecino del barrio.';
  const total = q * promo.promoPrice;
  const ask = mode === 'pedir'
    ? 'Quiero pedirlo a domicilio. Mi dirección: ________. ¿Me lo pueden llevar?'
    : 'Paso a recogerlo hoy. ¿Me lo guardan?';
  return `Hola ${promo.shopName} 👋 ${who}\nQuiero ${mode === 'pedir' ? 'pedir' : 'apartar'} ${q} × "${promo.title}" (${promo.product}) a ${cop(promo.promoPrice)} c/u.\nTotal aprox.: ${cop(total)}.\n${ask} 🙏`;
}
export function waLink(phone, text) {
  const digits = String(phone || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// ---------- Planificador semanal ----------
export const SHOP_TYPES = {
  tienda: { label: 'Tienda de barrio', emoji: '🏪' },
  fruver: { label: 'Fruver', emoji: '🥬' },
  panaderia: { label: 'Panadería', emoji: '🥖' },
};
const PLANS = {
  tienda: [
    [1, 'Lunes de despensa', 'arroz', 'floja', 'lleva'],
    [2, 'Martes de lácteos', 'leche', 'vencer', 'directo'],
    [3, 'Miércoles de huevos frescos', 'huevos', 'ticket', 'combo'],
    [4, 'Jueves de cocina', 'aceite', 'floja', 'directo'],
    [5, 'Viernes de café y pan', 'cafe', 'ticket', 'combo'],
    [6, 'Sábado de pan para la casa', 'pan-tajado', 'finde', 'lleva'],
    [0, 'Domingo de mercado', 'tomate', 'ticket', 'combo'],
  ],
  fruver: [
    [1, 'Lunes de tomate', 'tomate', 'floja', 'directo'],
    [2, 'Martes de banano', 'banano', 'vencer', 'lleva'],
    [3, 'Miércoles de guacamole', 'aguacate', 'ticket', 'combo'],
    [4, 'Jueves de cebolla', 'cebolla', 'floja', 'directo'],
    [5, 'Viernes de papa', 'papa', 'ticket', 'lleva'],
    [6, 'Sábado de mango', 'mango', 'finde', 'lleva'],
    [0, 'Domingo de plátano', 'platano', 'finde', 'combo'],
  ],
  panaderia: [
    [1, 'Lunes de pan francés', 'pan-frances', 'floja', 'lleva'],
    [2, 'Martes de almojábana y café', 'almojabana', 'ticket', 'combo'],
    [3, 'Miércoles de pan artesanal', 'pan-artesanal', 'vencer', 'directo'],
    [4, 'Jueves de pan tajado', 'pan-tajado', 'floja', 'directo'],
    [5, 'Viernes de pan y café', 'pan-frances', 'ticket', 'combo'],
    [6, 'Sábado artesanal', 'pan-artesanal', 'finde', 'lleva'],
    [0, 'Domingo de almojábana', 'almojabana', 'finde', 'combo'],
  ],
};

export function weeklyPlan(shopType, now = Date.now(), shopName) {
  const rows = PLANS[shopType] || PLANS.tienda;
  const today = startOfDay(now);
  return rows.map(([dow, theme, pid, goal, optionKey]) => {
    const p = getProduct(pid);
    const delta = (dow - new Date(now).getDay() + 7) % 7;
    const date = today + delta * 86400000;
    const span = goal === 'finde' && dow === 6 ? 2 : 1;
    const win = windowFor('daily', now, { date, span });
    const res = generatePromos({ id: p.id, name: p.name, category: p.category, price: p.price, cost: p.cost, perishable: p.perishable, unitWord: p.unitWord, goal, scope: 'daily', now, shopName });
    const option = res.options.find((o) => o.key === optionKey) || res.options[0];
    return { dow, dayName: dayName(dow), date, isToday: delta === 0, theme, productId: p.id, product: p, goal, optionKey, option, window: win, result: res };
  });
}
