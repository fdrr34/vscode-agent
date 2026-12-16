export interface SearchReplaceBlock { search: string; replace: string; }
export interface DiffApplicationResult { success: boolean; content: string; appliedCount: number; error?: string; }

export function parseSearchReplaceBlocks(diffText: string): SearchReplaceBlock[] {
  const blocks: SearchReplaceBlock[] = [];
  const regex = /<<<<<<<\s*SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>>\s*REPLACE/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(diffText)) !== null) blocks.push({ search: match[1], replace: match[2] });
  return blocks;
}

export function applySearchReplaceDiff(originalContent: string, diffText: string): DiffApplicationResult {
  const blocks = parseSearchReplaceBlocks(diffText);
  if (!blocks.length) return { success: false, content: originalContent, appliedCount: 0, error: 'No valid SEARCH/REPLACE blocks found.' };
  const eol = originalContent.includes('\r\n') ? '\r\n' : '\n';
  let current = originalContent.replace(/\r\n/g, '\n');
  let appliedCount = 0;

  for (let idx = 0; idx < blocks.length; idx++) {
    const searchNorm = blocks[idx].search.replace(/\r\n/g, '\n');
    const replaceNorm = blocks[idx].replace.replace(/\r\n/g, '\n');
    const exactIndex = current.indexOf(searchNorm);
    if (exactIndex !== -1) {
      current = current.slice(0, exactIndex) + replaceNorm + current.slice(exactIndex + searchNorm.length);
      appliedCount++;
      continue;
    }
    const lines = current.split('\n');
    const searchLines = searchNorm.split('\n');
    const matchIdx = findLineTrimmedMatch(lines, searchLines);
    const hit = matchIdx !== -1 ? matchIdx : findFuzzyLineMatch(lines, searchLines, 0.86);
    if (hit !== -1) {
      const baseIndent = lines[hit].match(/^(\s*)/)?.[1] ?? '';
      const searchIndent = searchLines[0].match(/^(\s*)/)?.[1] ?? '';
      const adjusted = baseIndent === searchIndent
        ? replaceNorm
        : replaceNorm.split('\n').map((l) => (!l.trim() ? l : searchIndent && l.startsWith(searchIndent) ? baseIndent + l.slice(searchIndent.length) : baseIndent + l)).join('\n');
      lines.splice(hit, searchLines.length, ...adjusted.split('\n'));
      current = lines.join('\n');
      appliedCount++;
      continue;
    }
    return { success: false, content: originalContent, appliedCount, error: `Block #${idx + 1} did not match file. Call read_file to inspect exact lines.` };
  }
  return { success: true, content: eol === '\r\n' ? current.replace(/\n/g, '\r\n') : current, appliedCount };
}

export function computeLineStats(before: string, after: string): { addedLines: number; removedLines: number } {
  const b = before ? before.split(/\r?\n/) : [];
  const a = after ? after.split(/\r?\n/) : [];
  const counts = new Map<string, number>();
  for (const l of b) counts.set(l, (counts.get(l) ?? 0) + 1);
  let matched = 0;
  for (const l of a) { const c = counts.get(l) ?? 0; if (c > 0) { counts.set(l, c - 1); matched++; } }
  return { addedLines: Math.max(0, a.length - matched), removedLines: Math.max(0, b.length - matched) };
}

function findLineTrimmedMatch(lines: string[], searchLines: string[]): number {
  if (!searchLines.length || searchLines.length > lines.length) return -1;
  for (let i = 0; i <= lines.length - searchLines.length; i++) {
    let ok = true;
    for (let j = 0; j < searchLines.length; j++) if (lines[i + j].trim() !== searchLines[j].trim()) { ok = false; break; }
    if (ok) return i;
  }
  return -1;
}

function findFuzzyLineMatch(lines: string[], searchLines: string[], threshold: number): number {
  if (!searchLines.length || searchLines.length > lines.length) return -1;
  const needle = searchLines.map((l) => l.trim()).join('\n');
  let bestIdx = -1; let bestScore = threshold;
  for (let i = 0; i <= lines.length - searchLines.length; i++) {
    const score = stringSimilarity(needle, lines.slice(i, i + searchLines.length).map((l) => l.trim()).join('\n'));
    if (score > bestScore) { bestScore = score; bestIdx = i; }
  }
  return bestIdx;
}

function stringSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (!maxLen) return 1;
  if (maxLen > 4000) {
    if (a.length < 2 || b.length < 2) return 0;
    const bg = new Map<string, number>();
    for (let i = 0; i < a.length - 1; i++) { const k = a.slice(i, i + 2); bg.set(k, (bg.get(k) ?? 0) + 1); }
    let ov = 0;
    for (let i = 0; i < b.length - 1; i++) { const k = b.slice(i, i + 2); const c = bg.get(k) ?? 0; if (c > 0) { bg.set(k, c - 1); ov++; } }
    return (2 * ov) / (a.length - 1 + b.length - 1);
  }
  const prev = new Uint32Array(b.length + 1);
  const curr = new Uint32Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1));
    prev.set(curr);
  }
  return 1 - prev[b.length] / maxLen;
}
