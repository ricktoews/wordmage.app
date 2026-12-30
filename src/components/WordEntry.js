import { Bookmark } from './ReaderSamples';
import { WordMageContext } from '../WordMageContext';
import { setAlbumLock } from '../utils/albumLocks';
import { Fragment, useContext, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import PopupWordPrompt from './PopupWordPrompt';
import SparklesIcon from './icons/SparklesIcon';
import { CONFIG } from '../config';
import { authFetch } from '../utils/auth';
import WordsInterface from '../utils/words-interface';
import DetailHeading from './DetailHeading';
import WordCardMenu from './WordCardMenu';

function AlbumLock({ wordObj, albumId, onWordLockToggle, disabled }) {
	const [pending, setPending] = useState(false);
	const locked = Boolean(Number(wordObj.is_locked));
	const label = (locked ? 'Unlock ' : 'Lock ') + wordObj.word;

	async function toggle(event) {
		event.stopPropagation();
		if (pending || disabled) return;
		setPending(true);
		try {
			await setAlbumLock(albumId, wordObj.id, !locked);
			onWordLockToggle(wordObj.id, !locked);
		} catch {
			window.alert('Unable to update the word lock. Please try again.');
		} finally {
			setPending(false);
		}
	}

	return <button type="button" className="reader-lock" title={disabled ? 'Locked' : label}
		aria-label={disabled ? 'Locked' : label} aria-pressed={locked} aria-busy={pending}
		disabled={disabled || pending} onClick={toggle}>
		<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none"
			stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
			<rect x="5" y="10" width="14" height="11" rx="2" />
			<path d={locked ? 'M8 10V7a4 4 0 0 1 8 0v3' : 'M8 10V7a4 4 0 0 1 8 0'} />
			<path d="M12 14v3" />
		</svg>
	</button>;
}

function UsageExamples({ examples }) {
	if (!examples?.length) return null;
	const grouped = examples.every(({ source }) => /^ai[-‑– ]generated$/i.test(source?.trim() || ''));
	return <section aria-label="Usage examples">
		<h3>{grouped ? 'Usage examples · AI-generated' : 'Usage examples'}</h3>
		{examples.map(({ id, sentence, source }, index) => <Fragment key={id ?? index}>
			<blockquote>{sentence}</blockquote>
			{source && !grouped && <cite>{source}</cite>}
		</Fragment>)}
	</section>;
}

function WordEntry(props) {
	const dialog = useRef(null);
	const [expanded, setExpanded] = useState(false);
	const { wordObj, listType, readOnly = false } = props;
	const [, setUpdateToggle] = useState(false);
	const [showPrompt, setShowPrompt] = useState(false);
	const canLock = !readOnly && listType === 'album' && !!props.albumId && props.hasMoodText && !!props.onWordLockToggle;
	const [favoritePending, setFavoritePending] = useState(false);
	const favoriteBusy = useContext(WordMageContext)?.workspacePending || favoritePending;
	const favoriteRequest = useRef(false);
	const entryRef = useRef(null);
	const askRef = useRef(null);
	const detailsScroll = useRef(null);
	const [historySettings, setHistorySettings] = useState(() => WordsInterface.getHistoryScoringSettings());
	const wordItemRef = useRef(null);
	const viewport3sTimerRef = useRef(null);
	const viewport6sTimerRef = useRef(null);
	const scrollStopTimerRef = useRef(null);
	const isFullyVisibleRef = useRef(false);

	const formatHistoryTimestamp = (timestamp) => {
		if (!timestamp) {
			return null;
		}

		const date = new Date(timestamp);
		const now = new Date();
		const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
		const viewedDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
		const dayDiff = Math.round((today - viewedDay) / (1000 * 60 * 60 * 24));

		if (dayDiff === 0) {
			return `Today ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
		}

		if (dayDiff === 1) {
			return `Yesterday ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
		}

		return date.toLocaleString('en-US', {
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit'
		});
	};

	const metadataSummary = listType === 'history'
		? formatHistoryTimestamp(wordObj.lastViewedAt)
		: null;

	// Check if word is in favorites list (liked array)
	const isFavorited = WordsInterface.isWordLiked(wordObj.word);

	useEffect(() => {
		const syncFavorite = event => {
			if (!event.detail?.word || event.detail.word === wordObj.word) {
				setUpdateToggle(value => !value);
			}
		};
		window.addEventListener('wordmage:favoritesChanged', syncFavorite);
		return () => window.removeEventListener('wordmage:favoritesChanged', syncFavorite);
	}, [wordObj.word]);

	const handleFavoriteToggle = async event => {
		event.stopPropagation();
		if (readOnly || listType === 'inbox' || favoriteRequest.current) return;
		favoriteRequest.current = true;
		setFavoritePending(true);
		try {
			const albumId = WordsInterface.getAlbumIds().Favorites;
			if (!albumId) throw new Error('Favorites album not configured. Please try again.');
			const adding = !WordsInterface.isWordLiked(wordObj.word);
			const response = await authFetch(`${CONFIG.domain}/albums/${adding ? 'add-word' : 'delete-word'}`, {
				method: 'POST', headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ album_id: albumId, word_id: wordObj.id })
			});
			if (!response.ok) throw new Error('Unable to update Favorites. Please try again.');
			if (adding) {
				WordsInterface.addToLiked(wordObj);
				WordsInterface.recordWordInterestSignal(wordObj, 'favorite_or_album', listType);
			} else {
				WordsInterface.removeFromLiked(wordObj);
			}
			setUpdateToggle(value => !value);
			props.onAlbumRefresh?.();
		} catch (error) {
			window.alert(error.message || 'Unable to update Favorites. Please try again.');
		} finally {
			favoriteRequest.current = false;
			setFavoritePending(false);
		}
	};

	useEffect(() => {
		const syncHistorySettings = () => {
			setHistorySettings(WordsInterface.getHistoryScoringSettings());
		};

		const handleStorage = (event) => {
			if (event.key === 'wordmage.historyScoringSettings') {
				syncHistorySettings();
			}
		};

		window.addEventListener('wordmage:historyScoringChanged', syncHistorySettings);
		window.addEventListener('storage', handleStorage);

		return () => {
			window.removeEventListener('wordmage:historyScoringChanged', syncHistorySettings);
			window.removeEventListener('storage', handleStorage);
		};
	}, []);

	// Weighted viewport signals: +1 at 3s, +1 at 6s when fully visible.
	useEffect(() => {
		if (readOnly) return;
		if (wordObj.divider) return;

		const clearViewportTimers = () => {
			if (viewport3sTimerRef.current) {
				clearTimeout(viewport3sTimerRef.current);
				viewport3sTimerRef.current = null;
			}
			if (viewport6sTimerRef.current) {
				clearTimeout(viewport6sTimerRef.current);
				viewport6sTimerRef.current = null;
			}
		};

		const observer = new IntersectionObserver(
			(entries) => {
				entries.forEach((entry) => {
					if (entry.isIntersecting) {
						isFullyVisibleRef.current = true;

						if (!viewport3sTimerRef.current) {
							viewport3sTimerRef.current = setTimeout(() => {
								WordsInterface.recordWordInterestSignal(wordObj, 'viewport_3s', listType);
								viewport3sTimerRef.current = null;
							}, historySettings.viewport3sMs);
						}

						if (!viewport6sTimerRef.current) {
							viewport6sTimerRef.current = setTimeout(() => {
								WordsInterface.recordWordInterestSignal(wordObj, 'viewport_6s', listType);
								viewport6sTimerRef.current = null;
							}, historySettings.viewport6sMs);
						}
					} else {
						isFullyVisibleRef.current = false;
						clearViewportTimers();
					}
				});
			},
			{ threshold: 1 }
		);

		if (wordItemRef.current) {
			observer.observe(wordItemRef.current);
		}

		return () => {
			isFullyVisibleRef.current = false;
			clearViewportTimers();
			observer.disconnect();
			if (scrollStopTimerRef.current) {
				clearTimeout(scrollStopTimerRef.current);
				scrollStopTimerRef.current = null;
			}
		};
	}, [wordObj, listType, historySettings.viewport3sMs, historySettings.viewport6sMs, readOnly]);

	// Scroll-stop signal while card is fully visible.
	useEffect(() => {
		if (readOnly) return;
		if (wordObj.divider) return;

		const handleScroll = () => {
			if (!isFullyVisibleRef.current) return;

			if (scrollStopTimerRef.current) {
				clearTimeout(scrollStopTimerRef.current);
			}

			scrollStopTimerRef.current = setTimeout(() => {
				if (isFullyVisibleRef.current) {
					WordsInterface.recordWordInterestSignal(wordObj, 'scroll_stop_visible', listType);
				}
				scrollStopTimerRef.current = null;
			}, historySettings.scrollStopVisibleMs);
		};

		window.addEventListener('scroll', handleScroll, { passive: true });

		return () => {
			window.removeEventListener('scroll', handleScroll);
			if (scrollStopTimerRef.current) {
				clearTimeout(scrollStopTimerRef.current);
				scrollStopTimerRef.current = null;
			}
		};
	}, [wordObj, listType, historySettings.scrollStopVisibleMs, readOnly]);

	useLayoutEffect(() => {
		if (!expanded) return;
		const element = dialog.current;
		const trigger = entryRef.current;
		if (element.showModal) element.showModal();
		else element.setAttribute('open', '');
		return () => {
			element.close?.();
			trigger?.focus({ preventScroll: true });
		};
	}, [expanded]);

	useLayoutEffect(() => {
		if (showPrompt && dialog.current) {
			dialog.current.scrollTop = 0;
		} else if (expanded && detailsScroll.current !== null) {
			askRef.current.focus({ preventScroll: true });
			dialog.current.scrollTop = detailsScroll.current;
			detailsScroll.current = null;
		}
	}, [expanded, showPrompt]);

	function closeDialog() {
		detailsScroll.current = null;
		setShowPrompt(false);
		setExpanded(false);
	}

	const memberships = expanded && !readOnly ? new Map((wordObj.albums || []).map(a => [String(a.id), a.title])) : null;
	if (memberships && props.albumId) memberships.set(String(props.albumId), props.albumTitle || 'Current album');
	if (memberships && isFavorited && WordsInterface.getAlbumIds().Favorites) {
		memberships.set(String(WordsInterface.getAlbumIds().Favorites), 'Favorites');
	}

	const handleCardTap = event => {
		if (event.target.closest('input, label, button, a')) return;
		if (readOnly) return;
		if (props.onSelectionToggle) {
			props.onSelectionToggle();
			return;
		}
		WordsInterface.recordWordInterestSignal(wordObj, 'tap_card', listType);
	};

	return wordObj.divider ? <hr className="rejects" /> : (
		<div className={`word-item${listType !== 'inbox' ? ' word-item-compact-actions' : ''}${props.selected ? ' word-item-selected' : ''}`} ref={wordItemRef} onClick={handleCardTap}>
			{listType !== 'inbox' ? <>
				<button type="button" className="reader-entry" aria-expanded={expanded}
					ref={entryRef} aria-haspopup="dialog" title="Show word details" onClick={() => {
						setExpanded(!expanded);
						if (!readOnly) WordsInterface.recordWordInterestSignal(wordObj, 'tap_card', listType);
					}}>
					<span><strong>{wordObj.word}.</strong>{' '}{wordObj.def || wordObj.definition}</span>
					{metadataSummary && <small>{metadataSummary}</small>}
				</button>
				{props.rowAction || ((canLock || !!Number(wordObj.is_locked)) && <AlbumLock wordObj={wordObj} albumId={props.albumId}
					onWordLockToggle={props.onWordLockToggle} disabled={!canLock} />)}
				{!readOnly && !props.rowAction && <button type="button" className="reader-bookmark"
					aria-label={`${isFavorited ? 'Remove' : 'Add'} ${wordObj.word} ${isFavorited ? 'from' : 'to'} Favorites`}
					aria-pressed={isFavorited} aria-busy={favoriteBusy} disabled={favoriteBusy} onClick={handleFavoriteToggle}>
					<Bookmark saved={isFavorited} />
				</button>}
			</> : <div className="word-content-wrapper">
				<div className="word-item-word-container">
					<div className="word-item-word word-item-word-no-after">{wordObj.word}</div>
					<span className="word-item-sep">. </span>
					<div className="word-item-def">{wordObj.def}</div>
				</div>
			</div>}
			{props.selectionControl && <div className="word-card-actions">{props.selectionControl}</div>}
			{expanded && createPortal(
				<dialog className={showPrompt ? 'word-detail asking' : 'word-detail'} ref={dialog}
					aria-label={showPrompt ? 'Ask AI — ' + wordObj.word : wordObj.word}
					onCancel={closeDialog}
					onClick={event => {
						event.stopPropagation();
						if (event.target === event.currentTarget) closeDialog();
					}}>
					{showPrompt ? <PopupWordPrompt wordObj={wordObj} onBack={() => setShowPrompt(false)}
						onClose={closeDialog} /> : <article>
						<button className="detail-close" aria-label="Close details" onClick={() => setExpanded(false)}>
							×
						</button>
						{!readOnly && <button className="detail-save" aria-pressed={isFavorited}
							title={isFavorited ? 'Remove Favorite' : 'Favorite word'}
							aria-label={isFavorited ? 'Remove Favorite' : 'Favorite word'}
							disabled={favoriteBusy} onClick={handleFavoriteToggle}>
							<Bookmark saved={isFavorited} />
						</button>}
						<DetailHeading word={wordObj.word} />
						<p>{wordObj.def || wordObj.definition}</p>
						{wordObj.source && <cite>{wordObj.source}</cite>}
						<div className="detail-actions">
							<button title={'Ask AI about ' + wordObj.word} aria-label={'Ask AI about ' + wordObj.word}
								ref={askRef} onClick={() => {
									detailsScroll.current = dialog.current.scrollTop;
									setShowPrompt(true);
								}}>
								<SparklesIcon />Ask AI
							</button>
							{listType !== 'explore' && props.history && wordObj.id && <button type="button"
								onClick={() => {
									closeDialog();
									props.history.push('/explore?word=' + wordObj.id);
								}}>Explore related words</button>}
							<WordCardMenu {...props} popupAlbums={props.popupAlbums && ((word, rows) => {
								setExpanded(false);
								props.popupAlbums(word, rows);
							})} />
						</div>
						{!!memberships?.size && <nav aria-label="In albums">
							{Array.from(memberships, ([id, title], index) => <Fragment key={id}>
								{index > 0 && ' · '}<a href={'/albums/' + id}
								onClick={event => {
									if (!props.history || event.metaKey || event.ctrlKey) return;
									event.preventDefault();
									setExpanded(false);
									props.history.push('/albums/' + id);
								}}>{title}</a>
							</Fragment>)}
						</nav>}
						<UsageExamples examples={wordObj.examples} />
					</article>}
				</dialog>, document.body
			)}
		</div>
	);
}

export default WordEntry;
