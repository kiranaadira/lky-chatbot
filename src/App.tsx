import React, { useEffect, useRef, useState } from 'react';

interface SourceItem {
  id?: string;
  title: string;
  source?: string;
  excerpt?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: SourceItem[];
}

type TopicFilter = 'All' | 'Geopolitics' | 'Governance' | 'Economics' | 'Life & Strategy';

const TOPIC_TABS: TopicFilter[] = [
  'All',
  'Geopolitics',
  'Governance',
  'Economics',
  'Life & Strategy',
];

const QUICK_CHIPS: Array<{ label: string; topic: TopicFilter; prompt: string }> = [
  {
    label: 'US–China Balance',
    topic: 'Geopolitics',
    prompt: 'How should a small country manoeuvre between the US and China?',
  },
  {
    label: 'Rule of Law & Integrity',
    topic: 'Governance',
    prompt: 'Why are independent courts, rule of law, and low corruption vital?',
  },
  {
    label: 'Pragmatic Economics',
    topic: 'Economics',
    prompt: 'Why did you warn against heavy welfare and monetary integration without fiscal union?',
  },
  {
    label: 'Long-Term Decisions',
    topic: 'Life & Strategy',
    prompt: 'How should I approach high-stakes career or strategic decisions?',
  },
  {
    label: 'Small State Survival',
    topic: 'Geopolitics',
    prompt: 'What gives a small state real leverage when surrounded by larger powers?',
  },
  {
    label: 'Institutional Discipline',
    topic: 'Governance',
    prompt: 'How do you keep public institutions sharp and resistant to decay over decades?',
  },
];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'welcome-1',
    role: 'assistant',
    content:
      'Ask plainly. Sentimentality rarely survives contact with hard realities—whether in geopolitics, statecraft, or personal decisions. What problem are you examining?',
  },
];

function renderFormattedText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [useRag, setUseRag] = useState(true);
  const [loading, setLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTopic, setActiveTopic] = useState<TopicFilter>('All');
  const [activeSources, setActiveSources] = useState<SourceItem[]>([]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const hasUserSentMessage = messages.some((m) => m.role === 'user');
  const userHistory = messages.filter((m) => m.role === 'user');

  const visibleChips =
    activeTopic === 'All'
      ? QUICK_CHIPS
      : QUICK_CHIPS.filter((chip) => chip.topic === activeTopic);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  function handleNewChat() {
    setMessages(INITIAL_MESSAGES);
    setInput('');
    setActiveSources([]);
    setDrawerOpen(false);
  }

  async function handleSend(e?: React.FormEvent, presetQuery?: string) {
    if (e) e.preventDefault();
    const query = (presetQuery ?? input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!presetQuery) setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
          useRag,
        }),
      });

      const data = await res.json();
      const replyText =
        data.reply ?? data.message ?? data.content ?? 'No response returned from /api/chat.';
      const sources: SourceItem[] = Array.isArray(data.sources) ? data.sources : [];

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        sources,
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setActiveSources(sources);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content:
            'Unable to reach /api/chat right now. Check your serverless handler or local dev server.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#eef1f5] p-2 sm:p-3 text-slate-900">
      {/* Outer App Shell */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/80 bg-[#f7f8fa] shadow-xl">
        {/* Top Header */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200/75 bg-white/90 px-4 sm:px-6 backdrop-blur-md">
          {/* Brand + Sidebar Toggle */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-br from-[#d91b24] to-[#991b1b] text-xs font-extrabold tracking-tight text-white shadow-sm">
                LKY
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                    LKY Archive AI
                  </span>
                  <span className="hidden rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-[#d91b24] sm:inline">
                    RAG
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              title="Toggle Sidebar"
              className="ml-1 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {sidebarOpen ? 'Hide Panel' : 'Panel'}
            </button>
          </div>

          {/* Center Topic Pill Navigation */}
          <nav className="hidden items-center gap-1 rounded-full border border-slate-200/80 bg-slate-100/80 p-1 lg:flex">
            {TOPIC_TABS.map((tab) => {
              const active = activeTopic === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTopic(tab)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-[#d91b24] font-semibold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUseRag((prev) => !prev)}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                useRag
                  ? 'border-teal-600/25 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  useRag ? 'bg-teal-600' : 'bg-slate-400'
                }`}
              />
              <span>RAG {useRag ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-[#d91b24]/40 hover:text-[#d91b24]"
            >
              Sources ({activeSources.length})
            </button>
          </div>
        </header>

        {/* Body Columns */}
        <div className="flex min-h-0 flex-1">
          {/* Left Sidebar */}
          {sidebarOpen && (
            <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/75 bg-white/80 p-4 md:flex">
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:border-[#d91b24]/40 hover:bg-rose-50/40 hover:text-[#d91b24]"
                >
                  <span>+ New Chat</span>
                </button>

                <div className="space-y-1">
                  <p className="px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Menu
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNewChat()}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <span>Briefing Overview</span>
                    <span className="text-[10px] font-semibold text-[#1e3a8a]">LKY</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <span>Book Excerpts</span>
                    <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#d91b24]">
                      {activeSources.length}
                    </span>
                  </button>
                </div>

                <div className="space-y-1.5 border-t border-slate-200/70 pt-4">
                  <p className="px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    Session History
                  </p>
                  {userHistory.length === 0 ? (
                    <p className="px-2 text-xs text-slate-400">
                      No prompts asked yet.
                    </p>
                  ) : (
                    userHistory.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setInput(item.content);
                          inputRef.current?.focus();
                        }}
                        className="block w-full truncate rounded-xl px-3 py-2 text-left text-xs text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                        title={`Load prompt: ${item.content}`}
                      >
                        {item.content}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Bottom Persona Card */}
              <div className="mt-4 rounded-2xl border border-slate-200/80 bg-gradient-to-br from-rose-50/70 via-white to-blue-50/60 p-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1e3a8a] text-[11px] font-bold text-white">
                    LKY
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      Lee Kuan Yew
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      One Man&apos;s View · RAG
                    </p>
                  </div>
                </div>
              </div>
            </aside>
          )}

          {/* Main Workspace Canvas */}
          <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Soft Ambient Gradient Wash */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="absolute -top-24 left-1/2 h-72 w-96 -translate-x-1/2 rounded-full bg-rose-400/12 blur-3xl" />
              <div className="absolute right-8 -bottom-24 h-72 w-80 rounded-full bg-blue-700/10 blur-3xl" />
            </div>

            {/* Scrollable Stream */}
            <div className="relative z-10 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
              <div className="mx-auto max-w-3xl space-y-6">
                {!hasUserSentMessage ? (
                  /* Hero Centerpiece Before First User Prompt */
                  <div className="flex flex-col items-center pt-3 pb-2 text-center">
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-rose-200/80 bg-gradient-to-br from-white via-rose-50 to-blue-50 shadow-md">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-[#d91b24] to-[#1e3a8a] text-sm font-extrabold text-white shadow-xs">
                        LKY
                      </span>
                    </div>

                    <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[32px]">
                      Ask <span className="text-[#d91b24]">Lee Kuan Yew</span> anything.
                    </h1>
                    <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-500 sm:text-sm">
                      Pragmatic perspective grounded in{' '}
                      <span className="font-medium text-slate-700">
                        One Man&apos;s View of the World
                      </span>{' '}
                      across geopolitics, governance, economics, and life decisions.
                    </p>

                    {/* Quick Topic Chips */}
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                      {visibleChips.map((chip) => (
                        <button
                          key={chip.prompt}
                          type="button"
                          onClick={() => handleSend(undefined, chip.prompt)}
                          className="rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:-translate-y-0.5 hover:border-[#d91b24]/40 hover:bg-rose-50/60 hover:text-[#d91b24]"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Messages */}
                {messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-gradient-to-r from-[#d91b24] to-[#b9141c] px-4 py-3 text-sm leading-relaxed text-white shadow-sm whitespace-pre-line">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div
                      key={msg.id}
                      className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white/95 p-5 shadow-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1e3a8a] text-[11px] font-bold text-white">
                          LKY
                        </span>
                        <div>
                          <span className="text-xs font-bold text-slate-900">
                            Lee Kuan Yew
                          </span>
                          <span className="ml-2 text-[11px] text-slate-400">
                            Archive-grounded perspective
                          </span>
                        </div>
                      </div>

                      <div className="pl-9 text-sm leading-7 text-slate-700 whitespace-pre-line">
                        {renderFormattedText(msg.content)}
                      </div>

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="pl-9 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSources(msg.sources ?? []);
                              setDrawerOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50/80 px-3 py-1 text-xs font-semibold text-[#d91b24] transition hover:bg-rose-100"
                          >
                            View {msg.sources.length} book excerpt(s)
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}

                {loading && (
                  <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 text-xs font-semibold text-[#1e3a8a] shadow-2xs">
                    <span className="h-2 w-2 animate-ping rounded-full bg-[#d91b24]" />
                    Retrieving book passages &amp; drafting response...
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Reference-Style Floating Composer */}
            <div className="relative z-10 shrink-0 px-4 pt-1 pb-5 sm:px-8">
              <form
                onSubmit={(e) => handleSend(e)}
                className="mx-auto max-w-3xl rounded-3xl border border-rose-200/70 bg-white/95 p-3 shadow-md ring-4 ring-rose-500/5 transition focus-within:border-[#d91b24]/50"
              >
                <div className="flex items-center gap-2.5 px-1">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">
                    +
                  </span>
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask on geopolitics, institutions, economics, history, or life..."
                    className="flex-1 bg-transparent py-1.5 text-sm text-slate-900 placeholder-slate-400 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    className="rounded-full bg-[#d91b24] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#b9141c] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Send ↑
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 px-1 pt-2 text-[11px] text-slate-500">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setUseRag((prev) => !prev)}
                      className={`rounded-full px-2.5 py-0.5 font-semibold transition ${
                        useRag
                          ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-600/20'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      Book RAG: {useRag ? 'ON' : 'OFF'}
                    </button>
                    <span className="hidden sm:inline">
                      Model: Groq · One Man&apos;s View of the World
                    </span>
                  </div>
                  <span>Press Enter to send</span>
                </div>
              </form>
            </div>
          </main>

          {/* Collapsible Right Sources Drawer */}
          {drawerOpen && (
            <aside className="flex w-80 shrink-0 flex-col border-l border-slate-200/80 bg-white/95 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] text-[#d91b24] uppercase">
                    Retrieved Excerpts
                  </p>
                  <h2 className="text-sm font-bold text-slate-900">
                    Book Sources
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  Close
                </button>
              </div>

              <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
                {!useRag ? (
                  <p className="text-xs leading-relaxed text-slate-500">
                    RAG is OFF. Turn it ON to ground replies in{' '}
                    <span className="italic text-slate-800">One Man&apos;s View of the World</span>.
                  </p>
                ) : activeSources.length === 0 ? (
                  <p className="text-xs leading-relaxed text-slate-500">
                    Ask a question to retrieve relevant passages from the book.
                  </p>
                ) : (
                  activeSources.map((src, idx) => (
                    <div
                      key={src.id ?? `${src.title}-${idx}`}
                      className="rounded-2xl border border-slate-200/80 bg-slate-50/90 p-3.5"
                    >
                      <p className="text-xs font-bold text-[#1e3a8a]">{src.title}</p>
                      {src.source && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{src.source}</p>
                      )}
                      {src.excerpt && (
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">
                          &ldquo;{src.excerpt}&rdquo;
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}