import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import PopupWordPrompt from './PopupWordPrompt';

export const focusLimit = 5;

export function focusWords(words, ids) {
    const byId = new Map(words.map(word => [String(word.id), word]));
    return ids.map(id => byId.get(id)).filter(Boolean).slice(0, focusLimit);
}

function PinIcon({ pinned = false, size = 20 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6"
            fill={pinned ? 'currentColor' : 'none'} strokeLinejoin="round" aria-hidden="true">
            <path d="M7 3H17L15 6V11L19 15H5L9 11V6Z M12 15V22" />
        </svg>
    );
}

export function FocusPin({ word, ids, onChange }) {
    const id = String(word.id);
    const pinned = ids.includes(id);
    const full = !pinned && ids.length >= focusLimit;
    const label = pinned ? 'Release ' + word.word + ' from Focus' : 'Pin ' + word.word + ' to Focus';
    return <button type="button" className="reader-lock focus-pin" aria-label={label}
        title={full ? 'Release a pin to choose another word.' : label}
        aria-pressed={pinned} disabled={full}
        onClick={event => onChange(pinned ? ids.filter(item => item !== id) : [...ids, id],
            event.currentTarget.closest('.word-item-container'))}>
        <PinIcon pinned={pinned} />
    </button>;
}

export function rehearsalPrompt(words) {
    return [
        'Quiz me on each Focus word below, one question at a time, in random order. Alternate between asking for a definition, giving a definition for reverse recall, and asking for an original sentence. Wait for my response before revealing the answer. Offer progressive letter hints on request for reverse recall. Evaluate meaning and usage, allow for speech-to-text errors, and finish with a short review of what to practice.',
        words.map(w => w.word + ' — ' + (w.def || w.definition || '')).join('\n')
    ].join('\n\n');
}

export function FocusBar({ words }) {
    const [help, setHelp] = useState(false);
    const [open, setOpen] = useState(false);
    const dialog = useRef(null);
    const trigger = useRef(null);
    useLayoutEffect(() => {
        if (!open) return;
        const element = dialog.current;
        const button = trigger.current;
        if (element.showModal) element.showModal();
        else element.setAttribute('open', '');
        return () => {
            element.close?.();
            button?.focus({ preventScroll: true });
        };
    }, [open]);
    return <div className="focus-bar">
        <button aria-expanded={help} title="Pin up to five words for practice." onClick={() => setHelp(!help)}>
            <PinIcon size={17} />Focus ({words.length}/{focusLimit})
        </button>
        <button className="rehearse" ref={trigger} disabled={!words.length} onClick={() => setOpen(true)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 4Q10 11 17 12Q10 13 9 21Q8 13 1 12Q8 11 9 4ZM18 2v6m-3-3h6m-2 11v4m-2-2h4" />
            </svg>
            Rehearse
        </button>
        {help && <small>Pin up to five favorites on this device. Release a pin to make room for another word.</small>}
        {open && createPortal(<dialog className="word-detail asking rehearsal" ref={dialog} aria-label="AI Rehearsal Prompt"
            onCancel={() => setOpen(false)} onClick={event => {
                if (event.target === event.currentTarget) setOpen(false);
            }}>
            <PopupWordPrompt rehearsal={rehearsalPrompt(words)} onClose={() => setOpen(false)} />
        </dialog>, document.body)}
    </div>;
}

// Keep each toggled word in its slot until it leaves the reading area.
export function placeFavorites(words, pins, held) {
    const free = words.filter(w => !held.has(String(w.id)));
    const first = focusWords(free, pins);
    const ordered = first.concat(free.filter(w => !first.includes(w)));
    const fixed = words.filter(w => held.has(String(w.id)));
    const slot = w => held.get(String(w.id)).index;
    fixed.sort((a, b) => slot(a) - slot(b)).forEach(w => ordered.splice(slot(w), 0, w));
    return ordered;
}

export function useFocusOrder(words, pins, enabled) {
    const [held, setHeld] = useState(new Map());
    const anchor = useRef(null);
    const ordered = useMemo(() => enabled ? placeFavorites(words, pins, held) : words,
        [words, pins, held, enabled]);

    useLayoutEffect(() => {
        if (!held.size) return;
        function settle() {
            const top = document.querySelector('.site-masthead')?.getBoundingClientRect().bottom || 0;
            const remaining = new Map(held);
            let grid;
            for (const [id, { row }] of held) {
                const rect = row.getBoundingClientRect();
                if (row.isConnected && rect.bottom > top && rect.top < window.innerHeight) continue;
                remaining.delete(id);
                grid = row.parentElement;
            }
            if (remaining.size === held.size) return;
            const row = grid && Array.from(grid.children).find(el =>
                el.classList.contains('word-item-container') && el.getBoundingClientRect().bottom > top);
            if (row) anchor.current = { row, top: row.getBoundingClientRect().top, active: document.activeElement };
            setHeld(remaining);
        }
        window.addEventListener('scroll', settle, { passive: true });
        window.addEventListener('resize', settle);
        return () => {
            window.removeEventListener('scroll', settle);
            window.removeEventListener('resize', settle);
        };
    }, [held]);

    function hold(word, row) {
        const index = ordered.indexOf(word);
        if (row && index >= 0) setHeld(prev => new Map(prev).set(String(word.id), { row, index }));
    }
    return { ordered, hold, anchor, clear: () => setHeld(new Map()) };
}
