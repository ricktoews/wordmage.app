import { render, screen, fireEvent } from '@testing-library/react';
import PopupAlbumSelect from './PopupAlbumSelect';
import { authFetch } from '../utils/auth';
import WordsInterface from '../utils/words-interface';

jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));
jest.mock('../utils/words-interface', () => ({ recordWordInterestSignal: jest.fn() }));

const response = data => ({ ok: true, json: async () => data });
const albums = [
    { id: 2, title: 'Trees', word_count: 1 },
    { id: 3, title: 'Notes', word_count: 0 },
    { id: 4, title: 'Favorites', word_count: 1 }
];
beforeEach(() => {
    authFetch.mockReset().mockResolvedValueOnce(response(albums));
    jest.clearAllMocks();
});

test('existing membership offers removal and updates in place after each confirmed change', async () => {
    authFetch.mockResolvedValueOnce(response({ words: [{ id: '7' }] }))
        .mockResolvedValue(response({ success: true }));
    const close = jest.fn();
    const changed = jest.fn();
    render(<PopupAlbumSelect showAlbums wordObj={{ id: 7, word: 'oak' }}
        closeAlbumPopup={close} onMembershipChange={changed} />);
    const trees = await screen.findByRole('button', { name: 'Trees Remove' });
    expect(trees).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Notes + Add' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('Favorites')).toBeNull();
    fireEvent.click(trees);
    await screen.findByText('Removed from Trees.');
    expect(authFetch.mock.calls[2][0]).toMatch(/albums\/delete-word$/);
    expect(JSON.parse(authFetch.mock.calls[2][1].body)).toEqual({ album_id: 2, word_id: 7 });
    fireEvent.click(screen.getByRole('button', { name: 'Trees + Add' }));
    await screen.findByText('Added to Trees.');
    expect(authFetch.mock.calls[3][0]).toMatch(/albums\/add-word$/);
    expect(trees).toHaveAttribute('aria-pressed', 'true');
    expect(changed).toHaveBeenCalledTimes(2);
    expect(WordsInterface.recordWordInterestSignal).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
});

test('failed membership lookup never offers an unverified add and a failed save preserves state', async () => {
    authFetch.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(response({ success: false }));
    render(<PopupAlbumSelect showAlbums wordObj={{ id: 7, word: 'oak' }} />);
    expect(await screen.findByRole('button', { name: 'Trees Unavailable' })).toBeDisabled();
    const notes = screen.getByRole('button', { name: 'Notes + Add' });
    fireEvent.click(notes);
    await screen.findByText('Save unconfirmed. Try again.');
    expect(notes).toHaveAttribute('aria-pressed', 'false');
    expect(notes).toBeEnabled();
});

test('picker identifies the selected word and closes with a plain ×', async () => {
    authFetch.mockResolvedValueOnce(response({ words: [] }));
    const close = jest.fn();
    render(<PopupAlbumSelect showAlbums wordObj={{ id: 7, word: 'oak' }} closeAlbumPopup={close} />);
    await screen.findByRole('button', { name: 'Trees + Add' });
    expect(screen.getByRole('heading', { name: 'oak' })).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Close add to album popup' });
    expect(button).toHaveTextContent('×');
    fireEvent.click(button);
    expect(close).toHaveBeenCalledTimes(1);
});
