import { ALBUM_THEMES } from '../utils/themes';
import { useState, useEffect, useRef } from 'react';
import { withRouter } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShuffle, faShareNodes, faRotateLeft } from '@fortawesome/free-solid-svg-icons';
import { getRandomPageData } from '../utils/api';
import WordScroller from './WordScroller';
import Popup from './Popup';
import PopupListShare from './PopupListShare';


function getRandomRefreshUndoStorageKey(userId) {
	return `wordmage.randomRefreshUndo.${userId || 'anon'}`;
}

function readRandomRefreshUndoSnapshot(userId) {
	if (typeof window === 'undefined') {
		return null;
	}

	try {
		const raw = window.sessionStorage.getItem(getRandomRefreshUndoStorageKey(userId));
		if (!raw) {
			return null;
		}

		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed?.words)) {
			return null;
		}

		return {
			createdAt: parsed.createdAt || Date.now(),
			words: parsed.words,
			featuredWord: parsed.featuredWord || null,
		};
	} catch (error) {
		console.error('Failed to read random refresh undo snapshot:', error);
		return null;
	}
}

function writeRandomRefreshUndoSnapshot(userId, snapshot) {
	if (typeof window === 'undefined') {
		return;
	}

	try {
		if (!snapshot) {
			window.sessionStorage.removeItem(getRandomRefreshUndoStorageKey(userId));
			return;
		}

		window.sessionStorage.setItem(getRandomRefreshUndoStorageKey(userId), JSON.stringify(snapshot));
	} catch (error) {
		console.error('Failed to write random refresh undo snapshot:', error);
	}
}

function Random(props) {

	const [randomWords, setRandomWords] = useState([]);
	const [featuredWord, setFeaturedWord] = useState(null);
	const [isLoading, setIsLoading] = useState(true);
	const [lastRefreshSnapshot, setLastRefreshSnapshot] = useState(null);
	const [showSharePopup, setShowSharePopup] = useState(false);
	const [albumTheme, setAlbumTheme] = useState(() => {
		if (typeof window === 'undefined') {
			return 'classic';
		}

		const savedTheme = window.localStorage.getItem('wordmage.albumTheme');
		return ALBUM_THEMES.includes(savedTheme) ? savedTheme : 'classic';
	});
	const userIdRef = useRef(null);

	useEffect(() => {
		userIdRef.current = localStorage.getItem('wordmage-profile-user_id');
		setLastRefreshSnapshot(readRandomRefreshUndoSnapshot(userIdRef.current));
	}, []);

	useEffect(() => {
		writeRandomRefreshUndoSnapshot(userIdRef.current, lastRefreshSnapshot);
	}, [lastRefreshSnapshot]);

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

	const loadRandomData = async () => {
		setIsLoading(true);
		try {
			const userId = localStorage.getItem('wordmage-profile-user_id');
			userIdRef.current = userId;
			const data = await getRandomPageData(userId);

			setRandomWords(data.words || []);
			setFeaturedWord(data.featured_favorite || null);
			return true;
		} catch (error) {
			console.error('Error loading random page data:', error);
			setRandomWords([]);
			setFeaturedWord(null);
			return false;
		} finally {
			setIsLoading(false);
		}
	};

	useEffect(() => {
		if (!props.identityPending) loadRandomData();
	}, [props.identityPending]);

	const handleNewRandom = async () => {
		console.log('Refresh random list.');
		const previousSnapshot = {
			words: randomWords,
			featuredWord,
			createdAt: Date.now(),
		};

		const didLoad = await loadRandomData();
		if (didLoad) {
			setLastRefreshSnapshot(previousSnapshot);
		}
	};

	const handleUndoRandomRefresh = () => {
		if (!lastRefreshSnapshot) return;

		setRandomWords(lastRefreshSnapshot.words || []);
		setFeaturedWord(lastRefreshSnapshot.featuredWord || null);
		setLastRefreshSnapshot(null);
	};

	return (
		<main className="random-reader" aria-busy={isLoading}>
			<div className="reader-heading">
				<h1>Random words <small>({randomWords.length})</small></h1>
				<div className="reader-tools">
					<button type="button" aria-label="Share random words" title="Share random words"
						data-contextual-help="random-share-button" disabled={!randomWords.length}
						onClick={() => setShowSharePopup(true)}>
						<FontAwesomeIcon icon={faShareNodes} />
					</button>
					{lastRefreshSnapshot && (
						<button
							type="button"
							className="reader-refresh"
							onClick={handleUndoRandomRefresh}
							title="Undo last refresh"
							aria-label="Undo last refresh"
							disabled={isLoading}
						>
							<FontAwesomeIcon icon={faRotateLeft} />
						</button>
					)}
					<button
						className="reader-refresh"
						onClick={handleNewRandom}
						aria-label="Refresh random words"
						disabled={isLoading}
						data-contextual-help="random-refresh-button"
					>
						<FontAwesomeIcon icon={faShuffle} spin={isLoading} />
					</button>
				</div>
			</div>

			{featuredWord && (
				<aside className="reader-featured" aria-labelledby="featured-title">
					<h2 id="featured-title">
						<svg width="13" height="16" viewBox="0 0 14 17" aria-hidden="true">
							<path fill="currentColor" d="M1 1h12v15l-6-4-6 4Z" />
						</svg>
						Featured favorite
					</h2>
					<strong>{featuredWord.word}</strong>. {featuredWord.def || featuredWord.definition}
				</aside>
			)}

			{randomWords.length > 0 ? (
				<WordScroller pool={randomWords} listType="random" hasMore={false} onAIExplain={props.onAIExplain} />
			) : (
				<p role="status">{isLoading ? 'Loading random words…' : 'No words available. Try refreshing.'}</p>
			)}

			<Popup
				isVisible={showSharePopup}
				handleBackgroundClick={() => setShowSharePopup(false)}
				className={`list-share-popup album-theme-${albumTheme}`}
			>
				<PopupListShare title="Share Random Words" label="Random Words" wordEntries={randomWords} />
			</Popup>
		</main>
	);
}

export default withRouter(Random);
