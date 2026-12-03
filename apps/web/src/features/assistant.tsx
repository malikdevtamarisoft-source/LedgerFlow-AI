"use client";

import {
  ArrowUp,
  ArrowUpRight,
  CalendarRange,
  Clock3,
  ListOrdered,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useData, useWorkspace } from "../components/providers";
import { Badge, ErrorBox, Heading } from "../components/ui";
import { api, errorMessage, requestBody } from "../lib/api";
import type { AssistantAnswer, AssistantMode } from "../lib/types";

const suggestions = [
  { icon: Clock3, text: "Which invoices are overdue?" },
  { icon: Wallet, text: "How much did we collect this month?" },
  { icon: ListOrdered, text: "Which customers have the highest balances?" },
  { icon: CalendarRange, text: "Show our receivables aging" },
];
const modeTitles = {
  demo: "Demonstration mode",
  openai: "OpenAI-compatible",
  ollama: "Ollama",
};
type Turn = { question: string; answer: AssistantAnswer };
export function Assistant() {
  const { account } = useWorkspace();
  const mode = useData<{ mode: AssistantMode }>("/ai/mode");
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  async function ask(value: string) {
    const question = value.trim();
    if (!question || pending) return;
    setText("");
    setPending(question);
    setError("");
    try {
      const answer = await api<AssistantAnswer>(
        "/ai/chat",
        account.organizationId,
        requestBody("POST", { message: question }),
      );
      setTurns((previous) => [...previous, { question, answer }]);
    } catch (failure) {
      setError(errorMessage(failure));
      setText(question);
    } finally {
      setPending("");
    }
  }
  return (
    <>
      <Heading
        title="AI Assistant"
        subtitle="Ask about invoices, collections, and outstanding balances."
      >
        {mode.data && <Badge tone="blue">{modeTitles[mode.data.mode]}</Badge>}
      </Heading>
      <section className="card assistant-card">
        <div className="card-head">
          <div className="inline-heading">
            <span className="metric-icon blue">
              <Sparkles size={19} />
            </span>
            <div>
              <h2>Receivables assistant</h2>
              <p>
                {mode.data?.mode === "demo"
                  ? "Rule-based answers using your live organization data"
                  : "Answers use authorized financial records"}
              </p>
            </div>
          </div>
        </div>
        {mode.error && (
          <ErrorBox
            message={errorMessage(mode.error)}
            retry={() => void mode.refetch()}
          />
        )}
        <div
          className="chat-history"
          aria-label="Conversation"
          aria-live="polite"
        >
          {!turns.length && !pending && (
            <div className="assistant-empty">
              <Sparkles size={28} />
              <h2>What would you like to check?</h2>
              <div className="prompt-grid">
                {suggestions.map(({ icon: Icon, text }) => (
                  <button
                    key={text}
                    type="button"
                    onClick={() => void ask(text)}
                  >
                    <Icon size={17} />
                    {text}
                    <ArrowUpRight size={15} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {turns.map((turn, i) => (
            <div className="chat-turn" key={i}>
              <p className="chat-question">{turn.question}</p>
              <div className="chat-answer">
                <Sparkles size={18} />
                <div>
                  <p>{turn.answer.text}</p>
                  {turn.answer.references.length > 0 && (
                    <ul className="reference-list">
                      {turn.answer.references.map((ref) => (
                        <li key={ref.id}>
                          <Link
                            href={
                              (ref.type === "invoice"
                                ? "/invoices/"
                                : "/customers/") + ref.id
                            }
                          >
                            {ref.label}
                            <ArrowUpRight size={13} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ))}
          {pending && (
            <div className="chat-turn">
              <p className="chat-question">{pending}</p>
              <p className="helper">Checking your financial records…</p>
            </div>
          )}
        </div>
        {error && <ErrorBox message={error} />}
        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            void ask(text);
          }}
        >
          <label className="sr-only" htmlFor="chat-input">
            Ask a financial question
          </label>
          <textarea
            id="chat-input"
            rows={2}
            value={text}
            maxLength={1200}
            placeholder="Ask about your receivables…"
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            className="button primary"
            aria-label="Send question"
            disabled={!text.trim() || Boolean(pending)}
          >
            <ArrowUp size={19} />
          </button>
        </form>
        <p className="assistant-footer">
          <ShieldCheck size={16} /> Read-only access. Review payment reminders
          before sending.
        </p>
      </section>
    </>
  );
}
