import { setAlbumLock } from '../utils/albumLocks';
import { ALBUM_THEMES, REMOVED_THEMES } from '../utils/themes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShuffle, faRotateLeft, faSliders, faPencil, faCopy, faPuzzlePiece } from '@fortawesome/free-solid-svg-icons';
import { FocusBar, FocusPin, focusWords, useFocusOrder } from './Focus';
import AlbumPool, { nextLayout, readIds, saveIds } from './AlbumPool';
import WordScroller from './WordScroller';
import { CONFIG } from '../config';
import { authFetch } from '../utils/auth';
import Popup from './Popup';
import PopupListShare from './PopupListShare';

const GLOBAL_HEADER_THEME_CLASSES = [...ALBUM_THEMES, ...REMOVED_THEMES].map(theme => `album-theme-global-${theme}`);

function getRefreshUndoStorageKey(albumId) {
    return `wordmage.albumRefreshUndo.${albumId}`;
}

function readRefreshUndoSnapshot(albumId) {
    if (!albumId || typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(getRefreshUndoStorageKey(albumId));
        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed?.words) || parsed.words.length === 0) {
            return null;
        }

        return {
            createdAt: parsed.createdAt || Date.now(),
            words: parsed.words
                .filter((entry) => entry && entry.word_id != null && Number.isFinite(entry.position))
                .map((entry) => ({
                    word_id: String(entry.word_id),
                    position: Number(entry.position),
                })),
        };
    } catch (error) {
        console.error('Failed to read album refresh undo snapshot:', error);
        return null;
    }
}

function writeRefreshUndoSnapshot(albumId, snapshot) {
    if (!albumId || typeof window === 'undefined') {
        return;
    }

    try {
        if (!snapshot?.words?.length) {
            window.sessionStorage.removeItem(getRefreshUndoStorageKey(albumId));
            return;
        }

        window.sessionStorage.setItem(getRefreshUndoStorageKey(albumId), JSON.stringify(snapshot));
    } catch (error) {
        console.error('Failed to write album refresh undo snapshot:', error);
    }
}

function getShareSnapshotStorageKey(albumId) {
    return `wordmage.albumShareSnapshot.${albumId}`;
}

function readShareSnapshot(albumId) {
    if (!albumId || typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.localStorage.getItem(getShareSnapshotStorageKey(albumId));
        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw);
        return parsed?.share_url ? parsed : null;
    } catch (error) {
        console.error('Failed to read album share snapshot:', error);
        return null;
    }
}

function writeShareSnapshot(albumId, snapshot) {
    if (!albumId || typeof window === 'undefined' || !snapshot?.share_url) {
        return;
    }

    try {
        window.localStorage.setItem(getShareSnapshotStorageKey(albumId), JSON.stringify(snapshot));
    } catch (error) {
        console.error('Failed to store album share snapshot:', error);
    }
}

function WordAlbum(props) {
    const { setMastheadShareConfig } = props;
    const [album, setAlbum] = useState(null);
    const [loading, setLoading] = useState(false);
    const [showAlbumInfo, setShowAlbumInfo] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [editedMoodText, setEditedMoodText] = useState('');
    const [originalMoodText, setOriginalMoodText] = useState('');
    const [savingMood, setSavingMood] = useState(false);
    const [showSharePopup, setShowSharePopup] = useState(false);
    const [shareSnapshot, setShareSnapshot] = useState(null);
    const [shareSnapshotLoading, setShareSnapshotLoading] = useState(false);
    const [shareSnapshotError, setShareSnapshotError] = useState('');
    const [copyToast, setCopyToast] = useState(false);
    const [favoritesSortMode, setFavoritesSortMode] = useState('random');
    const [lastRefreshSnapshot, setLastRefreshSnapshot] = useState(null);
    const [albumTheme, setAlbumTheme] = useState(() => {
        if (typeof window === 'undefined') {
            return 'classic';
        }

        const savedTheme = window.localStorage.getItem('wordmage.albumTheme');
        return ALBUM_THEMES.includes(savedTheme) ? savedTheme : 'classic';
    });
    const albumId = props.match.params.id;
    const focusKey = 'wordmage.focus.' + albumId;
    const excludedKey = 'wordmage.excluded.' + albumId;
    const sizeKey = 'wordmage.size.' + albumId;
    const [pins, setPins] = useState(() => readIds(focusKey));
    const [excluded, setExcluded] = useState(() => readIds(excludedKey));
    const [size, setSize] = useState(() => {
        const n = Number(readIds(sizeKey)[0]);
        return Number.isInteger(n) && n > 0 && n <= 20 ? n : 20;
    });
    const [poolOpen, setPoolOpen] = useState(false);
    const [unlocking, setUnlocking] = useState(false);
    const [pool, setPool] = useState([]);
    const panelRef = useRef(null);
    const dragState = useRef(null);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return undefined;
        }

        const syncAlbumTheme = (themeOverride) => {
            const storedTheme = themeOverride || window.localStorage.getItem('wordmage.albumTheme');
            setAlbumTheme(ALBUM_THEMES.includes(storedTheme) ? storedTheme : 'classic');
        };

        const handleAlbumThemeChanged = (event) => {
            syncAlbumTheme(event?.detail?.theme);
        };

        const handleStorage = (event) => {
            if (event.key === 'wordmage.albumTheme') {
                syncAlbumTheme();
            }
        };

        window.addEventListener('wordmage:albumThemeChanged', handleAlbumThemeChanged);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener('wordmage:albumThemeChanged', handleAlbumThemeChanged);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    useEffect(() => {
        if (typeof document === 'undefined') {
            return undefined;
        }

        const { body } = document;
        body.classList.add('album-theme-global-active');
        GLOBAL_HEADER_THEME_CLASSES.forEach((themeClass) => body.classList.remove(themeClass));
        body.classList.add(`album-theme-global-${albumTheme}`);

        return () => {
            body.classList.remove('album-theme-global-active');
            GLOBAL_HEADER_THEME_CLASSES.forEach((themeClass) => body.classList.remove(themeClass));
        };
    }, [albumTheme]);

    useEffect(() => {
        if (albumId) {
            fetchAlbum();
            setShowAlbumInfo(false);
            setEditMode(false);
            setFavoritesSortMode('random');
            setLastRefreshSnapshot(readRefreshUndoSnapshot(albumId));
            setShareSnapshot(readShareSnapshot(albumId));
            setShareSnapshotError('');
        }
    }, [albumId]);

    useEffect(() => {
        writeRefreshUndoSnapshot(albumId, lastRefreshSnapshot);
    }, [albumId, lastRefreshSnapshot]);

    const fetchAlbum = async () => {
        setLoading(true);
        try {
            const response = await authFetch(`${CONFIG.domain}/albums/${albumId}?include_unpositioned=true`);
            if (!response.ok) throw new Error('Album unavailable');
            const data = await response.json();
            const all = data.words || [];
            const visible = all.filter(w => w.position !== null);
            if (data.mood_text && data.title !== 'Favorites') {
                setPool(all);
                // Explicitly adding a word back from the album picker restores it here too.
                const hidden = new Set(all.filter(w => w.position === null).map(w => String(w.id)));
                const saved = readIds(excludedKey);
                const remaining = saved.filter(id => hidden.has(id));
                if (saved.length !== remaining.length) saveIds(excludedKey, remaining);
                setExcluded(remaining);
            }
            if (data.title === 'Favorites') {
                const saved = readIds(focusKey);
                const current = focusWords(visible, saved).map(w => String(w.id));
                if (saved.length !== current.length) saveIds(focusKey, current);
                setPins(current);
            }
            setAlbum({ ...data, words: visible });
        } catch (error) {
            console.error('Error fetching album:', error);
        } finally {
            setLoading(false);
        }
    };


    const handleToUnscramble = () => {
        props.history.push('/unscramble');
    };

    const handleWordLockToggle = (wordId, isLocked) => {
        setPool(words => words.map(w => w.id === wordId ? { ...w, is_locked: isLocked } : w));
        setLastRefreshSnapshot(null);
        setAlbum(prevAlbum => ({
            ...prevAlbum,
            words: prevAlbum.words.map(word =>
                word.id === wordId ? { ...word, is_locked: isLocked } : word
            )
        }));
    };

    const checkPool = async () => {
        const response = await authFetch(`${CONFIG.domain}/albums/${albumId}?include_unpositioned=true`);
        if (!response.ok) throw new Error('Could not verify album contents. Please try again.');
        const { words } = await response.json();
        const signature = rows => JSON.stringify(rows.map(w => [String(w.id), w.position, Number(w.is_locked)]));
        if (!Array.isArray(words) || words.some(w => w.position === undefined) || signature(words) !== signature(pool)) {
            throw new Error('Album contents changed. Reload before making changes.');
        }
    };

    const saveLayout = async (ids, limit, refresh = false) => {
        if (loading || !album?.words) return false;
        setLoading(true);
        try {
            await checkPool();
            const words = nextLayout(pool, ids, limit, refresh);
            if (!words.length) throw new Error('Restore a word from Excluded before refreshing.');
            const response = await authFetch(`${CONFIG.domain}/albums/${albumId}/words`, {
                method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ words })
            });
            if (!response.ok) throw new Error('Could not save the displayed words. Please reload and try again.');
            if (!refresh) {
                saveIds(excludedKey, ids);
                saveIds(sizeKey, [limit]);
                setSize(limit);
                setExcluded(ids);
            }
            setLastRefreshSnapshot(refresh ? {
                words: album.words.map(w => ({ word_id: String(w.id), position: w.position })),
                createdAt: Date.now()
            } : null);
            await fetchAlbum();
            return true;
        } catch (error) {
            window.alert(error.message);
            return false;
        } finally {
            setLoading(false);
        }
    };

    const handleUndoMoodRefresh = async () => {
        if (!albumId || !lastRefreshSnapshot?.words?.length) return;

        const restoreWords = lastRefreshSnapshot.words;

        setLoading(true);
        try {
            await checkPool();
            const restoreResponse = await authFetch(`${CONFIG.domain}/albums/${albumId}/words`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    words: restoreWords.map((entry) => ({
                        word_id: entry.word_id,
                        position: entry.position,
                    })),
                }),
            });

            if (!restoreResponse.ok) {
                throw new Error(`Failed restoring album words: ${restoreResponse.status}`);
            }

            await fetchAlbum();
            setLastRefreshSnapshot(null);
        } catch (error) {
            console.error('Error undoing mood refresh:', error);
            alert(error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleEditMood = () => {
        setOriginalMoodText(album?.mood_text || '');
        setEditedMoodText(album?.mood_text || '');
        setEditMode(true);
    };

    const handleCancelEdit = () => {
        setEditMode(false);
        setEditedMoodText('');
        setOriginalMoodText('');
    };

    const handleCopyMood = async () => {
        const textToCopy = album?.mood_text || '';
        if (!textToCopy) return;

        try {
            await navigator.clipboard.writeText(textToCopy);
            setCopyToast(true);
            setTimeout(() => setCopyToast(false), 2000);
        } catch (error) {
            console.error('Failed to copy mood text:', error);
        }
    };

    const handleSaveMood = async () => {
        const trimmedText = editedMoodText.trim();

        console.log('Save mood — albumId:', albumId, '| description:', trimmedText);

        if (!trimmedText) {
            console.warn('Cannot save empty mood text');
            return;
        }

        setSavingMood(true);
        try {
            const response = await authFetch(`${CONFIG.domain}/albums/${albumId}/mood-text`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ mood_text: trimmedText }),
            });

            if (!response.ok) {
                throw new Error(`Failed to save mood: ${response.status}`);
            }

            await fetchAlbum();
            setEditMode(false);
            setEditedMoodText('');
            setOriginalMoodText('');
        } catch (error) {
            console.error('Error saving mood text:', error);
            alert('Could not save the album description. Please try again.');
        } finally {
            setSavingMood(false);
        }
    };

    const handleDragHandleTouchStart = (e) => {
        const panel = panelRef.current;
        if (!panel) return;
        panel.style.transition = 'none';
        const y = e.touches[0].clientY;
        dragState.current = { startY: y, currentY: y };

        const onMove = (ev) => {
            if (!dragState.current) return;
            ev.preventDefault();
            const my = ev.touches[0].clientY;
            const delta = Math.max(0, my - dragState.current.startY);
            dragState.current.currentY = my;
            panel.style.transform = `translateY(${delta}px)`;
        };

        const onEnd = () => {
            document.removeEventListener('touchmove', onMove);
            document.removeEventListener('touchend', onEnd);
            document.removeEventListener('touchcancel', onEnd);
            if (!dragState.current) return;
            const delta = dragState.current.currentY - dragState.current.startY;
            dragState.current = null;
            panel.style.transition = '';
            panel.style.transform = '';
            if (delta > 60) {
                setShowAlbumInfo(false);
            }
        };

        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onEnd);
        document.addEventListener('touchcancel', onEnd);
    };

    const isFavoritesAlbum = album?.title === 'Favorites';

    const displayedWords = useMemo(() => {
        if (!album?.words) return [];

        if (isFavoritesAlbum) {
            const words = [...album.words];

            if (favoritesSortMode === 'alphabetical') {
                return words.sort((a, b) => a.word.localeCompare(b.word));
            }

            for (let i = words.length - 1; i > 0; i -= 1) {
                const j = Math.floor(Math.random() * (i + 1));
                [words[i], words[j]] = [words[j], words[i]];
            }
            return words;
        }

        return album.words;
    }, [album?.words, favoritesSortMode, isFavoritesAlbum]);

    const thematic = !!album?.mood_text && !isFavoritesAlbum;
    const locked = pool.filter(word => Number(word.is_locked));
    const busy = loading || unlocking;

    async function unlockAll() {
        if (busy || !locked.length) return;
        setUnlocking(true);
        try {
            const results = await Promise.allSettled(locked.map(async word => {
                await setAlbumLock(albumId, word.id, false);
                handleWordLockToggle(word.id, false);
            }));
            if (results.some(result => result.status === 'rejected')) {
                window.alert('Some words could not be unlocked. Please try again.');
            }
        } finally {
            setUnlocking(false);
        }
    }

    const focused = focusWords(displayedWords, pins);
    const focusedIds = focused.map(w => String(w.id));
    const { ordered, hold, anchor, clear } = useFocusOrder(displayedWords, pins, isFavoritesAlbum);
    const wordListVersion = displayedWords.map(word => word.id || word.word).join('|') || 'empty';

    const createShareSnapshot = useCallback(async () => {
        if (!albumId) {
            return null;
        }

        setShareSnapshotLoading(true);
        setShareSnapshotError('');

        try {
            const response = await authFetch(`${CONFIG.domain}/albums/${albumId}/share-snapshot`, {
                method: 'POST',
            });

            if (!response.ok) {
                throw new Error(`Failed creating share snapshot: ${response.status}`);
            }

            const data = await response.json();
            if (!data?.share_url) {
                throw new Error('Share snapshot response did not include share_url');
            }

            writeShareSnapshot(albumId, data);
            setShareSnapshot(data);
            return data;
        } catch (error) {
            console.error('Error creating share snapshot:', error);
            setShareSnapshotError('Could not create the album QR link. Please try again.');
            return null;
        } finally {
            setShareSnapshotLoading(false);
        }
    }, [albumId]);

    const handleShare = useCallback(async () => {
        setShowSharePopup(true);
        setShareSnapshotError('');

        const cachedSnapshot = shareSnapshot?.share_url ? shareSnapshot : readShareSnapshot(albumId);
        if (cachedSnapshot?.share_url) {
            setShareSnapshot(cachedSnapshot);
            return;
        }

        await createShareSnapshot();
    }, [albumId, shareSnapshot, createShareSnapshot]);

    const handleRegenerateShareSnapshot = async () => {
        await createShareSnapshot();
    };

    const mastheadShareConfig = useMemo(() => ({
        onShare: handleShare,
        title: isFavoritesAlbum ? 'Share Favorites' : `Share ${album?.title || 'Word Album'}`,
        ariaLabel: isFavoritesAlbum ? 'Share favorites' : `Share ${album?.title || 'word album'}`,
        disabled: displayedWords.length === 0,
    }), [handleShare, isFavoritesAlbum, album?.title, displayedWords.length]);

    useEffect(() => {
        if (!setMastheadShareConfig) {
            return undefined;
        }

        setMastheadShareConfig(mastheadShareConfig);

        return () => {
            setMastheadShareConfig(null);
        };
    }, [setMastheadShareConfig, mastheadShareConfig]);

    return (
        <div className={`word-list-page-container album-content-page album-theme-${albumTheme}${(!isFavoritesAlbum && album?.title) ? ' named-album' : ''}`}>
            <div className="favorites-toolbar">
                <div className="favorites-toolbar-content">
                    <h1 className="favorites-toolbar-title">
                        {isFavoritesAlbum ? <>Favorites <small>({displayedWords.length})</small></> : album?.title}
                    </h1>
                    {thematic && <button className="album-counts" aria-expanded={poolOpen}
                        disabled={busy} onClick={() => setPoolOpen(open => !open)}>
                        {displayedWords.length} shown · {pool.length - excluded.length} in pool
                        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                            <path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" />
                        </svg>
                    </button>}
                </div>
                <div className="moods-toolbar-actions">
                    {isFavoritesAlbum && (
                        <button
                            className="moods-refresh-icon"
                            onClick={handleToUnscramble}
                            title="Unscramble"
                            aria-label="Unscramble"
                        >
                            <FontAwesomeIcon icon={faPuzzlePiece} />
                        </button>
                    )}
                    {isFavoritesAlbum && (
                        <button
                            type="button"
                            className="favorites-sort-toggle"
                            onClick={() => {
                                clear();
                                setFavoritesSortMode(prev => (prev === 'random' ? 'alphabetical' : 'random'));
                            }}
                            title={`Switch to ${favoritesSortMode === 'random' ? 'alphabetical' : 'random'} order`}
                            aria-label={`Switch to ${favoritesSortMode === 'random' ? 'alphabetical' : 'random'} order`}
                        >
                            {favoritesSortMode === 'random' ? 'A-Z' : 'Random'}
                        </button>
                    )}
                    {album?.mood_text && lastRefreshSnapshot?.words?.length > 0 && (
                        <button
                            className="moods-refresh-icon"
                            onClick={handleUndoMoodRefresh}
                            title="Undo last refresh"
                            aria-label="Undo last refresh"
                            disabled={busy}
                        >
                            <FontAwesomeIcon icon={faRotateLeft} />
                        </button>
                    )}
                    {album?.mood_text && !isFavoritesAlbum && (
                        <button
                            className="moods-refresh-icon"
                            onClick={() => saveLayout(excluded, size, true)}
                            title="Shuffle album words"
                            aria-label="Shuffle album words"
                            disabled={busy}
                        >
                            <FontAwesomeIcon icon={faShuffle} />
                        </button>
                    )}
                    {album?.title && !isFavoritesAlbum && (
                        <button className="moods-refresh-icon" title="Album settings" aria-label="Album settings"
                            aria-expanded={showAlbumInfo} onClick={() => setShowAlbumInfo(open => !open)}>
                            <FontAwesomeIcon icon={faSliders} />
                        </button>
                    )}
                </div>
            </div>

            {thematic && <p className="album-description">{album.mood_text}</p>}
            {isFavoritesAlbum && <FocusBar words={focused} />}
            {thematic && poolOpen && <AlbumPool words={pool} excluded={excluded} onClose={() => setPoolOpen(false)}
                busy={busy} size={size} onSave={saveLayout} />}
            {thematic && <button className="album-unlock" onClick={unlockAll} disabled={busy || !locked.length}>
                {unlocking ? 'Unlocking…' : 'Unlock all'}
            </button>}
            <div className="album-words-container" inert={unlocking ? '' : undefined}>
                {loading ? (
                    <div className="loading">Loading album...</div>
                ) : album && album.words && displayedWords.length === 0 ? (
                    <div className="empty-state album-empty-state">
                        <div className="empty-state-title">
                            {isFavoritesAlbum ? 'No favorite words yet.' : 'No words in this album yet.'}
                        </div>
                        <div className="empty-state-copy">
                            {isFavoritesAlbum
                                ? 'Select the bookmark beside a word to save it here.'
                                : 'Tap a word as you browse, then choose Add to album.'}
                        </div>
                    </div>
                ) : album && album.words ? (
                    <WordScroller
                        key={`album-${albumId}-${wordListVersion}`}
                        pool={ordered}
                        focusAnchor={isFavoritesAlbum ? anchor : undefined}
                        renderRowAction={isFavoritesAlbum ? word => <FocusPin word={word} ids={focusedIds}
                            onChange={(ids, row) => { hold(word, row); setPins(ids); saveIds(focusKey, ids); }} /> : undefined}
                        startingNdx={0}
                        listType={'album'}
                        albumTitle={album.title} albumId={albumId}
                        hasMoodText={!!album.mood_text}
                        onWordLockToggle={handleWordLockToggle}
                        onAlbumRefresh={fetchAlbum}
                        onAIExplain={props.onAIExplain}
                    />
                ) : (
                    <div className="empty-state">Album not found</div>
                )}
            </div>

            <div
                className={`album-info-overlay ${showAlbumInfo ? 'open' : ''}`}
                onClick={() => setShowAlbumInfo(false)}
                aria-hidden={!showAlbumInfo}
            />

            {copyToast && (
                <div className="album-mood-copy-toast">Copied!</div>
            )}

            <Popup
                isVisible={showSharePopup}
                handleBackgroundClick={() => setShowSharePopup(false)}
                className={`list-share-popup album-theme-${albumTheme}`}
            >
                <PopupListShare
                    title={isFavoritesAlbum ? 'Share Favorites' : `Share ${album?.title || 'Word Album'}`}
                    label={isFavoritesAlbum ? 'Favorites' : album?.title || 'Word Album'}
                    wordEntries={displayedWords}
                    shareUrl={shareSnapshot?.share_url || ''}
                    onRegenerateShare={handleRegenerateShareSnapshot}
                    isShareLoading={shareSnapshotLoading}
                    shareError={shareSnapshotError}
                />
            </Popup>

            <div ref={panelRef} className={`album-info-panel ${showAlbumInfo ? 'open' : ''}`}>
                <div
                    className="album-info-drag-handle"
                    onTouchStart={handleDragHandleTouchStart}
                />
                <div className="album-info-panel-header">
                    <div className="album-info-panel-label">Album Description</div>
                    {!editMode && album?.mood_text && (
                        <div className="album-info-panel-actions">
                            <button
                                type="button"
                                className="album-info-copy-button"
                                onClick={handleCopyMood}
                                title="Copy album description"
                                aria-label="Copy album description"
                            >
                                <FontAwesomeIcon icon={faCopy} />
                            </button>
                            <button
                                type="button"
                                className="album-info-edit-button"
                                onClick={handleEditMood}
                                title="Edit album description"
                                aria-label="Edit album description"
                            >
                                <FontAwesomeIcon icon={faPencil} />
                            </button>
                        </div>
                    )}
                </div>

                {!editMode ? (
                    <div className="album-info-panel-content">
                        {album?.mood_text || 'This album has no description yet.'}
                    </div>
                ) : (
                    <div className="album-info-edit-mode">
                        <textarea
                            className="album-mood-textarea"
                            value={editedMoodText}
                            onChange={(e) => setEditedMoodText(e.target.value)}
                            placeholder="Enter an album description…"
                            autoFocus
                            rows={2}
                        />
                        <div className="album-info-button-group">
                            <button
                                type="button"
                                className="album-info-button album-info-button-cancel"
                                onClick={handleCancelEdit}
                                disabled={savingMood}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="album-info-button album-info-button-save"
                                onClick={handleSaveMood}
                                disabled={savingMood || !editedMoodText.trim() || editedMoodText.trim() === originalMoodText.trim()}
                            >
                                {savingMood ? 'Saving...' : 'Save'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default withRouter(WordAlbum);
