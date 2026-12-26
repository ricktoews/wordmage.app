import { createContext, useLayoutEffect, useState } from 'react';
import { readTheme, subscribeTheme } from '../utils/themes';

export const ThemeContext = createContext('classic');

export default function ThemeProvider({ children }) {
    const [theme, setTheme] = useState(readTheme);

    useLayoutEffect(() => subscribeTheme(setTheme), []);
    useLayoutEffect(() => {
        // Portals are siblings of the React root, so apply the palette to their common ancestor.
        document.body.dataset.theme = theme;
        return () => { delete document.body.dataset.theme; };
    }, [theme]);

    return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
