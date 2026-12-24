import { ALBUM_THEMES } from '../utils/themes';
import { useEffect, useRef, useState } from 'react';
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
	// Only the ordered dictionary is shared across navigation entries.
	const orderedWords = useRef(null);
	return <BrowseList key={props.location.key || props.location.pathname} {...props} orderedWords={orderedWords} />;
}

function BrowseList(props) {


	const [wordObjList, setWordObjList] = useState([]);
	const [query, setQuery] = useState('');
	const [prefix, setPrefix] = useState('');
	const [failed, setFailed] = useState(false);
	const start = props.match.params.start?.replace(/%2F/gi, '/');
	const startingLetters = prefix || start || 'a';
	useEffect(() => {
		const timer = setTimeout(() => { setPrefix(query.trim().toLowerCase()); }, 180);
		return () => clearTimeout(timer);
	}, [query]);
	const [hasMore, setHasMore] = useState(false);
	const [nextCursor, setNextCursor] = useState(null);
	const [isLoading, setIsLoading] = useState(true);
	const [albumTheme, setAlbumTheme] = useState(() => {
		if (typeof window === 'undefined') {
			return 'classic';
		}

		const savedTheme = window.localStorage.getItem('wordmage.albumTheme');
		return ALBUM_THEMES.includes(savedTheme) ? savedTheme : 'classic';
	});

	const { orderedWords } = props;
	const [earlier, setEarlier] = useState(null);
	const generation = useRef(0);

	// The page endpoint only supports forward cursors. Reuse the server's
	// alphabetical order so accents and punctuation sort the same in both directions.
	useEffect(() => {
		const request = ++generation.current;
		const current = () => request === generation.current;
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
				const end = first ? words.findIndex(item => String(item.id) === String(first.id)) : words.length;
				if (end <= 0) return;
				const start = Math.max(0, end - listIncrement);
				setEarlier({ words, start, end });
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

	const handleRandomJump = async () => {
		const request = generation.current;
		try {
			const words = await dictionary(orderedWords);
			if (request !== generation.current || !words.length) return;
			const target = words[Math.floor(Math.random() * words.length)];
			props.history.push('/browse/' + encodeURIComponent(target.word));
		} catch {
			if (request === generation.current) setFailed(true);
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
				<span className="browse-count" role="status">{failed ? 'Could not load words' : isLoading ? 'Loading…' : pool.length + ' shown'}</span>
			</div>
			<nav className="alphabet" aria-label="Jump to letter">
				{['All', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(label => {
					const letter = label === 'All' ? '' : label.toLowerCase();
					return <button key={label} aria-pressed={active === letter}
						onClick={() => props.history.push('/browse' + (letter ? '/' + letter : ''))}>{label}</button>;
				})}
				<button className="random-jump" onClick={handleRandomJump} title="Jump to a random location">
					<FontAwesomeIcon icon={faRandom} />
				</button>
			</nav>
			{earlier?.start > 0 && <button className="browse-page-button" onClick={loadPrevious}>Earlier words</button>}
			<WordScroller
				pool={pool}
				wordContainerClassName={item => !prefix && start && item === wordObjList[0] ? 'jump-target' : ''}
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
