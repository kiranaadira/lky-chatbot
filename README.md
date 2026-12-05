# What Would Lee Kuan Yew Do? (LKY Archive AI)

An interactive web chatbot portraying Lee Kuan Yew across life decisions, geopolitics, history, and governance, powered by **Groq API**, book-grounded **RAG** from *One Man's View of the World*, and an automated **evaluation suite**.

## Overview
Built for Section 3 (*"What Would Lee Kuan Yew Do?"* Challenge), **LKY Archive AI** pairs a chat interface with passage retrieval from Lee Kuan Yew's *One Man's View of the World* and an automated evaluation runner to test retrieval coverage and response quality.

## Project Structure & Role of Each Component
- **`src/App.tsx` (Chat Interface):** Built with React, TypeScript, and Tailwind CSS. Handles the conversational UI, topic filter pills, quick starter prompts, RAG `ON`/`OFF` toggle, session history, and the collapsible **Book Sources** drawer for inspecting retrieved passages.
- **`api/chat.ts` (Serverless API & RAG Retrieval):** Runs as a Vercel Serverless Function (`/api/chat`). Performs dynamic paragraph-level chunking and term/keyword scoring over the extracted book text when RAG is active—selecting only top relevant excerpts so prompts stay compact within Groq's token/TPM limits before calling Groq chat completions (`openai/gpt-oss-120b`, with model fallback if configured).
- **`data/one_mans_view_of_the_world.txt` (Pre-Extracted Book Corpus):** Plain-text corpus (~512 KB) extracted locally via `pdfjs-dist` from the 313-page *One Man's View of the World* PDF. Pre-extracting avoids re-parsing the full PDF and prevents blowing token/TPM budgets on every request.
- **`evals/test_cases.json`, `evals/run_eval.ts` & `evals/latest_report.json` (Evaluation Suite):** Defines test scenarios across geopolitics, institutions, economics, and strategic decisions, runs automated retrieval and LLM-as-a-judge checks (`openai/gpt-oss-20b`) with Groq TPM retry/backoff handling, and stores the latest run summary.

## Local Setup
1. Install dependencies: `npm install`
2. Add `GROQ_API_KEY` to `.env.local` (do not commit secrets to Git)
3. Run evaluation suite: `npm run eval`
4. Run full stack locally: `npx vercel dev`
5. Verify production build: `npm run build`