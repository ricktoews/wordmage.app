import AdvancedSearch from './AdvancedSearch';
import { ALBUM_THEMES } from '../utils/themes';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRandom } from '@fortawesome/free-solid-svg-icons';
import WordScroller from './WordScroller';
import { loadVocabulary, normalizeWord, readVocabulary, subscribeVocabulary } from '../utils/vocabulary';

// Multiples of six preserve grid columns when prepending in any layout.
const batch = 96;
const positions = new Map();
const empty = [];

function findTarget(dictionary, start, id) {
	if (!dictionary || !start) return 0;
	const exact = dictionary.byId.get(String(id));
	if (exact !== undefined) return exact;
	const key = normalizeWord(start);
	if (key.length === 1 && dictionary.initial.has(key)) return dictionary.initial.get(key);
	// Keep server order even when punctuation or accents differ from JS sorting.
	const match = dictionary.keys.findIndex(word => word.startsWith(key));
	if (match >= 0) return match;
	const next = dictionary.keys.findIndex(word => word.localeCompare(key, 'en', { sensitivity: 'base' }) >= 0);
	return next < 0 ? dictionary.words.length : next;
}

async function getDictionary() {
	return (readVocabulary() || await loadVocabulary()).words;
}

function BrowseWords(props) {
	const entry = props.location.key || props.location.pathname;
	const advanced = new URLSearchParams(props.location.search).has('advanced');
	useLayoutEffect(() => {
		const previous = window.history.scrollRestoration;
		window.history.scrollRestoration = 'manual';
		return () => { window.history.scrollRestoration = previous; };
	}, []);
	useLayoutEffect(() => {
		if (advanced) window.scrollTo(0, 0);
	}, [advanced]);

	if (advanced) return <AdvancedSearch {...props} getDictionary={getDictionary} />;
	return <BrowseList key={entry} {...props} entry={entry} />;
}

function BrowseList(props) {
	const { entry, history, location } = props;
	const [saved] = useState(() => history.action === 'POP' ? positions.get(entry) : null);
	const [query, setQuery] = useState(saved?.query || '');
	const [before, setBefore] = useState(saved?.before ?? batch / 2);
	const [after, setAfter] = useState(saved?.after ?? batch);
	const [failed, setFailed] = useState(false);
	const dictionary = useSyncExternalStore(subscribeVocabulary, readVocabulary);
	const alphabet = useRef(null);
	const anchor = useRef(null);
	const positioned = useRef(false);
	const start = props.match.params.start?.replace(/%2F/gi, '/');
	const prefix = normalizeWord(query.trim());
	const target = useMemo(() => findTarget(dictionary, start, location.state?.targetId),
		[dictionary, start, location.state]);
	const words = useMemo(() => {
		if (!dictionary) return empty;
		if (!prefix) return dictionary.words;
		return dictionary.words.filter((_, i) => dictionary.keys[i].startsWith(prefix));
	}, [dictionary, prefix]);
	const index = prefix ? 0 : target;
	const from = Math.max(0, index - before);
	const end = Math.min(words.length, index + after);
	const pool = useMemo(() => words.slice(from, end), [words, from, end]);
	const hasMore = end < words.length;
	const isLoading = !dictionary;

	function load() {
		setFailed(false);
		loadVocabulary().catch(() => setFailed(true));
	}
	useEffect(() => {
		if (!readVocabulary()) load();
	}, []);

	// Save only small navigation metadata, never copies of the vocabulary.
	useLayoutEffect(() => () => {
		positions.set(entry, { query, before, after, y: window.scrollY });
		if (positions.size > 100) positions.delete(positions.keys().next().value);
	}, [entry, query, before, after]);

	useLayoutEffect(() => {
		if (!dictionary || positioned.current) return;
		positioned.current = true;
		if (saved || (!start && !location.state?.browseJump)) {
			window.scrollTo(0, saved?.y || 0);
			return;
		}
		const bar = alphabet.current;
		const row = bar.parentElement.querySelector(start ? '.jump-target' : '.word-item-container');
		if (!row) {
			window.scrollTo(0, document.documentElement.scrollHeight);
			return;
		}
		const top = (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight;
		const rect = row.getBoundingClientRect();
		const space = location.state?.random ? Math.max(0, (window.innerHeight - top - rect.height) / 2) : 0;
		window.scrollBy(0, rect.top - top - space);
	}, [dictionary, saved, start, location.state]);

	function loadPrevious() {
		const row = alphabet.current?.parentElement.querySelector('.word-item-container');
		if (!row || !from || anchor.current) return;
		anchor.current = { row, top: row.getBoundingClientRect().top };
		setBefore(count => count + batch);
	}
	useLayoutEffect(() => {
		if (!anchor.current) return;
		const { row, top } = anchor.current;
		anchor.current = null;
		if (row.isConnected) window.scrollBy(0, row.getBoundingClientRect().top - top);
	}, [before]);

	function loadMoreWords() {
		setAfter(count => count + batch);
	}
	function filter(value) {
		setQuery(value);
		setBefore(batch / 2);
		setAfter(batch);
		window.scrollTo(0, 0);
	}
	function jumpTo(letter) {
		if (!dictionary?.words.length) return;
		const random = letter === undefined;
		const selected = random ? dictionary.words[Math.floor(Math.random() * dictionary.words.length)] : null;
		const word = selected?.word || letter;
		history.push(word ? '/browse/' + encodeURIComponent(word) : '/browse', { random, targetId: selected?.id, browseJump: true });
	}

	const [albumTheme, setAlbumTheme] = useState(() => {
		if (typeof window === 'undefined') {
			return 'classic';
		}

		const savedTheme = window.localStorage.getItem('wordmage.albumTheme');
		return ALBUM_THEMES.includes(savedTheme) ? savedTheme : 'classic';
	});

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

	const active = prefix || start || '';
	return (
		<div className={`browse-container browse-page album-theme-${albumTheme}`}>
			<div className="browse-toolbar">
				<h1 className="browse-toolbar-title">Browse</h1>
				<div className="browse-toolbar-search">
					<input type="search" aria-label="Filter by prefix" autoCapitalize="off" className="partial-word"
						value={query} onChange={event => filter(event.target.value)} placeholder="Starts with…" />
				</div>
				<button className="advanced-link" onClick={() => props.history.push('/browse?advanced=1')}>Advanced search</button>
				<span className="browse-count" role="status">{failed && !dictionary ? 'Could not load words' : isLoading ? 'Loading…' : pool.length + ' shown'}</span>
			</div>
			{failed && !dictionary && <button className="browse-page-button" onClick={load}>Retry</button>}
			<nav ref={alphabet} className="alphabet" aria-label="Jump to letter">
				{['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(label => {
					const letter = label === 'All' ? '' : label.toLowerCase();
					return <button key={label} disabled={isLoading} aria-pressed={active === letter}
						onClick={() => jumpTo(letter)}>{label}</button>;
				})}
				<button className="random-jump" disabled={!dictionary?.words.length} onClick={() => jumpTo()} title="Jump to a random location">
					<FontAwesomeIcon icon={faRandom} />
				</button>
			</nav>
			{from > 0 && <button className="browse-page-button" onClick={loadPrevious}>Earlier words</button>}
			<WordScroller
				pool={pool}
				wordContainerClassName={item => !prefix && start && item === words[target] ? 'jump-target' : ''}
				startingNdx={0}
				listType={'browse'}
				onAIExplain={props.onAIExplain}
				hasMore={hasMore}
				onLoadPrevious={from > 0 ? loadPrevious : undefined}
				onLoadMore={loadMoreWords}
				isLoading={isLoading}
			/>
			{hasMore && <button className="browse-page-button" disabled={isLoading} onClick={loadMoreWords}>Later words</button>}
		</div>
	);
}

export default withRouter(BrowseWords);
