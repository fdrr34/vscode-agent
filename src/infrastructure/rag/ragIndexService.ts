import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ISecretStore } from '../../domain/interfaces';
import type { RagChunkReference, RagConfig, RagIndexStatus } from '../../shared/protocol';
import type { IgnoreService } from '../safety/ignoreService';

interface IndexedChunk {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  symbol?: string;
  language: string;
  content: string;
  termFreq: Record<string, number>;
  tokenCount: number;
  vector?: number[];
}

interface PersistedRagIndex {
  version: number;
  workspaceRoot: string;
  embeddingMode: RagConfig['embeddingMode'];
  embeddingModel: string;
  updatedAt: number;
  fileHashes: Record<string, string>;
  chunks: IndexedChunk[];
}

export interface RagSearchHit {
  filePath: string;
  startLine: number;
  endLine: number;
  symbol?: string;
  language: string;
  content: string;
  score: number;
}

const INDEXABLE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.py', '.java', '.kt', '.scala', '.cs', '.go', '.rs',
  '.c', '.cpp', '.h', '.hpp', '.rb', '.php', '.swift', '.dart',
  '.vue', '.svelte', '.astro', '.html', '.css', '.scss', '.less',
  '.sql', '.prisma', '.graphql', '.gql', '.proto',
  '.json', '.yaml', '.yml', '.toml', '.xml', '.md', '.sh', '.bash', '.ps1',
]);

const MAX_FILE_BYTES = 350 * 1024;
const MAX_INDEXED_FILES = 1500;
const INDEX_VERSION = 1;

/**
 * Local-first Hybrid Codebase RAG Engine:
 * - Smart code-boundary chunking with overlap and symbol extraction
 * - Incremental SHA-256 indexing persisted inside VS Code globalStorage
 * - Zero-config Code-Aware BM25 (camelCase/snake_case/Persian tokenizer)
 * - Optional Dense Vector Embeddings via Ollama (/api/embed) or OpenAI-Compatible (/v1/embeddings)
 * - Reciprocal Rank Fusion (RRF) combining BM25 + Cosine Similarity
 */
export class RagIndexService {
  private readonly indexFilePath: string;
  private fileHashes: Record<string, string> = {};
  private chunks: IndexedChunk[] = [];
  private docFreq = new Map<string, number>();
  private avgDocLen = 1;
  private isIndexing = false;

  private status: RagIndexStatus = {
    indexed: false,
    indexing: false,
    progressPercent: 0,
    fileCount: 0,
    chunkCount: 0,
    hasVectors: false,
    embeddingMode: 'bm25-only',
  };

  public constructor(
    private readonly workspaceRoot: string,
    globalStoragePath: string,
    private readonly ignoreService: IgnoreService,
    private readonly secretStore: ISecretStore,
    private readonly onStatusChange?: () => void,
  ) {
    const wsHash = crypto
      .createHash('sha256')
      .update(workspaceRoot || 'empty')
      .digest('hex')
      .slice(0, 12);
    this.indexFilePath = path.join(globalStoragePath, 'rag-index', `${wsHash}.json`);
  }

  public getStatus(): RagIndexStatus {
    return { ...this.status };
  }

  public async loadPersistedIndex(): Promise<void> {
    if (!this.workspaceRoot) return;
    try {
      const raw = await fs.readFile(this.indexFilePath, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedRagIndex;
      if (parsed.version !== INDEX_VERSION || !Array.isArray(parsed.chunks)) {
        return;
      }
      this.fileHashes = parsed.fileHashes ?? {};
      this.chunks = parsed.chunks;
      this.rebuildBm25Stats();
      const hasVectors = this.chunks.some((c) => Array.isArray(c.vector) && c.vector.length > 0);
      this.status = {
        indexed: this.chunks.length > 0,
        indexing: false,
        progressPercent: this.chunks.length > 0 ? 100 : 0,
        fileCount: Object.keys(this.fileHashes).length,
        chunkCount: this.chunks.length,
        hasVectors,
        embeddingMode: parsed.embeddingMode ?? 'bm25-only',
        embeddingModel: parsed.embeddingModel,
        lastIndexedAt: parsed.updatedAt,
      };
    } catch {
      // Index does not exist yet
    }
  }

  public async clearIndex(): Promise<void> {
    this.fileHashes = {};
    this.chunks = [];
    this.docFreq.clear();
    this.avgDocLen = 1;
    await fs.unlink(this.indexFilePath).catch(() => {});
    this.status = {
      indexed: false,
      indexing: false,
      progressPercent: 0,
      fileCount: 0,
      chunkCount: 0,
      hasVectors: false,
      embeddingMode: 'bm25-only',
    };
    this.onStatusChange?.();
  }

  public async indexWorkspace(config: RagConfig, forceRebuild = false): Promise<RagIndexStatus> {
    if (!this.workspaceRoot || this.isIndexing) {
      return this.getStatus();
    }

    this.isIndexing = true;
    const modeChanged =
      forceRebuild ||
      this.status.embeddingMode !== config.embeddingMode ||
      (config.embeddingMode !== 'bm25-only' && this.status.embeddingModel !== config.embeddingModel);

    if (modeChanged) {
      this.fileHashes = {};
      this.chunks = [];
    }

    this.status = {
      ...this.status,
      indexing: true,
      progressPercent: 2,
      currentFile: '',
      error: undefined,
      embeddingMode: config.embeddingMode,
      embeddingModel: config.embeddingMode === 'bm25-only' ? undefined : config.embeddingModel,
    };
    this.onStatusChange?.();

    try {
      await this.ignoreService.reload(this.workspaceRoot);
      const discoveredFiles = await this.collectIndexableFiles(this.workspaceRoot);
      const discoveredSet = new Set(discoveredFiles);

      // Remove chunks belonging to deleted files
      for (const oldRel of Object.keys(this.fileHashes)) {
        if (!discoveredSet.has(oldRel)) {
          delete this.fileHashes[oldRel];
          this.chunks = this.chunks.filter((c) => c.filePath !== oldRel);
        }
      }

      const chunksByFile = new Map<string, IndexedChunk[]>();
      for (const chunk of this.chunks) {
        const list = chunksByFile.get(chunk.filePath) ?? [];
        list.push(chunk);
        chunksByFile.set(chunk.filePath, list);
      }

      const newChunksNeedingEmbedding: IndexedChunk[] = [];
      let lastEmit = 0;

      for (let i = 0; i < discoveredFiles.length; i++) {
        const relPath = discoveredFiles[i];
        const absPath = path.join(this.workspaceRoot, relPath);
        const content = await fs.readFile(absPath, 'utf-8').catch(() => null);
        if (!content || content.includes('\u0000')) continue;

        const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
        if (this.fileHashes[relPath] === hash && chunksByFile.has(relPath)) {
          continue;
        }

        const fileChunks = chunkSourceFile(
          relPath,
          content,
          Math.max(25, config.chunkLines || 60),
          Math.max(4, config.chunkOverlap || 12),
        );
        this.fileHashes[relPath] = hash;
        chunksByFile.set(relPath, fileChunks);
        newChunksNeedingEmbedding.push(...fileChunks);

        const now = Date.now();
        if (now - lastEmit > 160 || i === discoveredFiles.length - 1) {
          lastEmit = now;
          const scanWeight = config.embeddingMode === 'bm25-only' ? 95 : 45;
          this.status.progressPercent = Math.max(
            3,
            Math.round(((i + 1) / Math.max(1, discoveredFiles.length)) * scanWeight),
          );
          this.status.currentFile = relPath;
          this.onStatusChange?.();
        }
      }

      // Generate embeddings if configured (Ollama or OpenAI-compatible)
      let embeddingError: string | undefined;
      if (config.embeddingMode !== 'bm25-only' && newChunksNeedingEmbedding.length > 0) {
        const batchSize = 8;
        for (let i = 0; i < newChunksNeedingEmbedding.length; i += batchSize) {
          const batch = newChunksNeedingEmbedding.slice(i, i + batchSize);
          try {
            const texts = batch.map(
              (c) => `File: ${c.filePath}${c.symbol ? ` | Symbol: ${c.symbol}` : ''}\n${c.content.slice(0, 2400)}`,
            );
            const vectors = await this.embedTexts(texts, config);
            for (let j = 0; j < batch.length; j++) {
              if (vectors[j]?.length) {
                batch[j].vector = normalizeVector(vectors[j]);
              }
            }
          } catch (err) {
            // Gracefully degrade to BM25 without failing the whole index
            embeddingError = `Embedding fallback to BM25: ${(err as Error).message}`;
            break;
          }

          this.status.progressPercent = Math.min(
            96,
            45 + Math.round(((i + batch.length) / newChunksNeedingEmbedding.length) * 50),
          );
          this.status.currentFile = batch[0]?.filePath;
          this.onStatusChange?.();
        }
      }

      this.chunks = [];
      for (const list of chunksByFile.values()) {
        this.chunks.push(...list);
      }

      this.rebuildBm25Stats();
      const hasVectors = this.chunks.some((c) => Array.isArray(c.vector) && c.vector.length > 0);

      const persisted: PersistedRagIndex = {
        version: INDEX_VERSION,
        workspaceRoot: this.workspaceRoot,
        embeddingMode: config.embeddingMode,
        embeddingModel: config.embeddingModel,
        updatedAt: Date.now(),
        fileHashes: this.fileHashes,
        chunks: this.chunks,
      };
      await fs.mkdir(path.dirname(this.indexFilePath), { recursive: true });
      await fs.writeFile(this.indexFilePath, JSON.stringify(persisted), 'utf-8');

      this.status = {
        indexed: this.chunks.length > 0,
        indexing: false,
        progressPercent: 100,
        currentFile: undefined,
        fileCount: Object.keys(this.fileHashes).length,
        chunkCount: this.chunks.length,
        hasVectors,
        embeddingMode: config.embeddingMode,
        embeddingModel: config.embeddingMode === 'bm25-only' ? undefined : config.embeddingModel,
        lastIndexedAt: persisted.updatedAt,
        error: embeddingError,
      };
    } catch (err) {
      this.status = {
        ...this.status,
        indexing: false,
        error: (err as Error).message,
      };
    } finally {
      this.isIndexing = false;
      this.onStatusChange?.();
    }

    return this.getStatus();
  }

  public async search(
    query: string,
    config: RagConfig,
    topKOverride?: number,
    pathFilter?: string,
  ): Promise<RagSearchHit[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery || this.chunks.length === 0) return [];

    const topK = Math.min(16, Math.max(1, topKOverride ?? config.topK ?? 6));
    const filterPrefix = pathFilter ? pathFilter.trim().replace(/\\/g, '/').toLowerCase() : '';
    const candidates = filterPrefix
      ? this.chunks.filter((c) => c.filePath.toLowerCase().includes(filterPrefix))
      : this.chunks;

    if (candidates.length === 0) return [];

    // 1. Code-aware BM25 ranking
    const queryTokens = tokenizeCode(cleanQuery);
    const bm25Scores = candidates
      .map((chunk) => ({
        chunk,
        score: this.computeBm25Score(chunk, queryTokens, cleanQuery.toLowerCase()),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    const bm25Rank = new Map<string, number>();
    bm25Scores.slice(0, 60).forEach((entry, idx) => bm25Rank.set(entry.chunk.id, idx + 1));

    // 2. Dense vector similarity ranking (when vectors are present)
    const vectorRank = new Map<string, number>();
    const hasVectors = candidates.some((c) => c.vector && c.vector.length > 0);
    if (hasVectors && config.embeddingMode !== 'bm25-only') {
      try {
        const [qVec] = await this.embedTexts([cleanQuery], config);
        if (qVec?.length) {
          const qNorm = normalizeVector(qVec);
          const vecScores = candidates
            .filter((c) => c.vector && c.vector.length === qNorm.length)
            .map((chunk) => ({ chunk, score: dotProduct(qNorm, chunk.vector!) }))
            .sort((a, b) => b.score - a.score);
          vecScores.slice(0, 60).forEach((entry, idx) => vectorRank.set(entry.chunk.id, idx + 1));
        }
      } catch {
        // Fallback smoothly to BM25-only ranking
      }
    }

    // 3. Reciprocal Rank Fusion (RRF)
    const kRrf = 60;
    const fusedMap = new Map<string, { chunk: IndexedChunk; score: number }>();

    for (const chunk of candidates) {
      const rBm25 = bm25Rank.get(chunk.id);
      const rVec = vectorRank.get(chunk.id);
      if (!rBm25 && !rVec) continue;
      let rrf = 0;
      if (rBm25) rrf += 1 / (kRrf + rBm25);
      if (rVec) rrf += 1.25 / (kRrf + rVec);
      fusedMap.set(chunk.id, { chunk, score: rrf });
    }

    // Keep diversity: max 2 chunks per file unless fewer files match
    const sorted = Array.from(fusedMap.values()).sort((a, b) => b.score - a.score);
    const hits: RagSearchHit[] = [];
    const perFileCount = new Map<string, number>();

    for (const item of sorted) {
      if (hits.length >= topK) break;
      const count = perFileCount.get(item.chunk.filePath) ?? 0;
      if (count >= 2 && sorted.length > topK * 2) continue;
      perFileCount.set(item.chunk.filePath, count + 1);
      hits.push({
        filePath: item.chunk.filePath,
        startLine: item.chunk.startLine,
        endLine: item.chunk.endLine,
        symbol: item.chunk.symbol,
        language: item.chunk.language,
        content: item.chunk.content,
        score: Number((item.score * 100).toFixed(2)),
      });
    }

    return hits;
  }

  public formatHitsForPrompt(hits: RagSearchHit[]): { block: string; references: RagChunkReference[] } {
    if (!hits.length) return { block: '', references: [] };
    const references: RagChunkReference[] = hits.map((h) => ({
      filePath: h.filePath,
      startLine: h.startLine,
      endLine: h.endLine,
      symbol: h.symbol,
      score: h.score,
    }));
    const sections = hits.map(
      (h, idx) =>
        `### [${idx + 1}] ${h.filePath}:${h.startLine}-${h.endLine}${h.symbol ? ` (${h.symbol})` : ''}\n\`\`\`${h.language}\n${h.content.slice(0, 2200)}\n\`\`\``,
    );
    return {
      block: `<rag_codebase_context chunks="${hits.length}">\n${sections.join('\n\n')}\n</rag_codebase_context>`,
      references,
    };
  }

  private async collectIndexableFiles(root: string): Promise<string[]> {
    const out: string[] = [];
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (out.length >= MAX_INDEXED_FILES || depth > 10) return;
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (out.length >= MAX_INDEXED_FILES) break;
        const full = path.join(dir, entry.name);
        const rel = path.relative(root, full).replace(/\\/g, '/');
        if (this.ignoreService.isIgnored(rel)) continue;
        if (entry.isDirectory()) {
          await walk(full, depth + 1);
          continue;
        }
        const ext = path.extname(entry.name).toLowerCase();
        if (!INDEXABLE_EXTENSIONS.has(ext) && entry.name.toLowerCase() !== 'dockerfile') continue;
        const stat = await fs.stat(full).catch(() => null);
        if (!stat || stat.size === 0 || stat.size > MAX_FILE_BYTES) continue;
        out.push(rel);
      }
    };
    await walk(root, 0);
    return out;
  }

  private rebuildBm25Stats(): void {
    this.docFreq.clear();
    let totalLen = 0;
    for (const chunk of this.chunks) {
      totalLen += chunk.tokenCount;
      for (const term of Object.keys(chunk.termFreq)) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }
    }
    this.avgDocLen = this.chunks.length > 0 ? Math.max(1, totalLen / this.chunks.length) : 1;
  }

  private computeBm25Score(chunk: IndexedChunk, queryTokens: string[], rawLowerQuery: string): number {
    const N = Math.max(1, this.chunks.length);
    const k1 = 1.4;
    const b = 0.72;
    let score = 0;

    for (const term of queryTokens) {
      const tf = chunk.termFreq[term] ?? 0;
      if (tf === 0) continue;
      const df = this.docFreq.get(term) ?? 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * chunk.tokenCount) / this.avgDocLen)));
    }

    // Bonus for file path or symbol match
    if (chunk.filePath.toLowerCase().includes(rawLowerQuery)) score += 3.5;
    if (chunk.symbol && chunk.symbol.toLowerCase().includes(rawLowerQuery)) score += 4.0;
    return score;
  }

  private async embedTexts(texts: string[], config: RagConfig): Promise<number[][]> {
    if (config.embeddingMode === 'ollama') {
      const base = (config.embeddingBaseUrl || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/, '');
      const model = config.embeddingModel || 'nomic-embed-text';

      // Prefer modern Ollama /api/embed (supports batch array)
      const res = await fetch(`${base}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: texts }),
      });
      if (res.ok) {
        const data = (await res.json()) as { embeddings?: number[][] };
        if (Array.isArray(data.embeddings)) return data.embeddings;
      }

      // Fallback to legacy Ollama /api/embeddings (single prompt per call)
      const results: number[][] = [];
      for (const prompt of texts) {
        const single = await fetch(`${base}/api/embeddings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, prompt }),
        });
        if (!single.ok) throw new Error(`Ollama embedding error (${single.status})`);
        const d = (await single.json()) as { embedding?: number[] };
        results.push(d.embedding ?? []);
      }
      return results;
    }

    // OpenAI-compatible /v1/embeddings
    const clean = (config.embeddingBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const endpoint = clean.endsWith('/embeddings') ? clean : clean.endsWith('/v1') ? `${clean}/embeddings` : `${clean}/v1/embeddings`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.embeddingProfileId) {
      const apiKey = await this.secretStore.getApiKey(config.embeddingProfileId);
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: config.embeddingModel || 'text-embedding-3-small', input: texts }),
    });
    if (!res.ok) throw new Error(`Embedding API error (${res.status})`);
    const data = (await res.json()) as { data?: Array<{ embedding: number[] }> };
    return (data.data ?? []).map((d) => d.embedding);
  }
}

function chunkSourceFile(
  filePath: string,
  content: string,
  chunkLines: number,
  overlap: number,
): IndexedChunk[] {
  const lines = content.split(/\r?\n/);
  const ext = path.extname(filePath).replace(/^\./, '').toLowerCase() || 'text';
  const chunks: IndexedChunk[] = [];
  const step = Math.max(10, chunkLines - overlap);

  const symbolRegex =
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:class|interface|type|enum|function|def|fn|struct|trait|public|private|protected|const\s+\w+\s*=\s*(?:async\s*)?\()[\s\w<>,:=()]*\b([A-Za-z_][A-Za-z0-9_]*)/;

  let start = 0;
  let chunkIdx = 0;

  while (start < lines.length) {
    let end = Math.min(lines.length, start + chunkLines);

    // Snap end to a nearby blank line or symbol boundary for cleaner chunks
    if (end < lines.length) {
      for (let look = end; look > start + Math.floor(chunkLines * 0.65); look--) {
        if (!lines[look].trim() || symbolRegex.test(lines[look])) {
          end = look;
          break;
        }
      }
    }

    const slice = lines.slice(start, end).join('\n').trim();
    if (slice.length > 0) {
      let symbol: string | undefined;
      for (let k = start; k < Math.min(end, start + 15); k++) {
        const m = lines[k].match(symbolRegex);
        if (m?.[1]) {
          symbol = m[1];
          break;
        }
      }

      const tokens = tokenizeCode(`${filePath} ${symbol ?? ''} ${slice}`);
      const termFreq: Record<string, number> = {};
      for (const tok of tokens) {
        termFreq[tok] = (termFreq[tok] ?? 0) + 1;
      }

      chunks.push({
        id: `${filePath}#${chunkIdx++}`,
        filePath,
        startLine: start + 1,
        endLine: end,
        symbol,
        language: ext,
        content: slice,
        termFreq,
        tokenCount: tokens.length,
      });
    }

    if (end >= lines.length) break;
    start = Math.max(start + 1, end - overlap);
  }

  return chunks;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'return', 'const', 'let', 'var',
  'import', 'export', 'true', 'false', 'null', 'undefined', 'void', 'async', 'await',
]);

function tokenizeCode(text: string): string[] {
  const splitCamel = text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-./\\:(){}\[\]<>,;'"`=+*&|!?@#~$%^]/g, ' ')
    .toLowerCase();

  return splitCamel
    .split(/\s+/)
    .filter((w) => w.length >= 2 && w.length <= 42 && !STOP_WORDS.has(w));
}

function normalizeVector(vec: number[]): number[] {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) sum += vec[i] * vec[i];
  const norm = Math.sqrt(sum) || 1;
  return vec.map((v) => v / norm);
}

function dotProduct(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) sum += a[i] * b[i];
  return sum;
}
