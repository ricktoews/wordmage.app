import { render, screen, fireEvent } from '@testing-library/react';
import PopupWordPrompt from './PopupWordPrompt';
import { copyTextToClipboard } from '../utils/page-download';

jest.mock('../utils/page-download', () => ({ copyTextToClipboard: jest.fn() }));

beforeEach(() => {
    localStorage.removeItem('wordmage.promptTopics.v1');
    copyTextToClipboard.mockReset().mockResolvedValue(true);
});

const open = (word = 'susurrus') => render(<PopupWordPrompt wordObj={{ word, def: 'A whispering sound' }} />);
const topic = name => screen.getByRole('checkbox', { name });
const copy = () => fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));

test('only examples start checked and the full prompt includes the definition and source guidance', async () => {
    open();
    expect(screen.getAllByRole('checkbox').map(input => input.parentElement.textContent)).toEqual([
        'Dictionary entry', 'Etymology', 'Usage examples', 'Usage notes', 'Pronunciation', 'Historical usage', 'Related words'
    ]);
    expect(screen.getAllByRole('checkbox', { checked: true })).toEqual([topic('Usage examples')]);
    copy();
    await screen.findByText('Prompt copied.');
    const prompt = copyTextToClipboard.mock.calls[0][0];
    expect(prompt).toContain('“susurrus”');
    expect(prompt).toContain('A whispering sound');
    expect(prompt).toContain('three original, natural example sentences');
    expect(prompt).toContain('Never invent sources or quotations.');
    expect(prompt).not.toContain('IPA');
});

test('remembers topics across words and clears feedback when selections change', async () => {
    const first = open();
    for (const name of ['Usage examples', 'Historical usage', 'Related words']) fireEvent.click(topic(name));
    first.unmount();
    open('murmur');
    expect(topic('Historical usage')).toBeChecked();
    expect(topic('Related words')).toBeChecked();
    expect(topic('Usage examples')).not.toBeChecked();
    copy();
    await screen.findByText('Prompt copied.');
    const prompt = copyTextToClipboard.mock.calls[0][0];
    expect(prompt).toContain('authentic quotations');
    expect(prompt).toContain('cognates');
    expect(prompt).not.toContain('example sentences');
    fireEvent.click(topic('Etymology'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
});

test('provider links copy on click without putting the prompt in the URL, including on mobile', async () => {
    const agent = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Mobile');
    try {
        open();
        fireEvent.click(screen.getByText('Etymology'));
        fireEvent.click(topic('Usage examples'));
        expect(topic('Etymology')).toBeChecked();
        for (const [name, href] of [['ChatGPT', 'https://chatgpt.com/'], ['Gemini', 'https://gemini.google.com/'], ['Claude', 'https://claude.ai/']]) {
            const link = screen.getByRole('link', { name: 'Copy prompt and open ' + name });
            expect(link).toHaveAttribute('target', '_blank');
            expect(link).toHaveAttribute('href', href);
            link.addEventListener('click', event => event.preventDefault());
            fireEvent.click(link);
            await screen.findByText('Prompt copied. Paste it into ' + name + '.');
        }
        copy();
        await screen.findByText('Prompt copied.');
        expect(copyTextToClipboard).toHaveBeenCalledTimes(4);
        for (const [prompt] of copyTextToClipboard.mock.calls) {
            expect(prompt).toContain('Trace the roots');
            expect(prompt).not.toContain('example sentences');
        }
    } finally {
        agent.mockRestore();
    }
});

test('selects the full prompt for manual copying if clipboard access fails', async () => {
    copyTextToClipboard.mockRejectedValue(new Error('Denied'));
    open();
    copy();
    const text = await screen.findByRole('textbox', { name: 'Prompt for manual copying' });
    expect(text.value).toBe(copyTextToClipboard.mock.calls[0][0]);
    expect(text.selectionStart).toBe(0);
    expect(text.selectionEnd).toBe(text.value.length);
    expect(screen.getByRole('status')).toHaveTextContent('Could not copy automatically');
});
