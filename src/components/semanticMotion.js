import { forceSimulation, forceLink, forceManyBody, forceCollide } from 'd3-force';

export const duration = 780;
export const settle = 320;
export const mix = (a, b, t) => a + (b - a) * t;
function ease(value) {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
}

export function prepareLayout(graph, previous, recenter) {
    const nodes = new Map();
    const anchor = previous.get(graph.center);
    for (const node of graph.nodes.values()) {
        const old = previous.get(node.id);
        const prominence = Number(node.id === graph.center);
        const point = { ...node, prominence, opacity: 1, width: node.word.length * (8 + 5 * prominence) + 20 };
        if (recenter) {
            // Give incoming words distinct starting directions, even for a dense neighborhood.
            const angle = nodes.size * 2.399963;
            point.x = old?.x ?? anchor.x + 18 * Math.cos(angle);
            point.y = old?.y ?? anchor.y + 18 * Math.sin(angle);
            if (prominence) Object.assign(point, { fx: 0, fy: 0 });
        } else if (old) Object.assign(point, { x: old.x, y: old.y, fx: old.x, fy: old.y });
        else if (prominence) Object.assign(point, { fx: 0, fy: 0 });
        nodes.set(node.id, point);
    }
    const edges = new Map();
    for (const [key, edge] of graph.edges) {
        edges.set(key, { ...edge, opacity: (edge.type === 'primary' ? .38 : .2) * (.7 + edge.similarity * .3) });
    }
    // Keep separate display and physics coordinates so the high-energy first
    // ticks never move a surviving word abruptly on screen.
    const starts = new Map([...nodes].map(([id, node]) =>
        [id, previous.get(id) ?? { ...node, opacity: 0 }]));
    const links = [...graph.edges.values()].map(edge => ({ ...edge }));
    const simulation = forceSimulation([...nodes.values()])
        .force('links', forceLink(links).id(node => node.id)
            .distance(edge => 210 - 90 * edge.similarity)
            .strength(edge => edge.type === 'primary' ? .42 : .12))
        .force('charge', forceManyBody().strength(-650))
        .force('spacing', forceCollide(node => node.width / 2 + 8).iterations(2))
        .stop();
    let ticks = recenter ? 50 : 110;
    simulation.tick(ticks);

    function frame(elapsed, priorEdges, dragged) {
        const t = ease(elapsed / duration);
        const fade = 1 - ease(elapsed / (duration * .72));
        const entering = ease((elapsed - 100) / 560);
        const targetTicks = 50 + Math.floor(110 * Math.min(1, elapsed / (duration + settle)));
        if (targetTicks > ticks) simulation.tick(targetTicks - ticks);
        ticks = targetTicks;
        const points = new Map();
        const lines = new Map();
        for (const [id, node] of nodes) {
            const start = starts.get(id);
            const held = dragged.get(id);
            points.set(id, {
                ...node,
                x: held?.x ?? mix(start.x, node.x, t),
                y: held?.y ?? mix(start.y, node.y, t),
                prominence: mix(start.prominence, node.prominence, t),
                opacity: mix(start.opacity, 1, entering)
            });
        }
        for (const [key, edge] of edges) {
            const old = priorEdges.get(key);
            lines.set(key, { ...edge, opacity: mix(old?.opacity ?? 0, edge.opacity, old ? t : entering) });
        }
        if (fade > 0) {
            for (const [id, node] of previous) {
                if (!nodes.has(id)) points.set(id, { ...node, opacity: node.opacity * fade });
            }
            for (const [key, edge] of priorEdges) {
                if (!edges.has(key)) lines.set(key, { ...edge, opacity: edge.opacity * fade });
            }
        }
        return { points, lines, progress: t };
    }
    return { nodes, edges, frame };
}
