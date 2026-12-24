import { useEffect, useRef, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faFolder,
    faTrashCan,
    faCopy
} from '@fortawesome/free-solid-svg-icons';
import { loadAlbumRows } from './albumPickerData';
import WordsInterface from '../utils/words-interface';
import { CONFIG } from '../config';
import { authFetch } from '../utils/auth';
import { copyTextToClipboard } from '../utils/page-download';

function WordCardMenu(props) {
    const { wordObj, listType, albumId, onAlbumRefresh, popupAlbums, readOnly = false } = props;
    const [showDeletePopup, setShowDeletePopup] = useState(false);
    const handleCopyWord = async (e) => {
        e.stopPropagation();
        await copyTextToClipboard(wordObj.word || '');
    };

    const handleCopyWordDefinition = async (e) => {
        e.stopPropagation();
        const definition = wordObj.def || wordObj.definition || '';
        await copyTextToClipboard(`${wordObj.word}. ${definition}`.trim());
    };

    const request = useRef(null);
    const [loadingAlbums, setLoadingAlbums] = useState(false);
    useEffect(() => () => request.current?.abort(), []);

    // Keep the current dialog in place until the picker can render all rows.
    const handleAddToAlbum = async (e) => {
        e.stopPropagation();
        if (request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setLoadingAlbums(true);
        try {
            const rows = await loadAlbumRows(controller.signal);
            if (!controller.signal.aborted) popupAlbums(wordObj, rows);
        } catch {
            if (!controller.signal.aborted) window.alert('Could not load albums. Please try again.');
        } finally {
            request.current = null;
            if (!controller.signal.aborted) setLoadingAlbums(false);
        }
    };

    const handleRemoveFromAlbum = (e) => {
        e.stopPropagation();
        setShowDeletePopup(true);
    };

    const handleRemoveFromHistory = (e) => {
        e.stopPropagation();
        WordsInterface.removeFromBrowseHistory(wordObj.word);
        // Trigger a refresh via the onAlbumRefresh callback
        if (props.onAlbumRefresh) {
            props.onAlbumRefresh();
        }
    };

    const handleDeleteConfirm = async () => {
        try {
            const response = await authFetch(`${CONFIG.domain}/albums/delete-word`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    album_id: albumId,
                    word_id: wordObj.id
                })
            });

            if (response.ok) {
                setShowDeletePopup(false);
                if (onAlbumRefresh) {
                    onAlbumRefresh();
                }
            } else {
                console.error('Failed to remove word from album:', response.status);
                alert('Failed to remove word from album. Please try again.');
            }
        } catch (error) {
            console.error('Error removing word from album:', error);
            alert('Error removing word from album. Please try again.');
        }
    };

    if (showDeletePopup) return <div role="group" aria-label="Confirm removal">
        <p>Remove {wordObj.word} from this album?</p>
        <button onClick={() => setShowDeletePopup(false)}>Cancel</button>
        <button onClick={handleDeleteConfirm}>Remove</button>
    </div>;

    if (readOnly) return <>
        <button onClick={handleCopyWord}><FontAwesomeIcon icon={faCopy} />Copy word</button>
        <button onClick={handleCopyWordDefinition}><FontAwesomeIcon icon={faCopy} />Copy word + definition</button>
    </>;

    return <>
        {popupAlbums && <button onClick={handleAddToAlbum} disabled={loadingAlbums} aria-busy={loadingAlbums}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
                <path d="M2 7V5Q2 3 4 3H9L12 6H20Q22 6 22 8V18Q22 20 20 20H4Q2 20 2 18Z M12 10V16M9 13H15" />
            </svg>
            Add to album
        </button>}
        {listType === 'album' && albumId && <>
            <button onClick={handleRemoveFromAlbum}><FontAwesomeIcon icon={faFolder} />Remove from album</button>
        </>}
        {listType === 'history' && <button onClick={handleRemoveFromHistory}>
            <FontAwesomeIcon icon={faTrashCan} />Remove from History
        </button>}
    </>;
}

export default WordCardMenu;
