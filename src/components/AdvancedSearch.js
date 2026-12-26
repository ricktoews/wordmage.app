import { useEffect, useState } from 'react';
import { CONFIG } from '../config';
import { authFetch } from '../utils/auth';
import WordsInterface from '../utils/words-interface';
import { loadAlbumRows } from './albumPickerData';
import WordScroller from './WordScroller';

const normalize = value => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const post = data => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

export default function AdvancedSearch({ getDictionary, history, isAdmin, onAIExplain, identityPending, workspacePending }) {
    const [albums, setAlbums] = useState([]);
    const [mode, setMode] = useState('word');
    const [query, setQuery] = useState('');
    const [favorites, setFavorites] = useState(false);
    const [album, setAlbum] = useState('');
    const [results, setResults] = useState(null);
    const [title, setTitle] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const meaning = mode === 'meaning';
    useEffect(() => {
        if (identityPending) return;
        const controller = new AbortController();
        loadAlbumRows(controller.signal).then(setAlbums).catch(() => {
            if (!controller.signal.aborted) setAlbums(null);
        });
        return () => controller.abort();
    }, [identityPending]);

    async function search(event) {
        event.preventDefault();
        if (busy || !query.trim()) return;
        setBusy(true);
        setResults(null);
        setError('');
        try {
            let matches;
            if (meaning) {
                const response = await authFetch(CONFIG.domain + '/discover-words', post({ query: query.trim() }));
                if (!response.ok) throw new Error();
                matches = (await response.json()).words.map(w => ({ ...w, def: w.definition || w.def }));
            } else {
                const term = normalize(query.trim());
                matches = (await getDictionary()).filter(w =>
                    normalize(mode === 'word' ? w.word : w.def || w.definition).includes(term));
            }
            if (favorites) matches = matches.filter(w => WordsInterface.isWordLiked(w.word));
            if (album) {
                const response = await authFetch(CONFIG.domain + '/albums/' + album + '?include_unpositioned=true');
                if (!response.ok) throw new Error();
                const members = new Set((await response.json()).words.map(w => String(w.id)));
                matches = matches.filter(w => members.has(String(w.id)));
            }
            setResults(matches);
        } catch {
            setError(meaning ? 'Meaning search unavailable. Try searching definitions.' : 'Could not load words. Please try again.');
        } finally {
            setBusy(false);
        }
    }

    async function save(event) {
        event.preventDefault();
        if (!title.trim() || busy) return;
        setBusy(true);
        setError('');
        try {
            const response = await authFetch(CONFIG.domain + '/albums', post({
                title: title.trim(), mood_text: query.trim(), word_ids: results.map(w => w.id)
            }));
            const data = await response.json();
            if (!response.ok || !data.album_id) throw new Error();
            history.push('/albums/' + data.album_id);
        } catch {
            setError('Could not create this album. Check your albums before retrying.');
            setBusy(false);
        }
    }

    return <div className="browse-container browse-page">
        <div className="browse-toolbar"><h1 className="browse-toolbar-title">Advanced search</h1></div>
        <form onSubmit={search} onChange={() => { setResults(null); setError(''); }}>
            <fieldset disabled={busy} className="reader-controls">
                <select aria-label="Search by" value={mode} onChange={e => setMode(e.target.value)}>
                    <option value="word">Word contains</option>
                    <option value="definition">Definition contains</option>
                    {isAdmin && <option value="meaning">Meaning</option>}
                </select>
                <input type="search" aria-label="Search terms" placeholder={meaning ? 'Describe a theme…' : 'Enter text…'}
                    value={query} onChange={e => setQuery(e.target.value)} />
                <select aria-label="Within album" value={album} disabled={identityPending || !albums} onChange={e => setAlbum(e.target.value)}>
                    <option value="">{albums ? 'All albums and words' : 'Album filter unavailable'}</option>
                    {albums?.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
                </select>
                <label><input type="checkbox" disabled={workspacePending} checked={favorites} onChange={e => setFavorites(e.target.checked)} /> Favorites only</label>
                <button disabled={!query.trim()}>Search</button>
                <button type="button" onClick={() => history.push('/browse')}>Back to Browse</button>
            </fieldset>
        </form>
        {error && <p role="alert">{error}</p>}
        <p role="status">{busy ? 'Working…' : results && (results.length + (meaning ? ' matches among the closest 100, best first' : ' matches'))}</p>
        {meaning && !!results?.length && <form className="reader-controls" onSubmit={save}>
            <input aria-label="New album title" placeholder="Album title" value={title} onChange={e => setTitle(e.target.value)} />
            <button disabled={busy || !title.trim()}>Save matches as thematic album</button>
        </form>}
        {!!results?.length && <WordScroller pool={results} startingNdx={0} listType="search" onAIExplain={onAIExplain} />}
    </div>;
}
