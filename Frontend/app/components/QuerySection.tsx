import { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useAnalyst } from "../context/AnalystContext";
import { clearQueryHistory, errorMessage, fetchQueryHistory, queryData } from "../lib/api";
import type { QueryEntry } from "../lib/api";
import { renderMarkdown } from "../lib/renderMarkdown";
import { LoadingIcon, LoadingStatus } from "./LoadingIndicator";
import { DownloadDatasetButton } from "./DownloadDatasetButton";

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
  const [historyError, setHistoryError] = useState("");
  const [clearing, setClearing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const clearButton = useRef<HTMLButtonElement>(null);
  const historyLoading = active && entries === null && !historyError;
  const busy = state.chatBusy || state.phase === "analyzing" || historyLoading;

  useEffect(() => {
    if (!historyLoading) return;
    const controller = new AbortController();
    fetchQueryHistory(session, controller.signal)
      .then((history) => { if (!controller.signal.aborted) setEntries(Array.isArray(history) ? history : []); })
      .catch((failure) => { if (!controller.signal.aborted) setHistoryError(errorMessage(failure, "Could not load the conversation.")); });
    return () => controller.abort();
  }, [session, historyLoading]);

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
    setClearing(true);
    try {
      await clearQueryHistory(session);
      setEntries([]);
      setConfirmClear(false);
      input.current?.focus();
    } catch (failure) {
      setError(errorMessage(failure, "Could not clear the conversation."));
    } finally {
      setClearing(false);
      finishChat();
    }
  }

  return <div className="stack page-stack chat-page">
    <p className="muted">Ask about {state.name} or request a change to the working copy. Sending an edit request can update that copy.</p>
    {entries?.length ? <div className="stack">
      <button ref={clearButton} className="btn-secondary self-start" disabled={busy} onClick={() => setConfirmClear(true)}>Clear history</button>
      {confirmClear && <div className="notice stack">
        <p>Clear this conversation? Dataset changes are kept.</p>
        <div className="actions"><button className="btn-secondary" disabled={busy} onClick={clear}>
          {clearing ? <><LoadingIcon /> Clearing conversation…</> : "Clear conversation"}
        </button>
          <button className="btn-secondary" disabled={clearing} onClick={() => { setConfirmClear(false); clearButton.current?.focus(); }}>Cancel</button></div>
        <span className="sr-only" role="status">{clearing ? "Clearing conversation…" : ""}</span>
      </div>}
    </div> : null}
    <div className="stack conversation" aria-label="Dataset conversation" aria-live="polite">
      {historyLoading && <LoadingStatus label="Loading conversation…" />}
      {entries?.map((entry, i) => <article className="chat-turn stack" key={i}>
        <p className="question"><strong>You</strong><br />{entry.question}</p>
        <div className="response stack"><strong>{entry.download_available ? "Dataset updated" : entry.intent === "manipulation" ? "Edit result" : "Answer"}</strong>
          <p>{renderMarkdown(entry.answer)}</p>
          {entry.download_available && <DownloadDatasetButton session={session} />}
        </div>
      </article>)}
      {submitted && <article className="chat-turn stack"><p className="question"><strong>You</strong><br />{submitted}</p><LoadingStatus label="Waiting for a response…" /></article>}
    </div>
    {historyError && entries === null && <div className="stack"><p className="notice error" role="alert">{historyError}</p>
      <button className="btn-secondary self-start" disabled={busy} onClick={() => setHistoryError("")}>Retry history</button></div>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="actions" aria-label="Suggested questions">
      {suggestions.map((suggestion) => <button className="btn-secondary" key={suggestion} disabled={busy} onClick={() => { setDraft(suggestion); input.current?.focus(); }}>{suggestion}</button>)}
    </div>
    <form className="stack" onSubmit={(event) => { event.preventDefault(); void ask(); }}>
      <label className="field-label">Question or edit request
        <textarea ref={input} className="field-control" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} rows={3}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(); } }} />
      </label>
      <button className="btn-primary self-start" disabled={busy || !draft.trim()}>
        {submitted ? <><LoadingIcon /> Request in progress…</> : <><Send size={16} aria-hidden="true" /> Send request</>}
      </button>
    </form>
  </div>;
}
