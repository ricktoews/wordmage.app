import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { openGraph, origin, pageForPath } from '../public-content/pages.mjs';

export default function PageMetadata() {
    const { pathname } = useLocation();
    useEffect(() => {
        const page = pageForPath(pathname);
        const preview = document.querySelector('meta[name="wordmage-deployment"]')?.content === 'preview';
        document.title = page.title;
        const meta = (name, content, attribute = 'name') => {
            let element = document.querySelector(`meta[${attribute}="${name}"]`);
            if (!content) { element?.remove(); return; }
            if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, name); document.head.appendChild(element); }
            element.content = content;
        };
        meta('description', page.description);
        Object.entries(openGraph(page, page.noindex ? null : page.path)).forEach(([key, value]) => meta(key, value, 'property'));
        meta('robots', preview || page.noindex ? 'noindex, follow' : 'index, follow');
        let canonical = document.querySelector('link[rel="canonical"]');
        if (page.path && !page.noindex) {
            if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
            canonical.href = `${origin}${page.path}`;
        } else if (canonical) canonical.remove();
    }, [pathname]);
    return null;
}
