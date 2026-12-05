import { prisma } from '../../db.js';

/**
 * Retrieval for the chatbot (the "R" in RAG).
 * Knowledge documents are split into passages and ranked with BM25, which works for Sinhala, Tamil and English
 * because it only needs word tokens. Doctor profiles and live availability come straight from the database.
 */

const STOP = new Set(['the', 'a', 'an', 'is', 'are', 'of', 'to', 'and', 'or', 'in', 'on', 'for', 'i', 'my', 'me', 'do', 'what', 'how', 'when', 'can', 'you', 'it', 'at', 'be', 'with', 'have', 'has']);

export function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));
}

type Passage = { docId: number; title: string; text: string; tokens: string[] };

let cache: { at: number; passages: Passage[]; df: Map<string, number>; avgLen: number } | null = null;

export function invalidateIndex() {
  cache = null;
}

async function index() {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache;
  const docs = await prisma.knowledgeDocument.findMany();
  const passages: Passage[] = [];
  for (const d of docs) {
    const parts = d.content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    // merge short paragraphs into ~600 character passages
    let buf = '';
    for (const p of parts) {
      if ((buf + '\n' + p).length > 600 && buf) {
        passages.push({ docId: d.id, title: d.title, text: buf, tokens: tokenize(d.title + ' ' + buf) });
        buf = p;
      } else buf = buf ? buf + '\n' + p : p;
    }
    if (buf) passages.push({ docId: d.id, title: d.title, text: buf, tokens: tokenize(d.title + ' ' + buf) });
  }
  const df = new Map<string, number>();
  for (const p of passages) for (const t of new Set(p.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = passages.reduce((n, p) => n + p.tokens.length, 0) / Math.max(1, passages.length);
  cache = { at: Date.now(), passages, df, avgLen };
  return cache;
}

export async function searchKnowledge(query: string, k = 3) {
  const { passages, df, avgLen } = await index();
  const q = tokenize(query);
  if (!q.length || !passages.length) return [];
  const N = passages.length;
  const k1 = 1.4;
  const b = 0.75;
  const scored = passages.map((p) => {
    let score = 0;
    for (const term of q) {
      const tf = p.tokens.filter((t) => t === term || (term.length > 4 && t.startsWith(term.slice(0, -1)))).length;
      if (!tf) continue;
      const idf = Math.log(1 + (N - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * p.tokens.length) / avgLen)));
    }
    return { ...p, score };
  });
  return scored
    .filter((p) => p.score > 0.5)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k)
    .map(({ docId, title, text, score }) => ({ docId, title, text, score: Math.round(score * 100) / 100 }));
}
