import { ALBUM_THEMES } from '../utils/themes';
import { useEffect, useRef, useState, useContext } from 'react';
import { withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRandom } from '@fortawesome/free-solid-svg-icons';
import { WordMageContext } from '../WordMageContext';
import WordScroller from './WordScroller';
import { getOrderedWords, getWordsPage } from '../utils/api';

const listIncrement = 30;


function BrowseWords(props) {
	// Only the ordered dictionary is shared across navigation entries.
	const orderedWords = useRef(null);
	return <BrowseList key={props.location.key || props.location.pathname} {...props} orderedWords={orderedWords} />;
}

function BrowseList(props) {
	const { contextValue, setContextValue } = useContext(WordMageContext);

	const [wordObjList, setWordObjList] = useState([]);
	const startingLetters = props.match.params.start || 'a';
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
		getWordsPage({ starts_with: startingLetters }).then(response => {
			if (!current()) return;
			window.scrollTo(0, 0);
			setWordObjList(response.words);
			setHasMore(response.has_more);
			setNextCursor(response.next_cursor);
			if (!startingLetters || startingLetters === 'a') return;
			const first = response.words[0];
			if (!orderedWords.current) {
				orderedWords.current = getOrderedWords().catch(error => {
					orderedWords.current = null;
					throw error;
				});
			}
			orderedWords.current.then(words => {
				if (!current()) return;
				const end = first ? words.findIndex(item => String(item.id) === String(first.id)) : words.length;
				if (end <= 0) return;
				const start = Math.max(0, end - listIncrement);
				setEarlier({ words, start, end });
			}).catch(error => console.error('Error loading earlier words:', error));
		}).catch(error => console.error('Error loading words page:', error))
			.finally(() => { if (current()) setIsLoading(false); });
		return () => { generation.current++; };
	}, [startingLetters, orderedWords]);

	const loadPrevious = () => {
		setEarlier(range => ({
			...range,
			start: Math.max(0, range.start - listIncrement),
		}));
	};

	// Load more words for pagination
	const loadMoreWords = async () => {
		console.log('loadMoreWords called - hasMore:', hasMore, 'isLoading:', isLoading, 'nextCursor:', nextCursor);
		if (!hasMore || isLoading || !nextCursor) {
			console.log('Skipping load - conditions not met');
			return;
		}

		setIsLoading(true);
		const request = generation.current;
		try {
			const response = await getWordsPage({
				starts_with: startingLetters,
				after_word: nextCursor
			});
			if (request !== generation.current) return;
			console.log('Received', response.words.length, 'more words. has_more:', response.has_more);
			setWordObjList(prev => [...prev, ...response.words]);
			setHasMore(response.has_more);
			setNextCursor(response.next_cursor);
		} catch (error) {
			console.error('Error loading more words:', error);
		} finally {
			if (request === generation.current) setIsLoading(false);
		}
	};

	// Here is where we respond to document click.
	// contextValue is set in App.js when document.click is detected.
	useEffect(() => {
		// placeholder - was checking showTags
	}, [contextValue]);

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

	const partialWordTimer = useRef(null);
	useEffect(() => () => clearTimeout(partialWordTimer.current), []);
	const handlePartialWord = e => {
		var el = e.target;
		var partial = el.value.toLowerCase();
		clearTimeout(partialWordTimer.current);
		partialWordTimer.current = setTimeout(() => {
			window.scrollTo(0, 0);
			props.history.push('/browse/' + partial);
			el.blur();
		}, 2500);
	};

	const handleRandomJump = () => {
		clearTimeout(partialWordTimer.current);
		// Generate a random 5-letter string
		const letters = 'abcdefghijklmnopqrstuvwxyz';
		let randomString = '';
		for (let i = 0; i < 5; i++) {
			randomString += letters.charAt(Math.floor(Math.random() * letters.length));
		}

		window.scrollTo(0, 0);
		props.history.push('/browse/' + randomString);
	}

	return (
		<div className={`browse-container browse-page album-theme-${albumTheme}`}>
			<div className="browse-toolbar">
				<h1 className="browse-toolbar-title">Browse</h1>
				<div className="browse-toolbar-search">
					<input type="text" autoCapitalize="off" className="partial-word" onChange={handlePartialWord} placeholder="Jump to" />
				</div>
				<div className="browse-filter-buttons">
					<button className="badge badge-random-jump" onClick={handleRandomJump} title="Jump to a random location">
						<FontAwesomeIcon icon={faRandom} />
					</button>
				</div>

			</div>
			<WordScroller
				pool={earlier ? earlier.words.slice(earlier.start, earlier.end).concat(wordObjList) : wordObjList}
				earlierCount={earlier ? earlier.end - earlier.start : 0}
				startingNdx={0}
				listType={'browse'}
				onAIExplain={props.onAIExplain}
				hasMore={hasMore}
				onLoadPrevious={earlier?.start > 0 ? loadPrevious : undefined}
				onLoadMore={loadMoreWords}
				isLoading={isLoading}
			/>
		</div>
	);
}

export default withRouter(BrowseWords);
