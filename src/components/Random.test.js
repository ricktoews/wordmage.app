import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RandomNav from './RandomNav';
import { MemoryRouter, Route } from 'react-router-dom';
import Random from './Random';
import { getRandomPageData } from '../utils/api';

jest.mock('../utils/api', () => ({ getRandomPageData: jest.fn() }));
jest.mock('./WordScroller', () => ({ pool }) => <div>{pool.map(word => <p key={word.id}>{word.word}</p>)}</div>);
jest.mock('./Popup', () => () => null);

test('Random still loads, refreshes and undoes without the discovery button row', async () => {
    localStorage.clear(); sessionStorage.clear();
    getRandomPageData.mockResolvedValueOnce({ words: [{ id: 1, word: 'first selection' }], featured_favorite: { word: 'personal favorite', def: 'A saved favorite.' } })
        .mockResolvedValueOnce({ words: [{ id: 2, word: 'second selection' }] });
    render(<MemoryRouter><Random /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Random');
    expect(await screen.findByText('first selection')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Random words (1)');
    const favorite = screen.getByText('personal favorite');
    expect(favorite.compareDocumentPosition(screen.getByText('first selection')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Discover more words' })).not.toBeInTheDocument();
    expect(screen.queryByText('How this generator works')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh random words' }));
    expect(await screen.findByText('second selection')).toBeInTheDocument();
    expect(screen.queryByText('personal favorite')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo last refresh' }));
    await waitFor(() => expect(screen.getByText('first selection')).toBeInTheDocument());
    expect(screen.getByText('personal favorite')).toBeInTheDocument();
    expect(getRandomPageData).toHaveBeenCalledTimes(2);
});


test('Random navigation links to the active Favorites album and jumps to Browse', () => {
    render(<MemoryRouter initialEntries={['/random']}>
        <RandomNav favoritesId={42} />
        <Route path="/browse/:start" render={({ match }) => <p>Browsing {match.params.start}</p>} />
    </MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Favorites' })).toHaveAttribute('href', '/albums/42');
    const search = screen.getByRole('button', { name: 'Search vocabulary' });
    fireEvent.click(search);
    const input = screen.getByRole('textbox', { name: 'Jump to word' });
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(search).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(search);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  abature  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(screen.getByText('Browsing abature')).toBeInTheDocument();
});
