import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdvancedSearch from './AdvancedSearch';
import { authFetch } from '../utils/auth';

jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));
jest.mock('../utils/words-interface', () => ({ isWordLiked: word => word === 'café' }));
jest.mock('./WordScroller', () => ({ pool }) => <div>{pool.map(w => w.word).join(',')}</div>);
const respond = data => authFetch.mockResolvedValueOnce({ ok: true, json: async () => data });
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
beforeEach(() => {
    authFetch.mockReset();
    respond([{ id: 1, title: 'Places' }]);
});

test('combines definition, favorite and album filters without offering admin search', async () => {
    const words = [{ id: 4, word: 'café', def: 'Coffee house' }, { id: 5, word: 'shop', def: 'Coffee shop' }];
    render(<AdvancedSearch getDictionary={async () => words} />);
    await screen.findByText('Places');
    expect(screen.queryByText('Meaning')).toBeNull();
    change('Within album', '1');
    change('Search by', 'definition');
    change('Search terms', 'COFFEE');
    fireEvent.click(screen.getByLabelText('Favorites only'));
    respond({ words });
    fireEvent.click(screen.getByText('Search'));
    await screen.findByText('café');
    change('Search terms', 'else');
    expect(screen.queryByText('café')).toBeNull();
});

test('saves the reviewed meaning matches in ranked order', async () => {
    const history = { push: jest.fn() };
    render(<AdvancedSearch history={history} isAdmin />);
    await screen.findByText('Places');
    change('Search by', 'meaning');
    change('Search terms', 'rest');
    respond({ words: [{ id: 9, word: 'sleep' }, { id: 2, word: 'nap' }] });
    fireEvent.click(screen.getByText('Search'));
    await screen.findByText('sleep,nap');
    change('New album title', 'Quiet');
    respond({ album_id: 42 });
    fireEvent.click(screen.getByText(/Save matches/));
    await waitFor(() => expect(history.push).toHaveBeenCalledWith('/albums/42'));
    expect(JSON.parse(authFetch.mock.calls[2][1].body)).toEqual({ title: 'Quiet', mood_text: 'rest', word_ids: [9, 2] });
});
