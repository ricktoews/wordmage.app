import { ALBUM_THEMES, migrateRemovedTheme } from './themes';
afterEach(() => localStorage.clear());

test.each(['arcane', 'eldritch', 'obsidian'])('saved %s theme migrates to the default', theme => {
    localStorage.setItem('wordmage.albumTheme', theme);
    migrateRemovedTheme();
    expect(localStorage.getItem('wordmage.albumTheme')).toBe('classic');
    expect(ALBUM_THEMES).not.toContain(theme);
});
test.each(['classic', 'paper', 'ink', 'fogbound'])('preserves saved %s theme', theme => {
    localStorage.setItem('wordmage.albumTheme', theme);
    migrateRemovedTheme();
    expect(localStorage.getItem('wordmage.albumTheme')).toBe(theme);
});

// Check the actual palette values without duplicating them in the tests.
const stylesheet = require('fs').readFileSync(require.resolve('../styles/themes.scss'), 'utf8');

function luminance(hex) {
    const channels = hex.match(/../g).map(pair => parseInt(pair, 16) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

test.each(ALBUM_THEMES)('%s supplies readable foregrounds on all reading surfaces', theme => {
    const block = stylesheet.split(`[data-theme="${theme}"] {`)[1].split('}')[0];
    const palette = Object.fromEntries([...block.matchAll(/--([\w-]+): #([\da-f]{6});/gi)]
        .map(([, role, hex]) => [role, luminance(hex)]));
    for (const foreground of ['text', 'heading', 'muted', 'accent', 'danger', 'success', 'secondary-accent']) {
        for (const background of ['page-bg', 'surface', 'surface-raised']) {
            const [lighter, darker] = [palette[foreground], palette[background]].sort((a, b) => b - a);
            expect((lighter + 0.05) / (darker + 0.05)).toBeGreaterThanOrEqual(4.5);
        }
    }
});
