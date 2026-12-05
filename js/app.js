import { CATEGORIES, CATALOG, DEMO_CODES, catLabel, catEmoji, getProduct } from './catalog.js';
import * as E from './engine.js';
import { createStore } from './store.js';
import { buildSeedPromos } from './seed.js';
import { lookupBarcode, suggestFromColor, suggestFromText, makeInventoryItem, normalizeCode } from './lookup.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOW = () => Date.now();

let storage = null;
try { storage = window.localStorage; storage.setItem('__t', '1'); storage.removeItem('__t'); } catch (e) { storage = null; }
const store = createStore(storage);
const seeds = buildSeedPromos(NOW());

const ui = { cat: 'todo', scope: 'all', q: '', tab: 'crear', goal: 'floja', fscope: 'daily', shopType: 'tienda', published: {}, cur: { photo: null, emoji: null, code: null, id: null } };

// ---------- util ----------
let toastTimer;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg || 'Copiado ✅'); }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg || 'Copiado ✅'); } catch (e2) { toast('No pude copiar: selecciona el texto y cópialo.'); }
    ta.remove();
  }
}
function fillCats(sel) {
  sel.innerHTML = CATEGORIES.filter((c) => c.id !== 'todo').map((c) => `<option value="${c.id}">${c.emoji} ${c.label}</option>`).join('');
}
function thumbHtml(p, cls = 'pthumb') {
  const src = p.photo || p.photoUrl;
  return src ? `<div class="${cls}"><img src="${esc(src)}" alt="" loading="lazy"></div>` : `<div class="${cls}" aria-hidden="true">${esc(p.emoji || catEmoji(p.category))}</div>`;
}

// ---------- roles ----------
function setRole(role, persist = true) {
  if (persist) store.setRole(role);
  $('view-vecino').hidden = role !== 'vecino';
  $('view-tendero').hidden = role !== 'tendero';
  document.querySelectorAll('#roleSwitch button').forEach((b) => { const on = b.dataset.role === role; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  document.body.dataset.role = role;
  window.scrollTo(0, 0);
  renderAll();
}
$('roleSwitch').addEventListener('click', (e) => { const b = e.target.closest('button[data-role]'); if (b) setRole(b.dataset.role); });

// ---------- VECINO ----------
function allPromos() {
  return seeds.concat(store.get().promos);
}
function matches(p) {
  if (ui.cat !== 'todo') {
    if (ui.cat === 'combos') { if (p.optionKey !== 'combo' && p.category !== 'combos') return false; }
    else if (p.category !== ui.cat) return false;
  }
  if (ui.scope === 'daily' || ui.scope === 'weekly') { if (p.scope !== ui.scope) return false; }
  if (ui.scope === 'fav' && !store.get().favorites.includes(p.id)) return false;
  const q = ui.q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (q) {
    const hay = `${p.product} ${p.title} ${p.shopName} ${catLabel(p.category)}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!hay.includes(q)) return false;
  }
  return true;
}
function renderFilters() {
  $('filters').innerHTML = CATEGORIES.map((c) => `<button type="button" class="chip${ui.cat === c.id ? ' on' : ''}" data-cat="${c.id}">${c.emoji} ${c.label}</button>`).join('');
  document.querySelectorAll('#scopeFilter button').forEach((b) => b.classList.toggle('on', b.dataset.scope === ui.scope));
}
function promoCard(p, now) {
  const st = E.promoStatus(p, now);
  const fav = store.get().favorites.includes(p.id);
  const off = p.regularTotal > 0 ? Math.round((1 - p.promoPrice / p.regularTotal) * 100) : 0;
  const mine = !p.ejemplo;
  return `<article class="promo${st.urgent ? ' hot' : ''}" data-id="${esc(p.id)}">
    ${thumbHtml(p)}
    <div class="pbody">
      <div class="shop">${mine ? '⭐' : '🏪'} ${esc(p.shopName)}${p.distance ? ` · ${esc(p.distance)}` : ''}</div>
      <h3>${esc(p.title)}</h3>
      <p class="prod">${esc(p.product)}</p>
      <div class="price"><b>${E.cop(p.promoPrice)}</b>${off > 0 ? `<s>${E.cop(p.regularTotal)}</s><span class="off">-${off}%</span>` : ''}</div>
      <div class="meta">
        <span class="badge ${p.scope === 'weekly' ? 'wk' : 'dy'}">${p.scope === 'weekly' ? '📅 Esta semana' : '☀️ Hoy'}</span>
        <span class="badge time${st.urgent ? ' urgent' : ''}">⏱ ${esc(st.text)}</span>
        ${p.ejemplo ? '<span class="tag ej">Datos de ejemplo</span>' : '<span class="tag live">Publicada por tu tienda</span>'}
      </div>
    </div>
    <button type="button" class="fav${fav ? ' on' : ''}" data-fav="${esc(p.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de favoritas' : 'Guardar en favoritas'}">${fav ? '❤️' : '🤍'}</button>
    <button type="button" class="btn primary ask" data-ask="${esc(p.id)}">💬 Pedir / Apartar</button>
  </article>`;
}
function renderFeed() {
  const now = NOW();
  const list = allPromos().filter((p) => E.promoStatus(p, now).state === 'active').filter(matches)
    .sort((a, b) => (a.ejemplo - b.ejemplo) || (a.scope === b.scope ? a.endsAt - b.endsAt : a.scope === 'daily' ? -1 : 1));
  const daily = list.filter((p) => p.scope === 'daily'); const weekly = list.filter((p) => p.scope === 'weekly');
  let html = '';
  if (daily.length) html += `<h2 class="sec">☀️ Hoy <small>${daily.length}</small></h2>${daily.map((p) => promoCard(p, now)).join('')}`;
  if (weekly.length) html += `<h2 class="sec">📅 Esta semana <small>${weekly.length}</small></h2>${weekly.map((p) => promoCard(p, now)).join('')}`;
  if (!list.length) html = `<div class="empty">🔍<p>No hay promos con ese filtro.</p><button type="button" class="btn" id="clearFilters">Ver todas</button></div>`;
  $('feed').innerHTML = html;
}
$('filters').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { ui.cat = b.dataset.cat; renderFilters(); renderFeed(); } });
$('scopeFilter').addEventListener('click', (e) => { const b = e.target.closest('[data-scope]'); if (b) { ui.scope = b.dataset.scope; renderFilters(); renderFeed(); } });
$('q').addEventListener('input', (e) => { ui.q = e.target.value; renderFeed(); });
$('feed').addEventListener('click', (e) => {
  const f = e.target.closest('[data-fav]'); if (f) { store.toggleFav(f.dataset.fav); return; }
  const a = e.target.closest('[data-ask]'); if (a) { openWa(a.dataset.ask); return; }
  if (e.target.closest('#clearFilters')) { ui.cat = 'todo'; ui.scope = 'all'; ui.q = ''; $('q').value = ''; renderFilters(); renderFeed(); }
});

// ---------- WhatsApp: solo vista previa ----------
const wa = { promo: null, qty: 1, mode: 'apartar' };
function waRefresh() {
  const name = $('waName').value;
  $('waQty').textContent = wa.qty;
  const text = E.whatsappMessage({ promo: wa.promo, qty: wa.qty, name, mode: wa.mode });
  $('waText').value = text;
  document.querySelectorAll('#waMode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === wa.mode));
  const phone = wa.promo.ejemplo ? '' : store.get().shop.phone;
  $('waOpen').href = E.waLink(phone, text);
  $('waNote').textContent = phone ? `Se abrirá WhatsApp con el chat de ${wa.promo.shopName}. Tú decides si lo envías.`
    : wa.promo.ejemplo ? 'Tienda de ejemplo: no tiene número real, WhatsApp te dejará elegir un contacto para probar.' : 'Aún no pusiste el WhatsApp de tu tienda (Vista Tendero › Mi tienda): WhatsApp te dejará elegir el contacto.';
}
function openWa(id) {
  const p = allPromos().find((x) => x.id === id); if (!p) return;
  wa.promo = p; wa.qty = 1; wa.mode = 'apartar';
  $('waName').value = store.get().vecinoName || '';
  const off = p.regularTotal > 0 ? Math.round((1 - p.promoPrice / p.regularTotal) * 100) : 0;
  $('waPromo').innerHTML = `${thumbHtml(p, 'thumb')}<div><b>${esc(p.title)}</b><br><small>${esc(p.product)} · ${esc(p.shopName)}</small><br><b>${E.cop(p.promoPrice)}</b>${off > 0 ? ` <s>${E.cop(p.regularTotal)}</s>` : ''}</div>`;
  waRefresh(); $('waSheet').hidden = false; document.body.classList.add('noscroll');
}
function closeWa() { $('waSheet').hidden = true; document.body.classList.remove('noscroll'); }
$('waClose').addEventListener('click', closeWa);
$('waMode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { wa.mode = b.dataset.mode; waRefresh(); } });
$('waMinus').addEventListener('click', () => { wa.qty = Math.max(1, wa.qty - 1); waRefresh(); });
$('waPlus').addEventListener('click', () => { wa.qty = Math.min(99, wa.qty + 1); waRefresh(); });
$('waName').addEventListener('input', () => { store.setVecinoName($('waName').value); waRefresh(); });
$('waCopy').addEventListener('click', () => copyText($('waText').value, 'Mensaje copiado ✅'));

// ---------- TENDERO: pestañas ----------
function setTab(t) {
  ui.tab = t;
  document.querySelectorAll('#tTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  ['crear', 'plan', 'tienda'].forEach((k) => { $('tab-' + k).hidden = k !== t; });
  renderTendero();
}
$('tTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });

// ---------- TENDERO: creador + asistente IA ----------
function renderGoals() {
  $('fGoals').innerHTML = Object.entries(E.GOALS).map(([k, g]) => `<button type="button" role="radio" aria-checked="${ui.goal === k}" class="goal${ui.goal === k ? ' on' : ''}" data-goal="${k}"><span>${g.emoji}</span><b>${g.label}</b></button>`).join('');
  document.querySelectorAll('#fScope button').forEach((b) => b.classList.toggle('on', b.dataset.scope === ui.fscope));
}
function readForm() {
  const category = $('fCat').value;
  return {
    id: ui.cur.id, name: $('fName').value.trim(), category, price: Number($('fPrice').value), cost: Number($('fCost').value) || 0,
    goal: ui.goal, scope: ui.fscope, expectedUnits: Number($('fUnits').value), liquidate: $('fLiquid').checked,
    perishable: (getProduct(ui.cur.id) || {}).perishable, unitWord: (getProduct(ui.cur.id) || {}).unitWord,
    shopName: store.get().shop.name && store.get().shop.name !== 'Mi tienda' ? store.get().shop.name : '',
  };
}
function refreshForm() {
  const f = readForm();
  const perish = E.isPerishable(f.category, f.perishable);
  $('liqRow').hidden = !(perish && ui.goal === 'vencer');
  if ($('liqRow').hidden) $('fLiquid').checked = false;
  const hint = $('costHint');
  if (f.price > 0 && !(f.cost > 0)) {
    hint.textContent = `Sin costo escrito uso ${E.cop(E.defaultCost(f.price, f.category))} (estimado típico de ${catLabel(f.category).toLowerCase()}). Escribe tu costo real para números exactos.`;
  } else if (f.price > 0) {
    hint.textContent = `Tu margen normal hoy: ${E.marginPct(f.price, f.cost)}% (ganas ${E.cop(f.price - f.cost)} por unidad).`;
  } else hint.textContent = '';
  const fp = $('formPhoto'); fp.hidden = !ui.cur.photo;
  if (ui.cur.photo) $('formPhotoImg').src = ui.cur.photo;
  renderOptions(f);
}
function renderOptions(f) {
  const box = $('options'); const w = $('warnings');
  if (!(f.price > 0) || !f.name) {
    w.innerHTML = ''; box.innerHTML = `<p class="hint">Escribe un producto y su precio: te propongo 3 promos que cuidan tu margen.</p>`; return;
  }
  const res = E.generatePromos(Object.assign({}, f, { now: NOW() }));
  w.innerHTML = res.warnings.map((x) => `<p class="warn">⚠️ ${esc(x)}</p>`).join('');
  const costLine = res.costIsDefault ? `costo estimado ${E.cop(res.cost)}` : `costo ${E.cop(res.cost)}`;
  box.innerHTML = `<p class="hint">Basado en: ${esc(res.name)} · precio ${E.cop(res.price)} · ${costLine} · ${E.GOALS[res.goal].label.toLowerCase()} · ${res.scope === 'weekly' ? 'esta semana' : 'hoy'}</p>` +
    res.options.map((o) => optionCard(o, res)).join('');
}
function optionCard(o, res) {
  const loss = o.profitPerPack < 0;
  const safe = !o.liquidation && o.marginPct >= E.MIN_MARGIN;
  const badge = o.liquidation ? '<span class="chk loss">⚠️ Liquidación: pierdes plata a propósito</span>'
    : o.noRoom ? '<span class="chk warnb">⚠️ Sin espacio para descontar</span>'
    : safe ? `<span class="chk ok">✅ Margen protegido (mín. ${E.MIN_MARGIN}%)</span>` : '<span class="chk warnb">⚠️ Margen bajo</span>';
  const costLabel = o.items.length > 1 ? 'Costo del combo' : o.mainUnits > 1 ? `Costo de ${o.mainUnits}` : 'Costo unitario';
  const pubKey = `${o.key}`;
  const done = ui.published[pubKey] === signature(o, res);
  return `<article class="opt${o.recommended ? ' rec' : ''}" data-key="${o.key}">
    <div class="opt-top"><h3>${esc(o.title)}</h3>${o.recommended ? '<span class="tag rec">⭐ Recomendada</span>' : ''}</div>
    <p class="why">${esc(o.why)}</p>
    <div class="price"><b>${E.cop(o.promoPrice)}</b><s>${E.cop(o.regularTotal)}</s>${o.discountPct > 0 ? `<span class="off">-${o.discountPct}%</span>` : ''}<small>${esc(o.packLabel)}</small></div>
    <div class="math">
      <div><span>${costLabel}</span><b>${E.cop(o.packCost)}</b></div>
      <div><span>Precio promo</span><b>${E.cop(o.promoPrice)}</b></div>
      <div><span>Margen</span><b class="${loss ? 'neg' : ''}">${o.marginPct}%</b></div>
      <div><span>Ganancia por paquete</span><b class="${loss ? 'neg' : ''}">${E.cop(o.profitPerPack)}</b></div>
      <div class="wide"><span>Ganancia estimada (si vendes ${res.expected} unidades ≈ ${o.estPacks} paq.)</span><b class="${loss ? 'neg' : ''}">${E.cop(o.estProfit)}</b></div>
    </div>
    ${badge}
    <p class="hours">⏰ <b>Mejor hora:</b> ${esc(o.hours)}</p>
    <div class="copy"><p><b>Texto para la app</b><br>${esc(o.copyApp)}</p><button type="button" class="btn sm" data-copy="app">📋 Copiar</button></div>
    <div class="copy"><p><b>Para tu estado de WhatsApp</b><br>${esc(o.copyWhatsApp).replace(/\n/g, '<br>')}</p><button type="button" class="btn sm" data-copy="wa">📋 Copiar</button></div>
    <button type="button" class="btn primary big" data-publish="${o.key}">${done ? '✅ Publicada · tocar para actualizar' : '🚀 Publicar promo'}</button>
  </article>`;
}
const signature = (o, res) => `${res.name}|${o.promoPrice}|${res.scope}`;
let lastRes = null;
function currentResult() { const f = readForm(); return E.generatePromos(Object.assign({}, f, { now: NOW() })); }

$('options').addEventListener('click', (e) => {
  const card = e.target.closest('.opt'); if (!card) return;
  const res = currentResult(); if (res.error) return;
  const o = res.options.find((x) => x.key === card.dataset.key);
  const c = e.target.closest('[data-copy]');
  if (c) { copyText(c.dataset.copy === 'app' ? o.copyApp : o.copyWhatsApp, c.dataset.copy === 'app' ? 'Texto de la app copiado ✅' : 'Texto para tu estado copiado ✅'); return; }
  if (e.target.closest('[data-publish]')) publishOption(o, res);
});
function publishOption(o, res) {
  const s = store.get().shop;
  const prod = getProduct(ui.cur.id);
  const promo = E.promoFromOption(o, {
    shopId: s.id, shopName: s.name || 'Mi tienda', name: res.name, category: res.category, emoji: ui.cur.emoji || (prod && prod.emoji) || catEmoji(res.category),
    photo: ui.cur.photo, scope: res.scope, window: res.window,
  });
  const ok = store.addPromo(promo);
  ui.published[o.key] = signature(o, res);
  refreshForm();
  toast(ok ? '🚀 ¡Publicada! Ya la ven los vecinos (cambia a Vista Vecino).' : '⚠️ Publicada, pero la foto no cupo en el almacenamiento del navegador.');
}
['fName', 'fPrice', 'fCost', 'fUnits', 'fCat'].forEach((id) => $(id).addEventListener('input', () => { if (id === 'fName') onNameInput(); refreshForm(); }));
$('fCat').addEventListener('change', refreshForm);
$('fLiquid').addEventListener('change', refreshForm);
function onNameInput() {
  const v = $('fName').value.trim().toLowerCase();
  const exact = CATALOG.find((p) => p.name.toLowerCase() === v);
  const inv = store.get().inventory.find((p) => p.name.toLowerCase() === v);
  if (inv) applyProduct(inv, false); else if (exact) applyProduct(exact, false);
  else ui.cur.id = null;
  $('nameList').innerHTML = Array.from(new Set(store.get().inventory.map((p) => p.name).concat(CATALOG.map((p) => p.name)))).map((n) => `<option value="${esc(n)}">`).join('');
}
function applyProduct(p, setName = true) {
  const cat = p.category && p.category !== 'todo' ? p.category : 'despensa';
  if (setName) $('fName').value = p.name;
  $('fCat').value = cat;
  if (p.price) $('fPrice').value = p.price;
  $('fCost').value = p.cost && !p.costIsDefault ? p.cost : '';
  ui.cur = { photo: p.photo || null, emoji: p.emoji || null, code: p.code || null, id: getProduct(p.id) ? p.id : (CATALOG.find((c) => c.name === p.name) || {}).id || null };
}
function loadProduct(p, opts = {}) {
  applyProduct(p, true);
  if (opts.goal) { ui.goal = opts.goal; ui.fscope = E.GOALS[opts.goal].scope; }
  ui.published = {};
  renderGoals(); refreshForm();
}
$('fGoals').addEventListener('click', (e) => {
  const b = e.target.closest('[data-goal]'); if (!b) return;
  ui.goal = b.dataset.goal; ui.fscope = E.GOALS[ui.goal].scope; renderGoals(); refreshForm();
});
$('fScope').addEventListener('click', (e) => { const b = e.target.closest('[data-scope]'); if (b) { ui.fscope = b.dataset.scope; renderGoals(); refreshForm(); } });
$('formPhotoClear').addEventListener('click', () => { ui.cur.photo = null; refreshForm(); });

function renderQuick() {
  const inv = store.get().inventory;
  const have = inv.map((p, i) => `<button type="button" class="chip" data-inv="${i}">${p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(p.emoji || catEmoji(p.category))} ${esc(p.name)}</button>`).join('');
  const ex = [getProduct('leche'), getProduct('tomate'), getProduct('pan-tajado'), getProduct('arroz')].map((p) => `<button type="button" class="chip dim" data-ex="${p.id}">${p.emoji} ${esc(p.name)}</button>`).join('');
  $('quickItems').innerHTML = (inv.length ? `<span class="lbl">Mis productos</span>${have}` : '') + `<span class="lbl">Ejemplos para probar</span>${ex}`;
}
$('quickItems').addEventListener('click', (e) => {
  const i = e.target.closest('[data-inv]'); if (i) { loadProduct(store.get().inventory[Number(i.dataset.inv)]); return; }
  const x = e.target.closest('[data-ex]'); if (x) loadProduct(getProduct(x.dataset.ex));
});

// ---------- TENDERO: plan semanal ----------
function renderPlan() {
  $('shopType').innerHTML = Object.entries(E.SHOP_TYPES).map(([k, t]) => `<button type="button" class="chip${ui.shopType === k ? ' on' : ''}" data-type="${k}">${t.emoji} ${t.label}</button>`).join('');
  const now = NOW(); const s = store.get();
  const plan = E.weeklyPlan(ui.shopType, now, s.shop.name !== 'Mi tienda' ? s.shop.name : '');
  $('planList').innerHTML = plan.map((d) => {
    const id = planId(d); const active = s.promos.some((p) => p.id === id);
    const o = d.option; const dt = new Date(d.date);
    return `<article class="day${d.isToday ? ' today' : ''}" data-dow="${d.dow}">
      <div class="day-head"><b>${E.dayName(d.dow).replace(/^./, (c) => c.toUpperCase())}</b><small>${d.isToday ? 'Hoy' : `${E.dayShort(dt.getDay())} ${dt.getDate()}`}</small>${active ? '<span class="tag live">Activada</span>' : ''}</div>
      <h3>${d.product.emoji} ${esc(d.theme)}</h3>
      <p class="prod">${esc(o.title)} · ${esc(d.product.name)}</p>
      <div class="price"><b>${E.cop(o.promoPrice)}</b><s>${E.cop(o.regularTotal)}</s><span class="off">-${o.discountPct}%</span></div>
      <p class="hint">Margen ${o.marginPct}% · ganas ${E.cop(o.profitPerPack)} por paquete · ${esc(E.GOALS[d.goal].label.toLowerCase())}</p>
      <div class="btnrow"><button type="button" class="btn ${active ? '' : 'primary'}" data-activate="${d.dow}">${active ? '↩️ Quitar' : d.isToday ? '⚡ Activar hoy' : '🗓️ Programar'}</button><button type="button" class="btn" data-edit="${d.dow}">✏️ Editar</button></div>
    </article>`;
  }).join('');
}
const planId = (d) => `plan-${ui.shopType}-${d.dow}-${new Date(d.date).toISOString().slice(0, 10)}`;
$('shopType').addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { ui.shopType = b.dataset.type; renderPlan(); } });
$('planList').addEventListener('click', (e) => {
  const now = NOW(); const s = store.get();
  const plan = E.weeklyPlan(ui.shopType, now, s.shop.name !== 'Mi tienda' ? s.shop.name : '');
  const a = e.target.closest('[data-activate]'); const ed = e.target.closest('[data-edit]');
  const d = plan.find((x) => x.dow === Number((a || ed || {}).dataset && (a ? a.dataset.activate : ed.dataset.edit)));
  if (!d) return;
  if (a) {
    const id = planId(d);
    if (s.promos.some((p) => p.id === id)) { store.removePromo(id); toast('Promo quitada.'); return; }
    const promo = E.promoFromOption(d.option, { id, shopId: s.shop.id, shopName: s.shop.name || 'Mi tienda', name: d.product.name, category: d.product.category, emoji: d.product.emoji, scope: 'daily', window: d.window });
    store.addPromo(promo);
    toast(d.isToday ? '⚡ Activada: los vecinos ya la ven.' : `🗓️ Programada para el ${E.dayName(d.dow)}.`);
  } else if (ed) {
    setTab('crear'); loadProduct(d.product, { goal: d.goal }); window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`Editando: ${d.theme}`);
  }
});

// ---------- TENDERO: mi tienda ----------
function renderTienda() {
  const s = store.get();
  if (document.activeElement !== $('shopName')) $('shopName').value = s.shop.name === 'Mi tienda' ? '' : s.shop.name;
  if (document.activeElement !== $('shopPhone')) $('shopPhone').value = s.shop.phone || '';
  $('invList').innerHTML = s.inventory.length ? s.inventory.map((p, i) => `<div class="inv">${thumbHtml(p, 'thumb')}<div class="inv-b"><b>${esc(p.name)}</b><small>${catLabel(p.category)} · ${p.price ? E.cop(p.price) : 'sin precio'}${p.cost ? ` · costo ${E.cop(p.cost)}` : ' · costo automático'}${p.code ? ` · cód. ${esc(p.code)}` : ''}</small><small class="src">${esc(sourceName(p.source))}</small></div><div class="inv-a"><button type="button" class="btn sm primary" data-promo="${i}">✨ Promo</button><button type="button" class="btn sm" data-del="${esc(p.id)}" aria-label="Quitar">🗑️</button></div></div>`).join('')
    : '<p class="hint">Aún no tienes productos. Usa «Agregar producto con cámara» en la pestaña Crear promo.</p>';
  const now = NOW();
  $('myPromos').innerHTML = s.promos.length ? s.promos.map((p) => { const st = E.promoStatus(p, now); return `<div class="inv">${thumbHtml(p, 'thumb')}<div class="inv-b"><b>${esc(p.title)}</b><small>${esc(p.product)} · ${E.cop(p.promoPrice)} · ${p.scope === 'weekly' ? 'semana' : 'día'}</small><small class="src">${st.state === 'active' ? '🟢' : st.state === 'scheduled' ? '🟡' : '⚪'} ${esc(st.text)}</small></div><div class="inv-a">${st.state !== 'expired' ? `<button type="button" class="btn sm" data-end="${esc(p.id)}">Terminar</button>` : ''}<button type="button" class="btn sm" data-rm="${esc(p.id)}" aria-label="Quitar">🗑️</button></div></div>`; }).join('')
    : '<p class="hint">Todavía no has publicado promos.</p>';
}
const sourceName = (s) => ({ local: 'Catálogo local (ejemplo)', off: 'Open Food Facts', foto: 'Foto con la cámara', manual: 'Escrito a mano', demo: 'Escaneo demo (ejemplo)' }[s] || 'Escrito a mano');
$('shopName').addEventListener('input', () => store.setShop({ name: $('shopName').value.trim() || 'Mi tienda' }));
$('shopPhone').addEventListener('input', () => store.setShop({ phone: $('shopPhone').value }));
$('invList').addEventListener('click', (e) => {
  const p = e.target.closest('[data-promo]'); if (p) { setTab('crear'); loadProduct(store.get().inventory[Number(p.dataset.promo)]); window.scrollTo(0, 0); return; }
  const d = e.target.closest('[data-del]'); if (d) store.removeInventory(d.dataset.del);
});
$('myPromos').addEventListener('click', (e) => {
  const a = e.target.closest('[data-end]'); if (a) { store.endPromo(a.dataset.end); toast('Promo terminada.'); return; }
  const r = e.target.closest('[data-rm]'); if (r) store.removePromo(r.dataset.rm);
});

// ---------- CÁMARA ----------
const cam = { stream: null, detector: null, loop: false, res: null, demoIdx: 0 };
const video = $('camVideo');
const status = (t) => { $('camStatus').textContent = t; };

async function makeDetector() {
  if (cam.detector) return cam.detector;
  if (!('BarcodeDetector' in window)) return null;
  let formats = ['ean_13', 'ean_8', 'upc_a', 'qr_code'];
  try { const sup = await window.BarcodeDetector.getSupportedFormats(); formats = formats.filter((f) => sup.includes(f)); } catch (e) {}
  if (!formats.length) return null;
  try { cam.detector = new window.BarcodeDetector({ formats }); } catch (e) { cam.detector = null; }
  return cam.detector;
}
function openCam() { $('camSheet').hidden = false; document.body.classList.add('noscroll'); }
function stopCam() {
  cam.loop = false;
  if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
  cam.stream = null; video.srcObject = null;
  $('viewfinder').classList.remove('live'); $('camSnap').disabled = true; $('camStart').textContent = '📷 Abrir cámara';
}
function closeCam() { stopCam(); $('camSheet').hidden = true; document.body.classList.remove('noscroll'); }
async function startCam() {
  if (cam.stream) { stopCam(); status('Cámara apagada.'); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status('Este navegador no deja abrir la cámara aquí (hace falta una conexión segura https). Usa «Cámara del celular» o escribe el código.'); return;
  }
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
    video.srcObject = cam.stream; await video.play().catch(() => {});
    $('viewfinder').classList.add('live'); $('camSnap').disabled = false; $('camStart').textContent = '⏹ Apagar cámara';
    const det = await makeDetector();
    if (det) { status('Apunta al código de barras: lo leo solo. Para frutas o pan, toca «Tomar foto».'); cam.loop = true; scanLoop(det); }
    else status('Cámara lista. Este navegador no lee códigos solo: toma una foto o escribe el código.');
  } catch (e) {
    cam.stream = null;
    status(e && e.name === 'NotAllowedError' ? 'Permiso de cámara negado. Actívalo en el navegador o usa «Cámara del celular».'
      : e && e.name === 'NotFoundError' ? 'No encontré una cámara en este dispositivo. Usa «Cámara del celular» o escribe el código.'
      : 'No pude abrir la cámara. Usa «Cámara del celular» o escribe el código.');
  }
}
async function scanLoop(det) {
  if (!cam.loop) return;
  try {
    if (video.readyState >= 2) {
      const codes = await det.detect(video);
      if (codes && codes.length) { cam.loop = false; if (navigator.vibrate) navigator.vibrate(60); await handleRaw(codes[0].rawValue, null); return; }
    }
  } catch (e) {}
  setTimeout(() => scanLoop(det), 250);
}
function toCanvas(src, maxSide = 640) {
  const w = src.videoWidth || src.naturalWidth || src.width; const h = src.videoHeight || src.naturalHeight || src.height;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function dominantColor(canvas) {
  const w = $('work'); const ctx = w.getContext('2d', { willReadFrequently: true });
  const sw = canvas.width * 0.6; const sh = canvas.height * 0.6;
  ctx.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, 32, 32);
  const d = ctx.getImageData(0, 0, 32, 32).data; let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]); const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx - mn < 28 || mx > 235 || mx < 25) continue; // ignora fondo blanco, negro o gris
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  }
  return n > 40 ? { r: r / n, g: g / n, b: b / n } : null;
}
async function processCanvas(canvas, sourceKind) {
  const photo = canvas.toDataURL('image/jpeg', 0.72);
  const det = await makeDetector();
  if (det) {
    try { const codes = await det.detect(canvas); if (codes && codes.length) { await handleRaw(codes[0].rawValue, photo); return; } } catch (e) {}
  }
  const color = dominantColor(canvas);
  showResult(null, photo, color ? suggestFromColor(color) : [], sourceKind);
}
async function handleRaw(raw, photo, demo = false) {
  status('Buscando el producto…');
  const res = await lookupBarcode(raw);
  if (demo && res.found) { res.sourceLabel = 'Escaneo demo · catálogo local (datos de ejemplo)'; res.demo = true; }
  if (res.found) status(`Encontrado: ${res.name}`); else status(res.message || 'No encontré ese código.');
  showResult(res, photo, [], 'barcode');
}
function setThumb(photo, photoUrl, emoji) {
  const t = $('rThumb');
  const src = photo || photoUrl;
  t.innerHTML = src ? `<img src="${esc(src)}" alt="Foto del producto">` : esc(emoji || '🛒');
}
function showResult(res, photo, suggestions, kind) {
  const box = $('camResult'); box.hidden = false;
  const r = res || { found: false };
  cam.res = { code: r.code || null, photo: photo || null, photoUrl: r.photoUrl || null, emoji: r.emoji || null, source: r.demo ? 'demo' : r.source === 'off' ? 'off' : r.source === 'local' ? 'local' : photo ? 'foto' : 'manual', perishable: r.perishable };
  $('rName').value = r.name || ''; $('rCat').value = r.category && r.category !== 'todo' ? r.category : 'despensa';
  $('rPrice').value = r.price || ''; $('rCost').value = '';
  $('rCost').placeholder = r.suggestedCost ? `automático (${E.cop(r.suggestedCost)})` : 'automático';
  $('rSource').textContent = r.found ? `✅ ${r.sourceLabel}` : photo ? '📸 Foto tomada con la cámara' : '✍️ Sin coincidencia';
  $('rMsg').textContent = r.message || (r.found && r.price ? 'Precio sugerido de ejemplo: ajústalo al tuyo.' : '');
  setThumb(photo, r.photoUrl, r.emoji);
  const vis = $('rVisual');
  if (photo && !r.found) {
    vis.hidden = false;
    const top = suggestions[0];
    $('rVisualHint').textContent = suggestions.length
      ? 'v0.1 lee el color dominante de tu foto y lo compara con productos frescos del catálogo local; la foto no sale del celular. Al conectar un modelo de visión, aquí llegará el nombre exacto. Confirma con 1 toque:'
      : 'No pude reconocer el color. Escribe el nombre del producto (te sugiero mientras escribes).';
    $('rVisualChips').innerHTML = suggestions.map((s, i) => `<button type="button" class="chip${i === 0 ? ' on' : ''}" data-sug="${s.id}">${s.emoji} ${esc(s.name)}</button>`).join('');
    if (top && top.score >= 0.5) applySuggestion(top.id, true);
  } else vis.hidden = true;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function applySuggestion(id, quiet) {
  const p = getProduct(id); if (!p) return;
  $('rName').value = p.name; $('rCat').value = p.category; $('rPrice').value = p.price; $('rCost').value = '';
  $('rCost').placeholder = `automático (${E.cop(E.defaultCost(p.price, p.category))})`;
  cam.res.emoji = p.emoji; cam.res.perishable = p.perishable; cam.res.sugId = p.id;
  document.querySelectorAll('#rVisualChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.sug === id));
  if (!quiet) toast(`Listo: ${p.name}`);
}
$('rVisualChips').addEventListener('click', (e) => { const b = e.target.closest('[data-sug]'); if (b) applySuggestion(b.dataset.sug); });
$('rName').addEventListener('input', () => {
  if (!$('rVisual').hidden) {
    const s = suggestFromText($('rName').value, 4).filter((x) => getProduct(x.id));
    if (s.length) $('rVisualChips').innerHTML = s.map((x) => `<button type="button" class="chip" data-sug="${x.id}">${x.emoji} ${esc(x.name)}</button>`).join('');
  }
});

function collectResult() {
  const name = $('rName').value.trim();
  if (!name) { toast('Escribe o elige el nombre del producto.'); $('rName').focus(); return null; }
  const r = cam.res || {};
  const item = makeInventoryItem({
    name, category: $('rCat').value, price: $('rPrice').value, cost: $('rCost').value, code: r.code,
    photo: r.photo || r.photoUrl || null, source: r.source, emoji: r.emoji, perishable: typeof r.perishable === 'boolean' ? r.perishable : null,
  });
  return item;
}
function saveItem(item) {
  const out = store.addInventory(item);
  if (!out.ok) toast('⚠️ No cupo la foto en el almacenamiento: agregué el producto, pero sin guardar la foto.');
  return out;
}
$('rAdd').addEventListener('click', () => {
  const item = collectResult(); if (!item) return;
  const out = saveItem(item);
  toast(out.updated ? `Actualicé ${item.name} en tu catálogo ✅` : `Agregado a tu catálogo: ${item.name} ✅`);
  $('camResult').hidden = true; status('Listo. Escanea otro producto o cierra.');
});
$('rAddPromo').addEventListener('click', () => {
  const item = collectResult(); if (!item) return;
  if (!(item.price > 0)) { toast('Escribe el precio normal para crear la promo.'); $('rPrice').focus(); return; }
  const out = saveItem(item);
  closeCam(); setTab('crear');
  loadProduct(out.item, { goal: ui.goal });
  window.scrollTo({ top: 0, behavior: 'smooth' });
  toast(`${item.name} ya está en el asistente IA 🤖`);
});

$('openCam').addEventListener('click', openCam);
$('camClose').addEventListener('click', closeCam);
$('camStart').addEventListener('click', startCam);
$('camSnap').addEventListener('click', async () => {
  if (!cam.stream) return;
  cam.loop = false;
  await processCanvas(toCanvas(video), 'camara');
});
$('camFile').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0]; if (!file) return;
  status('Leyendo la foto…');
  try {
    let src;
    if (window.createImageBitmap) src = await createImageBitmap(file);
    else src = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = URL.createObjectURL(file); });
    await processCanvas(toCanvas(src), 'archivo');
  } catch (err) { status('No pude leer esa imagen. Prueba con otra foto.'); }
  e.target.value = '';
});
$('codeGo').addEventListener('click', () => { const v = $('codeInput').value; if (!normalizeCode(v)) { status('Escribe un código de 8, 12 o 13 dígitos.'); return; } handleRaw(v, null); });
$('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('codeGo').click(); });
$('demoScan').addEventListener('click', () => { const code = DEMO_CODES[cam.demoIdx++ % DEMO_CODES.length]; $('codeInput').value = code; handleRaw(code, null, true); });
$('demoPhoto').addEventListener('click', () => {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
  x.fillStyle = '#efe6d6'; x.fillRect(0, 0, 320, 240);
  x.fillStyle = 'hsl(6,72%,46%)'; x.beginPath(); x.ellipse(160, 130, 86, 74, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.ellipse(130, 105, 22, 12, -0.6, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#3d7a3a'; x.beginPath(); x.ellipse(160, 62, 28, 9, 0, 0, Math.PI * 2); x.fill();
  status('Foto demo (datos de ejemplo): un tomate dibujado.');
  const photo = c.toDataURL('image/jpeg', 0.8);
  const color = dominantColor(c);
  showResult(null, photo, color ? suggestFromColor(color) : [], 'demo');
  cam.res.source = 'demo';
});

// ---------- arranque ----------
function renderTendero() {
  if (ui.tab === 'crear') { renderQuick(); }
  if (ui.tab === 'plan') renderPlan();
  if (ui.tab === 'tienda') renderTienda();
}
function renderAll() {
  if (store.get().role === 'vecino') { renderFilters(); renderFeed(); } else renderTendero();
}
store.onChange(() => { renderAll(); if (store.get().role === 'tendero' && ui.tab === 'crear') refreshForm(); });
window.addEventListener('storage', () => store.reload());
setInterval(() => { if (store.get().role === 'vecino') renderFeed(); else if (ui.tab === 'tienda') renderTienda(); }, 30000);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('camSheet').hidden) closeCam(); if (!$('waSheet').hidden) closeWa(); } });

fillCats($('fCat')); fillCats($('rCat'));
$('fCat').value = 'despensa';
$('nameList').innerHTML = CATALOG.map((p) => `<option value="${esc(p.name)}">`).join('');
renderGoals(); refreshForm();
const hashRole = location.hash === '#tendero' ? 'tendero' : location.hash === '#vecino' ? 'vecino' : null;
setRole(hashRole || store.get().role, !!hashRole);
window.__app = { store, ui, E }; // para pruebas automáticas
