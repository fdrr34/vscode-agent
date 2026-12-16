import fs from 'node:fs/promises';
import path from 'node:path';
import type { GraphifyConfig, GraphifyStatus } from '../../shared/protocol';

export interface GraphNode { id: string; label: string; type: string; file?: string; community?: string; description?: string; raw: Record<string, unknown>; }
export interface GraphEdge { source: string; target: string; relation: string; confidence?: string; weight?: number; }
interface ParsedGraph { nodesById: Map<string, GraphNode>; outgoing: Map<string, GraphEdge[]>; incoming: Map<string, GraphEdge[]>; communities: Map<string, string[]>; degreeById: Map<string, number>; reportMarkdown: string; edgeCount: number; }

export class GraphifyService {
  private graph: ParsedGraph | null = null;
  private status: GraphifyStatus = { available: false, graphPath: 'graphify-out/graph.json', hasReport: false, nodeCount: 0, edgeCount: 0, communityCount: 0, topHubs: [] };

  public getStatus(): GraphifyStatus { return this.status; }

  public async reload(workspaceRoot: string, config: GraphifyConfig): Promise<GraphifyStatus> {
    const relPath = (config.graphPath || 'graphify-out/graph.json').trim();
    this.status = { available: false, graphPath: relPath, hasReport: false, nodeCount: 0, edgeCount: 0, communityCount: 0, topHubs: [] };
    this.graph = null;
    if (!workspaceRoot || !config.enabled) return this.status;

    const absGraphPath = path.resolve(workspaceRoot, relPath);
    if (!absGraphPath.startsWith(workspaceRoot)) { this.status.error = 'Graphify path must remain inside workspace.'; return this.status; }

    let rawJsonText: string;
    try { rawJsonText = await fs.readFile(absGraphPath, 'utf-8'); } catch { return this.status; }
    const reportMarkdown = await fs.readFile(path.join(path.dirname(absGraphPath), 'GRAPH_REPORT.md'), 'utf-8').catch(() => '');

    try {
      const parsed = JSON.parse(rawJsonText) as Record<string, unknown>;
      const rawNodes = Array.isArray(parsed.nodes) ? (parsed.nodes as Array<Record<string, unknown>>) : [];
      const rawLinks = Array.isArray(parsed.links) ? (parsed.links as Array<Record<string, unknown>>) : Array.isArray(parsed.edges) ? (parsed.edges as Array<Record<string, unknown>>) : [];

      const nodesById = new Map<string, GraphNode>();
      const outgoing = new Map<string, GraphEdge[]>();
      const incoming = new Map<string, GraphEdge[]>();
      const communities = new Map<string, string[]>();
      const degreeById = new Map<string, number>();

      for (const item of rawNodes) {
        const id = String(item.id ?? item.name ?? '').trim();
        if (!id) continue;
        const label = String(item.label ?? item.name ?? item.title ?? id).trim();
        const type = String(item.type ?? item.kind ?? item.file_type ?? 'node').trim();
        const fileVal = item.source_file ?? item.file ?? item.path ?? item.filepath;
        const file = typeof fileVal === 'string' && fileVal.trim() ? fileVal.trim() : undefined;
        const commVal = item.community ?? item.cluster ?? item.community_id;
        const community = commVal !== undefined && commVal !== null && String(commVal).trim() !== '' ? String(commVal).trim() : undefined;
        const descVal = item.description ?? item.summary ?? item.docstring;
        const description = typeof descVal === 'string' && descVal.trim() ? descVal.trim().slice(0, 300) : undefined;
        nodesById.set(id, { id, label, type, file, community, description, raw: item });
        degreeById.set(id, 0);
        if (community) { const arr = communities.get(community) ?? []; arr.push(id); communities.set(community, arr); }
      }

      let validEdges = 0;
      for (const link of rawLinks) {
        const src = String(link.source ?? link.from ?? '').trim();
        const tgt = String(link.target ?? link.to ?? '').trim();
        if (!src || !tgt) continue;
        const edge: GraphEdge = { source: src, target: tgt, relation: String(link.relation ?? link.label ?? link.type ?? 'related_to').trim(), confidence: typeof link.confidence === 'string' ? link.confidence : undefined, weight: typeof link.weight === 'number' ? link.weight : undefined };
        const o = outgoing.get(src) ?? []; o.push(edge); outgoing.set(src, o);
        const i = incoming.get(tgt) ?? []; i.push(edge); incoming.set(tgt, i);
        degreeById.set(src, (degreeById.get(src) ?? 0) + 1);
        degreeById.set(tgt, (degreeById.get(tgt) ?? 0) + 1);
        validEdges++;
      }

      const topHubs = Array.from(nodesById.values())
        .map((n) => ({ id: n.id, label: n.label, degree: degreeById.get(n.id) ?? 0, file: n.file }))
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 12);

      this.graph = { nodesById, outgoing, incoming, communities, degreeById, reportMarkdown, edgeCount: validEdges };
      this.status = { available: true, graphPath: relPath, hasReport: reportMarkdown.trim().length > 0, nodeCount: nodesById.size, edgeCount: validEdges, communityCount: communities.size, topHubs, lastLoadedAt: Date.now() };
    } catch (err) {
      this.status.error = `Failed to parse ${relPath}: ${(err as Error).message}`;
    }
    return this.status;
  }

  public buildSystemPromptSummary(): string {
    if (!this.graph || !this.status.available) return '';
    const hubLines = this.status.topHubs.slice(0, 8).map((h) => `- ${h.label} (id: ${h.id}, deg: ${h.degree}${h.file ? `, file: ${h.file}` : ''})`).join('\n');
    return [
      `## Graphify Codebase Knowledge Graph (${this.status.graphPath})`,
      `Graph loaded: ${this.status.nodeCount} nodes, ${this.status.edgeCount} edges, ${this.status.communityCount} communities.`,
      'Use `graphify_overview` and `graphify_query` BEFORE grepping blindly across large folders to understand module topology and dependencies.',
      hubLines ? `Top Hub Nodes:\n${hubLines}` : '',
    ].filter(Boolean).join('\n');
  }

  public getOverview(maxHubs = 15, maxCommunities = 15): string {
    if (!this.graph || !this.status.available) return `Graphify graph is not loaded (${this.status.graphPath}).`;
    const lines: string[] = [
      `Graphify Overview (${this.status.graphPath})`,
      `Nodes: ${this.status.nodeCount} | Edges: ${this.status.edgeCount} | Communities: ${this.status.communityCount}`,
      '', 'Top Hub / God Nodes:',
    ];
    for (const h of Array.from(this.graph.nodesById.values()).map((n) => ({ node: n, degree: this.graph!.degreeById.get(n.id) ?? 0 })).sort((a, b) => b.degree - a.degree).slice(0, maxHubs)) {
      lines.push(`- [${h.node.type}] ${h.node.label} (id="${h.node.id}", deg=${h.degree}${h.node.community ? `, comm=${h.node.community}` : ''}${h.node.file ? `, file=${h.node.file}` : ''})`);
    }
    if (this.graph.communities.size) {
      lines.push('', 'Largest Communities:');
      for (const [cid, nids] of Array.from(this.graph.communities.entries()).sort((a, b) => b[1].length - a[1].length).slice(0, maxCommunities)) {
        lines.push(`- Community ${cid} (${nids.length} nodes): ${nids.slice(0, 5).map((id) => this.graph!.nodesById.get(id)?.label ?? id).join(', ')}`);
      }
    }
    if (this.graph.reportMarkdown) lines.push('', '--- GRAPH_REPORT.md excerpt ---', this.graph.reportMarkdown.slice(0, 3500));
    return lines.join('\n');
  }

  public queryGraph(params: { query: string; depth?: number; maxNodes?: number; community?: string }): string {
    if (!this.graph || !this.status.available) return `Graphify graph is not loaded (${this.status.graphPath}).`;
    const q = params.query.trim().toLowerCase();
    const depth = Math.min(3, Math.max(1, params.depth ?? 1));
    const maxNodes = Math.min(60, Math.max(5, params.maxNodes ?? 25));

    let seeds: GraphNode[] = params.community
      ? (this.graph.communities.get(params.community) ?? []).map((id) => this.graph!.nodesById.get(id)).filter((n): n is GraphNode => Boolean(n))
      : [];
    if (q) {
      const pool = seeds.length ? seeds : Array.from(this.graph.nodesById.values());
      seeds = pool
        .map((n) => {
          let score = 0;
          if (n.id.toLowerCase() === q || n.label.toLowerCase() === q) score += 100;
          else if (n.label.toLowerCase().includes(q)) score += 50;
          if (n.id.toLowerCase().includes(q)) score += 30;
          if (n.file?.toLowerCase().includes(q)) score += 40;
          if (n.description?.toLowerCase().includes(q)) score += 15;
          return { node: n, score, deg: this.graph!.degreeById.get(n.id) ?? 0 };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || b.deg - a.deg)
        .slice(0, 12)
        .map((x) => x.node);
    }
    if (!seeds.length) return `No nodes matched "${params.query}" in ${this.status.graphPath}.`;

    const visited = new Set<string>(seeds.map((s) => s.id));
    const frontier: Array<{ id: string; hop: number }> = seeds.map((s) => ({ id: s.id, hop: 0 }));
    const collectedEdges: GraphEdge[] = [];
    const seenEdges = new Set<string>();

    while (frontier.length && visited.size < maxNodes) {
      const cur = frontier.shift()!;
      if (cur.hop >= depth) continue;
      for (const e of [...(this.graph.outgoing.get(cur.id) ?? []), ...(this.graph.incoming.get(cur.id) ?? [])]) {
        const key = `${e.source}|${e.relation}|${e.target}`;
        if (!seenEdges.has(key)) { seenEdges.add(key); collectedEdges.push(e); }
        const nb = e.source === cur.id ? e.target : e.source;
        if (!visited.has(nb) && visited.size < maxNodes) { visited.add(nb); frontier.push({ id: nb, hop: cur.hop + 1 }); }
      }
    }

    const lines: string[] = [`Graphify Query: "${params.query || `community:${params.community}`}" (depth=${depth}, nodes=${visited.size})`, '', 'Nodes:'];
    const files = new Set<string>();
    for (const id of visited) {
      const n = this.graph.nodesById.get(id);
      if (!n) { lines.push(`- ${id}`); continue; }
      if (n.file) files.add(n.file);
      lines.push(`- [${n.type}] ${n.label} (id="${n.id}", deg=${this.graph.degreeById.get(id) ?? 0}${n.community ? `, comm=${n.community}` : ''}${n.file ? `, file=${n.file}` : ''})${n.description ? ` — ${n.description}` : ''}`);
    }
    if (collectedEdges.length) {
      lines.push('', 'Relationships:');
      for (const e of collectedEdges.slice(0, 80)) {
        lines.push(`- ${this.graph.nodesById.get(e.source)?.label ?? e.source} --(${e.relation}${e.confidence ? ` [${e.confidence}]` : ''})--> ${this.graph.nodesById.get(e.target)?.label ?? e.target}`);
      }
    }
    if (files.size) lines.push('', `Related Files (${files.size}):`, ...Array.from(files).map((f) => `- ${f}`));
    return lines.join('\n');
  }
}
