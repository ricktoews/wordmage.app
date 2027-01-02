import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { authFetch } from '../utils/auth';
import { getSemanticGraph } from '../utils/api';
import SemanticExplorer from './SemanticExplorer';
import { mergeGraph, removeWord } from './semanticGraph';

jest.mock('../utils/auth', () => ({ authFetch: jest.fn() }));
jest.mock('./SemanticMap', () => require('react').forwardRef(({ graph }) => <span>{graph.nodes.size} nodes</span>));
jest.mock('./WordScroller', () => ({ pool }) => <span>{pool[0].def}</span>);
jest.mock('../utils/vocabulary', () => {
    const words = ['caliginous', 'fuscous', 'nubilous', 'murky'].map((word, i) => ({ id: i + 1, word, def: word + ' meaning' }));
    const data = { words, byId: new Map(words.map((w, i) => [String(w.id), i])), keys: words.map(w => w.word) };
    return { readVocabulary: () => data, subscribeVocabulary: () => () => {},
        loadVocabulary: async () => data, normalizeWord: s => s.toLowerCase() };
});

const graph = {
    center_id: 1, snapshot: 's', eligibility: 'e',
    nodes: ['caliginous', 'fuscous', 'nubilous'].map((word, i) => ({ id: i + 1, word, definition: word + ' definition' })),
    edges: [
        { type: 'primary', source: 1, target: 2, forward_rank: 1, reverse_rank: 2 },
        { type: 'primary', source: 1, target: 3, forward_rank: 2, reverse_rank: 3 },
        { type: 'cross', source: 2, target: 3, forward_rank: 5, reverse_rank: 6 }
    ]
};
const expansion = {
    ...graph, center_id: 3, nodes: [graph.nodes[2], graph.nodes[1], { id: 4, word: 'murky' }],
    edges: [{ type: 'primary', source: 3, target: 2, forward_rank: 6, reverse_rank: 5 },
        { type: 'primary', source: 3, target: 4 }]
};
const ok = data => ({ ok: true, json: async () => ({ graph: data }) });
beforeEach(() => authFetch.mockReset());

test('merges directed ranks without duplicating reversed edges, removes hidden words and isolates populations', () => {
    const first = mergeGraph(null, graph);
    const next = mergeGraph(first, expansion);
    expect(next.edges.size).toBe(4);
    expect(next.edges.get('2/3')).toMatchObject({ type: 'primary', forward_rank: 5, reverse_rank: 6 });
    expect(next.ranks.get(3)[0].source).toBe(3);
    expect(first.edges.get('2/3').type).toBe('cross');
    expect(removeWord(next, 2).edges.size).toBe(2);
    for (const key of ['snapshot', 'eligibility']) {
        expect(mergeGraph(first, { ...expansion, [key]: 'new' }).nodes.has(1)).toBe(false);
    }
});

test('loads ten, expands in place, and restores the previous neighborhood', async () => {
    authFetch.mockResolvedValueOnce(ok(graph)).mockResolvedValueOnce(ok(expansion));
    render(<SemanticExplorer start="1" />);
    expect(await screen.findByText('3 nodes')).toBeInTheDocument();
    expect(authFetch.mock.calls[0][0]).toMatch(/semantic-graph\/1\?limit=10$/);
    fireEvent.focus(screen.getByText('nubilous'));
    expect(screen.getByText('nubilous definition')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Expand'));
    expect(await screen.findByText('4 nodes')).toBeInTheDocument();
    fireEvent.click(screen.getByText('← Back'));
    expect(screen.getByText('3 nodes')).toBeInTheDocument();
});

test('superseded requests are aborted and cannot replace newer results', async () => {
    let finish;
    authFetch.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(ok(expansion));
    render(<SemanticExplorer start="1" />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nub' } });
    fireEvent.click(screen.getByText('nubilous'));
    expect(authFetch.mock.calls[0][1].signal.aborted).toBe(true);
    await screen.findByText('Neighbors of nubilous');
    finish(ok(graph));
    await waitFor(() => expect(screen.getByText('Neighbors of nubilous')).toBeInTheDocument());
});

test('handles non-JSON 503 with delayed retry, then keeps the details on 409', async () => {
    authFetch.mockResolvedValueOnce(ok(graph)).mockResolvedValueOnce({ status: 503 }).mockResolvedValueOnce({ status: 409 });
    render(<SemanticExplorer start="1" />);
    fireEvent.focus(await screen.findByText('fuscous'));
    fireEvent.click(screen.getByText('Expand'));
    await screen.findByRole('alert');
    expect(screen.queryByText('Retry')).toBeNull();
    fireEvent.click(await screen.findByText('Retry', {}, { timeout: 2000 }));
    await waitFor(() => expect(screen.queryByText('Expand')).toBeNull());
    expect(screen.getByText('fuscous definition')).toBeInTheDocument();
    expect(screen.getByText('3 nodes')).toBeInTheDocument();
});

test('rejects invalid parameters before fetching', async () => {
    await expect(getSemanticGraph(2147483648, 10)).rejects.toMatchObject({ status: 400 });
    await expect(getSemanticGraph(1, 51)).rejects.toMatchObject({ status: 400 });
    expect(authFetch).not.toHaveBeenCalled();
});

test('mobile sheets preserve the map, select a neighbor and dismiss on search', async () => {
    const previous = window.matchMedia;
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
    try {
        authFetch.mockResolvedValueOnce(ok(graph)).mockResolvedValueOnce(ok(expansion));
        const { container } = render(<SemanticExplorer start="1" />);
        const map = await screen.findByText('3 nodes');
        for (const dialog of container.querySelectorAll('dialog')) {
            dialog.showModal = () => dialog.setAttribute('open', '');
            dialog.close = () => dialog.removeAttribute('open');
        }
        const button = name => screen.getByRole('button', { name });
        expect(button('Back')).toBeDisabled();
        fireEvent.click(button('Related words (2)'));
        fireEvent.focus(button('fuscous'));
        expect(button('fuscous')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('fuscous definition')).toBeInTheDocument();
        fireEvent.click(button('Close Neighbors of caliginous'));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByText('3 nodes')).toBe(map);
        fireEvent.click(button('Explorer controls'));
        expect(button('Zoom in')).toBeEnabled();
        expect(button('Zoom out')).toBeEnabled();
        expect(button('Fit graph')).toBeEnabled();
        fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nub' } });
        fireEvent.click(button('nubilous'));
        expect(screen.queryByRole('dialog')).toBeNull();
        await screen.findByText('nubilous definition');
        fireEvent.click(button('Back'));
        expect(screen.getByText('fuscous definition')).toBeInTheDocument();
    } finally {
        window.matchMedia = previous;
    }
});
