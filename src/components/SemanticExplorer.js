import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRotateLeft, faList, faSliders, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Link } from 'react-router-dom';
import { getSemanticGraph } from '../utils/api';
import { loadVocabulary, normalizeWord, readVocabulary, subscribeVocabulary } from '../utils/vocabulary';
import { mergeGraph, removeWord, samePopulation } from './semanticGraph';
import SemanticMap from './SemanticMap';
import WordScroller from './WordScroller';
import './SemanticExplorer.scss';

const messages = {
    400: 'Choose a vocabulary word and between 1 and 50 neighbors.',
    401: 'Sign in to continue exploring.',
    404: 'This word is no longer available.',
    409: 'This word has no semantic connections available yet.',
    503: 'The explorer is temporarily unavailable.'
};

export default function SemanticExplorer({ start }) {
    const vocabulary = useSyncExternalStore(subscribeVocabulary, readVocabulary);
    const [offline, setOffline] = useState(false);
    function load() {
        setOffline(false);
        loadVocabulary().catch(() => setOffline(true));
    }
    useEffect(load, []);
    if (!vocabulary) return offline
        ? <p>Vocabulary unavailable. <button onClick={load}>Retry</button></p>
        : <p role="status">Loading vocabulary…</p>;
    return <Explorer key={vocabulary.revision} vocabulary={vocabulary} start={start} />;
}

function Sheet({ dialog, title, children }) {
    return <dialog ref={dialog} className="explorer-sheet" aria-label={title}
        onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}>
        <div>
            <div className="sheet-heading">
                <h2>{title}</h2>
                <button aria-label={'Close ' + title} onClick={() => dialog.current.close()}>
                    <FontAwesomeIcon icon={faXmark} />
                </button>
            </div>
            {children}
        </div>
    </dialog>;
}

function Explorer({ vocabulary, start }) {
    const [graph, setGraph] = useState(null);
    const [selected, select] = useState(null);
    const [past, setPast] = useState([]);
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(10);
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState(null);
    const [blocked, setBlocked] = useState(new Set());
    const [missing, setMissing] = useState(new Set());
    const pending = useRef(null);
    const timer = useRef();
    const map = useRef();
    const controls = useRef();
    const related = useRef();
    const [media] = useState(() => window.matchMedia?.('(max-width: 800px)'));
    const [mobile, setMobile] = useState(!!media?.matches);
    useEffect(() => {
        const update = () => setMobile(media.matches);
        media?.addEventListener('change', update);
        return () => media?.removeEventListener('change', update);
    }, [media]);
    const lookup = id => vocabulary.words[vocabulary.byId.get(String(id))];
    const word = graph?.nodes.get(selected) || lookup(selected);
    const center = graph?.nodes.get(graph.center);
    const term = normalizeWord(query.trim());
    const matches = term ? vocabulary.words.filter(({ id }, index) =>
        vocabulary.keys[index].startsWith(term) && !missing.has(Number(id))).slice(0, 8) : [];

    function cancel() {
        pending.current?.controller.abort();
        pending.current = null;
        clearTimeout(timer.current);
    }

    async function request(id, mode = 'center', size = limit) {
        if (pending.current?.id === id && pending.current.size === size && pending.current.mode === mode) return;
        if (mode === 'expand' && pending.current) return;
        cancel();
        const controller = new AbortController();
        pending.current = { controller, id, size, mode };
        setBusy(true);
        setFailure(null);
        setQuery('');
        try {
            const result = await getSemanticGraph(id, size, controller.signal);
            if (controller.signal.aborted) return;
            const changed = graph && !samePopulation(graph, result);
            const next = mergeGraph(mode === 'expand' ? graph : null, result);
            if (changed) {
                setPast([]);
                setBlocked(new Set());
                setMissing(new Set());
            } else if (graph && mode !== 'reset') {
                setPast([...past, { graph, selected, limit }]);
            } else if (mode === 'reset') setPast([]);
            setGraph(next);
            select(id);
            setLimit(size);
        } catch ({ status }) {
            if (controller.signal.aborted) return;
            if (status === 404) {
                setMissing(new Set(missing).add(id));
                setGraph(removeWord(graph, id));
                setPast(past.filter(item => !item.graph.nodes.has(id)));
                if (selected === id || graph?.center === id) select(graph?.center === id ? null : graph?.center);
            }
            if (status === 409) {
                setBlocked(new Set(blocked).add(id));
                select(id);
            }
            const error = { id, mode, size, status, retry: !messages[status] };
            setFailure(error);
            if (status === 503) timer.current = setTimeout(() =>
                setFailure({ ...error, retry: true }), 1000 + Math.random() * 400);
        } finally {
            if (!controller.signal.aborted) {
                pending.current = null;
                setBusy(false);
            }
        }
    }

    useEffect(() => {
        if (start) request(/^[1-9]\d*$/.test(start) ? Number(start) : NaN);
        return cancel;
        // The route and vocabulary revision both remount this session.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function back() {
        cancel();
        setBusy(false);
        setFailure(null);
        const last = past[past.length - 1];
        setGraph(last.graph);
        select(last.selected);
        setLimit(last.limit);
        setPast(past.slice(0, -1));
    }

    function choose(id) {
        controls.current?.close();
        setQuery('');
        if (blocked.has(id)) {
            cancel();
            setBusy(false);
            setFailure(null);
            select(id);
        } else request(id);
    }

    const origin = past[0]?.graph.center ?? graph?.center;
    const ranked = graph?.ranks.get(graph.center) || [];
    const primary = new Set(ranked.map(edge => edge.target));
    const extra = graph ? [...graph.nodes.keys()].filter(id => id !== graph.center && !primary.has(id)) : [];

    function wordButton(id) {
        return <button aria-pressed={id === selected} onFocus={() => select(id)}
            onClick={() => { select(id); map.current.focusWord(id); related.current?.close(); }}>{graph.nodes.get(id).word}</button>;
    }

    const filters = <>
        <form role="search" onSubmit={event => {
            event.preventDefault();
            if (matches.length) choose(Number(matches[0].id));
        }} onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }}>
            <input aria-label="Find a starting word" placeholder="Find a word…" type="search"
                value={query} onChange={event => setQuery(event.target.value)} />
            {term && <div className="suggestions">
                {matches.length ? matches.map(item => <button type="button" key={item.id}
                    onClick={() => choose(Number(item.id))}>{item.word}</button>) : 'No matching words'}
            </div>}
        </form>
        <label>Neighbors <select aria-label="Neighbors" value={limit} disabled={busy} onChange={event => {
            const size = Number(event.target.value);
            if (graph) request(graph.center, 'resize', size);
            else setLimit(size);
        }}>{Array.from({ length: 50 }, (_, i) => <option key={i}>{i + 1}</option>)}</select></label>
    </>;
    const list = graph && (
        <div className="ranked">
            Center {wordButton(graph.center)}
            <ol>{ranked.map(edge => <li key={edge.target} value={edge.forward_rank}>
                {wordButton(edge.target)}
            </li>)}</ol>
            {!!extra.length && <><small>From expansions</small>
                <ul>{extra.map(id => <li key={id}>{wordButton(id)}</li>)}</ul></>}
        </div>
    );

    return <main className="semantic">
        <div className="semantic-tools">
            <h1>Semantic Explorer</h1>
            {mobile ? <>
                <button aria-label="Explorer controls" aria-haspopup="dialog" onClick={() => controls.current.showModal()}>
                    <FontAwesomeIcon icon={faSliders} />
                </button>
                <Sheet dialog={controls} title="Explorer controls">
                    {filters}
                    {graph && <div className="sheet-zoom">
                        <button aria-label="Zoom out" onClick={() => map.current.zoomBy(.8)}>−</button>
                        <button aria-label="Zoom in" onClick={() => map.current.zoomBy(1.25)}>+</button>
                        <button onClick={() => map.current.fit()}>Fit graph</button>
                    </div>}
                </Sheet>
            </> : filters}
            {graph && <div className="semantic-history">
                <button aria-label="Back" disabled={!past.length} onClick={back}>
                    {mobile ? <FontAwesomeIcon icon={faArrowLeft} /> : '← Back'}
                </button>
                <button aria-label="Reset" onClick={() => request(origin, 'reset', 10)}>
                    {mobile ? <FontAwesomeIcon icon={faArrowRotateLeft} /> : 'Reset'}
                </button>
            </div>}
        </div>
        {busy && <div role="status" className={graph ? 'semantic-loading' : undefined}>Finding related words…</div>}
        {failure && <div role="alert">{messages[failure.status] || 'Unable to load related words.'}{' '}
            {failure.status === 401 && <Link to="/login">Sign in</Link>}
            {failure.retry && <button onClick={() => request(failure.id, failure.mode, failure.size)}>Retry</button>}
        </div>}
        {!graph && !busy && <section className="start">
            <h2>Choose a starting word</h2>
            {vocabulary.words.filter(item => !missing.has(Number(item.id))).filter((_, i) =>
                i % Math.max(1, Math.floor(vocabulary.words.length / 6)) === 0).slice(0, 6)
                .map(item => <button key={item.id} onClick={() => choose(Number(item.id))}>{item.word}</button>)}
        </section>}
        <div className="semantic-body">
            {graph && <SemanticMap ref={map} graph={graph} selected={selected} select={select} mobile={mobile} />}
            {word && <aside>
                <small>{mobile ? 'Selected word' : 'Selected word · Tap for details'}</small>
                <WordScroller key={selected} listType="explore" pool={[{ ...lookup(selected), ...word,
                    def: word.definition ?? word.def }]} startingNdx={0} />
                {blocked.has(selected) ? (failure?.status !== 409 && <p>{messages[409]}</p>) : <>
                    {selected !== graph?.center && <button disabled={busy} onClick={() => request(selected)}>Recenter</button>}
                    {!graph?.ranks.has(selected) && <button disabled={busy} onClick={() => request(selected, 'expand')}>Expand</button>}
                </>}
                {graph && (mobile ? <>
                    <button className="related-toggle" aria-haspopup="dialog" onClick={() => related.current.showModal()}>
                        <FontAwesomeIcon icon={faList} /> Related words ({graph.nodes.size - 1})
                    </button>
                    <Sheet dialog={related} title={'Neighbors of ' + center.word}>{list}</Sheet>
                </> : <details open>
                    <summary>Neighbors of {center.word}</summary>
                    {list}
                </details>)}
            </aside>}
        </div>
    </main>;
}
