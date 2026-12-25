import { useState } from 'react';

export function readIds(key) {
    try {
        const data = JSON.parse(localStorage.getItem(key));
        return Array.isArray(data) ? [...new Set(data.map(String))] : [];
    } catch {
        return [];
    }
}

export function saveIds(key, ids) {
    try {
        localStorage.setItem(key, JSON.stringify(ids));
    } catch {
        window.alert('Browser storage is unavailable. These choices will last only while this album is open.');
    }
}

// Reserve locked positions first. Prefer unseen words, then fill short pools from the old list.
export function nextLayout(words, excluded, size, shuffle = true) {
    const active = words.filter(w => !excluded.includes(String(w.id)) || Number(w.is_locked));
    const locked = active.filter(w => Number(w.is_locked) && w.position != null);
    if (locked.some(w => w.position > size)) throw new Error('Unlock words beyond the new display size first.');
    const slots = new Map(locked.map(w => [Number(w.position), w.id]));
    const shown = active.filter(w => !Number(w.is_locked) && w.position != null);
    const waiting = active.filter(w => w.position == null);
    if (shuffle) {
        for (const group of [waiting, shown]) {
            for (let i = group.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [group[i], group[j]] = [group[j], group[i]];
            }
        }
    }
    const queue = shuffle ? waiting.concat(shown) : shown.concat(waiting);
    const layout = [];
    for (let position = 1; position <= size; position++) {
        const id = slots.get(position) ?? queue.shift()?.id;
        if (id != null) layout.push({ word_id: String(id), position });
    }
    return layout;
}

export default function AlbumPool({ words, excluded, onClose, size, onSave, busy }) {
    const [view, setView] = useState('pool');
    const [query, setQuery] = useState('');
    const [draft, setDraft] = useState(null);
    const [limit, setLimit] = useState(String(size));
    const ids = draft || excluded;
    const active = words.filter(w => !ids.includes(String(w.id)));
    const omitted = words.filter(w => ids.includes(String(w.id)));
    const rows = (view === 'pool' ? active : omitted).filter(w => w.word.toLowerCase().includes(query.trim().toLowerCase()));
    const locked = words.filter(w => Number(w.is_locked));
    const valid = Number.isInteger(+limit) && +limit >= 1 && +limit <= 20 && active.length > 0;
    async function apply() {
        if (await onSave(ids, +limit)) onClose();
    }
    return <section className="album-pool" aria-label="Manage thematic album">
        <div className="pool-editor">
            <div className="reader-controls">
                {[['pool', 'Pool (' + active.length + ')'], ['excluded', 'Excluded (' + omitted.length + ')']].map(([key, label]) =>
                    <button key={key} aria-pressed={view === key} disabled={busy}
                        onClick={() => { setView(key); setQuery(''); }}>{label}</button>)}
            </div>
            <p>Exclusions apply to refreshes on this device. Unlock a word before excluding it.</p>
            <div className="reader-controls">
                <input type="search" aria-label="Filter pool" placeholder="Filter words…" value={query} onChange={e => setQuery(e.target.value)} />
                <label>Show <input type="number" min="1" max="20" value={limit} onChange={e => setLimit(e.target.value)} /> words</label>
            </div>
            <div className="pool-rows">
                {rows.length === 0 && <p>No words here.</p>}
                {rows.map(word => <button key={word.id} disabled={busy || !!Number(word.is_locked)}
                    onClick={() => setDraft(view === 'pool' ? [...ids, String(word.id)] : ids.filter(id => id !== String(word.id)))}>
                    <span><strong>{word.word}.</strong> {word.def || word.definition}</span>
                    <span>{Number(word.is_locked) ? 'Locked' : view === 'pool' ? 'Exclude' : 'Restore'}</span>
                </button>)}
            </div>
            <div className="reader-controls">
                <button disabled={busy || !valid || (!draft && +limit === size)} onClick={apply}>Apply changes</button>
                <button disabled={busy} onClick={onClose}>Cancel</button>
                <small>{locked.length} locked · {active.length} available</small>
            </div>
            {!valid && <p role="alert">Keep at least one word and choose a display size from 1 to 20.</p>}
        </div>
    </section>;
}
