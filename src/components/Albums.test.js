import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route } from 'react-router-dom';
import Albums from './Albums';
import { authFetch } from '../utils/auth';

jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));

test('album tiles show type, count and three preview words and open the right album', async () => {
    authFetch.mockResolvedValueOnce({ ok: true, json: async () => [
        { id: 1, title: 'Favorites', word_count: 5 },
        { id: 2, title: 'Trees', mood_text: 'In the forest', word_count: 4 },
        { id: 3, title: 'Notes', word_count: 0 }
    ] }).mockResolvedValueOnce({ ok: true, json: async () => ({
        words: ['oak', 'ash', 'elm', 'pine'].map(word => ({ word }))
    }) });
    render(<MemoryRouter initialEntries={['/albums']}>
        <Route exact path="/albums" component={Albums} />
        <Route path="/albums/2">Opened Trees</Route>
    </MemoryRouter>);
    await screen.findByText('oak · ash · elm');
    expect(screen.getByText('Manual · 0 words')).toBeInTheDocument();
    expect(authFetch).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /Thematic · 4 words.*Trees/ }));
    expect(screen.getByText('Opened Trees')).toBeInTheDocument();
});
