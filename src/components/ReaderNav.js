import { useRef, useState } from 'react';
import { Link, useHistory, useLocation } from 'react-router-dom';

export default function ReaderNav({ favoritesId, albumsPending }) {
    const [searching, setSearching] = useState(false);
    const searchButton = useRef(null);
    const history = useHistory();

    const path = useLocation().pathname.replace(/\/+$/, '');
    const favoritesPath = favoritesId ? '/albums/' + favoritesId : null;
    const active = matches => matches ? 'page' : undefined;

    function browse(event) {
        event.preventDefault();
        const word = event.currentTarget.elements.query.value.trim();
        if (!word) return;
        setSearching(false);
        history.push('/browse/' + encodeURIComponent(word));
    }

    return (
        <nav className="reader-nav" aria-label="Quick navigation">
            <Link to="/random" aria-current={active(!path || path === '/random')}>Random</Link>
            <Link aria-disabled={albumsPending || undefined} onClick={event => { if (albumsPending) event.preventDefault(); }}
                to={favoritesPath || '/albums'} aria-current={active(path === favoritesPath)}>Favorites</Link>
            <Link to="/browse" aria-current={active(path.startsWith('/browse'))}>Browse</Link>
            <Link to="/albums" aria-current={active(path.startsWith('/albums') && path !== favoritesPath)}>Albums</Link>
            <button type="button" ref={searchButton} aria-label="Search vocabulary" aria-expanded={searching}
                onClick={() => setSearching(!searching)}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" /><path d="m16 16 6 6" />
                </svg>
            </button>
            {searching && <form role="search" onSubmit={browse} onKeyDown={event => {
                if (event.key === 'Escape') {
                    setSearching(false);
                    searchButton.current.focus();
                }
            }}>
                <input autoFocus required name="query" aria-label="Jump to word" placeholder="Jump to a word…" />
                <button type="submit">Browse</button>
            </form>}
        </nav>
    );
}
