export function samePopulation(previous, next) {
    return previous?.snapshot === next.snapshot && previous.eligibility === next.eligibility;
}

export function mergeGraph(previous, graph) {
    const base = samePopulation(previous, graph) ? previous : null;
    const nodes = new Map(base?.nodes);
    const edges = new Map(base?.edges);
    const ranks = new Map(base?.ranks);
    for (const { id, word, definition } of graph.nodes) nodes.set(id, { id, word, definition });
    ranks.set(graph.center_id, graph.edges.filter(edge => edge.type === 'primary'));
    for (const edge of graph.edges) {
        const { source, target, forward_rank, reverse_rank } = edge;
        const link = source < target ? edge : {
            ...edge, source: target, target: source, forward_rank: reverse_rank, reverse_rank: forward_rank
        };
        const key = link.source + '/' + link.target;
        if (link.type === 'primary' || edges.get(key)?.type !== 'primary') edges.set(key, link);
    }
    return {
        center: base?.center ?? graph.center_id, snapshot: graph.snapshot,
        eligibility: graph.eligibility, nodes, edges, ranks
    };
}

export function removeWord(graph, id) {
    if (!graph?.nodes.has(id)) return graph;
    if (graph.center === id) return null;
    const keep = edge => edge.source !== id && edge.target !== id;
    const nodes = new Map(graph.nodes);
    nodes.delete(id);
    const ranks = new Map(graph.ranks);
    ranks.delete(id);
    ranks.forEach((links, key) => ranks.set(key, links.filter(keep)));
    return { ...graph, nodes, ranks, edges: new Map([...graph.edges].filter(([, edge]) => keep(edge))) };
}
