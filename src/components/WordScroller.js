import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { withRouter } from 'react-router-dom';
import WordsInterface from '../utils/words-interface';
import WordEntry from './WordEntry';
import Popup from './Popup';
import PopupWordShare from './PopupWordShare';
import PopupAlbumSelect from './PopupAlbumSelect';

function WordScroller(props) {
	const scrollerRef = useRef(null);
	const sentinelRef = useRef(null);
	const [picker, setPicker] = useState(null);
	const [showWordShare, setShowWordShare] = useState(false);
	const [shareWord, setShareWord] = useState(null);
	const [visibleItems, setVisibleItems] = useState([]);
	const loadedCountRef = useRef(0);
	const visibleCountRef = useRef(0);

	function popupWordShare(wordObj) {
		setShareWord(wordObj);
		setShowWordShare(true);
	}

	function popupAlbums(wordObj, rows) {
		pickerOpen.current = true;
		setPicker({ wordObj, rows });
	}

	const pickerOpen = useRef(false);
	const refreshAfterPicker = useRef(false);
	function closeAlbumPopup() {
		pickerOpen.current = false;
		if (refreshAfterPicker.current) {
			refreshAfterPicker.current = false;
			props.onAlbumRefresh?.();
		}
		setPicker(null);
	}

	const handleBackgroundClick = () => {
		setShowWordShare(false);
		closeAlbumPopup();
	};

	function loadItems(quant, append = true) {
		const pool = props.pool || [];
		const currentIndex = append ? loadedCountRef.current : props.startingNdx || 0;
		if (currentIndex >= pool.length) {
			console.log('No more items to load - pool exhausted');
			return false;
		}
		const newItems = pool
			.slice(currentIndex, currentIndex + quant)
			.map((wordItem, index) => ({
				key: `word-${currentIndex + index}-${wordItem.word || index}`,
				wordItem,
			}));
		if (newItems.length === 0) {
			console.log('No new items added - empty slice');
			return false;
		}
		setVisibleItems((prev) => {
			const updated = append ? [...prev, ...newItems] : newItems;
			return updated;
		});
		loadedCountRef.current = currentIndex + newItems.length;
		return true;
	}

	function populateScroller(clearFirst = false) {
		if (clearFirst) {
			setVisibleItems([]);
			loadedCountRef.current = props.startingNdx || 0;
			loadItems(15, false);
		} else {
			loadItems(10);
			scrollerRef.current.appendChild(sentinelRef.current);
			loadItems(10);
		}
	}

	function syncVisibleItems(pool) {
		const startingIndex = props.startingNdx || 0;
		const preservedCount = visibleCountRef.current || 15;
		const nextItems = pool
			.slice(startingIndex, startingIndex + preservedCount)
			.map((wordItem, index) => ({
				key: `word-${startingIndex + index}-${wordItem.word || index}`,
				wordItem,
			}));

		setVisibleItems(nextItems);
		loadedCountRef.current = startingIndex + nextItems.length;
	}

	const topRef = useRef(null);
	const focusAnchor = props.focusAnchor;
	useLayoutEffect(() => {
		if (!focusAnchor?.current) return;
		const { row, top, active } = focusAnchor.current;
		focusAnchor.current = null;
		if (active?.isConnected && scrollerRef.current.contains(active)) active.focus({ preventScroll: true });
		if (row.isConnected) window.scrollBy(0, row.getBoundingClientRect().top - top);
	}, [visibleItems, focusAnchor]);

	const items = props.hasMore === undefined ? visibleItems : props.pool.map(wordItem => ({
		key: wordItem.id ?? wordItem.word,
		wordItem,
	}));

	useEffect(() => {
		if (!props.onLoadPrevious) return;
		let active = true;
		const observer = new IntersectionObserver(entries => {
			if (active && entries.some(entry => entry.isIntersecting)) {
				observer.disconnect();
				props.onLoadPrevious();
			}
		}, { rootMargin: '300px 0px 0px 0px' });
		observer.observe(topRef.current);
		return () => { active = false; observer.disconnect(); };
	}, [props.onLoadPrevious]);

	useEffect(() => {
		visibleCountRef.current = visibleItems.length;
	}, [visibleItems]);

	useEffect(() => {
		scrollerRef.current.startingNdx = props.startingNdx;
		scrollerRef.current.pool = props.pool;
		// Browse supplies its own window of rows
		if (props.hasMore === undefined) {
			if (visibleCountRef.current > 0) {
				syncVisibleItems(props.pool || []);
			} else {
				populateScroller(true);
			}
		}
	}, [props.pool, props.startingNdx]);

	useEffect(() => {
		if (!sentinelRef.current) {
			console.error('sentinelRef is not set on mount');
			return;
		}
		let active = true;
		const observer = new IntersectionObserver(entries => {
			if (!active || !entries.some(entry => entry.isIntersecting)) return;
			if (props.hasMore === undefined) {
				loadItems(10);
			} else if (props.hasMore && !props.isLoading) {
				props.onLoadMore?.();
			}
		}, {
			rootMargin: '0px 0px 800px 0px' // Trigger 800px before sentinel enters viewport
		});
		observer.observe(sentinelRef.current);
		return () => {
			active = false;
			observer.disconnect();
		};
	}, [props.hasMore, props.isLoading, props.onLoadMore, props.pool]);

	return (
		<div className={`word-list-container reader-grid reader-grid-${props.listType}`}>
			{!props.readOnly && (
				<>
					<Popup isVisible={showWordShare} handleBackgroundClick={handleBackgroundClick}>
						<PopupWordShare shareWord={shareWord} wordId={142} />
					</Popup>
					{picker && <Popup isVisible handleBackgroundClick={handleBackgroundClick}>
						<PopupAlbumSelect
							showAlbums
							initialRows={picker.rows}
							wordObj={picker.wordObj}
							listType={props.listType}
							onMembershipChange={id => {
								if (String(id) !== String(props.albumId)) return;
								if (pickerOpen.current) refreshAfterPicker.current = true;
								else props.onAlbumRefresh?.();
							}}
							closeAlbumPopup={closeAlbumPopup}
						/>
					</Popup>}
				</>
			)}

			<div
				className="word-list-scroller"
				style={props.listType === 'browse' || focusAnchor ? { overflowAnchor: 'none' } : undefined}
				ref={scrollerRef}
			>
				{props.listType === 'browse' && <div className="reader-start" ref={topRef} aria-hidden="true" />}
				{items.map(({ key, wordItem }) => (
					<div key={focusAnchor ? wordItem.id : key} className={`word-item-container ${props.wordContainerClassName?.(wordItem) || ''}`}>
						{props.renderWordMetadata && props.renderWordMetadata(wordItem)}
						<WordEntry
						popupAlbums={popupAlbums} popupWordShare={popupWordShare}
						wordObj={wordItem}
							rowAction={props.renderRowAction?.(wordItem)}
							selectionControl={props.renderWordSelection?.(wordItem)}
							selected={props.isWordSelected?.(wordItem)}
							onSelectionToggle={props.onWordSelectionToggle ? () => props.onWordSelectionToggle(wordItem) : undefined}
						listType={props.listType}
						albumTitle={props.albumTitle} albumId={props.albumId} hasMoodText={props.hasMoodText} onWordLockToggle={props.onWordLockToggle} onAlbumRefresh={props.onAlbumRefresh}
						history={props.history}
							onAIExplain={props.onAIExplain}
							readOnly={props.readOnly}
						/>
					</div>
				))}
				<div
					id="sentinel"
					ref={sentinelRef}
					aria-hidden="true"
				/>
			</div>
		</div>
	);
}

export default withRouter(WordScroller);
