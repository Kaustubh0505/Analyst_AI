import axios from "axios";

const BASE_URL = import.meta.env.VITE_BACKEND_URL ?? "http://127.0.0.1:8000";
export const api = axios.create({ baseURL: BASE_URL });

export interface UploadResult {
  session_id: string;
  rows: number;
  columns: string[];
}

export interface QueryEntry {
  question: string;
  answer: string;
  intent: string;
  download_available: boolean;
}

export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function errorMessage(error: unknown, fallback: string) {
  if (!axios.isAxiosError(error)) return fallback;
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") {
    if (/no data (uploaded|found)|no session/i.test(detail)) {
      return "This dataset session has expired. Upload the CSV again.";
    }
    return detail;
  }
  if (Array.isArray(detail) && typeof detail[0]?.msg === "string") return detail[0].msg;
  return fallback;
}

export async function uploadCSV(file: File, signal: AbortSignal, onProgress: (percent: number | null) => void) {
  const body = new FormData();
  body.append("file", file);
  const { data } = await api.post<UploadResult>("/upload", body, {
    signal,
    onUploadProgress: ({ loaded, total }) => onProgress(total ? Math.min(100, Math.floor(100 * loaded / total)) : null),
  });
  if (typeof data?.session_id !== "string" || !Number.isSafeInteger(data.rows) ||
      !Array.isArray(data.columns) || strings(data.columns).length !== data.columns.length) {
    throw new Error("Invalid upload response");
  }
  return data;
}

export async function analyzeData(session_id: string, signal: AbortSignal) {
  return (await api.post<unknown>("/analyze", null, { params: { session_id }, signal })).data;
}

export async function queryData(question: string, session_id: string) {
  return (await api.post<Omit<QueryEntry, "question">>("/query", { question, session_id })).data;
}

export async function fetchQueryHistory(session_id: string, signal?: AbortSignal) {
  return (await api.get<{history: QueryEntry[]}>("/query/history", { params: { session_id }, signal })).data.history;
}

export async function clearQueryHistory(session_id: string) {
  await api.delete("/query/history", { params: { session_id } });
}

export async function fetchReport(session_id: string, signal: AbortSignal) {
  return (await api.get<{report: string}>("/report", { params: { session_id }, signal })).data;
}

export async function exportDataset(session_id: string, signal: AbortSignal) {
  return (await api.get<Blob>("/export", { params: { session_id }, responseType: "blob", signal })).data;
}
