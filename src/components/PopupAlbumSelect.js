import { useEffect, useState, useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { CONFIG } from '../config';
import { loadAlbumRows } from './albumPickerData';
import DetailHeading from './DetailHeading';
import WordsInterface from '../utils/words-interface';
import { authFetch } from '../utils/auth';

function PopupAlbumSelect(props) {
    const { wordObj, closeAlbumPopup, initialRows } = props;
    const [albums, setAlbums] = useState(initialRows || []);
    const [loading, setLoading] = useState(!initialRows);
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [newAlbumTitle, setNewAlbumTitle] = useState('');

    const wordId = wordObj.id ?? wordObj._id;
    const [status, setStatus] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);

    const patchAlbum = (id, changes) => {
        setAlbums(rows => rows.map(row => row.id === id ? { ...row, ...changes } : row));
    };

    useEffect(() => {
        if (!props.showAlbums) return;
        const controller = new AbortController();
        const { signal } = controller;
        async function read(path) {
            const response = await authFetch(CONFIG.domain + path, { signal });
            if (!response.ok) throw new Error('Album unavailable');
            return response.json();
        }

        async function load() {
            const reuseRows = initialRows && attempt === 0;
            if (!reuseRows) setLoading(true);
            setStatus('');
            try {
                const rows = reuseRows ? initialRows : await loadAlbumRows(signal);
                if (signal.aborted) return;
                setAlbums(rows);
                // The list endpoint only reports counts. Check the same words shown on each album page.
                const queue = rows.filter(row => row.member === undefined);
                async function checkNext() {
                    while (queue.length && !signal.aborted) {
                        const { id } = queue.shift();
                        try {
                            const { words } = await read('/albums/' + id);
                            const member = words.some(item => String(item.id) === String(wordId));
                            if (!signal.aborted) patchAlbum(id, { member });
                        } catch {
                            if (!signal.aborted) patchAlbum(id, { unavailable: true });
                        }
                    }
                }
                for (let i = 0; i < 3; i++) checkNext();
            } catch {
                if (!signal.aborted) {
                    setAlbums([]);
                    setStatus('Could not load albums.');
                }
            } finally {
                if (!signal.aborted) setLoading(false);
            }
        }
        load();
        return () => controller.abort();
    }, [props.showAlbums, wordId, attempt, initialRows]);

    const handleAlbumClick = async (album) => {
        if (savingRef.current || album.member === undefined || !wordId) return;
        savingRef.current = true;
        setSaving(true);
        setStatus('');
        const removing = album.member;
        try {
            const action = removing ? 'delete-word' : 'add-word';
            const response = await authFetch(`${CONFIG.domain}/albums/${action}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ album_id: album.id, word_id: wordId })
            });
            if (!response.ok || !(await response.json()).success) throw new Error('Save unconfirmed');
            patchAlbum(album.id, { member: !removing });
            setStatus((removing ? 'Removed from ' : 'Added to ') + album.title + '.');
            props.onMembershipChange?.(album.id);
            if (!removing) WordsInterface.recordWordInterestSignal(wordObj, 'favorite_or_album', props.listType || 'browse');
        } catch {
            setStatus('Save unconfirmed. Try again.');
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    const handleCreateAlbum = async () => {
        if (!newAlbumTitle.trim()) {
            return;
        }

        try {
            console.log('====> Creating album and adding word:', { newAlbumTitle, wordId });
            // Create the album
            const createResponse = await authFetch(`${CONFIG.domain}/albums`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: newAlbumTitle.trim(),
                    word_ids: [wordId]
                })
            });

            if (createResponse.ok) {
                console.log('Album created and word added successfully');
                WordsInterface.recordWordInterestSignal(wordObj, 'favorite_or_album', props.listType || 'browse');
                closeAlbumPopup();
            } else {
                console.error('Failed to create album:', createResponse.status);
                alert('Failed to create album. Please try again.');
            }
        } catch (error) {
            console.error('Error creating album:', error);
            alert('Error creating album. Please try again.');
        }
    };

    const handleCreateClick = () => {
        setShowCreateForm(true);
    };

    const handleCancelCreate = () => {
        setShowCreateForm(false);
        setNewAlbumTitle('');
    };

    return (
        <div className="popup-album-select" role="dialog" aria-label={`Add to album — ${wordObj.word}`}
            onKeyDown={event => { if (event.key === 'Escape') closeAlbumPopup(); }}>
            <button type="button" className="popup-close-button" onClick={closeAlbumPopup}
                aria-label="Close add to album popup" title="Close" autoFocus>×</button>
            <small>Add to album</small>
            <DetailHeading word={wordObj.word} />

            <div className="popup-content">
                {loading ? (
                    <div className="loading-message">Loading albums...</div>
                ) : showCreateForm ? (
                    <div className="create-album-form">
                        <div className="form-group">
                            <label htmlFor="new-album-title">Album Title</label>
                            <input
                                id="new-album-title"
                                type="text"
                                className="form-control"
                                value={newAlbumTitle}
                                onChange={(e) => setNewAlbumTitle(e.target.value.slice(0, 35))}
                                maxLength={35}
                                placeholder="Enter album title (max 35 characters)"
                                autoFocus
                            />
                            <div className="character-count">{newAlbumTitle.length}/35</div>
                        </div>
                        <div className="button-wrapper">
                            <button className="btn btn-default" onClick={handleCancelCreate}>
                                Cancel
                            </button>
                            <button className="btn btn-primary" onClick={handleCreateAlbum} disabled={!newAlbumTitle.trim()}>
                                Create & Add Word
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div role="status">{status || (albums.length > 0 ? 'Select an album to add or remove this word.' : '')}</div>
                        {((!albums.length && status) || albums.some(a => a.unavailable)) &&
                            <button disabled={saving} className="retry-albums" onClick={() => setAttempt(n => n + 1)}>Retry loading albums</button>}
                        <div className="album-list">
                            {albums.length === 0 && !status ? (
                                <div className="no-albums-message">
                                    No albums found. Create one below.
                                </div>
                            ) : (
                                albums.map(album => (
                                    <button
                                        key={album.id}
                                        className="album-list-item"
                                        aria-pressed={album.member}
                                        disabled={saving || album.member === undefined || !wordId}
                                        onClick={() => handleAlbumClick(album)}
                                    >
                                        <span className="album-list-title">{album.title}</span>
                                        <span className="album-state">{album.unavailable ? 'Unavailable'
                                            : album.member === undefined ? 'Checking…' : album.member ? 'Remove' : '+ Add'}</span>
                                    </button>
                                ))
                            )}
                        </div>
                        <div className="create-album-button-container">
                            <button className="btn btn-create-album" disabled={saving} onClick={handleCreateClick}>
                                <FontAwesomeIcon icon={faPlus} /> Create New Album
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

export default PopupAlbumSelect;
