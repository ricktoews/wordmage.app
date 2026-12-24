import { Profiler, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import WordScroller from './WordScroller';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WordEntry from './WordEntry';
import WordsInterface from '../utils/words-interface';
import { authFetch } from '../utils/auth';
jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));
import WordSelection from './WordSelection';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

jest.mock('../utils/words-interface', () => ({
    isWordLiked: jest.fn(() => false),
    getAlbumIds: () => ({ Favorites: 42 }),
    addToLiked: jest.fn(),
    removeFromLiked: jest.fn(),
    getHistoryScoringSettings: () => ({ viewport3sMs: 3000, viewport6sMs: 6000 }),
    recordWordInterestSignal: jest.fn()
}));

beforeEach(() => {
    authFetch.mockReset();
    WordsInterface.isWordLiked.mockReturnValue(false);
    WordsInterface.addToLiked.mockReset();
    WordsInterface.removeFromLiked.mockReset();
    WordsInterface.recordWordInterestSignal.mockClear();
    global.IntersectionObserver = jest.fn(() => ({ observe: jest.fn(), disconnect: jest.fn() }));
});
afterEach(() => { delete global.IntersectionObserver; jest.restoreAllMocks(); });

function Card({ disabled = false }) {
    const [checked, setChecked] = useState(false);
    const toggle = () => { if (!disabled) setChecked(previous => !previous); };
    return <WordEntry wordObj={{ id: 1, word: 'Abature', def: 'Traces left by a stag.' }} listType="inbox"
        selected={checked} onSelectionToggle={toggle}
        selectionControl={<WordSelection word="Abature" checked={checked} disabled={disabled} onToggle={toggle} />} />;
}

test('tapping word, definition or card toggles selection; checkbox and checkmark toggle only once', () => {
    render(<Card />);
    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(screen.getByText('Abature'));
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    expect(checkbox.closest('.word-item')).toHaveClass('word-item-selected');
    fireEvent.click(screen.getByText('Traces left by a stag.'));
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    expect(checkbox.closest('.word-item')).not.toHaveClass('word-item-selected');
    fireEvent.click(checkbox.closest('.word-item'));
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(checkbox);
    expect(checkbox).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(checkbox.firstChild);
    expect(checkbox).toHaveAttribute('aria-checked', 'true');
});

test('card taps cannot change disabled selection', () => {
    render(<Card disabled />);
    fireEvent.click(screen.getByText('Abature'));
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
});

test('direct native checkbox clicks work with the React 18 event root', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
        act(() => root.render(<Card />));
        const checkbox = container.querySelector('[role=checkbox]');
        act(() => checkbox.click());
        expect(checkbox).toHaveAttribute('aria-checked', 'true');
        expect(checkbox.closest('.word-item')).toHaveClass('word-item-selected');
        act(() => checkbox.click());
        expect(checkbox).toHaveAttribute('aria-checked', 'false');
        expect(checkbox.closest('.word-item')).not.toHaveClass('word-item-selected');
    } finally {
        act(() => root.unmount());
        container.remove();
    }
});

test('compact Ask AI action opens the same prompt and returns focus when closed', () => {
    WordsInterface.recordWordInterestSignal.mockClear();
    render(<WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="random" />);
    const entry = screen.getByRole('button', { name: /clepsydra.*water clock/i });
    expect(entry).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(entry);
    expect(entry).toHaveAttribute('aria-expanded', 'true');
    expect(WordsInterface.recordWordInterestSignal).toHaveBeenCalledTimes(1);
    WordsInterface.recordWordInterestSignal.mockClear();
    const ask = screen.getByRole('button', { name: 'Ask AI about clepsydra' });
    expect(ask).toHaveAttribute('title', 'Ask AI about clepsydra');
    expect(screen.getByRole('dialog', { name: 'clepsydra' })).toBeInTheDocument();
    fireEvent.click(ask);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(WordsInterface.recordWordInterestSignal).not.toHaveBeenCalled();
    const back = screen.getByRole('button', { name: 'Back to word details' });
    expect(back).toHaveFocus();
    fireEvent.click(back);
    const restored = screen.getByRole('button', { name: 'Ask AI about clepsydra' });
    expect(restored).toHaveFocus();
    fireEvent.click(restored);
    fireEvent.click(screen.getByRole('button', { name: 'Close prompt' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(entry).toHaveFocus();
});

test('Inbox selection cards continue to omit Ask AI', () => {
    render(<Card />);
    expect(screen.queryByRole('button', { name: /Ask AI/i })).not.toBeInTheDocument();
});

function useMockFavorites() {
    let liked = false;
    WordsInterface.isWordLiked.mockImplementation(() => liked);
    const changed = word => window.dispatchEvent(new CustomEvent('wordmage:favoritesChanged', { detail: { word: word.word } }));
    WordsInterface.addToLiked.mockImplementation(word => { liked = true; changed(word); });
    WordsInterface.removeFromLiked.mockImplementation(word => { liked = false; changed(word); });
}

test('bookmark toggles Favorites and stays synchronized with the existing menu action', async () => {
    useMockFavorites();
    authFetch.mockResolvedValue({ ok: true });
    const refresh = jest.fn();
    render(<WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="random" onAlbumRefresh={refresh} />);
    const add = screen.getByRole('button', { name: 'Add clepsydra to Favorites' });
    expect(add).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(add.querySelector('path'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove clepsydra from Favorites' })).toHaveAttribute('aria-pressed', 'true'));
    expect(authFetch.mock.calls[0][0]).toMatch(/albums\/add-word$/);
    expect(JSON.parse(authFetch.mock.calls[0][1].body)).toEqual({ album_id: 42, word_id: 5 });
    expect(WordsInterface.recordWordInterestSignal.mock.calls.map(call => call[1])).toEqual(['favorite_or_album']);
    fireEvent.click(screen.getByRole('button', { name: /clepsydra.*water clock/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Favorite' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add clepsydra to Favorites' })).toHaveAttribute('aria-pressed', 'false'));
    expect(authFetch.mock.calls[1][0]).toMatch(/albums\/delete-word$/);
    expect(refresh).toHaveBeenCalledTimes(2);
});

test('repeat taps cannot send duplicate favorite requests and duplicate cards update together', async () => {
    useMockFavorites();
    let complete;
    authFetch.mockImplementation(() => new Promise(resolve => { complete = resolve; }));
    render(<><WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="random" />
        <WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="browse" /></>);
    const add = screen.getAllByRole('button', { name: 'Add clepsydra to Favorites' })[0];
    fireEvent.click(add); fireEvent.click(add);
    expect(add).toBeDisabled();
    expect(authFetch).toHaveBeenCalledTimes(1);
    await act(async () => complete({ ok: true }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Remove clepsydra from Favorites' })).toHaveLength(2));
});

test('failed favorite request keeps the old state and allows retry', async () => {
    useMockFavorites();
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    authFetch.mockResolvedValue({ ok: false });
    render(<WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="random" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add clepsydra to Favorites' }));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const button = screen.getByRole('button', { name: 'Add clepsydra to Favorites' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).not.toBeDisabled();
    expect(WordsInterface.addToLiked).not.toHaveBeenCalled();
});

test('Inbox and read-only cards do not expose favorite toggles', () => {
    render(<><Card /><WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType="album" readOnly /></>);
    expect(screen.queryByRole('button', { name: /to Favorites|from Favorites/ })).not.toBeInTheDocument();
});

test('word cards omit supplied examples while retaining card actions', () => {
    render(<WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.', examples: [
        { sentence: 'The clepsydra marked the passing hours.', source: 'AI-generated' },
        { sentence: 'Only the first example is needed.' }
    ] }} listType="random" />);
    expect(screen.getByText('A water clock.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Example sentence')).not.toBeInTheDocument();
    expect(screen.queryByText('The clepsydra marked the passing hours.')).not.toBeInTheDocument();
    expect(screen.queryByText('Only the first example is needed.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /clepsydra.*water clock/i }));
    expect(screen.getByText('The clepsydra marked the passing hours.')).toBeInTheDocument();
    expect(screen.getByText('AI-generated')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ask AI about clepsydra' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add clepsydra to Favorites' })).toBeInTheDocument();
});

test.each(['browse', 'album', 'shared-album', 'new-words', 'history'])('%s entries expose actions independently of the bookmark', listType => {
    render(<WordEntry wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.' }} listType={listType} />);
    const entry = screen.getByRole('button', { name: /clepsydra.*water clock/i });
    fireEvent.click(entry);
    expect(entry).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Add clepsydra to Favorites' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByLabelText('Close details'));
    expect(entry).toHaveAttribute('aria-expanded', 'false');
    expect(authFetch).not.toHaveBeenCalled();
});

test('details show actions and memberships before examples with a shared AI credit', () => {
    render(<WordEntry listType="album" albumId={8} albumTitle="Time" popupAlbums={jest.fn()}
        wordObj={{ id: 5, word: 'clepsydra', def: 'A water clock.', examples: [
            { sentence: 'The first example.', source: 'AI-generated' },
            { sentence: 'The second example.', source: 'AI generated' }
        ] }} />);
    fireEvent.click(screen.getByTitle('Show word details'));
    const add = screen.getByRole('button', { name: 'Add to album' });
    const album = screen.getByRole('link', { name: 'Time' });
    const heading = screen.getByRole('heading', { name: 'Usage examples · AI-generated' });
    expect(add.compareDocumentPosition(album) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(album.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/AI[- ]generated/i)).toHaveLength(1);
    expect(screen.getByRole('dialog').querySelectorAll('blockquote')).toHaveLength(2);
});

test('thematic album lock toggles from the row without opening details or changing Favorites', async () => {
    function AlbumRow() {
        const [locked, setLocked] = useState(0);
        return <WordEntry wordObj={{ id: 5, word: 'oak', def: 'A tree.', is_locked: locked }}
            listType="album" albumId={8} hasMoodText onWordLockToggle={(id, value) => setLocked(value)} />;
    }
    authFetch.mockResolvedValue({ ok: true });
    render(<AlbumRow />);
    const lock = screen.getByRole('button', { name: 'Lock oak' });
    expect(lock.nextElementSibling).toHaveClass('reader-bookmark');
    fireEvent.click(lock.querySelector('path'));
    expect(lock).toBeDisabled();
    expect(await screen.findByRole('button', { name: 'Unlock oak' })).toHaveAttribute('aria-pressed', 'true');
    expect(authFetch).toHaveBeenCalledWith(expect.stringMatching(/albums\/8\/words\/5\/lock$/),
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ is_locked: true }) }));
    fireEvent.click(lock);
    await waitFor(() => expect(lock).toHaveAttribute('aria-pressed', 'false'));
    expect(JSON.parse(authFetch.mock.calls[1][1].body)).toEqual({ is_locked: false });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(WordsInterface.recordWordInterestSignal).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTitle('Show word details'));
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/lock/i);
});

test('failed unlock leaves the original lock available for retry', async () => {
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    const update = jest.fn();
    authFetch.mockResolvedValue({ ok: false });
    render(<WordEntry wordObj={{ id: 5, word: 'oak', is_locked: 1 }}
        listType="album" albumId={8} hasMoodText onWordLockToggle={update} />);
    const lock = screen.getByRole('button', { name: 'Unlock oak' });
    fireEvent.click(lock);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(update).not.toHaveBeenCalled();
    expect(lock).toBeEnabled();
    expect(lock).toHaveAttribute('aria-pressed', 'true');
});

test('album picker first renders with its rows, even with slow album requests', async () => {
    let resolveList, resolveDetails;
    authFetch.mockReturnValueOnce(new Promise(resolve => { resolveList = resolve; }))
        .mockReturnValueOnce(new Promise(resolve => { resolveDetails = resolve; }));
    const frames = [];
    function recordPicker() {
        const picker = document.querySelector('.popup-album-select');
        if (picker) frames.push(picker.querySelectorAll('.album-list-item').length);
    }
    render(<MemoryRouter>
        <Profiler id="picker" onRender={recordPicker}>
            <WordScroller listType="browse" hasMore={false} pool={[{ id: 7, word: 'oak', def: 'A tree.' }]} />
        </Profiler>
    </MemoryRouter>);
    fireEvent.click(screen.getByTitle('Show word details'));
    fireEvent.click(screen.getByRole('button', { name: 'Add to album' }));
    expect(screen.getByRole('dialog', { name: 'oak' })).toBeInTheDocument();
    expect(frames).toEqual([]);
    await act(async () => resolveList({ ok: true, json: async () => [
        { id: 2, title: 'Trees', word_count: 1 }, { id: 3, title: 'Notes', word_count: 0 }
    ] }));
    expect(screen.getByRole('button', { name: 'Trees Checking…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close add to album popup' })).toHaveFocus();
    await act(async () => resolveDetails({ ok: true, json: async () => ({ words: [{ id: 7 }] }) }));
    expect(screen.getByRole('button', { name: 'Trees Remove' })).toBeEnabled();
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set(frames)).toEqual(new Set([2]));
    expect(authFetch).toHaveBeenCalledTimes(2);
});
