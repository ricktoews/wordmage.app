import AdvancedSearch from './AdvancedSearch';
import { ALBUM_THEMES } from '../utils/themes';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRandom } from '@fortawesome/free-solid-svg-icons';

import WordScroller from './WordScroller';
import { getOrderedWords, getWordsPage } from '../utils/api';

const listIncrement = 30;

// The API seeks to a lower bound and can return words beyond the prefix.
function matchingPage(page, prefix) {
	if (!prefix) return page;
	const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
	const key = normalize(prefix);
	const words = page.words.filter(item => normalize(item.word).startsWith(key));
	return { ...page, words, has_more: page.has_more && words.length === page.words.length };
}


function dictionary(cache) {
	if (!cache.current) {
		cache.current = getOrderedWords().catch(error => {
			cache.current = null;
			throw error;
		});
	}
	return cache.current;
}

function BrowseWords(props) {
	// Hand the prepared page to the next route without storing dictionary data in browser history.
	const pendingJump = useRef(null);
	const orderedWords = useRef(null);
	if (new URLSearchParams(props.location.search).has('advanced')) {
		return <AdvancedSearch {...props} getDictionary={() => dictionary(orderedWords)} />;
	}
	return <BrowseList key={props.location.key || props.location.pathname} {...props} pendingJump={pendingJump} orderedWords={orderedWords} />;
}

function precedingWords(words, first) {
	const end = first ? words.findIndex(item => String(item.id) === String(first.id)) : words.length;
	return end > 0 ? { words, start: Math.max(0, end - listIncrement), end } : null;
}

function BrowseList(props) {
	const { pendingJump } = props;
	const [landing] = useState(() => props.location.state?.browseJump ? pendingJump.current : null);
	const prepared = useRef(landing);
	const alphabet = useRef(null);
	const [jumping, setJumping] = useState(false);
	const [wordObjList, setWordObjList] = useState(landing?.page.words || []);
	const [query, setQuery] = useState('');
	const [prefix, setPrefix] = useState('');
	const [failed, setFailed] = useState(false);
	const start = props.match.params.start?.replace(/%2F/gi, '/');
	const startingLetters = prefix || start || 'a';
	useEffect(() => {
		const timer = setTimeout(() => { setPrefix(query.trim().toLowerCase()); }, 180);
		return () => clearTimeout(timer);
	}, [query]);
	const [hasMore, setHasMore] = useState(landing?.page.has_more || false);
	const [nextCursor, setNextCursor] = useState(landing?.page.next_cursor || null);
	const [isLoading, setIsLoading] = useState(!landing);
	const [albumTheme, setAlbumTheme] = useState(() => {
		if (typeof window === 'undefined') {
			return 'classic';
		}

		const savedTheme = window.localStorage.getItem('wordmage.albumTheme');
		return ALBUM_THEMES.includes(savedTheme) ? savedTheme : 'classic';
	});

	const { orderedWords } = props;
	const [earlier, setEarlier] = useState(landing?.earlier || null);
	const generation = useRef(0);

	useLayoutEffect(() => {
		if (!landing) return;
		pendingJump.current = null;
		const bar = alphabet.current;
		const row = bar.parentElement.querySelector('.jump-target') || bar.parentElement.querySelector('.word-item-container');
		if (!row) return;
		const top = (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight;
		const rect = row.getBoundingClientRect();
		// Keep the headword visible even when a definition fills the reading area.
		const spaceAbove = landing.random ? Math.max(0, (window.innerHeight - top - rect.height) / 2) : 0;
		window.scrollBy(0, rect.top - top - spaceAbove);
	}, [landing, pendingJump]);

	// The page endpoint only supports forward cursors. Reuse the server's
	// alphabetical order so accents and punctuation sort the same in both directions.
	useEffect(() => {
		const request = ++generation.current;
		const current = () => request === generation.current;
		setJumping(false);
		if (prefix) prepared.current = null;
		if (prepared.current) return () => { generation.current = request + 1; };
		window.scrollTo(0, 0);
		setEarlier(null);
		setIsLoading(true);
		setFailed(false);
		setHasMore(false);
		setWordObjList([]);
		getWordsPage({ starts_with: startingLetters }).then(page => {
			const response = matchingPage(page, prefix);
			if (!current()) return;
			window.scrollTo(0, 0);
			setWordObjList(response.words);
			setHasMore(response.has_more);
			setNextCursor(response.next_cursor);
			if (prefix || !startingLetters || startingLetters === 'a') return;
			const first = response.words[0];
			dictionary(orderedWords).then(words => {
				if (!current()) return;
				setEarlier(precedingWords(words, first));
			}).catch(error => console.error('Error loading earlier words:', error));
		}).catch(() => { if (current()) setFailed(true); })
			.finally(() => { if (current()) setIsLoading(false); });
		return () => { generation.current = request + 1; };
	}, [startingLetters, orderedWords, prefix]);

	const loadPrevious = () => {
		setEarlier(range => ({
			...range,
			start: Math.max(0, range.start - listIncrement),
		}));
	};

	// Load more words for pagination
	const loadMoreWords = async () => {
		if (!hasMore || isLoading || !nextCursor) {
			return;
		}

		setIsLoading(true);
		const request = generation.current;
		try {
			const page = await getWordsPage({
				starts_with: startingLetters,
				after_word: nextCursor
			});
			if (request !== generation.current) return;
			const response = matchingPage(page, prefix);
			setWordObjList(prev => [...prev, ...response.words]);
			setHasMore(response.has_more);
			setNextCursor(response.next_cursor);
		} catch (error) {
			setFailed(true);
			setHasMore(false);
		} finally {
			if (request === generation.current) setIsLoading(false);
		}
	};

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

	const latestJump = useRef(0);
	const jumpTo = async letter => {
		const random = letter === undefined;
		const jump = ++latestJump.current;
		const request = generation.current;
		const current = () => request === generation.current && jump === latestJump.current;
		setJumping(true);
		try {
			let target = letter;
			if (random) {
				const words = await dictionary(orderedWords);
				if (!current() || !words.length) return;
				target = words[Math.floor(Math.random() * words.length)].word;
			}
			const firstPage = !target || target === 'a';
			const [page, words] = await Promise.all([
				getWordsPage({ starts_with: target || 'a' }),
				firstPage ? null : dictionary(orderedWords).catch(() => null)
			]);
			if (!current()) return;
			if (!page.words.length) {
				setFailed(true);
				return;
			}
			const earlier = words ? precedingWords(words, page.words[0]) : null;
			pendingJump.current = { page, earlier, random };
			props.history.push(target ? '/browse/' + encodeURIComponent(target) : '/browse', { browseJump: true });
		} catch {
			if (current()) setFailed(true);
		} finally {
			if (current()) setJumping(false);
		}
	};

	const pool = earlier ? earlier.words.slice(earlier.start, earlier.end).concat(wordObjList) : wordObjList;
	const active = prefix || start || '';
	return (
		<div className={`browse-container browse-page album-theme-${albumTheme}`}>
			<div className="browse-toolbar">
				<h1 className="browse-toolbar-title">Browse</h1>
				<div className="browse-toolbar-search">
					<input type="search" aria-label="Filter by prefix" autoCapitalize="off" className="partial-word"
						value={query} onChange={event => setQuery(event.target.value)} placeholder="Starts with…" />
				</div>
				<button className="advanced-link" onClick={() => props.history.push('/browse?advanced=1')}>Advanced search</button>
				<span className="browse-count" role="status">{failed ? 'Could not load words' : isLoading ? 'Loading…' : pool.length + ' shown'}</span>
			</div>
			<nav ref={alphabet} className="alphabet" aria-label="Jump to letter">
				{['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(label => {
					const letter = label === 'All' ? '' : label.toLowerCase();
					return <button key={label} aria-pressed={active === letter}
						onClick={() => jumpTo(letter)}>{label}</button>;
				})}
				<button className="random-jump" disabled={jumping} onClick={() => jumpTo()} title="Jump to a random location">
					<FontAwesomeIcon icon={faRandom} />
				</button>
			</nav>
			{earlier?.start > 0 && <button className="browse-page-button" onClick={loadPrevious}>Earlier words</button>}
			<WordScroller
				pool={pool}
				wordContainerClassName={item => !prefix && start && item === wordObjList[0] ? 'jump-target' : ''}
				preparedLanding={!!landing}
				earlierCount={earlier ? earlier.end - earlier.start : 0}
				startingNdx={0}
				listType={'browse'}
				onAIExplain={props.onAIExplain}
				hasMore={hasMore}
				onLoadPrevious={earlier?.start > 0 ? loadPrevious : undefined}
				onLoadMore={loadMoreWords}
				isLoading={isLoading}
			/>
			{hasMore && <button className="browse-page-button" disabled={isLoading} onClick={loadMoreWords}>Later words</button>}
		</div>
	);
}

export default withRouter(BrowseWords);
