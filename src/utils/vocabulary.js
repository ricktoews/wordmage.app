import { CONFIG } from '../config';

const lifetime = 15 * 60 * 1000;
let snapshot = null;
let pending = null;
let checkedAt = 0;
let generation = 0;
let revision = 0;
const listeners = new Set();

export const normalizeWord = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function indexWords(words, etag) {
    if (!Array.isArray(words)) throw new Error('Invalid vocabulary');
    const byId = new Map();
    const initial = new Map();
    const keys = words.map(({ id, word }, index) => {
        const key = normalizeWord(word);
        byId.set(String(id), index);
        if (!initial.has(key[0])) initial.set(key[0], index);
        return key;
    });
    return { words, keys, byId, initial, etag, revision: ++revision };
}

export function readVocabulary() {
    return snapshot;
}

export function subscribeVocabulary(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// Let the HTTP cache send If-None-Match and combine a 304 with the saved body.
// This public request must never carry workspace credentials.
async function refresh(version) {
    const response = await fetch(CONFIG.domain + '/vocabulary', { cache: 'no-cache', credentials: 'omit' });
    const etag = response.headers.get('ETag');
    if (response.status !== 304 && !response.ok) throw new Error('Vocabulary unavailable');
    if (snapshot && (response.status === 304 || (etag && etag === snapshot.etag))) {
        if (version === generation) checkedAt = Date.now();
        return snapshot;
    }
    const words = await response.json();
    if (version !== generation) return loadVocabulary();
    snapshot = indexWords(words, etag);
    checkedAt = Date.now();
    listeners.forEach(listener => listener());
    return snapshot;
}

export function loadVocabulary() {
    if (pending) return pending;
    if (snapshot && Date.now() - checkedAt < lifetime) return Promise.resolve(snapshot);
    const version = generation;
    pending = refresh(version).finally(() => {
        if (version === generation) pending = null;
    });
    return pending;
}

function warm() {
    if (!document.hidden) loadVocabulary().catch(() => {
        // Keep a working snapshot offline. Browse offers retry on a cold failure.
    });
}

export function invalidateVocabulary() {
    generation++;
    pending = null;
    checkedAt = 0;
    warm();
}

export function preloadVocabulary() {
    if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 1500 });
    else window.setTimeout(warm, 250);
    document.addEventListener('visibilitychange', warm);
    // Check freshness independently of navigation, even if the first fetch
    // finished just after the interval started.
    window.setInterval(() => {
        if (snapshot && Date.now() - checkedAt >= lifetime) warm();
    }, 60000);
}
