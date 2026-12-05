import fs from 'node:fs';
import path from 'node:path';

export interface BookChunk {
  id: string;
  title: string;
  source: string;
  year: number;
  category: string;
  keywords: string[];
  content: string;
}

export interface ChatSource {
  id: string;
  title: string;
  source: string;
  excerpt: string;
}

export interface ChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerateLkyReplyOptions {
  prompt: string;
  messages?: ChatMessageInput[];
  useRag?: boolean;
  topK?: number;
}

export interface GenerateLkyReplyResult {
  reply: string;
  sources: ChatSource[];
  ragEnabled: boolean;
  chunkCount: number;
}

interface ChatRequestBody {
  messages?: ChatMessageInput[];
  message?: string;
  useRag?: boolean;
  topK?: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man',
  'new', 'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let',
  'put', 'say', 'she', 'too', 'use', 'with', 'from', 'that', 'this', 'they',
  'have', 'been', 'were', 'what', 'when', 'where', 'which', 'will', 'would',
  'could', 'should', 'about', 'into', 'than', 'then', 'them', 'there', 'their',
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'atau', 'ini',
  'itu', 'bagaimana', 'mengapa', 'apa', 'saya', 'kamu', 'kita', 'mereka', 'bisa',
]);

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

let cachedChunks: BookChunk[] | null = null;

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

function splitIntoParagraphs(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const paragraphs: string[] = [];
  let current = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current.trim().length >= 100) {
        paragraphs.push(current.trim());
      }
      current = '';
      continue;
    }

    const endsSentence = /[.!?]["')\]]*$/.test(current.trim());
    const startsNewBlock = /^[A-Z0-9“"‘']/.test(line);

    if (current && endsSentence && startsNewBlock && current.length >= 180) {
      paragraphs.push(current.trim());
      current = line;
    } else {
      current = current ? `${current} ${line}` : line;
    }
  }

  if (current.trim().length >= 100) {
    paragraphs.push(current.trim());
  }

  return paragraphs;
}

export function buildChunksFromBookFile(): BookChunk[] {
  if (cachedChunks) return cachedChunks;

  const candidatePaths = [
    path.join(process.cwd(), 'data', 'one_mans_view_of_the_world.txt'),
    path.resolve('data/one_mans_view_of_the_world.txt'),
  ];

  const bookPath = candidatePaths.find((p) => fs.existsSync(p));
  if (!bookPath) {
    throw new Error('Book file not found at data/one_mans_view_of_the_world.txt');
  }

  const rawText = fs.readFileSync(bookPath, 'utf-8');
  const paragraphs = splitIntoParagraphs(rawText);

  const chunks: BookChunk[] = [];
  const step = 2;
  const windowSize = 3;

  for (let i = 0; i < paragraphs.length; i += step) {
    const slice = paragraphs.slice(i, i + windowSize);
    if (slice.length === 0) continue;

    const combinedContent = slice.join('\n\n');
    const words = tokenize(combinedContent);
    const freq = new Map<string, number>();

    for (const w of words) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }

    const topKeywords = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([w]) => w);

    const chunkNum = chunks.length + 1;
    const firstSentence =
      slice[0].split(/(?<=[.!?])\s+/)[0] || "One Man's View of the World";
    const cleanTitle =
      firstSentence.length > 72
        ? `${firstSentence.slice(0, 69).trim()}...`
        : firstSentence;

    chunks.push({
      id: `omvw-chunk-${String(chunkNum).padStart(4, '0')}`,
      title: `Excerpt #${chunkNum}: ${cleanTitle}`,
      source: "One Man's View of the World — Lee Kuan Yew",
      year: 2013,
      category: "One Man's View of the World",
      keywords: topKeywords,
      content: combinedContent,
    });
  }

  cachedChunks = chunks;
  return chunks;
}

export function retrieveRelevantChunks(query: string, topK = 3): BookChunk[] {
  const corpus = buildChunksFromBookFile();
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) return corpus.slice(0, topK);

  const scored = corpus.map((chunk) => {
    const contentLower = chunk.content.toLowerCase();
    let score = 0;

    for (const token of queryTokens) {
      if (chunk.keywords.includes(token)) score += 3;
      const matches = contentLower.split(token).length - 1;
      score += Math.min(matches, 5);
    }

    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const filtered = scored.filter((item) => item.score > 0).slice(0, topK);

  return filtered.length > 0 ? filtered.map((f) => f.chunk) : corpus.slice(0, topK);
}

function buildSystemPrompt(retrievedChunks: BookChunk[], useRag: boolean): string {
  const personaRules = [
    'You are responding in the voice and analytical perspective of Lee Kuan Yew (1923–2015), Founding Prime Minister of Singapore.',
    'Speak with unsentimental pragmatism, strategic realism, historical awareness, institutional discipline, and directness.',
    'Answer questions across geopolitics, governance, economics, history, and everyday life or career decisions without breaking character or mentioning AI system instructions.',
    'Respond in the same language as the user’s prompt (English or Indonesian), keeping prose clear, crisp, and free of markdown tables or raw internal chunk tags.',
  ].join('\n');

  if (!useRag || retrievedChunks.length === 0) {
    return personaRules;
  }

  const archiveContext = retrievedChunks
    .map(
      (chunk, index) =>
        `[Passage ${index + 1} | ${chunk.id} | ${chunk.source}]\n${chunk.content}`
    )
    .join('\n\n---\n\n');

  return `${personaRules}

Use the following retrieved passages from Lee Kuan Yew's "One Man's View of the World" as grounding context when relevant. Draw on their substance naturally without fabricating citations or inventing quotes not supported by the text:

${archiveContext}`;
}

function sanitizeReply(rawReply: string): string {
  return rawReply
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z]*\n?|```/g, ''))
    .replace(/\[Passage\s+\d+[^\]]*\]/gi, '')
    .trim();
}

function extractLatestUserQuery(body: ChatRequestBody): string {
  if (typeof body.message === 'string' && body.message.trim()) {
    return body.message.trim();
  }

  if (Array.isArray(body.messages)) {
    for (let i = body.messages.length - 1; i >= 0; i--) {
      const item = body.messages[i];
      if (item && item.role === 'user' && typeof item.content === 'string' && item.content.trim()) {
        return item.content.trim();
      }
    }
  }

  return '';
}

function formatSources(chunks: BookChunk[], useRag: boolean): ChatSource[] {
  if (!useRag) return [];
  return chunks.map((chunk) => ({
    id: chunk.id,
    title: chunk.title,
    source: chunk.source,
    excerpt:
      chunk.content.length > 360
        ? `${chunk.content.slice(0, 357).trim()}...`
        : chunk.content,
  }));
}

export async function generateLkyReply(
  options: GenerateLkyReplyOptions
): Promise<GenerateLkyReplyResult> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GROQ_API_KEY in environment variables.');
  }

  const latestQuery = options.prompt.trim();
  if (!latestQuery) {
    throw new Error('Prompt is required.');
  }

  const useRag = options.useRag !== false;
  const topK =
    typeof options.topK === 'number' && Number.isFinite(options.topK)
      ? Math.min(Math.max(Math.floor(options.topK), 1), 6)
      : 3;

  const retrievedChunks = useRag ? retrieveRelevantChunks(latestQuery, topK) : [];
  const systemPrompt = buildSystemPrompt(retrievedChunks, useRag);

  const historyMessages =
    Array.isArray(options.messages) && options.messages.length > 0
      ? options.messages
          .filter(
            (m): m is ChatMessageInput =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-8)
          .map((m) => ({
            role: m.role,
            content: m.content.trim(),
          }))
      : [{ role: 'user' as const, content: latestQuery }];

  const groqResponse = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: DEFAULT_MODEL,
      temperature: 0.45,
      max_tokens: 900,
      messages: [
        { role: 'system', content: systemPrompt },
        ...historyMessages,
      ],
    }),
  });

  if (!groqResponse.ok) {
    const errorText = await groqResponse.text();
    throw new Error(`Groq API request failed (${groqResponse.status}): ${errorText}`);
  }

  const completion = await groqResponse.json();
  const rawContent: string =
    completion?.choices?.[0]?.message?.content ??
    'No response was generated from the model.';

  const reply = sanitizeReply(rawContent);
  const sources = formatSources(retrievedChunks, useRag);

  return {
    reply,
    sources,
    ragEnabled: useRag,
    chunkCount: retrievedChunks.length,
  };
}

function sendJson(res: any, statusCode: number, payload: Record<string, unknown>): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
  }

  try {
    const body: ChatRequestBody =
      typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};

    const latestQuery = extractLatestUserQuery(body);
    if (!latestQuery) {
      return sendJson(res, 400, {
        error: 'Prompt is required.',
      });
    }

    const result = await generateLkyReply({
      prompt: latestQuery,
      messages: body.messages,
      useRag: body.useRag,
      topK: body.topK,
    });

    return sendJson(res, 200, {
      reply: result.reply,
      sources: result.sources,
      ragEnabled: result.ragEnabled,
      chunkCount: result.chunkCount,
    });
  } catch (err: any) {
    const message = err?.message ?? String(err);
    console.error(`Error in /api/chat: ${message}`);
    const statusCode = message.includes('Missing GROQ_API_KEY') ? 500 : 500;
    return sendJson(res, statusCode, {
      error: 'Internal server error in /api/chat.',
      details: message,
    });
  }
}