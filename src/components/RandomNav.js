import { useState } from 'react';
import { Link, useHistory } from 'react-router-dom';

export default function RandomNav({ favoritesId }) {
    const [searching, setSearching] = useState(false);
    const history = useHistory();

    function browse(event) {
        event.preventDefault();
        const word = event.currentTarget.elements.query.value.trim();
        if (word) history.push('/browse/' + encodeURIComponent(word));
    }

    return (
        <nav className="random-nav" aria-label="Quick navigation">
            <Link to="/random" aria-current="page">Random</Link>
            <Link to={favoritesId ? '/albums/' + favoritesId : '/albums'}>Favorites</Link>
            <Link to="/browse">Browse</Link>
            <Link to="/albums">Albums</Link>
            <button type="button" aria-label="Search vocabulary" aria-expanded={searching}
                onClick={() => setSearching(!searching)}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                    <circle cx="10" cy="10" r="7.5" /><path d="m16 16 6 6" />
                </svg>
            </button>
            {searching && <form role="search" onSubmit={browse} onKeyDown={event => {
                if (event.key === 'Escape') setSearching(false);
            }}>
                <input autoFocus required name="query" aria-label="Jump to word" placeholder="Jump to a word…" />
                <button type="submit">Browse</button>
            </form>}
        </nav>
    );
}
