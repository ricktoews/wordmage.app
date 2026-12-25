import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Link } from 'react-router-dom';
import BrowseWords from './BrowseWords';
import { getOrderedWords, getWordsPage } from '../utils/api';

jest.mock('../utils/api', () => ({ getOrderedWords: jest.fn(), getWordsPage: jest.fn() }));
jest.mock('../WordMageContext', () => ({ WordMageContext: require('react').createContext({}) }));
jest.mock('./WordEntry', () => ({ wordObj }) => <span>{wordObj.word}</span>);
jest.mock('./Popup', () => () => null);
jest.mock('./PopupAlbumSelect', () => () => null);
jest.mock('./PopupWordShare', () => () => null);

const observers = {};
beforeEach(() => {
	jest.clearAllMocks();
	window.IntersectionObserver = class {
		constructor(callback, options) {
			observers[options.rootMargin.startsWith('800') ? 'top' : 'bottom'] = callback;
		}
		observe() {}
		disconnect() {}
	};
	window.scrollTo = jest.fn();
	window.scrollBy = jest.fn();
	jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
		return { top: this.offsetTop - 50, height: 50 };
	});
	jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function () {
		return Array.from(this.parentElement.children).indexOf(this) * 50;
	});
});

afterEach(() => jest.restoreAllMocks());

function renderBrowse() {
	return render(<MemoryRouter initialEntries={['/browse']}>
		<Link to="/browse">Browse home</Link>
		<Route path="/browse/:start?" component={BrowseWords} />
	</MemoryRouter>);
}

test('random jump keeps its landing row while paging in both directions', async () => {
	const words = Array.from({ length: 45 }, (_, id) => ({ id, word: 'word' + id }));
	getOrderedWords.mockResolvedValue(words);
	getWordsPage.mockResolvedValueOnce({ words: [words[0]], has_more: false })
		.mockResolvedValueOnce({ words: words.slice(40, 43), has_more: true, next_cursor: 'word42' })
		.mockResolvedValueOnce({ words: words.slice(43), has_more: false });
	const { container } = renderBrowse();
	await screen.findByText('word0');
	await act(async () => { fireEvent.click(screen.getByTitle('Jump to a random location')); });
	await screen.findByText('word10');
	expect(window.scrollBy).toHaveBeenCalledWith(0, 1500 - (window.innerHeight - 50) / 2);
	const landing = screen.getByText('word40');
	await act(async () => observers.top([{ isIntersecting: true }]));
	expect(window.scrollBy).toHaveBeenLastCalledWith(0, 500);
	expect(screen.getByText('word40')).toBe(landing);
	await act(async () => observers.bottom([{ isIntersecting: true }]));
	expect(getWordsPage).toHaveBeenLastCalledWith(expect.objectContaining({ after_word: 'word42' }));
	expect(Array.from(container.querySelectorAll('.word-item-container'), row => row.textContent))
		.toEqual(words.map(item => item.word));
});

test('successive jumps isolate earlier rows and Browse resets to the first page', async () => {
	const words = Array.from({ length: 140 }, (_, id) => ({ id, word: 'word' + id }));
	const page = start => ({ words: words.slice(start, start + 5), has_more: false });
	getOrderedWords.mockResolvedValue(words);
	getWordsPage.mockResolvedValueOnce(page(0)).mockResolvedValueOnce(page(120))
		.mockResolvedValueOnce(page(40)).mockResolvedValueOnce(page(0));
	const { container } = renderBrowse();
	const rows = () => Array.from(container.querySelectorAll('.word-item-container'), row => row.textContent);
	await screen.findByText('word0');
	await act(async () => { fireEvent.click(screen.getByTitle('Jump to a random location')); });
	await screen.findByText('word90');
	const oldObserver = observers.top;
	window.scrollBy.mockClear();
	await act(async () => { fireEvent.click(screen.getByTitle('Jump to a random location')); });
	await screen.findByText('word10');
	expect(window.scrollBy).toHaveBeenCalledWith(0, 1500 - (window.innerHeight - 50) / 2);
	expect(getOrderedWords).toHaveBeenCalledTimes(1);
	await act(async () => oldObserver([{ isIntersecting: true }]));
	expect(rows()).toEqual(words.slice(10, 45).map(item => item.word));
	await act(async () => observers.top([{ isIntersecting: true }]));
	expect(rows()).toEqual(words.slice(0, 45).map(item => item.word));
	window.scrollTo.mockClear();
	fireEvent.click(screen.getByText('Browse home'));
	await screen.findByText('word0');
	expect(getWordsPage).toHaveBeenLastCalledWith({ starts_with: 'a' });
	expect(rows()).toEqual(page(0).words.map(item => item.word));
	expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
});

test('live prefix stops at the end of the matching range', async () => {
	getWordsPage.mockResolvedValueOnce({ words: [{id: 1, word: 'apple'}], has_more: false })
		.mockResolvedValueOnce({ words: [{id: 2, word: 'brook'}, {id: 3, word: 'cat'}], has_more: true });
	renderBrowse();
	await screen.findByText('apple');
	const input = screen.getByLabelText('Filter by prefix');
	input.focus();
	jest.useFakeTimers();
	fireEvent.change(input, {target: {value: 'Br'}});
	act(() => { jest.advanceTimersByTime(180); });
	jest.useRealTimers();
	await screen.findByText('brook');
	expect(input).toHaveFocus();
	expect(screen.queryByText('cat')).toBeNull();
	expect(screen.queryByText('Later words')).toBeNull();
	expect(screen.getByRole('status')).toHaveTextContent('1 shown');
});

test('random jump holds the current list until it can center the word below the sticky alphabet without a top reset', async () => {
	let resolvePage;
	const words = [{ id: 1, word: 'apple' }, { id: 2, word: 'zebra' }];
	getOrderedWords.mockResolvedValue(words);
	getWordsPage.mockResolvedValueOnce({ words: [words[0]], has_more: false })
		.mockImplementationOnce(() => new Promise(resolve => { resolvePage = resolve; }));
	const { container } = renderBrowse();
	const original = await screen.findByText('apple');
	window.scrollTo.mockClear();
	window.scrollBy.mockClear();
	jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 410, height: 90 });
	jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(150);
	const style = document.createElement('style');
	style.textContent = '.alphabet { position: sticky; top: 44px; }';
	document.head.appendChild(style);
	try {
		await act(async () => { fireEvent.click(screen.getByTitle('Jump to a random location')); });
		expect(screen.getByText('apple')).toBe(original);
		expect(window.scrollBy).not.toHaveBeenCalled();
		await act(async () => resolvePage({ words: [words[1]], has_more: false }));
		expect(container.querySelector('.jump-target')).toHaveTextContent('zebra');
		expect(window.scrollTo).not.toHaveBeenCalled();
		expect(window.scrollBy).toHaveBeenCalledTimes(1);
		expect(window.scrollBy).toHaveBeenCalledWith(0, 410 + 45 - (window.innerHeight + 194) / 2);
	} finally {
		style.remove();
	}
});

test('letter jumps keep the list visible, honor the latest tap and align All and letters below the alphabet', async () => {
	const apple = { id: 1, word: 'apple' };
	const pear = { id: 2, word: 'pear' };
	const plum = { id: 3, word: 'plum' };
	let finishPrevious;
	getOrderedWords.mockResolvedValue([apple, pear, plum]);
	getWordsPage.mockResolvedValueOnce({ words: [apple], has_more: false })
		.mockImplementationOnce(() => new Promise(resolve => { finishPrevious = resolve; }))
		.mockResolvedValueOnce({ words: [pear, plum], has_more: false })
		.mockResolvedValueOnce({ words: [apple], has_more: false });
	const { container } = renderBrowse();
	const original = await screen.findByText('apple');
	window.scrollTo.mockClear();
	jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 410, height: 90 });
	jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(150);
	fireEvent.click(screen.getByText('B'));
	expect(screen.getByText('apple')).toBe(original);
	await act(async () => fireEvent.click(screen.getByText('P')));
	expect(getWordsPage).toHaveBeenLastCalledWith({ starts_with: 'p' });
	await act(async () => finishPrevious({ words: [apple], has_more: false }));
	expect(container.querySelector('.jump-target')).toHaveTextContent('pear');
	expect(window.scrollBy).toHaveBeenLastCalledWith(0, 260);
	await act(async () => fireEvent.click(screen.getByText('All')));
	expect(screen.queryByText('pear')).toBeNull();
	expect(window.scrollBy).toHaveBeenCalledTimes(2);
	expect(window.scrollBy).toHaveBeenLastCalledWith(0, 260);
	expect(window.scrollTo).not.toHaveBeenCalled();
});
