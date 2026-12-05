// Promos de EJEMPLO para el vecino. Los precios salen del mismo motor de reglas con precios de referencia.
// Las tiendas son inventadas. Se reconstruyen en cada carga con tiempos relativos para que siempre haya promos activas.
import { getProduct } from './catalog.js';
import { generatePromos, promoFromOption, windowFor } from './engine.js';

export const SHOPS = {
  rosa: { id: 'rosa', name: 'Tienda Doña Rosa', emoji: '🏪', distance: '120 m' },
  campesino: { id: 'campesino', name: 'Fruver El Campesino', emoji: '🥬', distance: '250 m' },
  esquina: { id: 'esquina', name: 'Panadería La Esquina', emoji: '🥖', distance: '300 m' },
  pinos: { id: 'pinos', name: 'Minimercado Los Pinos', emoji: '🛒', distance: '450 m' },
  hernando: { id: 'hernando', name: 'Tienda Don Hernando', emoji: '🏪', distance: '600 m' },
};

// [tienda, producto, meta, opción, alcance, minutos que faltan]
const SEEDS = [
  ['campesino', 'tomate', 'vencer', 'lleva', 'daily', 190],
  ['esquina', 'pan-frances', 'floja', 'lleva', 'daily', 95],
  ['rosa', 'leche', 'vencer', 'directo', 'daily', 305],
  ['pinos', 'arroz', 'floja', 'directo', 'weekly', null],
  ['campesino', 'aguacate', 'ticket', 'combo', 'daily', 140],
  ['hernando', 'cafe', 'ticket', 'combo', 'weekly', null],
  ['esquina', 'almojabana', 'finde', 'combo', 'weekly', null],
  ['rosa', 'huevos', 'ticket', 'combo', 'daily', 230],
  ['pinos', 'aceite', 'floja', 'directo', 'weekly', null],
];

export function buildSeedPromos(now = Date.now()) {
  return SEEDS.map(([shopId, pid, goal, key, scope, mins], i) => {
    const p = getProduct(pid);
    const shop = SHOPS[shopId];
    const res = generatePromos({ id: p.id, name: p.name, category: p.category, price: p.price, perishable: p.perishable, unitWord: p.unitWord, goal, scope, now, shopName: shop.name });
    const option = res.options.find((o) => o.key === key);
    const win = windowFor(scope, now);
    const promo = promoFromOption(option, { id: `ej-${i}`, shopId, shopName: shop.name, ejemplo: true, name: p.name, category: p.category, emoji: p.emoji, scope, window: { startsAt: now - 3600000, endsAt: mins ? now + mins * 60000 : win.endsAt } });
    promo.distance = shop.distance;
    return promo;
  });
}
