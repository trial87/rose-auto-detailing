import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { CATALOG_SEED } from './catalogSeed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, '..', 'firebase-applet-config.json');

export function createFirestoreStore() {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const firebaseConfig = JSON.parse(raw);
  if (!firebaseConfig.projectId || !firebaseConfig.firestoreDatabaseId) {
    throw new Error('firebase-applet-config.json missing projectId or firestoreDatabaseId');
  }

  const adminApp = getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
  const db = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
  const auth = getAuth(adminApp);

  let catalogCache = null;
  let catalogCacheAt = 0;
  let blockedDelta = 0;
  let cachedTotal = 0;
  let cachedAt = 0;

  async function ensureCatalogSeeded() {
    const col = db.collection('service_catalog');
    const existing = await col.limit(1).get();
    if (!existing.empty) return false;
    const batch = db.batch();
    for (const item of CATALOG_SEED) {
      batch.set(col.doc(item.id), {
        ...item,
        updatedAt: FieldValue.serverTimestamp()
      });
    }
    await batch.commit();
    catalogCache = null;
    return true;
  }

  async function getCatalog() {
    if (catalogCache && Date.now() - catalogCacheAt < 15000) {
      return catalogCache;
    }
    const snap = await db.collection('service_catalog').orderBy('sortOrder', 'asc').get();
    const items = snap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: data.id || doc.id,
        category: data.category,
        zoneKey: data.zoneKey,
        title: data.title,
        summary: data.summary,
        includes: Array.isArray(data.includes) ? data.includes : [],
        startingPrice: Number(data.startingPrice) || 0,
        priceLabel: data.priceLabel,
        priceDisclaimer: data.priceDisclaimer,
        sortOrder: Number(data.sortOrder) || 0,
        active: data.active !== false
      };
    });
    catalogCache = items;
    catalogCacheAt = Date.now();
    return items;
  }

  async function createBooking(bookingData) {
    const ref = db.collection('bookings').doc();
    await ref.set({
      ...bookingData,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    return { id: ref.id, ...bookingData };
  }

  async function createBookingWithDailyLimit(bookingData, { quotaKeys, maxPerDay = 4, dayKey }) {
    const uniqueKeys = Array.from(
      new Set([quotaKeys?.ipKey, quotaKeys?.emailKey, quotaKeys?.phoneKey].filter(Boolean))
    );
    const bookingRef = db.collection('bookings').doc();
    let highestCount = 0;

    await db.runTransaction(async (tx) => {
      const quotaRefs = uniqueKeys.map((k) => db.collection('booking_quotas').doc(k));
      const snaps = await Promise.all(quotaRefs.map((r) => tx.get(r)));
      const nextCounts = [];

      for (const snap of snaps) {
        const cur = snap.exists ? Number(snap.data()?.count) || 0 : 0;
        if (cur >= maxPerDay) {
          const err = new Error(`Daily booking limit reached (${maxPerDay}/day).`);
          err.code = 'DAILY_BOOKING_LIMIT';
          throw err;
        }
        const next = cur + 1;
        if (next > highestCount) highestCount = next;
        nextCounts.push(next);
      }

      for (let i = 0; i < quotaRefs.length; i += 1) {
        tx.set(quotaRefs[i], {
          dayKey,
          count: nextCounts[i],
          updatedAt: FieldValue.serverTimestamp()
        });
      }

      tx.set(bookingRef, {
        ...bookingData,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
    });

    return {
      id: bookingRef.id,
      ...bookingData,
      remainingToday: Math.max(0, maxPerDay - highestCount)
    };
  }

  async function updateBooking(id, patch) {
    const ref = db.collection('bookings').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update({
      ...patch,
      updatedAt: FieldValue.serverTimestamp()
    });
    return { id, ...snap.data(), ...patch };
  }

  async function updateCatalogItem(id, patch) {
    const ref = db.collection('service_catalog').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    await ref.update({
      ...patch,
      updatedAt: FieldValue.serverTimestamp()
    });
    catalogCache = null;
    return { id, ...snap.data(), ...patch };
  }

  async function logSecurityEvent(evt) {
    blockedDelta += 1;
    try {
      await db.collection('security_events').add({
        eventType: String(evt.eventType || 'anomaly').slice(0, 40),
        severity: ['low', 'medium', 'high', 'critical'].includes(evt.severity) ? evt.severity : 'medium',
        path: String(evt.path || '/').slice(0, 200),
        method: String(evt.method || 'GET').slice(0, 16),
        reason: String(evt.reason || 'Blocked by shield').slice(0, 200),
        ipHash: String(evt.ipHash || 'anon').slice(0, 64),
        createdAt: FieldValue.serverTimestamp()
      });
    } catch (err) {
      console.error('Security event log failed:', err?.message || err);
    }
  }

  async function getSecuritySummary() {
    if (Date.now() - cachedAt < 10000 && cachedTotal >= 0) {
      return { blockedTotal: cachedTotal + blockedDelta };
    }
    try {
      const agg = await db.collection('security_events').count().get();
      cachedTotal = agg.data().count || 0;
      blockedDelta = 0;
      cachedAt = Date.now();
    } catch {
      // Keep last known count on transient read hiccup
    }
    return { blockedTotal: cachedTotal + blockedDelta };
  }

  async function getBookingsForCustomer(uid) {
    if (!uid || typeof uid !== 'string') return [];
    const snap = await db.collection('bookings').where('customerUid', '==', uid).limit(50).get();
    const rows = snap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        bookingRef: d.bookingRef,
        customerName: d.customerName,
        customerPhone: d.customerPhone,
        customerEmail: d.customerEmail,
        vehicleInfo: d.vehicleInfo,
        vehicleSize: d.vehicleSize,
        conditionLevel: d.conditionLevel,
        selectedServices: Array.isArray(d.selectedServices) ? d.selectedServices : [],
        estimatedStartMin: Number(d.estimatedStartMin) || 0,
        estimatedStartMax: Number(d.estimatedStartMax) || 0,
        preferredDate: d.preferredDate || '',
        preferredWindow: d.preferredWindow || 'flexible',
        serviceArea: d.serviceArea || '',
        notes: d.notes || '',
        status: d.status || 'new',
        quotedPrice: d.quotedPrice || '',
        createdAt: d.createdAt && typeof d.createdAt.toDate === 'function' ? d.createdAt.toDate().toISOString() : null
      };
    });
    rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    return rows;
  }

  async function verifyToken(idToken) {
    return auth.verifyIdToken(idToken, true);
  }

  return {
    quotaScopeSalt: firebaseConfig.projectId,
    ensureCatalogSeeded,
    getCatalog,
    getBookingsForCustomer,
    createBooking,
    createBookingWithDailyLimit,
    updateBooking,
    updateCatalogItem,
    logSecurityEvent,
    getSecuritySummary,
    verifyToken
  };
}
