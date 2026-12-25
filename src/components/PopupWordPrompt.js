import { useLayoutEffect, useRef, useState } from 'react';
import { copyTextToClipboard } from '../utils/page-download';
import DetailHeading from './DetailHeading';

const storageKey = 'wordmage.promptTopics.v1';
const topics = [
    ['entry', 'Dictionary entry', 'Give the part of speech and main senses. Identify which sense fits the supplied definition, if any.'],
    ['roots', 'Etymology', 'Trace the roots and development of the meaning. Separate documented origins from conjecture.'],
    ['examples', 'Usage examples', 'Write three original, natural example sentences with enough context to infer the meaning.'],
    ['notes', 'Usage notes', 'Describe register, rarity, historical or regional limits, synonyms and easily confused words.'],
    ['sound', 'Pronunciation', 'Give IPA and a plain-English pronunciation with stress marked. Include documented regional variants and pronounce it aloud if supported.'],
    ['history', 'Historical usage', 'Find brief, authentic quotations from published works. Give author, title, date and a verifiable source for each. Omit quotations you cannot verify.'],
    ['related', 'Related words', 'Explain cognates, derivatives and other etymological relatives. Point out misleading resemblances where relevant.']
];
const providers = [
    ['ChatGPT', 'https://chatgpt.com/'],
    ['Gemini', 'https://gemini.google.com/'],
    ['Claude', 'https://claude.ai/']
];

function initialTopics() {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (Array.isArray(saved)) return saved;
    } catch {
        // Storage may be unavailable in private browsing.
    }
    return ['examples'];
}

function buildPrompt(wordObj, selected) {
    const lines = [`Help me understand the word “${wordObj.word}”.`];
    const definition = (wordObj.def || wordObj.definition)?.trim();
    if (definition) lines.push(`The definition I have is “${definition}”\nPlease check it independently and flag any inaccuracies.`);
    const requests = topics.filter(([id]) => selected.includes(id)).map(([, , text]) => '- ' + text);
    if (requests.length) lines.push('Please include the following.\n' + requests.join('\n'));
    lines.push('Keep the answer clear and concise. Distinguish established facts from uncertain or disputed claims. Say when you cannot verify a detail. Cite reliable dictionary or etymology sources when available. Never invent sources or quotations.');
    return lines.join('\n\n');
}

export default function PopupWordPrompt({ wordObj, onBack, onClose, rehearsal }) {
    const [selected, setSelected] = useState(initialTopics);
    const [status, setStatus] = useState('');
    const [manual, setManual] = useState('');
    const manualRef = useRef(null);
    const backRef = useRef(null);
    const request = useRef(0);

    useLayoutEffect(() => {
        backRef.current?.focus({ preventScroll: true });
    }, []);

    useLayoutEffect(() => {
        if (manual) {
            manualRef.current.focus({ preventScroll: true });
            manualRef.current.select();
        }
    }, [manual]);

    function toggle(id) {
        const next = selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
        setSelected(next);
        request.current++;
        setStatus('');
        setManual('');
        try {
            localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
            // Keep the current selection usable even without storage.
        }
    }

    async function copy(provider) {
        const current = ++request.current;
        const prompt = rehearsal || buildPrompt(wordObj, selected);
        let copied = false;
        try {
            copied = await copyTextToClipboard(prompt);
        } catch {
            // Offer the exact prompt for manual copying below.
        }
        if (current !== request.current) return;
        setManual(copied ? '' : prompt);
        if (!copied) {
            setStatus('Could not copy automatically. Copy the selected prompt manually.');
        } else {
            setStatus(provider ? `Prompt copied. Paste it into ${provider}.` : 'Prompt copied.');
        }
    }

    return <article className="ask-panel">
        <div className="ask-bar">
            {!rehearsal && <button ref={backRef} aria-label="Back to word details" onClick={onBack}>‹ Back</button>}
            {rehearsal ? <h2>AI Rehearsal Prompt</h2> : <small>Ask AI</small>}
            <button className="ask-close" aria-label="Close prompt" onClick={onClose}>×</button>
        </div>
        {rehearsal ?
            <div className="ask-topics rehearsal-text" tabIndex={0} role="region" aria-label="Rehearsal text">{rehearsal}</div>
        : <>
        <DetailHeading word={wordObj.word} />
        <div className="ask-topics" role="group" aria-label="Prompt topics">
            {topics.map(([id, name]) => <label key={id}>
                <input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} />
                <span>{name}</span>
            </label>)}
        </div>
        </>}
        <div className="ask-providers">
            {providers.map(([name, url]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer"
                title={'Copy prompt and open ' + name} aria-label={'Copy prompt and open ' + name}
                onClick={() => copy(name)}>
                {name}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <path d="M6 18L18 6M6 6H18V18" />
                </svg>
            </a>)}
        </div>
        {(!rehearsal || status) && <div className="ask-copy">
            {!rehearsal && <button onClick={() => copy()}>Copy prompt</button>}
            <span role="status">{status}</span>
        </div>}
        {manual && <textarea ref={manualRef} aria-label="Prompt for manual copying" readOnly value={manual} />}
    </article>;
}
