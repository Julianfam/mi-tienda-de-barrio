// Almacén compartido en localStorage: lo que publica el tendero lo ve el vecino al instante.
export const STORE_KEY = 'mitienda.v1';

const DEFAULT = () => ({
  role: 'vecino',
  shop: { id: 'mia', name: 'Mi tienda', type: 'tienda', phone: '' },
  promos: [],
  inventory: [],
  favorites: [],
  vecinoName: '',
});

export function createStore(storage) {
  let state = DEFAULT();
  const listeners = new Set();
  try {
    const raw = storage && storage.getItem(STORE_KEY);
    if (raw) state = Object.assign(DEFAULT(), JSON.parse(raw));
  } catch (e) { state = DEFAULT(); }

  function save() {
    try { if (storage) storage.setItem(STORE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  function emit() { listeners.forEach((fn) => fn(state)); }
  function commit() { const ok = save(); emit(); return ok; }

  return {
    get: () => state,
    reload() {
      try { const raw = storage.getItem(STORE_KEY); if (raw) state = Object.assign(DEFAULT(), JSON.parse(raw)); } catch (e) {}
      emit();
    },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setRole(r) { state.role = r === 'tendero' ? 'tendero' : 'vecino'; return commit(); },
    setShop(patch) { state.shop = Object.assign({}, state.shop, patch); return commit(); },
    setVecinoName(n) { state.vecinoName = String(n || ''); return commit(); },
    addPromo(p) {
      state.promos = state.promos.filter((x) => x.id !== p.id);
      state.promos.unshift(p);
      return commit();
    },
    endPromo(id, now = Date.now()) {
      const p = state.promos.find((x) => x.id === id);
      if (p) p.endsAt = Math.min(p.endsAt, now);
      return commit();
    },
    removePromo(id) { state.promos = state.promos.filter((x) => x.id !== id); return commit(); },
    // Agrega al inventario; si ya existe el mismo código o nombre, lo actualiza (sin duplicar)
    addInventory(item) {
      const key = (x) => (x.code ? `c:${x.code}` : `n:${x.name.toLowerCase()}`);
      const i = state.inventory.findIndex((x) => key(x) === key(item));
      if (i >= 0) state.inventory[i] = Object.assign({}, state.inventory[i], item, { id: state.inventory[i].id });
      else state.inventory.unshift(item);
      const saved = commit();
      return { ok: saved, item: i >= 0 ? state.inventory[i] : item, updated: i >= 0 };
    },
    removeInventory(id) { state.inventory = state.inventory.filter((x) => x.id !== id); return commit(); },
    toggleFav(id) {
      const i = state.favorites.indexOf(id);
      if (i >= 0) state.favorites.splice(i, 1); else state.favorites.push(id);
      return commit();
    },
  };
}
