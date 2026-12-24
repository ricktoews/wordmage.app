import { CONFIG } from '../config';
import { authFetch } from '../utils/auth';

export async function loadAlbumRows(signal) {
    const response = await authFetch(CONFIG.domain + '/albums?limit=200', { signal });
    if (!response.ok) throw new Error('Album list unavailable');
    const data = await response.json();
    return data.filter(a => !['Favorites', 'Learn'].includes(a.title))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
        .map(a => ({ ...a, member: a.word_count === 0 ? false : undefined }));
}
