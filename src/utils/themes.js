export const ALBUM_THEMES = [
    'classic', 'paper', 'ink', 'fogbound',
    'bodley', 'bordeaux', 'obsidian', 'grimoire',
    'vellum', 'porcelain', 'sage', 'folio',
];
export const REMOVED_THEMES = ['arcane', 'eldritch'];
const preference = 'wordmage.albumTheme';
const changed = 'wordmage:albumThemeChanged';

function validTheme(value) {
    return ALBUM_THEMES.includes(value) ? value : 'classic';
}

export function readTheme() {
    try {
        return validTheme(window.localStorage.getItem(preference));
    } catch (_) {
        return 'classic';
    }
}

export function selectTheme(theme) {
    if (!ALBUM_THEMES.includes(theme)) return;
    try {
        window.localStorage.setItem(preference, theme);
    } catch (_) { /* The selection still applies to this session. */ }
    window.dispatchEvent(new CustomEvent(changed, { detail: { theme } }));
}

export function subscribeTheme(onChange) {
    const handleChange = event => onChange(validTheme(event.detail?.theme || readTheme()));
    const handleStorage = event => {
        if (event.key === preference || event.key === null) onChange(readTheme());
    };
    window.addEventListener(changed, handleChange);
    window.addEventListener('storage', handleStorage);
    return () => {
        window.removeEventListener(changed, handleChange);
        window.removeEventListener('storage', handleStorage);
    };
}

export function migrateRemovedTheme() {
    try {
        const saved = window.localStorage.getItem(preference);
        if (REMOVED_THEMES.includes(saved)) {
            window.localStorage.setItem(preference, 'classic');
        }
    } catch (_) { /* Storage can be unavailable. */ }
}
