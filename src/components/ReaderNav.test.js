import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route } from 'react-router-dom';
import ReaderNav from './ReaderNav';

test.each([
    ['/', 'Random'], ['/random', 'Random'], ['/browse/abature', 'Browse'],
    ['/albums/42', 'Favorites'], ['/albums', 'Albums'], ['/albums/83', 'Albums']
])('highlights only the current navigation link at %s', (path, label) => {
    render(<MemoryRouter initialEntries={[path]}><ReaderNav favoritesId={42} /></MemoryRouter>);
    const current = screen.getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
});

test('Reader navigation links to the active Favorites album and jumps to Browse', () => {
    render(<MemoryRouter initialEntries={['/random']}>
        <ReaderNav favoritesId={42} />
        <Route path="/browse/:start" render={({ match }) => <p>Browsing {match.params.start}</p>} />
    </MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Favorites' })).toHaveAttribute('href', '/albums/42');
    const search = screen.getByRole('button', { name: 'Search vocabulary' });
    fireEvent.click(search);
    const input = screen.getByRole('textbox', { name: 'Jump to word' });
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(search).toHaveAttribute('aria-expanded', 'false');
    expect(search).toHaveFocus();
    fireEvent.click(search);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '  abature  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(screen.getByText('Browsing abature')).toBeInTheDocument();
});
