import { act, fireEvent, render, screen } from '@testing-library/react';
import { Router, Route, Link } from 'react-router-dom';
import { createMemoryHistory } from 'history';
import { invalidateVocabulary, loadVocabulary } from '../utils/vocabulary';
import BrowseWords from './BrowseWords';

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
			observers[options.rootMargin.startsWith('300') ? 'top' : 'bottom'] = callback;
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

const words = Array.from({ length: 420 }, (_, index) => ({
	id: index + 1,
	word: String.fromCharCode(97 + Math.floor(index / 20)) + String(index).padStart(3, '0')
}));
words[21].word = 'bérénice';
let revision = 0;

async function renderBrowse(path = '/browse') {
	global.fetch = jest.fn().mockResolvedValue({ ok: true, headers: { get: () => String(revision) }, json: async () => words });
	revision++;
	invalidateVocabulary();
	await loadVocabulary();
	const history = createMemoryHistory({ initialEntries: [path] });
	const view = render(<Router history={history}>
		<Link to="/browse">Browse home</Link>
		<Route path="/browse/:start?" component={BrowseWords} />
	</Router>);
	return { history, ...view };
}

afterEach(() => { delete global.fetch; });

test('random jump centers the word and pages in both directions without fetching or replacing the anchor', async () => {
	const { container } = await renderBrowse();
	window.scrollTo.mockClear();
	jest.spyOn(Math, 'random').mockReturnValue(0.5);
	fireEvent.click(screen.getByTitle('Jump to a random location'));
	const landing = screen.getByText('k210');
	expect(landing.parentElement).toHaveClass('jump-target');
	expect(window.scrollTo).not.toHaveBeenCalled();
	expect(window.scrollBy).toHaveBeenCalledWith(0, 48 * 50 - (window.innerHeight - 50) / 2);
	act(() => observers.top([{ isIntersecting: true }]));
	expect(window.scrollBy).toHaveBeenLastCalledWith(0, 96 * 50);
	expect(screen.getByText('k210')).toBe(landing);
	act(() => observers.bottom([{ isIntersecting: true }]));
	expect(Array.from(container.querySelectorAll('.word-item-container'), row => row.textContent))
		.toEqual(words.slice(66, 402).map(item => item.word));
	expect(fetch).toHaveBeenCalledTimes(1);
});

test('letter jumps keep continuous order, ignore stale observers and land just below the alphabet', async () => {
	const { container } = await renderBrowse();
	window.scrollTo.mockClear();
	fireEvent.click(screen.getByText('M'));
	const oldObserver = observers.top;
	const oldBottom = observers.bottom;
	fireEvent.click(screen.getByText('P'));
	act(() => oldObserver([{ isIntersecting: true }]));
	act(() => oldBottom([{ isIntersecting: true }]));
	expect(container.querySelector('.jump-target')).toHaveTextContent('p300');
	expect(screen.getByText('o299')).toBeInTheDocument();
	expect(screen.getByText('q320')).toBeInTheDocument();
	expect(window.scrollBy).toHaveBeenLastCalledWith(0, 48 * 50);
	fireEvent.click(screen.getByText('All'));
	expect(container.querySelector('.word-item-container')).toHaveTextContent('a000');
	expect(window.scrollTo).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledTimes(1);
});

test('prefix matching is immediate, accent insensitive, and clears back to the full list', async () => {
	await renderBrowse();
	const input = screen.getByLabelText('Filter by prefix');
	input.focus();
	fireEvent.change(input, {target: { value: 'BeRe' }});
	expect(input).toHaveFocus();
	expect(screen.getByText('bérénice')).toBeInTheDocument();
	expect(screen.getByRole('status')).toHaveTextContent('1 shown');
	expect(screen.queryByText('Later words')).toBeNull();
	fireEvent.change(input, {target: {value: ''}});
	expect(screen.getByText('a000')).toBeInTheDocument();
	expect(fetch).toHaveBeenCalledTimes(1);
});

test('back and forward restore the window, input and scroll offsets without another request', async () => {
	const { history } = await renderBrowse();
	fireEvent.change(screen.getByLabelText('Filter by prefix'), {target: { value: 'b' }});
	const originalY = window.scrollY;
	window.scrollY = 415;
	fireEvent.click(screen.getByText('K'));
	fireEvent.click(screen.getByText('Later words'));
	window.scrollY = 915;
	act(() => history.goBack());
	expect(screen.getByLabelText('Filter by prefix')).toHaveValue('b');
	expect(window.scrollTo).toHaveBeenLastCalledWith(0, 415);
	act(() => history.goForward());
	window.scrollY = originalY;
	expect(screen.getByText('t390')).toBeInTheDocument();
	expect(window.scrollTo).toHaveBeenLastCalledWith(0, 915);
	fireEvent.click(screen.getByText('Browse home'));
	expect(screen.getByText('a000')).toBeInTheDocument();
	expect(fetch).toHaveBeenCalledTimes(1);
});
