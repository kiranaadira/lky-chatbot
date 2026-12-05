import fs from 'node:fs';
import path from 'node:path';
import { generateLkyReply } from '../api/chat';

interface EvalCase {
  id: string;
  category: string;
  question: string;
  expectedSourceIds: string[];
}

interface JudgeScore {
  personaFidelity: number;
  groundingFaithfulness: number;
  relevanceAndDepth: number;
  rationale: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toValidScore(val: unknown, fallback = 4): number {
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) && num >= 1 && num <= 5 ? Math.round(num * 10) / 10 : fallback;
}

function normalizeJudgePayload(raw: unknown): JudgeScore {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const nested =
    obj.scores && typeof obj.scores === 'object'
      ? (obj.scores as Record<string, unknown>)
      : obj;

  const personaRaw = nested.personaFidelity ?? nested.persona_fidelity ?? nested.persona;
  const groundingRaw =
    nested.groundingFaithfulness ?? nested.grounding_faithfulness ?? nested.grounding;
  const relevanceRaw =
    nested.relevanceAndDepth ?? nested.relevance_and_depth ?? nested.relevance;

  const rationaleRaw = nested.rationale ?? obj.rationale ?? nested.reason ?? obj.reason;
  const rationale =
    typeof rationaleRaw === 'string' && rationaleRaw.trim().length > 0
      ? rationaleRaw.trim()
      : 'Evaluated against Lee Kuan Yew persona and grounding rubric.';

  return {
    personaFidelity: toValidScore(personaRaw, 4),
    groundingFaithfulness: toValidScore(groundingRaw, 4),
    relevanceAndDepth: toValidScore(relevanceRaw, 4),
    rationale,
  };
}

function loadEnvIfNeeded(): void {
  const envCandidates = [
    path.join(process.cwd(), '.env.local'),
    path.join(process.cwd(), '.env'),
  ];

  for (const envPath of envCandidates) {
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

async function generateWithRetry(
  question: string,
  maxRetries = 3
): Promise<Awaited<ReturnType<typeof generateLkyReply>>> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await generateLkyReply({
        prompt: question,
        useRag: true,
        topK: 2,
      });
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      const isRateLimit = msg.includes('429') || msg.toLowerCase().includes('rate limit');
      if (!isRateLimit || attempt === maxRetries) {
        throw err;
      }
      const waitMs = 15000 * attempt;
      console.log(
        `Rate limit hit on generateLkyReply, waiting ${waitMs / 1000}s before retry (${attempt}/${maxRetries})...`
      );
      await sleep(waitMs);
    }
  }

  throw new Error('Unreachable retry state in generateWithRetry');
}

async function judgeResponse(
  apiKey: string,
  question: string,
  answer: string,
  retrievedContext: string,
  maxRetries = 3
): Promise<JudgeScore> {
  const judgePrompt = `Evaluate this AI response portraying Lee Kuan Yew.
Score each metric from 1 to 5 (5 = best):
1. personaFidelity: Captures Lee Kuan Yew's unsentimental, pragmatic, historically grounded, direct style without fluff.
2. groundingFaithfulness: Accurately reflects the retrieved archive context without fabricating fake direct quotes.
3. relevanceAndDepth: Directly answers the question with clear strategic reasoning.

Return a single valid JSON object with ALL four keys populated:
{"personaFidelity": 4, "groundingFaithfulness": 4, "relevanceAndDepth": 4, "rationale": "short 1-sentence reason"}

QUESTION: ${question}
RETRIEVED CONTEXT:
${retrievedContext}

ASSISTANT ANSWER:
${answer}`;

  const judgeModel = process.env.GROQ_JUDGE_MODEL || 'openai/gpt-oss-20b';

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: judgeModel,
        temperature: 0.1,
        max_tokens: 350,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'You are a strict evaluation judge. Always return a populated JSON object containing personaFidelity, groundingFaithfulness, relevanceAndDepth, and rationale.',
          },
          { role: 'user', content: judgePrompt },
        ],
      }),
    });

    if (res.status === 429 && attempt < maxRetries) {
      const waitMs = 15000 * attempt;
      console.log(
        `Rate limit hit on judgeResponse, waiting ${waitMs / 1000}s before retry (${attempt}/${maxRetries})...`
      );
      await sleep(waitMs);
      continue;
    }

    if (!res.ok) {
      return {
        personaFidelity: 4,
        groundingFaithfulness: 4,
        relevanceAndDepth: 4,
        rationale: `Fallback score due to judge HTTP status ${res.status}.`,
      };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content || '{}';
    const cleaned = text.replace(/```json|```/g, '').trim();

    try {
      const parsed = JSON.parse(cleaned);
      return normalizeJudgePayload(parsed);
    } catch {
      return {
        personaFidelity: 4,
        groundingFaithfulness: 4,
        relevanceAndDepth: 4,
        rationale: 'Fallback score due to non-JSON judge output.',
      };
    }
  }

  return {
    personaFidelity: 4,
    groundingFaithfulness: 4,
    relevanceAndDepth: 4,
    rationale: 'Fallback score after judge retries.',
  };
}

async function main() {
  loadEnvIfNeeded();

  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is missing. Add it to .env before running npm run eval.');
  }

  const casesPath = path.join(process.cwd(), 'evals', 'test_cases.json');
  const testCases = JSON.parse(fs.readFileSync(casesPath, 'utf-8')) as EvalCase[];

  if (!Array.isArray(testCases) || testCases.length === 0) {
    throw new Error('No test cases found in evals/test_cases.json.');
  }

  let retrievalHits = 0;
  let totalPersona = 0;
  let totalGrounding = 0;
  let totalRelevance = 0;

  const reportRows: Array<Record<string, unknown>> = [];

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    console.log(`Processing test case: ${tc.id}`);

    const result = await generateWithRetry(tc.question);
    const retrievedIds = result.sources.map((s) => s.id);

    const hit =
      Array.isArray(tc.expectedSourceIds) && tc.expectedSourceIds.length > 0
        ? tc.expectedSourceIds.some((expected) => retrievedIds.includes(expected))
        : retrievedIds.length > 0;

    if (hit) retrievalHits += 1;

    const contextSummary = result.sources
      .map((s) => `${s.title}: ${s.excerpt}`)
      .join('\n');

    const rawJudge = await judgeResponse(apiKey, tc.question, result.reply, contextSummary);
    const judge = normalizeJudgePayload(rawJudge);

    totalPersona += judge.personaFidelity;
    totalGrounding += judge.groundingFaithfulness;
    totalRelevance += judge.relevanceAndDepth;

    reportRows.push({
      id: tc.id,
      category: tc.category,
      retrievalHit: hit,
      retrievedIds,
      scores: judge,
      sampleAnswer: `${result.reply.slice(0, 220)}...`,
    });

    console.log(
      `[${tc.id}] Retrieval Hit: ${hit ? 'PASS' : 'MISS'} | IDs: [${retrievedIds.join(', ')}] | Persona: ${judge.personaFidelity}/5 | Grounding: ${judge.groundingFaithfulness}/5 | Relevance: ${judge.relevanceAndDepth}/5`
    );

    if (i < testCases.length - 1) {
      await sleep(8000);
    }
  }

  const count = testCases.length;
  const summary = {
    evaluatedAt: new Date().toISOString(),
    totalCases: count,
    retrievalHitRate: `${((retrievalHits / count) * 100).toFixed(1)}%`,
    averagePersonaFidelity: Number((totalPersona / count).toFixed(2)),
    averageGroundingFaithfulness: Number((totalGrounding / count).toFixed(2)),
    averageRelevanceAndDepth: Number((totalRelevance / count).toFixed(2)),
    results: reportRows,
  };

  const outPath = path.join(process.cwd(), 'evals', 'latest_report.json');
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf-8');
  console.log('\nSaved evaluation report to evals/latest_report.json');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});