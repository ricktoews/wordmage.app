import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route } from 'react-router-dom';
import UnscrambleGame from './UnscrambleGame';
import { getWordsPage } from '../utils/api';
import { authFetch } from '../utils/auth';
import WordsInterface from '../utils/words-interface';

jest.mock('../utils/api', () => ({ getWordsPage: jest.fn() }));
jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));
jest.mock('./Scramble', () => ({ word }) => <div>{word}</div>);

function openGame(path) {
    render(<MemoryRouter initialEntries={[path]}>
        <Route exact path="/unscramble/:word?" component={UnscrambleGame} />
    </MemoryRouter>);
}

test('shared word loads its primary database definition', async () => {
    getWordsPage.mockResolvedValueOnce({ words: [{ id: 5, word: 'abature', def: 'Stag tracks' }] });
    openGame('/unscramble/abature');
    expect(await screen.findByText('Stag tracks')).toBeInTheDocument();
    expect(getWordsPage).toHaveBeenCalledWith({ starts_with: 'abature', limit: 1 });
    expect(screen.queryByTitle('Another')).toBeNull();
});

test('missing shared word never starts the next alphabetical entry', async () => {
    getWordsPage.mockResolvedValueOnce({ words: [{ word: 'abature', def: 'Stag tracks' }] });
    openGame('/unscramble/aaa');
    expect(await screen.findByText('This word is unavailable.')).toBeInTheDocument();
});

test('ordinary games still use the Favorites queue', async () => {
    WordsInterface.setAlbumIds({ Favorites: 42 });
    authFetch.mockResolvedValueOnce({ json: async () => [{ word: 'azure', definition: 'Sky blue' }] });
    openGame('/unscramble');
    expect(await screen.findByText('Sky blue')).toBeInTheDocument();
    expect(authFetch).toHaveBeenCalledWith(expect.stringMatching(/albums\/42\/unscramble-queue$/));
    expect(screen.getByTitle('Another')).toBeInTheDocument();
});
