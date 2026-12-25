const VEHICLE_SIZES = {
  sedan: { label: 'Sedan / Coupe', detailMin: 1.0, detailMax: 1.25, maintAdd: 0 },
  suv: { label: 'SUV / Crossover', detailMin: 1.2, detailMax: 1.48, maintAdd: 5 },
  truck: { label: 'Truck / Full-Size', detailMin: 1.32, detailMax: 1.65, maintAdd: 10 },
  oversized: { label: 'XL SUV / Crew Van', detailMin: 1.45, detailMax: 1.8, maintAdd: 15 }
};

const CONDITION_LEVELS = {
  light: { label: 'Light / Maintenance Clean', detailMin: 1.0, detailMax: 1.15 },
  moderate: { label: 'Everyday / Moderate Use', detailMin: 1.1, detailMax: 1.3 },
  heavy: { label: 'Heavy Dirt / Deep Reset', detailMin: 1.28, detailMax: 1.55 },
  pet_hair: { label: 'Heavy Pet Hair / Odor', detailMin: 1.25, detailMax: 1.5 }
};

const PREFERRED_WINDOWS = new Set(['morning', 'midday', 'afternoon', 'flexible']);
const BOOKING_STATUSES = new Set(['new', 'quoted', 'confirmed', 'completed', 'archived']);

const ALLOWED_BOOKING_FIELDS = new Set([
  'customerName',
  'customerPhone',
  'customerEmail',
  'vehicleInfo',
  'vehicleSize',
  'conditionLevel',
  'selectedServices',
  'preferredDate',
  'preferredWindow',
  'serviceArea',
  'notes',
  'companyWebsite'
]);

const ALLOWED_BOOKING_UPDATE_FIELDS = new Set(['status', 'quotedPrice', 'ownerNotes']);
const ALLOWED_CATALOG_UPDATE_FIELDS = new Set([
  'startingPrice',
  'priceLabel',
  'summary',
  'priceDisclaimer',
  'active'
]);

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const XSS_OR_INJECTION_REGEX =
  /(<\s*\/?\s*[a-z!?]|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|\bon(?:error|load|click|mouseover|mouseenter|mouseleave|focus|blur|submit|change|input|keyup|keydown|animationstart|toggle|pointerenter)\s*=|document\s*\.\s*cookie|window\s*\.\s*location|\beval\s*\(|expression\s*\(|\{\{|\$\{)/i;

function normalizeText(value) {
  if (typeof value !== 'string') return null;
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();
}

function hasInjection(text) {
  return XSS_OR_INJECTION_REGEX.test(text);
}

export function calculateAuthoritativeEstimate(catalogItems, selectedIds, vehicleSize, conditionLevel) {
  const sizeRule = VEHICLE_SIZES[vehicleSize] || VEHICLE_SIZES.sedan;
  const condRule = CONDITION_LEVELS[conditionLevel] || CONDITION_LEVELS.moderate;
  const byId = new Map(catalogItems.map((item) => [item.id, item]));

  let minTotal = 0;
  let maxTotal = 0;
  const hasFull = selectedIds.includes('full-detail');

  for (const id of selectedIds) {
    const item = byId.get(id);
    if (!item || item.active === false) continue;
    // Avoid double-charging interior/exterior base when Complete Package is also checked
    if (hasFull && (id === 'interior-deep' || id === 'exterior-decon' || id === 'wax-protection')) {
      continue;
    }
    const base = Number(item.startingPrice) || 0;
    if (item.category === 'maintenance') {
      const maintMin = base;
      const maintMax = Math.round((base + sizeRule.maintAdd + (id === 'oil-change' ? 20 : 15)) / 5) * 5;
      minTotal += maintMin;
      maxTotal += maintMax;
    } else {
      minTotal += Math.round((base * sizeRule.detailMin * (condRule.detailMin > 1 ? condRule.detailMin : 1)) / 5) * 5;
      maxTotal += Math.round((base * sizeRule.detailMax * condRule.detailMax) / 5) * 5;
    }
  }

  return {
    estimatedStartMin: Math.max(0, Math.min(5000, Math.round(minTotal))),
    estimatedStartMax: Math.max(Math.round(minTotal), Math.min(10000, Math.round(maxTotal)))
  };
}

export function validateBookingPayload(rawBody, catalogItems) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: 'Invalid booking payload.', threatType: 'invalid_payload', severity: 'low' };
  }

  const keys = Object.keys(rawBody);
  for (const key of keys) {
    if (!ALLOWED_BOOKING_FIELDS.has(key)) {
      return {
        ok: false,
        status: 400,
        error: 'Unexpected field rejected by security policy.',
        threatType: 'mass_assignment',
        severity: 'high'
      };
    }
  }

  // Anti-bot honeypot trap
  if (rawBody.companyWebsite !== undefined && rawBody.companyWebsite !== '') {
    return {
      ok: false,
      status: 403,
      error: 'Automated submission blocked.',
      threatType: 'bot_honeypot',
      severity: 'medium'
    };
  }

  const customerName = normalizeText(rawBody.customerName);
  const customerPhone = normalizeText(rawBody.customerPhone);
  const customerEmail = normalizeText(rawBody.customerEmail);
  const vehicleInfo = normalizeText(rawBody.vehicleInfo);
  const vehicleSize = normalizeText(rawBody.vehicleSize);
  const conditionLevel = normalizeText(rawBody.conditionLevel);
  const preferredDate = rawBody.preferredDate === undefined ? '' : normalizeText(rawBody.preferredDate);
  const preferredWindow = normalizeText(rawBody.preferredWindow || 'flexible');
  const serviceArea = normalizeText(rawBody.serviceArea || 'Kingsport, TN');
  const notes = rawBody.notes === undefined ? '' : normalizeText(rawBody.notes);

  if (
    customerName === null ||
    customerPhone === null ||
    customerEmail === null ||
    vehicleInfo === null ||
    vehicleSize === null ||
    conditionLevel === null ||
    preferredDate === null ||
    preferredWindow === null ||
    serviceArea === null ||
    notes === null
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid field type detected.',
      threatType: 'type_confusion',
      severity: 'medium'
    };
  }

  const textFields = [
    ['customerName', customerName],
    ['customerPhone', customerPhone],
    ['customerEmail', customerEmail],
    ['vehicleInfo', vehicleInfo],
    ['serviceArea', serviceArea],
    ['notes', notes],
    ['preferredDate', preferredDate]
  ];
  for (const [name, val] of textFields) {
    if (val && hasInjection(val)) {
      return {
        ok: false,
        status: 400,
        error: `Potentially unsafe characters blocked in ${name}.`,
        threatType: 'xss_probe',
        severity: 'critical'
      };
    }
  }

  if (customerName.length < 2 || customerName.length > 80) {
    return { ok: false, status: 400, error: 'Please enter your name (2–80 characters).' };
  }

  const digits = customerPhone.replace(/\D/g, '');
  if (customerPhone.length < 7 || customerPhone.length > 25 || digits.length < 7 || digits.length > 15) {
    return { ok: false, status: 400, error: 'Please enter a valid phone number.' };
  }

  if (customerEmail.length < 5 || customerEmail.length > 254 || !EMAIL_REGEX.test(customerEmail)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }

  if (vehicleInfo.length < 2 || vehicleInfo.length > 120) {
    return { ok: false, status: 400, error: 'Please include your vehicle year, make, and model.' };
  }

  if (!Object.prototype.hasOwnProperty.call(VEHICLE_SIZES, vehicleSize)) {
    return { ok: false, status: 400, error: 'Please select a valid vehicle size.' };
  }

  if (!Object.prototype.hasOwnProperty.call(CONDITION_LEVELS, conditionLevel)) {
    return { ok: false, status: 400, error: 'Please select a valid vehicle condition.' };
  }

  if (preferredDate && !DATE_REGEX.test(preferredDate)) {
    return { ok: false, status: 400, error: 'Preferred date must be YYYY-MM-DD.' };
  }

  if (!PREFERRED_WINDOWS.has(preferredWindow)) {
    return { ok: false, status: 400, error: 'Please select a valid time window.' };
  }

  if (serviceArea.length < 2 || serviceArea.length > 80) {
    return { ok: false, status: 400, error: 'Please choose a service area.' };
  }

  if (notes.length > 1000) {
    return { ok: false, status: 400, error: 'Notes must be 1,000 characters or fewer.' };
  }

  if (!Array.isArray(rawBody.selectedServices) || rawBody.selectedServices.length < 1 || rawBody.selectedServices.length > 12) {
    return { ok: false, status: 400, error: 'Please choose at least one detailing or maintenance service.' };
  }

  const validIds = new Set(catalogItems.filter((c) => c.active !== false).map((c) => c.id));
  const selectedServices = [];
  for (const s of rawBody.selectedServices) {
    if (typeof s !== 'string' || !validIds.has(s)) {
      return {
        ok: false,
        status: 400,
        error: 'One or more selected services are invalid.',
        threatType: 'invalid_service_id',
        severity: 'medium'
      };
    }
    if (!selectedServices.includes(s)) {
      selectedServices.push(s);
    }
  }

  const estimate = calculateAuthoritativeEstimate(catalogItems, selectedServices, vehicleSize, conditionLevel);

  return {
    ok: true,
    data: {
      customerName,
      customerPhone,
      customerEmail: customerEmail.toLowerCase(),
      vehicleInfo,
      vehicleSize,
      conditionLevel,
      selectedServices,
      estimatedStartMin: estimate.estimatedStartMin,
      estimatedStartMax: estimate.estimatedStartMax,
      preferredDate,
      preferredWindow,
      serviceArea,
      notes,
      status: 'new',
      quotedPrice: '',
      ownerNotes: '',
      source: 'web_booking'
    }
  };
}

export function validateBookingUpdate(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: 'Invalid update payload.' };
  }
  const keys = Object.keys(rawBody);
  if (keys.length === 0) {
    return { ok: false, status: 400, error: 'No fields supplied for update.' };
  }
  for (const key of keys) {
    if (!ALLOWED_BOOKING_UPDATE_FIELDS.has(key)) {
      return { ok: false, status: 400, error: 'Unexpected update field rejected.', threatType: 'mass_assignment', severity: 'high' };
    }
  }

  const patch = {};
  if (rawBody.status !== undefined) {
    const status = normalizeText(rawBody.status);
    if (!status || !BOOKING_STATUSES.has(status)) {
      return { ok: false, status: 400, error: 'Invalid booking status.' };
    }
    patch.status = status;
  }
  if (rawBody.quotedPrice !== undefined) {
    const quotedPrice = normalizeText(rawBody.quotedPrice);
    if (quotedPrice === null || quotedPrice.length > 40 || (quotedPrice && hasInjection(quotedPrice))) {
      return { ok: false, status: 400, error: 'Invalid quoted price format.', threatType: 'xss_probe', severity: 'high' };
    }
    patch.quotedPrice = quotedPrice;
  }
  if (rawBody.ownerNotes !== undefined) {
    const ownerNotes = normalizeText(rawBody.ownerNotes);
    if (ownerNotes === null || ownerNotes.length > 1000 || (ownerNotes && hasInjection(ownerNotes))) {
      return { ok: false, status: 400, error: 'Invalid owner notes.', threatType: 'xss_probe', severity: 'high' };
    }
    patch.ownerNotes = ownerNotes;
  }
  return { ok: true, patch };
}

export function validateCatalogUpdate(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, status: 400, error: 'Invalid catalog update payload.' };
  }
  const keys = Object.keys(rawBody);
  if (keys.length === 0) {
    return { ok: false, status: 400, error: 'No fields supplied for update.' };
  }
  for (const key of keys) {
    if (!ALLOWED_CATALOG_UPDATE_FIELDS.has(key)) {
      return { ok: false, status: 400, error: 'Unexpected field rejected.', threatType: 'mass_assignment', severity: 'high' };
    }
  }

  const patch = {};
  if (rawBody.startingPrice !== undefined) {
    const price = Number(rawBody.startingPrice);
    if (!Number.isFinite(price) || price < 1 || price > 5000) {
      return { ok: false, status: 400, error: 'Starting price must be between $1 and $5,000.' };
    }
    patch.startingPrice = Math.round(price);
  }
  if (rawBody.priceLabel !== undefined) {
    const label = normalizeText(rawBody.priceLabel);
    if (!label || label.length < 2 || label.length > 60 || hasInjection(label)) {
      return { ok: false, status: 400, error: 'Invalid price label.' };
    }
    patch.priceLabel = label;
  }
  if (rawBody.summary !== undefined) {
    const summary = normalizeText(rawBody.summary);
    if (!summary || summary.length < 5 || summary.length > 400 || hasInjection(summary)) {
      return { ok: false, status: 400, error: 'Invalid summary text.' };
    }
    patch.summary = summary;
  }
  if (rawBody.priceDisclaimer !== undefined) {
    const disc = normalizeText(rawBody.priceDisclaimer);
    if (!disc || disc.length < 5 || disc.length > 200 || hasInjection(disc)) {
      return { ok: false, status: 400, error: 'Invalid disclaimer text.' };
    }
    patch.priceDisclaimer = disc;
  }
  if (rawBody.active !== undefined) {
    if (typeof rawBody.active !== 'boolean') {
      return { ok: false, status: 400, error: 'Active flag must be boolean.' };
    }
    patch.active = rawBody.active;
  }
  return { ok: true, patch };
}
