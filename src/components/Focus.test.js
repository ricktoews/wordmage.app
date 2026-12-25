import { render, screen, fireEvent } from '@testing-library/react';
import { FocusBar, FocusPin, focusWords, placeFavorites } from './Focus';
import AlbumPool, { nextLayout } from './AlbumPool';

const words = ['one','two','three','four','five','six'].map((word, index) => ({
    id: index + 1, word, def: 'number ' + word, position: index < 3 ? index + 1 : null, is_locked: Number(index === 1)
}));

test('Focus keeps pin order, skips missing words and allows release at capacity', () => {
    const ids = ['3','2','1','5','4'];
    expect(focusWords(words, ['99', ...ids, '6']).map(w => String(w.id))).toEqual(ids);
    const change = jest.fn();
    const { rerender } = render(<FocusPin ids={ids} word={words[5]} onChange={change} />);
    expect(screen.getByRole('button').disabled).toBe(true);
    rerender(<FocusPin ids={ids} word={words[2]} onChange={change} />);
    fireEvent.click(screen.getByRole('button'));
    expect(change).toHaveBeenCalledWith(ids.slice(1), null);
});

test('Rehearse opens a prompt with only the chosen words', () => {
    render(<FocusBar words={words.slice(0, 2)} />);
    fireEvent.click(screen.getByText('Rehearse'));
    expect(screen.getByRole('heading').textContent).toBe('AI Rehearsal Prompt');
    expect(screen.getAllByRole('link').map(link => link.textContent)).toEqual(['ChatGPT', 'Gemini', 'Claude']);
    expect(screen.queryByText('Copy prompt')).toBeNull();
    const text = screen.getByRole('region').textContent;
    expect(text).toContain('two — number two');
    expect(text).not.toContain('three');
    fireEvent.click(screen.getByLabelText('Close prompt'));
    expect(screen.queryByRole('dialog')).toBeNull();
});

test('layout respects locks, prefers fresh words and fills gaps without repeats', () => {
    const layout = nextLayout(words, ['4','5'], 5);
    expect(layout[0].word_id).toBe('6');
    expect(layout[1]).toEqual({ word_id: '2', position: 2 });
    expect(layout.map(w => w.word_id).sort()).toEqual(['1','2','3','6']);
    expect(() => nextLayout(words, [], 1)).toThrow(/Unlock/);
    expect(nextLayout(words, ['1'], 3, false).map(w => w.word_id)).toEqual(['3','2','4']);
});

test('pool edits wait for Apply and support restoration', async () => {
    const save = jest.fn().mockResolvedValue(true);
    const close = jest.fn();
    render(<AlbumPool words={words} excluded={['6']} onClose={close} size={3} onSave={save} />);
    fireEvent.click(screen.getByText(/Pool \(/));
    expect(screen.getByText('Locked').closest('button').disabled).toBe(true);
    fireEvent.click(screen.getByText('one.'));
    fireEvent.click(screen.getByText(/Excluded \(/));
    fireEvent.click(screen.getByText('six.'));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Apply changes'));
    expect(save).toHaveBeenCalledWith(['1'], 3);
    await screen.findByText('Pool (5)');
    expect(close).toHaveBeenCalled();
});

test('each visible pin or release keeps its own slot until it scrolls away', () => {
    const held = new Map([['4', { index: 3 }], ['6', { index: 5 }]]);
    const ids = pins => placeFavorites(words, pins, held).map(w => w.id);
    expect(ids(['4','6'])).toEqual([1,2,3,4,5,6]);
    held.delete('4');
    expect(ids(['4','6'])).toEqual([4,1,2,3,5,6]);
    held.clear();
    expect(ids(['4','6'])).toEqual([4,6,1,2,3,5]);
    held.set('4', { index: 0 });
    expect(ids(['6'])).toEqual([4,6,1,2,3,5]);
    held.clear();
    expect(ids(['6'])).toEqual([6,1,2,3,4,5]);
});
