import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.js';

const ADMIN_EMAIL = 'masonwaynerose@gmail.com';
const SVG_NS = 'http://www.w3.org/2000/svg';

// Normalize 127.0.0.1 -> localhost so Firebase Google Sign-In popup always uses authorized origin
const standaloneUrl = new URL(window.location.href);
if (standaloneUrl.hostname === '127.0.0.1') {
  standaloneUrl.hostname = 'localhost';
  window.location.replace(standaloneUrl.toString());
}

const VEHICLE_SIZE_RULES = {
  sedan: { label: 'Sedan / Coupe', detailMin: 1.0, detailMax: 1.25, maintAdd: 0 },
  suv: { label: 'SUV / Crossover', detailMin: 1.2, detailMax: 1.48, maintAdd: 5 },
  truck: { label: 'Truck / Full-Size', detailMin: 1.32, detailMax: 1.65, maintAdd: 10 },
  oversized: { label: 'XL SUV / Crew Van', detailMin: 1.45, detailMax: 1.8, maintAdd: 15 }
};

const CONDITION_RULES = {
  light: { label: 'Light / Maintenance Clean', detailMin: 1.0, detailMax: 1.15 },
  moderate: { label: 'Everyday / Moderate Use', detailMin: 1.1, detailMax: 1.3 },
  heavy: { label: 'Heavy Dirt / Deep Reset', detailMin: 1.28, detailMax: 1.55 },
  pet_hair: { label: 'Heavy Pet Hair / Odor', detailMin: 1.25, detailMax: 1.5 }
};

const ZONE_TO_SERVICE = {
  interior: 'interior-deep',
  exterior: 'exterior-decon',
  wax: 'wax-protection',
  engine: 'engine-bay',
  headlights: 'headlight-restore',
  maintenance: 'oil-change',
  full: 'full-detail'
};

// Kintsugi fracture SVG presets for organic variety across hovered buttons/cards
const CRACK_PRESETS = [
  {
    main: 'M0,26 L18,22 L31,14 L46,19 L62,9 L79,16 L100,11',
    veins: ['M31,14 L38,4 L45,0', 'M46,19 L54,31 L61,40', 'M62,9 L68,2', 'M18,22 L12,35']
  },
  {
    main: 'M0,12 L19,17 L34,8 L52,22 L69,14 L84,25 L100,19',
    veins: ['M34,8 L41,0', 'M52,22 L45,36 L39,40', 'M69,14 L77,4', 'M84,25 L92,37']
  },
  {
    main: 'M14,0 L24,13 L39,18 L47,30 L66,24 L82,12 L100,17',
    veins: ['M39,18 L55,8 L63,0', 'M24,13 L10,24 L0,29', 'M47,30 L49,40', 'M66,24 L79,36']
  },
  {
    main: 'M0,30 L21,21 L35,26 L53,12 L71,19 L86,9 L100,4',
    veins: ['M21,21 L26,8 L31,0', 'M53,12 L48,0', 'M71,19 L64,34 L60,40', 'M35,26 L30,40']
  }
];

const state = {
  catalog: [],
  vehicleSize: 'sedan',
  conditionLevel: 'moderate',
  activeZone: 'interior',
  selectedIds: new Set(['interior-deep']),
  csrfToken: null,
  currentUser: null,
  isAdmin: false,
  bookings: [],
  securityEvents: [],
  statusFilter: 'all',
  searchQuery: '',
  activeTab: 'bookings',
  lightboxIndex: 0,
  galleryItems: [],
  unsubBookings: null,
  unsubSecurity: null
};

// Safe DOM helper
function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'className') {
      node.className = v;
    } else if (k === 'hidden') {
      node.hidden = Boolean(v);
    } else {
      node.setAttribute(k, String(v));
    }
  }
  if (text) node.textContent = text;
  return node;
}

function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

const crackTimers = new WeakMap();

function ensureCrackGradientDefs() {
  if (document.getElementById('crack-gradient-defs')) return;
  const defsSvg = document.createElementNS(SVG_NS, 'svg');
  defsSvg.setAttribute('id', 'crack-gradient-defs');
  defsSvg.setAttribute('class', 'sr-only');
  defsSvg.setAttribute('aria-hidden', 'true');
  defsSvg.setAttribute('focusable', 'false');
  defsSvg.setAttribute('width', '0');
  defsSvg.setAttribute('height', '0');

  const defs = document.createElementNS(SVG_NS, 'defs');

  const makeGrad = (id, x1, y1, x2, y2, stops) => {
    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', id);
    grad.setAttribute('gradientUnits', 'userSpaceOnUse');
    grad.setAttribute('x1', x1);
    grad.setAttribute('y1', y1);
    grad.setAttribute('x2', x2);
    grad.setAttribute('y2', y2);
    for (const [offset, color] of stops) {
      const stop = document.createElementNS(SVG_NS, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', color);
      grad.appendChild(stop);
    }
    return grad;
  };

  defs.appendChild(
    makeGrad('crack-grad-main', '0', '0', '100', '40', [
      ['0%', '#FFF0B8'],
      ['28%', '#E6B84C'],
      ['55%', '#E07A38'],
      ['80%', '#D96B8A'],
      ['100%', '#9FB6D9']
    ])
  );
  defs.appendChild(
    makeGrad('crack-grad-vein', '100', '0', '0', '40', [
      ['0%', '#F4D97B'],
      ['40%', '#E07A38'],
      ['75%', '#C96A8B'],
      ['100%', '#8FA8C8']
    ])
  );

  defsSvg.appendChild(defs);
  document.body.prepend(defsSvg);
}

function triggerCrack(target) {
  if (!target) return;
  const prevTimer = crackTimers.get(target);
  if (prevTimer) clearTimeout(prevTimer);
  target.classList.remove('is-cracking');
  // Force reflow so rapid repeat clicks replay the draw animation cleanly
  void target.offsetWidth;
  target.classList.add('is-cracking');
  crackTimers.set(
    target,
    setTimeout(() => {
      target.classList.remove('is-cracking');
      crackTimers.delete(target);
    }, 720)
  );
}

function wireClickCracks() {
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target?.closest?.('.gold-crack');
    if (target) triggerCrack(target);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target?.closest?.('.gold-crack');
    if (target) triggerCrack(target);
  });
}

function injectGoldCracks(root = document) {
  ensureCrackGradientDefs();
  const targets = root.querySelectorAll('.gold-crack');
  targets.forEach((node, idx) => {
    if (node.dataset.crackedReady === '1') return;
    node.dataset.crackedReady = '1';
    const preset = CRACK_PRESETS[idx % CRACK_PRESETS.length];

    const flash = document.createElement('span');
    flash.className = 'crack-flash';
    flash.setAttribute('aria-hidden', 'true');

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'crack-svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const mainPath = document.createElementNS(SVG_NS, 'path');
    mainPath.setAttribute('class', 'crack-main');
    mainPath.setAttribute('pathLength', '100');
    mainPath.setAttribute('d', preset.main);
    svg.appendChild(mainPath);

    for (const veinD of preset.veins) {
      const vp = document.createElementNS(SVG_NS, 'path');
      vp.setAttribute('class', 'crack-vein');
      vp.setAttribute('pathLength', '100');
      vp.setAttribute('d', veinD);
      svg.appendChild(vp);
    }

    node.appendChild(flash);
    node.appendChild(svg);
  });
}

function computeServiceRange(item) {
  const sizeRule = VEHICLE_SIZE_RULES[state.vehicleSize] || VEHICLE_SIZE_RULES.sedan;
  const condRule = CONDITION_RULES[state.conditionLevel] || CONDITION_RULES.moderate;
  const base = Number(item.startingPrice) || 0;
  if (item.category === 'maintenance') {
    const min = base;
    const max = Math.round((base + sizeRule.maintAdd + (item.id === 'oil-change' ? 20 : 15)) / 5) * 5;
    return { min, max };
  }
  const min = Math.round((base * sizeRule.detailMin * (condRule.detailMin > 1 ? condRule.detailMin : 1)) / 5) * 5;
  const max = Math.round((base * sizeRule.detailMax * condRule.detailMax) / 5) * 5;
  return { min, max };
}

function computeTotalRange() {
  const selected = Array.from(state.selectedIds);
  const byId = new Map(state.catalog.map((c) => [c.id, c]));
  const hasFull = selected.includes('full-detail');
  let minTotal = 0;
  let maxTotal = 0;
  for (const id of selected) {
    const item = byId.get(id);
    if (!item || item.active === false) continue;
    if (hasFull && (id === 'interior-deep' || id === 'exterior-decon' || id === 'wax-protection')) {
      continue;
    }
    const r = computeServiceRange(item);
    minTotal += r.min;
    maxTotal += r.max;
  }
  return { min: minTotal, max: maxTotal };
}

function formatRange(min, max) {
  if (min <= 0) return '$0';
  return `$${min} – $${max}`;
}

function getServiceByZone(zoneKey) {
  const targetId = ZONE_TO_SERVICE[zoneKey] || 'interior-deep';
  return state.catalog.find((item) => item.id === targetId) || state.catalog[0] || null;
}

function renderZoneDetail() {
  const item = getServiceByZone(state.activeZone);
  if (!item) return;

  const kicker = document.getElementById('zd-kicker');
  const title = document.getElementById('zd-title');
  const summary = document.getElementById('zd-summary');
  const range = document.getElementById('zd-range');
  const disclaimer = document.getElementById('zd-disclaimer');
  const list = document.getElementById('zd-includes');
  const toggleBtn = document.getElementById('zd-toggle-btn');

  kicker.textContent =
    item.category === 'maintenance' ? 'Light Maintenance Zone' : `Detailing Zone • ${VEHICLE_SIZE_RULES[state.vehicleSize].label}`;
  title.textContent = item.title;
  summary.textContent = item.summary;
  const r = computeServiceRange(item);
  range.textContent = item.id === 'oil-change' ? `~$${r.min}–$${r.max}` : formatRange(r.min, r.max);
  disclaimer.textContent = item.priceDisclaimer;

  list.replaceChildren();
  for (const inc of item.includes) {
    list.appendChild(el('li', {}, inc));
  }

  const inQuote = state.selectedIds.has(item.id);
  toggleBtn.querySelector('span').textContent = inQuote ? '✓ Added — Click to Remove' : `Add ${item.title} to Estimate`;

  document.querySelectorAll('.car-zone').forEach((z) => {
    const zk = z.dataset.zone;
    z.classList.toggle('active', zk === state.activeZone);
    const sid = ZONE_TO_SERVICE[zk];
    z.classList.toggle('in-quote', Boolean(sid && state.selectedIds.has(sid)));
  });
  document.querySelectorAll('.zone-pill').forEach((pill) => {
    const zk = pill.dataset.zone;
    pill.classList.toggle('active', zk === state.activeZone);
    const sid = ZONE_TO_SERVICE[zk];
    pill.classList.toggle('selected-dot', Boolean(sid && state.selectedIds.has(sid)));
  });
}

function renderTrayAndSyncForm() {
  const trayList = document.getElementById('tray-list');
  const trayTotal = document.getElementById('tray-total');
  const formEst = document.getElementById('form-est-range');
  const byId = new Map(state.catalog.map((c) => [c.id, c]));

  trayList.replaceChildren();
  if (state.selectedIds.size === 0) {
    trayList.appendChild(
      el('p', { className: 'tray-empty' }, 'No services selected yet. Click any zone on the car or a service card below.')
    );
  } else {
    for (const id of state.selectedIds) {
      const item = byId.get(id);
      if (!item) continue;
      const r = computeServiceRange(item);
      const row = el('div', { className: 'tray-item' });
      const label = el('span', {}, `${item.title} (${r.min === r.max ? `$${r.min}` : `$${r.min}–$${r.max}`})`);
      const removeBtn = el('button', { type: 'button', className: 'tray-remove', 'aria-label': `Remove ${item.title}` }, '×');
      removeBtn.addEventListener('click', () => {
        state.selectedIds.delete(id);
        refreshEstimateUI();
      });
      row.appendChild(label);
      row.appendChild(removeBtn);
      trayList.appendChild(row);
    }
  }

  const total = computeTotalRange();
  const formatted = formatRange(total.min, total.max);
  trayTotal.textContent = formatted;
  formEst.textContent = formatted;

  // Keep form checkboxes & selects synced
  document.querySelectorAll('#booking-services-list input[type="checkbox"]').forEach((cb) => {
    cb.checked = state.selectedIds.has(cb.value);
  });
  const sizeSel = document.getElementById('vehicleSize');
  const condSel = document.getElementById('conditionLevel');
  if (sizeSel && sizeSel.value !== state.vehicleSize) sizeSel.value = state.vehicleSize;
  if (condSel && condSel.value !== state.conditionLevel) condSel.value = state.conditionLevel;

  // Refresh card CTA button states
  document.querySelectorAll('[data-toggle-service]').forEach((btn) => {
    const sid = btn.dataset.toggleService;
    const span = btn.querySelector('span');
    if (span) {
      span.textContent = state.selectedIds.has(sid) ? '✓ Selected in Quote' : btn.dataset.defaultLabel || 'Add to Quote';
    }
  });
}

function refreshEstimateUI() {
  renderZoneDetail();
  renderTrayAndSyncForm();
}

function renderCatalogSections() {
  const servicesGrid = document.getElementById('services-grid');
  const maintGrid = document.getElementById('maintenance-grid');
  const checkGrid = document.getElementById('booking-services-list');

  servicesGrid.replaceChildren();
  maintGrid.replaceChildren();
  checkGrid.replaceChildren();

  const detailing = state.catalog.filter((i) => i.category === 'detailing' && i.active !== false);
  const maintenance = state.catalog.filter((i) => i.category === 'maintenance' && i.active !== false);

  for (const item of detailing) {
    const card = el('article', {
      className: `service-card gold-crack${item.id === 'full-detail' ? ' featured' : ''}`
    });
    const top = el('div', { className: 'service-top' });
    top.appendChild(el('span', { className: 'service-tag' }, item.id === 'full-detail' ? 'Best Value Bundle' : 'Detailing'));
    card.appendChild(top);
    card.appendChild(el('h3', {}, item.title));
    card.appendChild(el('div', { className: 'service-price' }, item.priceLabel));
    card.appendChild(el('p', { className: 'service-desc' }, item.summary));

    const ul = el('ul', { className: 'clean-list' });
    for (const line of item.includes) ul.appendChild(el('li', {}, line));
    card.appendChild(ul);
    card.appendChild(el('p', { className: 'service-disclaimer' }, item.priceDisclaimer));

    const btn = el('button', {
      type: 'button',
      className: `btn btn-sm ${item.id === 'full-detail' ? 'btn-gold' : 'btn-ghost'} btn-full gold-crack`,
      'data-toggle-service': item.id,
      'data-default-label': 'Select & Quote'
    });
    btn.appendChild(el('span', {}, state.selectedIds.has(item.id) ? '✓ Selected in Quote' : 'Select & Quote'));
    btn.addEventListener('click', () => {
      if (state.selectedIds.has(item.id)) state.selectedIds.delete(item.id);
      else state.selectedIds.add(item.id);
      refreshEstimateUI();
      showToast(`${state.selectedIds.has(item.id) ? 'Added' : 'Removed'}: ${item.title}`);
    });
    card.appendChild(btn);
    servicesGrid.appendChild(card);
  }

  for (const item of maintenance) {
    const row = el('div', { className: 'maint-row gold-crack' });
    const head = el('div', { className: 'maint-row-head' });
    head.appendChild(el('h3', {}, item.title));
    head.appendChild(el('span', { className: 'maint-price' }, item.priceLabel));
    row.appendChild(head);
    row.appendChild(el('p', { className: 'service-desc' }, item.summary));
    const ul = el('ul', { className: 'clean-list' });
    for (const line of item.includes) ul.appendChild(el('li', {}, line));
    row.appendChild(ul);
    row.appendChild(el('p', { className: 'service-disclaimer' }, item.priceDisclaimer));

    const btn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-ghost gold-crack',
      'data-toggle-service': item.id,
      'data-default-label': 'Add Maintenance to Booking'
    });
    btn.appendChild(el('span', {}, state.selectedIds.has(item.id) ? '✓ Selected in Quote' : 'Add Maintenance to Booking'));
    btn.addEventListener('click', () => {
      if (state.selectedIds.has(item.id)) state.selectedIds.delete(item.id);
      else state.selectedIds.add(item.id);
      refreshEstimateUI();
      showToast(`${state.selectedIds.has(item.id) ? 'Added' : 'Removed'}: ${item.title}`);
    });
    row.appendChild(btn);
    maintGrid.appendChild(row);
  }

  for (const item of [...detailing, ...maintenance]) {
    const tile = el('label', { className: 'check-tile' });
    const cb = el('input', {
      type: 'checkbox',
      name: 'selectedServices',
      value: item.id
    });
    cb.checked = state.selectedIds.has(item.id);
    cb.addEventListener('change', () => {
      if (cb.checked) state.selectedIds.add(item.id);
      else state.selectedIds.delete(item.id);
      refreshEstimateUI();
    });
    const textWrap = el('div');
    textWrap.appendChild(el('strong', {}, item.title));
    textWrap.appendChild(el('span', {}, item.priceLabel));
    tile.appendChild(cb);
    tile.appendChild(textWrap);
    checkGrid.appendChild(tile);
  }

  injectGoldCracks(servicesGrid);
  injectGoldCracks(maintGrid);
  refreshEstimateUI();
}

async function fetchCsrfToken() {
  const res = await fetch('/api/security/csrf', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store'
  });
  if (!res.ok) throw new Error('Unable to obtain security token.');
  const data = await res.json();
  state.csrfToken = data.csrfToken;
  return state.csrfToken;
}

async function loadCatalog() {
  try {
    const res = await fetch('/api/catalog', { cache: 'no-store' });
    if (!res.ok) throw new Error('Catalog unavailable');
    const data = await res.json();
    state.catalog = Array.isArray(data.items) ? data.items : [];
    renderCatalogSections();
    if (state.isAdmin) renderPricingEditor();
  } catch {
    const servicesGrid = document.getElementById('services-grid');
    servicesGrid.replaceChildren(el('p', { className: 'muted' }, 'Service menu temporarily unavailable — call (423) 863-6491 for a quick quote.'));
  }
}

async function loadSecurityStatus() {
  try {
    const res = await fetch('/api/security/status', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const nameEl = document.getElementById('shield-name');
    const subEl = document.getElementById('shield-subtitle');
    const postureEl = document.getElementById('shield-posture');
    const countEl = document.getElementById('shield-blocked-count');
    const grid = document.getElementById('shield-defense-grid');

    if (data.shieldName) nameEl.textContent = `PROTECTED BY ${data.shieldName}`;
    if (data.subtitle) subEl.textContent = data.subtitle;
    if (data.state && data.posture) postureEl.textContent = `${data.state} • ${data.posture}`;
    if (typeof data.blockedCount === 'number') countEl.textContent = String(data.blockedCount);
    if (Array.isArray(data.defenses)) {
      grid.replaceChildren();
      for (const d of data.defenses) {
        const chip = el('div', { className: 'defense-chip' });
        chip.appendChild(el('strong', {}, d.name));
        chip.appendChild(el('span', {}, d.status));
        grid.appendChild(chip);
      }
    }
  } catch {
    // Silent telemetry fail
  }
}

function wireBeforeAfterSlider() {
  const frame = document.getElementById('compare-frame');
  const slider = document.getElementById('compare-slider');
  if (!frame || !slider) return;
  const update = () => {
    frame.style.setProperty('--split', `${slider.value}%`);
  };
  slider.addEventListener('input', update);
  update();
}

function wireEstimatorControls() {
  document.querySelectorAll('[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vehicleSize = btn.dataset.size;
      document.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('active', b === btn));
      refreshEstimateUI();
    });
  });

  document.querySelectorAll('[data-condition]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.conditionLevel = btn.dataset.condition;
      document.querySelectorAll('[data-condition]').forEach((b) => b.classList.toggle('active', b === btn));
      refreshEstimateUI();
    });
  });

  const selectZone = (zoneKey) => {
    state.activeZone = zoneKey;
    renderZoneDetail();
  };

  document.querySelectorAll('.car-zone').forEach((z) => {
    z.addEventListener('click', () => selectZone(z.dataset.zone));
    z.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectZone(z.dataset.zone);
      }
    });
  });

  document.querySelectorAll('.zone-pill').forEach((pill) => {
    pill.addEventListener('click', () => selectZone(pill.dataset.zone));
  });

  document.getElementById('zd-toggle-btn').addEventListener('click', () => {
    const item = getServiceByZone(state.activeZone);
    if (!item) return;
    if (state.selectedIds.has(item.id)) state.selectedIds.delete(item.id);
    else state.selectedIds.add(item.id);
    refreshEstimateUI();
    showToast(`${state.selectedIds.has(item.id) ? 'Added' : 'Removed'}: ${item.title}`);
  });

  document.getElementById('vehicleSize').addEventListener('change', (e) => {
    state.vehicleSize = e.target.value;
    document.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('active', b.dataset.size === state.vehicleSize));
    refreshEstimateUI();
  });
  document.getElementById('conditionLevel').addEventListener('change', (e) => {
    state.conditionLevel = e.target.value;
    document.querySelectorAll('[data-condition]').forEach((b) => b.classList.toggle('active', b.dataset.condition === state.conditionLevel));
    refreshEstimateUI();
  });
}

function wireGalleryAndLightbox() {
  const items = Array.from(document.querySelectorAll('#gallery-grid .gallery-item'));
  state.galleryItems = items;
  const modal = document.getElementById('lightbox-modal');
  const img = document.getElementById('lightbox-img');
  const title = document.getElementById('lightbox-title');
  const sub = document.getElementById('lightbox-sub');

  const openAt = (idx) => {
    const visible = state.galleryItems.filter((i) => !i.hidden);
    if (!visible.length) return;
    const safeIdx = ((idx % visible.length) + visible.length) % visible.length;
    state.lightboxIndex = safeIdx;
    const item = visible[safeIdx];
    const sourceImg = item.querySelector('img');
    img.src = sourceImg.currentSrc || sourceImg.src;
    img.alt = sourceImg.alt;
    title.textContent = item.dataset.title || '';
    sub.textContent = item.dataset.sub || '';
    modal.hidden = false;
  };

  items.forEach((item) => {
    item.addEventListener('click', () => {
      const visible = items.filter((i) => !i.hidden);
      openAt(visible.indexOf(item));
    });
  });

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter;
      document.querySelectorAll('.filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
      items.forEach((item) => {
        item.hidden = filter !== 'all' && item.dataset.category !== filter;
      });
    });
  });

  document.getElementById('lightbox-close').addEventListener('click', () => {
    modal.hidden = true;
  });
  document.getElementById('lightbox-prev').addEventListener('click', () => openAt(state.lightboxIndex - 1));
  document.getElementById('lightbox-next').addEventListener('click', () => openAt(state.lightboxIndex + 1));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (!modal.hidden) {
      if (e.key === 'Escape') modal.hidden = true;
      if (e.key === 'ArrowLeft') openAt(state.lightboxIndex - 1);
      if (e.key === 'ArrowRight') openAt(state.lightboxIndex + 1);
    }
    const inboxModal = document.getElementById('inbox-modal');
    if (!inboxModal.hidden && e.key === 'Escape') {
      inboxModal.hidden = true;
    }
  });
}

function wireFaqAndNav() {
  document.querySelectorAll('.faq-q').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = btn.closest('.faq-item');
      const isOpen = item.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(isOpen));
      const icon = btn.querySelector('.faq-icon');
      if (icon) icon.textContent = isOpen ? '−' : '+';
    });
  });

  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const drawer = document.getElementById('mobile-drawer');
  mobileToggle.addEventListener('click', () => {
    const open = drawer.classList.toggle('open');
    mobileToggle.setAttribute('aria-expanded', String(open));
  });
  drawer.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', () => {
      drawer.classList.remove('open');
      mobileToggle.setAttribute('aria-expanded', 'false');
    });
  });
}

function wireBookingForm() {
  const form = document.getElementById('booking-form');
  const errBox = document.getElementById('booking-error');
  const successBox = document.getElementById('booking-success');
  const submitBtn = document.getElementById('booking-submit-btn');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;

    const selectedServices = Array.from(state.selectedIds);
    if (selectedServices.length === 0) {
      errBox.textContent = 'Please select at least one detailing or light maintenance service.';
      errBox.hidden = false;
      return;
    }

    const payload = {
      customerName: form.customerName.value.trim(),
      customerPhone: form.customerPhone.value.trim(),
      customerEmail: form.customerEmail.value.trim(),
      vehicleInfo: form.vehicleInfo.value.trim(),
      vehicleSize: form.vehicleSize.value,
      conditionLevel: form.conditionLevel.value,
      selectedServices,
      preferredDate: form.preferredDate.value || '',
      preferredWindow: form.preferredWindow.value,
      serviceArea: form.serviceArea.value,
      notes: form.notes.value.trim(),
      companyWebsite: form.companyWebsite.value || ''
    };

    submitBtn.disabled = true;
    submitBtn.querySelector('span').textContent = 'Securing & Sending...';

    try {
      const token = state.csrfToken || (await fetchCsrfToken());
      const headers = {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token
      };
      if (state.currentUser) {
        const idToken = await state.currentUser.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
      }

      let res = await fetch('/api/bookings', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(payload)
      });

      // Refresh CSRF once if expired
      if (res.status === 403) {
        const fresh = await fetchCsrfToken();
        headers['X-CSRF-Token'] = fresh;
        res = await fetch('/api/bookings', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify(payload)
        });
      }

      const data = await res.json();
      if (!res.ok) {
        errBox.textContent = data.error || 'Could not submit request. Please double-check your entries.';
        errBox.hidden = false;
        loadSecurityStatus();
        return;
      }

      document.getElementById('booking-ref-display').textContent = data.bookingRef;
      document.getElementById('booking-est-display').textContent = `Ballpark starting range: $${data.estimatedStartMin} – $${data.estimatedStartMax} (final quote confirmed before work begins).`;
      form.hidden = true;
      successBox.hidden = false;
      form.reset();
      showToast(`Request sent! Ref: ${data.bookingRef}`);
      loadSecurityStatus();
    } catch {
      errBox.textContent = 'Network issue sending your request. Call or text (423) 863-6491 anytime.';
      errBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = 'Submit Booking Request';
    }
  });

  document.getElementById('book-another-btn').addEventListener('click', () => {
    successBox.hidden = true;
    form.hidden = false;
  });
}

// =========================================================
// OWNER INBOX & AUTH (GATED ON onAuthStateChanged)
// =========================================================
function formatTimestamp(ts) {
  if (!ts) return 'Just now';
  const d = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function serviceNameList(ids) {
  const map = new Map(state.catalog.map((i) => [i.id, i.title]));
  return (Array.isArray(ids) ? ids : []).map((id) => map.get(id) || id).join(', ');
}

function renderBookingsInbox() {
  const list = document.getElementById('inbox-bookings-list');
  const badge = document.getElementById('inbox-badge');
  list.replaceChildren();

  const newCount = state.bookings.filter((b) => b.status === 'new').length;
  if (state.isAdmin && newCount > 0) {
    badge.textContent = String(newCount);
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }

  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.bookings.filter((b) => {
    if (state.statusFilter !== 'all' && b.status !== state.statusFilter) return false;
    if (!q) return true;
    return [b.bookingRef, b.customerName, b.vehicleInfo, b.customerEmail, b.serviceArea]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  if (filtered.length === 0) {
    list.appendChild(el('p', { className: 'muted' }, 'No matching bookings in inbox yet.'));
    return;
  }

  for (const b of filtered) {
    const card = el('div', { className: 'inbox-card' });
    const head = el('div', { className: 'inbox-card-head' });
    const left = el('div');
    left.appendChild(el('strong', {}, `${b.customerName} — ${b.vehicleInfo}`));
    left.appendChild(el('p', { className: 'muted' }, `${b.bookingRef} • ${b.serviceArea} • ${formatTimestamp(b.createdAt)}`));
    const right = el('div');
    right.appendChild(el('span', { className: `status-badge status-${b.status || 'new'}` }, b.status || 'new'));
    head.appendChild(left);
    head.appendChild(right);
    card.appendChild(head);

    card.appendChild(el('p', {}, `Services: ${serviceNameList(b.selectedServices)}`));
    card.appendChild(
      el(
        'p',
        { className: 'muted' },
        `Ballpark: $${b.estimatedStartMin || 0}–$${b.estimatedStartMax || 0} | Size: ${b.vehicleSize} | Condition: ${b.conditionLevel} | Window: ${b.preferredDate || 'Flexible'} (${b.preferredWindow})`
      )
    );
    if (b.notes) {
      card.appendChild(el('p', {}, `Notes: ${b.notes}`));
    }
    if (b.quotedPrice) {
      card.appendChild(el('p', { className: 'service-price' }, `Quoted: ${b.quotedPrice}`));
    }

    if (state.isAdmin) {
      const actions = el('div', { className: 'inbox-actions' });
      const digits = String(b.customerPhone || '').replace(/[^\d+]/g, '');
      if (digits) {
        actions.appendChild(el('a', { className: 'btn btn-sm btn-ghost', href: `tel:${digits}` }, `Call ${b.customerPhone}`));
        actions.appendChild(el('a', { className: 'btn btn-sm btn-ghost', href: `sms:${digits}` }, 'Text'));
      }
      if (b.customerEmail) {
        const subject = encodeURIComponent(`Rose Auto Detailing Quote (${b.bookingRef})`);
        actions.appendChild(el('a', { className: 'btn btn-sm btn-ghost', href: `mailto:${b.customerEmail}?subject=${subject}` }, 'Email Quote'));
      }
      card.appendChild(actions);

      const controls = el('div', { className: 'inbox-controls' });
      const statusSel = el('select', { 'aria-label': `Status for ${b.bookingRef}` });
      for (const s of ['new', 'quoted', 'confirmed', 'completed', 'archived']) {
        const opt = el('option', { value: s }, s.toUpperCase());
        if (s === b.status) opt.selected = true;
        statusSel.appendChild(opt);
      }
      const quoteInp = el('input', { type: 'text', value: b.quotedPrice || '', placeholder: 'Quote (e.g. $185)', maxlength: '40' });
      const notesInp = el('input', { type: 'text', value: b.ownerNotes || '', placeholder: 'Private owner note...', maxlength: '1000' });
      const saveBtn = el('button', { type: 'button', className: 'btn btn-sm btn-gold gold-crack' }, 'Save');
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          const csrf = state.csrfToken || (await fetchCsrfToken());
          const idToken = await state.currentUser.getIdToken();
          const res = await fetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Token': csrf,
              Authorization: `Bearer ${idToken}`
            },
            body: JSON.stringify({
              status: statusSel.value,
              quotedPrice: quoteInp.value.trim(),
              ownerNotes: notesInp.value.trim()
            })
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Update failed');
          showToast(`Saved ${b.bookingRef}`);
        } catch (err) {
          showToast(err.message || 'Could not update booking');
        } finally {
          saveBtn.disabled = false;
        }
      });
      const delBtn = el('button', { type: 'button', className: 'btn btn-sm btn-danger' }, 'Delete');
      delBtn.addEventListener('click', async () => {
        if (!window.confirm(`Delete booking ${b.bookingRef}?`)) return;
        try {
          await deleteDoc(doc(db, 'bookings', b.id));
          showToast(`Deleted ${b.bookingRef}`);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `bookings/${b.id}`);
        }
      });
      controls.appendChild(statusSel);
      controls.appendChild(quoteInp);
      controls.appendChild(notesInp);
      controls.appendChild(saveBtn);
      controls.appendChild(delBtn);
      card.appendChild(controls);
    }

    list.appendChild(card);
  }
}

function renderPricingEditor() {
  const wrap = document.getElementById('inbox-pricing-list');
  wrap.replaceChildren();
  for (const item of state.catalog) {
    const row = el('div', { className: 'catalog-edit-row' });
    row.appendChild(el('strong', {}, item.title));
    const priceInp = el('input', { type: 'number', min: '1', max: '5000', value: String(item.startingPrice), 'aria-label': `${item.title} starting price` });
    const labelInp = el('input', { type: 'text', value: item.priceLabel || '', maxlength: '60', 'aria-label': `${item.title} price label` });
    const summaryInp = el('input', { type: 'text', value: item.summary || '', maxlength: '400', 'aria-label': `${item.title} summary` });
    const saveBtn = el('button', { type: 'button', className: 'btn btn-sm btn-gold' }, 'Save');
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try {
        const csrf = state.csrfToken || (await fetchCsrfToken());
        const idToken = await state.currentUser.getIdToken();
        const res = await fetch(`/api/admin/catalog/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrf,
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            startingPrice: Number(priceInp.value),
            priceLabel: labelInp.value.trim(),
            summary: summaryInp.value.trim()
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not save pricing');
        showToast(`Updated ${item.title}`);
        await loadCatalog();
      } catch (err) {
        showToast(err.message || 'Pricing update failed');
      } finally {
        saveBtn.disabled = false;
      }
    });
    row.appendChild(priceInp);
    row.appendChild(labelInp);
    row.appendChild(summaryInp);
    row.appendChild(saveBtn);
    wrap.appendChild(row);
  }
}

function renderSecurityLog() {
  const wrap = document.getElementById('inbox-security-list');
  wrap.replaceChildren();
  if (state.securityEvents.length === 0) {
    wrap.appendChild(el('p', { className: 'muted' }, 'Zero intrusion probes recorded yet. Cerberus Blacksite is standing watch.'));
    return;
  }
  for (const evt of state.securityEvents) {
    const row = el('div', { className: 'security-log-row' });
    row.appendChild(el('strong', {}, evt.eventType || 'event'));
    row.appendChild(el('span', { className: `sev-${evt.severity || 'medium'}` }, String(evt.severity || 'medium').toUpperCase()));
    row.appendChild(el('span', {}, `${evt.method || ''} ${evt.path || ''} — ${evt.reason || ''}`));
    row.appendChild(el('span', { className: 'muted' }, formatTimestamp(evt.createdAt)));
    wrap.appendChild(row);
  }
}

function cleanupInboxListeners() {
  if (state.unsubBookings) {
    state.unsubBookings();
    state.unsubBookings = null;
  }
  if (state.unsubSecurity) {
    state.unsubSecurity();
    state.unsubSecurity = null;
  }
}

function updateInboxTabs() {
  document.querySelectorAll('#inbox-tabs .tab-btn').forEach((btn) => {
    const ownerOnly = btn.dataset.ownerOnly === 'true';
    btn.hidden = ownerOnly && !state.isAdmin;
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });
  document.getElementById('tab-bookings').hidden = state.activeTab !== 'bookings';
  document.getElementById('tab-pricing').hidden = !state.isAdmin || state.activeTab !== 'pricing';
  document.getElementById('tab-security').hidden = !state.isAdmin || state.activeTab !== 'security';
}

function wireInboxModal() {
  const modal = document.getElementById('inbox-modal');
  const openBtn = document.getElementById('open-inbox-btn');
  const footerBtn = document.getElementById('footer-inbox-btn');
  const closeBtn = document.getElementById('inbox-close');
  const signInBtn = document.getElementById('google-signin-btn');
  const signOutBtn = document.getElementById('signout-btn');
  const standaloneLink = document.getElementById('standalone-signin-link');
  const authErr = document.getElementById('inbox-auth-error');

  standaloneLink.href = standaloneUrl.toString();
  if (window.self !== window.top) {
    standaloneLink.hidden = false;
  }

  const openModal = () => {
    modal.hidden = false;
  };
  openBtn.addEventListener('click', openModal);
  footerBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', () => {
    modal.hidden = true;
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.hidden = true;
  });

  signInBtn.addEventListener('click', async () => {
    authErr.hidden = true;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      const code = err?.code || '';
      authErr.textContent = err?.message || 'Sign-in could not complete in this window.';
      authErr.hidden = false;
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        standaloneLink.hidden = false;
      }
    }
  });

  signOutBtn.addEventListener('click', async () => {
    await signOut(auth);
  });

  document.querySelectorAll('#inbox-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      updateInboxTabs();
    });
  });

  document.querySelectorAll('#status-filter-row .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.statusFilter;
      document.querySelectorAll('#status-filter-row .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderBookingsInbox();
    });
  });

  document.getElementById('inbox-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderBookingsInbox();
  });

  onAuthStateChanged(auth, async (user) => {
    cleanupInboxListeners();
    state.currentUser = user;
    state.isAdmin = Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified === true);
    state.bookings = [];
    state.securityEvents = [];

    const authGate = document.getElementById('inbox-auth-gate');
    const workspace = document.getElementById('inbox-workspace');
    const userPill = document.getElementById('inbox-user-pill');
    const badge = document.getElementById('inbox-badge');

    if (!user) {
      authGate.hidden = false;
      workspace.hidden = true;
      signOutBtn.hidden = true;
      badge.hidden = true;
      return;
    }

    authGate.hidden = true;
    workspace.hidden = false;
    signOutBtn.hidden = false;
    userPill.textContent = state.isAdmin ? `Owner • ${user.email}` : `Customer • ${user.email}`;
    state.activeTab = 'bookings';
    updateInboxTabs();

    if (state.isAdmin) {
      const bookingsQ = query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(100));
      state.unsubBookings = onSnapshot(
        bookingsQ,
        (snap) => {
          state.bookings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderBookingsInbox();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
      );

      const secQ = query(collection(db, 'security_events'), orderBy('createdAt', 'desc'), limit(40));
      state.unsubSecurity = onSnapshot(
        secQ,
        (snap) => {
          state.securityEvents = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderSecurityLog();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'security_events')
      );

      renderPricingEditor();
    } else {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/my-bookings', {
          method: 'GET',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${idToken}` }
        });
        if (res.ok) {
          const data = await res.json();
          state.bookings = Array.isArray(data.bookings) ? data.bookings : [];
          renderBookingsInbox();
        }
      } catch {
        state.bookings = [];
        renderBookingsInbox();
      }
    }
  });
}

// Boot
injectGoldCracks(document);
wireClickCracks();
wireBeforeAfterSlider();
wireEstimatorControls();
wireGalleryAndLightbox();
wireFaqAndNav();
wireBookingForm();
wireInboxModal();
fetchCsrfToken().catch(() => {});
loadCatalog();
loadSecurityStatus();
