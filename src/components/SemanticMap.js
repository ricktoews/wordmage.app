import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { duration, settle, mix, prepareLayout } from './semanticMotion';
import { samePopulation } from './semanticGraph';

const clamp = scale => Math.max(.08, Math.min(4, scale));

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

export default forwardRef(function SemanticMap({ graph, selected, select, mobile }, ref) {
    const svg = useRef();
    const positions = useRef(new Map());
    const visibleEdges = useRef(new Map());
    const lastGraph = useRef();
    const camera = useRef();
    const manualView = useRef(false);
    const dragged = useRef(new Map());
    const [edges, setEdges] = useState(new Map());
    const pointers = useRef(new Map());
    const [view, setView] = useState({ x: 0, y: 0, k: 1 });
    const [hover, setHover] = useState(null);
    const [points, setPoints] = useState(new Map());

    useLayoutEffect(() => { camera.current = view; }, [view]);

    const fittedView = useCallback((layout, centered = false) => {
        const { width, height } = svg.current.getBoundingClientRect();
        const nodes = [...layout.values()];
        const left = Math.min(...nodes.map(n => n.x - n.width / 2));
        const right = Math.max(...nodes.map(n => n.x + n.width / 2));
        const top = Math.min(...nodes.map(n => n.y)) - 20;
        const bottom = Math.max(...nodes.map(n => n.y)) + 44;
        const w = centered ? 2 * Math.max(-left, right) : right - left;
        const h = centered ? 2 * Math.max(-top, bottom) : bottom - top;
        const k = Math.min(1.35, clamp(Math.min((width - 28) / w, (height - 60) / h)));
        return { x: (width - (centered ? 0 : left + right) * k) / 2,
            y: (height - 36 - (centered ? 0 : top + bottom) * k) / 2, k };
    }, []);

    const fit = useCallback(() => {
        manualView.current = true;
        setView(fittedView(positions.current));
    }, [fittedView]);

    useLayoutEffect(() => {
        const prior = lastGraph.current;
        const previous = positions.current;
        const priorEdges = visibleEdges.current;
        const recenter = samePopulation(prior, graph) && prior.center !== graph.center && previous.has(graph.center);
        const preserve = recenter || (graph.ranks.size > 1 && samePopulation(prior, graph));
        const layout = prepareLayout(graph, preserve ? previous : new Map(), recenter);
        lastGraph.current = graph;
        setHover(null);
        pointers.current.clear();
        dragged.current.clear();
        manualView.current = false;

        function draw(nodes, lines) {
            positions.current = nodes;
            visibleEdges.current = lines;
            setPoints(nodes);
            setEdges(lines);
        }

        const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (!recenter) {
            draw(layout.nodes, layout.edges);
            setView(fittedView(layout.nodes));
            return;
        }

        const from = camera.current;
        const started = performance.now();
        let animation;
        function animate(now) {
            const elapsed = motion.matches ? duration + settle : now - started;
            const { points, lines, progress } = layout.frame(elapsed, priorEdges, dragged.current);
            draw(points, lines);
            if (!manualView.current) {
                const to = fittedView(layout.nodes, true);
                setView({ x: mix(from.x, to.x, progress), y: mix(from.y, to.y, progress),
                    k: mix(from.k, to.k, progress) });
            }
            if (elapsed < duration + settle) animation = requestAnimationFrame(animate);
        }
        animate(started);
        return () => cancelAnimationFrame(animation);
    }, [graph, fittedView]);

    useImperativeHandle(ref, () => ({
        fit, zoomBy,
        focusWord(id) {
            manualView.current = true;
            const point = positions.current.get(id);
            const { width, height } = svg.current.getBoundingClientRect();
            const k = Math.max(view.k, 1);
            setView({ x: width / 2 - point.x * k, y: height / 2 - point.y * k, k });
        }
    }));

    function zoomBy(factor) {
        zoom(factor, { x: svg.current.clientWidth / 2, y: svg.current.clientHeight / 2 });
    }

    function zoom(factor, anchor, destination = anchor) {
        manualView.current = true;
        setView(old => {
            const k = clamp(old.k * factor);
            return { k, x: destination.x - (anchor.x - old.x) * k / old.k,
                y: destination.y - (anchor.y - old.y) * k / old.k };
        });
    }

    useLayoutEffect(() => {
        const element = svg.current;
        const observer = new ResizeObserver(fit);
        observer.observe(element);
        function wheel(event) {
            event.preventDefault();
            const rect = element.getBoundingClientRect();
            zoom(Math.exp(-event.deltaY * .002), { x: event.clientX - rect.left, y: event.clientY - rect.top });
        }
        element.addEventListener('wheel', wheel, { passive: false });
        return () => {
            element.removeEventListener('wheel', wheel);
            observer.disconnect();
        };
    }, [fit]);

    function local(event) {
        const rect = svg.current.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function down(event) {
        if (event.button !== 0) return;
        svg.current.setPointerCapture(event.pointerId);
        const point = local(event);
        pointers.current.set(event.pointerId, { ...point, start: point, id: Number(event.target.closest('[data-node]')?.dataset.node) });
        if (pointers.current.size > 1) pointers.current.forEach(p => { p.id = null; });
        setHover(null);
    }

    function move(event) {
        const old = pointers.current.get(event.pointerId);
        if (!old) return;
        const next = local(event);
        const other = [...pointers.current.values()].find(point => point !== old);
        if (other) {
            zoom(distance(other, next) / Math.max(1, distance(other, old)), other);
        } else if (old.id) {
            if (!old.dragging && distance(old.start, next) < 4) return;
            old.dragging = true;
            manualView.current = true;
            const node = positions.current.get(old.id);
            node.x += (next.x - old.x) / view.k;
            node.y += (next.y - old.y) / view.k;
            dragged.current.set(old.id, node);
            setPoints(new Map(positions.current));
        } else {
            manualView.current = true;
            const dx = next.x - old.x, dy = next.y - old.y;
            setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }));
        }
        Object.assign(old, next);
    }

    // Reserve screen space for the center and selection before placing other labels.
    const priority = id => id === graph.center ? 3 : id === selected ? 2 : id === hover ? 1 : 0;
    const boxes = [];
    const nodes = [...points.values()].sort((a, b) => priority(b.id) - priority(a.id));
    const tooltip = points.get(hover);
    return <div className="sky">
        <svg ref={svg} aria-label="Semantic relationships" onPointerDown={down} onPointerMove={move}
            onPointerCancel={event => pointers.current.delete(event.pointerId)}
            onPointerUp={event => {
                const point = pointers.current.get(event.pointerId);
                if (point?.id && !point.dragging) select(point.id);
                pointers.current.delete(event.pointerId);
            }}>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                {[...edges].map(([key, edge]) => {
                    const a = points.get(edge.source), b = points.get(edge.target);
                    if (!a || !b) return null;
                    const primary = edge.type === 'primary';
                    return <line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                        stroke={primary ? 'var(--accent)' : 'var(--muted)'}
                        strokeWidth={edge.mutual ? 1.6 : .85} vectorEffect="non-scaling-stroke"
                        opacity={edge.opacity} />;
                })}
                {nodes.map(node => {
                    const { id, x, y, word, prominence } = node;
                    const departing = !graph.nodes.has(id);
                    const scale = Math.min(1.3, Math.max(.85, view.k)) / view.k;
                    const box = { x, y, w: node.width * scale, h: 39 * scale };
                    const label = priority(id) || !boxes.some(b =>
                        Math.abs(x - b.x) * 2 < box.w + b.w && Math.abs(y - b.y) < box.h);
                    if (label && node.opacity > .25) boxes.push(box);
                    return <g key={id} data-node={id} opacity={node.opacity}
                        pointerEvents={departing || node.opacity < .2 ? 'none' : undefined} transform={`translate(${x} ${y}) scale(${scale})`}
                        onPointerEnter={e => { if (!e.buttons && e.pointerType !== 'touch') setHover(id); }}
                        onPointerLeave={() => setHover(null)}>
                        <circle r={12 + 5 * prominence} fill="var(--accent)" opacity={id === selected ? .16 : 0} />
                        <circle r={4.5 + 3.5 * prominence} fill={priority(id) ? 'var(--accent)' : 'var(--heading)'} />
                        <text opacity={label ? 1 : 0} pointerEvents={label ? undefined : 'none'}
                            y={24 + 12 * prominence} textAnchor="middle" fontSize={16 + 8 * prominence}
                            fontWeight={priority(id) ? 700 : 400}>{word}</text>
                    </g>;
                }).reverse()}
            </g>
        </svg>
        {tooltip && <div className="hint"><strong>{tooltip.word}</strong> {tooltip.definition}</div>}
        {!mobile && <div className="zoom">
            {[['−', .8, 'Zoom out'], ['+', 1.25, 'Zoom in']].map(([title, factor, name]) =>
                <button key={name} aria-label={name} onClick={() => zoomBy(factor)}>{title}</button>)}
            <button onClick={fit}>Fit</button>
        </div>}
    </div>;
});
