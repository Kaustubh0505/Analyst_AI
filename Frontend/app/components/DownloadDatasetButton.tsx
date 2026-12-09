import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { errorMessage, exportDataset } from "../lib/api";
import { downloadBlob } from "../lib/download";
import { LoadingIcon } from "./LoadingIndicator";

export function DownloadDatasetButton({ session }: { session: string }) {
  const request = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setDownloading(true);
    setError("");
    try {
      const csv = await exportDataset(session, controller.signal);
      if (!controller.signal.aborted) downloadBlob(csv, "exported_data.csv");
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure, "Could not download the CSV. Try again."));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  return <div className="stack dataset-export">
    <button type="button" className="btn-secondary dataset-download" disabled={downloading} onClick={() => void download()}>
      {downloading ? <><LoadingIcon /> Preparing CSV…</> : <><Download size={16} aria-hidden="true" /> Download current CSV</>}
    </button>
    <span role="status" className="sr-only">{downloading ? "Preparing CSV download…" : ""}</span>
    {error && <p role="alert" className="notice error">{error}</p>}
  </div>;
}
