import { CONFIG } from '../config';
import { authFetch } from './auth';

export async function setAlbumLock(albumId, wordId, locked) {
    const response = await authFetch(`${CONFIG.domain}/albums/${albumId}/words/${wordId}/lock`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_locked: locked })
    });
    if (!response.ok) throw new Error('Lock update failed');
}
