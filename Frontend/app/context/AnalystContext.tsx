import { createContext, useContext, useReducer, useRef } from "react";
import type { ReactNode } from "react";
import { analyzeData, errorMessage, uploadCSV } from "../lib/api";
import type { UploadResult } from "../lib/api";
import { normalizeAnalysis } from "../lib/figures";
import type { Analysis } from "../lib/figures";
import type { Preview } from "../lib/preview";

interface Workspace {
  version: number;
  name: string;
  preview: Preview | null;
  upload: UploadResult | null;
  analysis: Analysis | null;
  run: number;
  changed: boolean;
  phase: "idle" | "uploading" | "analyzing" | "ready";
  progress: number | null;
  error: string;
  chatBusy: boolean;
}

const initial: Workspace = {
  version: 0, name: "", preview: null, upload: null, analysis: null, run: 0,
  changed: false, phase: "idle", progress: null, error: "", chatBusy: false,
};

type Action =
  | { type: "replace"; version: number; name: string; preview: Preview | null }
  | { type: "update"; version: number; fields: Partial<Omit<Workspace, "version">> };

function reducer(state: Workspace, action: Action): Workspace {
  if (action.type === "replace") {
    return { ...initial, phase: "uploading", version: action.version, name: action.name, preview: action.preview };
  }
  return state.version === action.version ? { ...state, ...action.fields } : state;
}

interface AnalystContextValue {
  state: Workspace;
  start: (file: File, preview: Preview | null) => Promise<"ready" | "analysis-error" | "upload-error" | "superseded">;
  retry: () => Promise<boolean>;
  beginChat: () => boolean;
  finishChat: (changed?: boolean) => void;
}

const AnalystContext = createContext<AnalystContextValue | null>(null);

export function AnalystProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const version = useRef(0);
  const request = useRef<AbortController | null>(null);
  const activeChat = useRef<number | null>(null);

  function update(fields: Partial<Omit<Workspace, "version">>, id: number) {
    dispatch({ type: "update", version: id, fields });
  }

  async function analyze(upload: UploadResult, id: number, controller: AbortController) {
    update({ phase: "analyzing", error: "", upload }, id);
    try {
      const analysis = normalizeAnalysis(await analyzeData(upload.session_id, controller.signal));
      if (controller.signal.aborted || version.current !== id) return false;
      update({ analysis, run: state.run + 1, phase: "ready" }, id);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        update({ phase: state.version === id && state.analysis ? "ready" : "idle",
          error: errorMessage(error, "Analysis could not finish. Try again using the uploaded dataset.") }, id);
      }
      return false;
    }
  }

  async function start(file: File, preview: Preview | null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const id = ++version.current;
    dispatch({ type: "replace", version: id, name: file.name, preview });
    try {
      const upload = await uploadCSV(file, controller.signal, (progress) => {
        if (!controller.signal.aborted) update({ progress }, id);
      });
      if (controller.signal.aborted || version.current !== id) return "superseded";
      const ready = await analyze(upload, id, controller);
      return controller.signal.aborted || version.current !== id ? "superseded" : ready ? "ready" : "analysis-error";
    } catch (error) {
      if (!controller.signal.aborted) {
        update({ phase: "idle", error: errorMessage(error, "Could not upload this file. Check that it is a readable CSV and try again.") }, id);
      }
      return controller.signal.aborted ? "superseded" : "upload-error";
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  async function retry() {
    if (!state.upload || request.current || activeChat.current === state.version) return false;
    const controller = new AbortController();
    request.current = controller;
    try {
      return await analyze(state.upload, state.version, controller);
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  function beginChat() {
    if (!state.upload || request.current || activeChat.current === state.version || version.current !== state.version) return false;
    activeChat.current = state.version;
    update({ chatBusy: true }, state.version);
    return true;
  }

  function finishChat(changed = false) {
    if (activeChat.current === state.version) activeChat.current = null;
    update(changed ? { chatBusy: false, changed: true } : { chatBusy: false }, state.version);
  }

  return <AnalystContext.Provider value={{ state, start, retry, beginChat, finishChat }}>{children}</AnalystContext.Provider>;
}

export function useAnalyst() {
  const context = useContext(AnalystContext);
  if (!context) throw new Error("Missing AnalystProvider");
  return context;
}
