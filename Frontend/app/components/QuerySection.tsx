import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useAnalyst } from "../context/AnalystContext";
import { clearQueryHistory, errorMessage, fetchQueryHistory, getExportURL, queryData } from "../lib/api";
import type { QueryEntry } from "../lib/api";
import { renderMarkdown } from "../lib/renderMarkdown";

const suggestions = [
  "How many rows are in this dataset?",
  "Which categories appear most often?",
  "Summarize the numeric columns",
  "Remove duplicate rows",
];

export function QuerySection({ active }: { active: boolean }) {
  const { state, beginChat, finishChat } = useAnalyst();
  const session = state.upload!.session_id;
  const [entries, setEntries] = useState<QueryEntry[] | null>(null);
  const [draft, setDraft] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [error, setError] = useState("");
  const [historyRetry, setHistoryRetry] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const busy = state.chatBusy || state.phase === "analyzing" || historyLoading;

  useEffect(() => {
    if (!active || entries !== null) return;
    const controller = new AbortController();
    setHistoryLoading(true);
    fetchQueryHistory(session, controller.signal)
      .then((history) => { if (!controller.signal.aborted) setEntries(Array.isArray(history) ? history : []); })
      .catch((failure) => { if (!controller.signal.aborted) setError(errorMessage(failure, "Could not load the conversation.")); })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false); });
    return () => {
      controller.abort();
      setHistoryLoading(false);
    };
  }, [session, active, historyRetry, entries === null]);

  async function ask() {
    const question = draft.trim();
    if (!question || question.length > 2000 || busy || !beginChat()) return;
    setError("");
    setSubmitted(question);
    setDraft("");
    let changed = false;
    try {
      const result = await queryData(question, session);
      changed = result.download_available === true;
      setEntries((previous) => [...(previous ?? []), {
        question, answer: typeof result.answer === "string" && result.answer.trim() ? result.answer : "No answer was returned.",
        intent: result.intent, download_available: changed,
      }]);
    } catch (failure) {
      setDraft(question);
      setError(errorMessage(failure, "The question could not be sent. Try again."));
    } finally {
      setSubmitted("");
      finishChat(changed);
    }
  }

  async function clear() {
    if (busy || !beginChat()) return;
    setError("");
    try {
      await clearQueryHistory(session);
      setEntries([]);
      setConfirmClear(false);
      input.current?.focus();
    } catch (failure) {
      setError(errorMessage(failure, "Could not clear the conversation."));
    } finally {
      finishChat();
    }
  }

  return <div className="stack page-stack chat-page">
    <p className="muted">Ask about {state.name} or request a change to the working copy. Sending an edit request can update that copy.</p>
    {entries?.length ? <div className="stack">
      <button ref={clearButton} className="btn-secondary self-start" disabled={busy} onClick={() => setConfirmClear(true)}>Clear history</button>
      {confirmClear && <div className="notice stack">
        <p>Clear this conversation? Dataset changes are kept.</p>
        <div className="actions"><button className="btn-secondary" disabled={busy} onClick={clear}>Clear conversation</button>
          <button className="btn-secondary" onClick={() => { setConfirmClear(false); clearButton.current?.focus(); }}>Cancel</button></div>
      </div>}
    </div> : null}
    <div className="stack conversation" aria-label="Dataset conversation" aria-live="polite">
      {historyLoading && <p role="status">Loading conversation…</p>}
      {entries?.map((entry, i) => <article className="chat-turn stack" key={i}>
        <p className="question"><strong>You</strong><br />{entry.question}</p>
        <div className="response stack"><strong>{entry.download_available ? "Dataset updated" : entry.intent === "manipulation" ? "Edit result" : "Answer"}</strong>
          <p>{renderMarkdown(entry.answer)}</p>
          {entry.download_available && <a className="btn-secondary self-start" href={getExportURL(session)} download>Download current CSV</a>}
        </div>
      </article>)}
      {submitted && <article className="chat-turn stack"><p className="question"><strong>You</strong><br />{submitted}</p><p role="status">Waiting for an answer…</p></article>}
    </div>
    {error && <div className="stack"><p className="notice error" role="alert">{error}</p>
      {entries === null && <button className="btn-secondary self-start" onClick={() => { setError(""); setHistoryRetry(historyRetry + 1); }}>Retry history</button>}</div>}
    <div className="actions" aria-label="Suggested questions">
      {suggestions.map((suggestion) => <button className="btn-secondary" key={suggestion} disabled={busy} onClick={() => { setDraft(suggestion); input.current?.focus(); }}>{suggestion}</button>)}
    </div>
    <form className="stack" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
      <label className="field-label">Question or edit request
        <textarea ref={input} className="field-control" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} rows={3}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(); } }} />
      </label>
      <button className="btn-primary self-start" disabled={busy || !draft.trim()}><Send size={16} aria-hidden="true" /> Send request</button>
    </form>
  </div>;
}
