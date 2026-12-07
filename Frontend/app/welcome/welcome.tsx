import { useState } from "react";
import axios from "axios";

export function Welcome() {
  const [query, setQuery] = useState<string>("");
  const [response, setResponse] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // Handle file input
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
    }
  };

  // Send data to backend
  const handleSubmit = async () => {
    try {
      setLoading(true);

      const url = import.meta.env.VITE_BACKEND_URL;

      const formData = new FormData();
      formData.append("query", query);

      if (file) {
        formData.append("file", file);
      }

      const res = await axios.post(`${url}/upload`, formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });

      setResponse(res.data.response);
    } catch (err) {
      console.error("Error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4 sm:p-6">
      <div className="surface-panel p-5 sm:p-7 w-full max-w-lg space-y-5">

        {/* Title */}
        <h1 className="section-heading text-center">
          AI Query Tool 🚀
        </h1>

        {/* Query Input */}
        <input
          type="text"
          aria-label="Query"
          placeholder="Type your query..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="field-control w-full p-3 text-sm"
        />

        {/* File Upload */}
        <div className="flex flex-col gap-2">
          <label htmlFor="welcome-file" className="text-sm text-secondary font-medium">Upload CSV (optional)</label>
          <input
            id="welcome-file"
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            className="w-full text-sm text-secondary"
          />
          {file && (
            <p className="text-sm text-muted">
              Selected: {file.name}
            </p>
          )}
        </div>

        {/* Submit Button */}
        <button
          onClick={handleSubmit}
          disabled={loading}
          className="btn-primary w-full py-2.5 text-sm"
        >
          {loading ? "Processing..." : "Submit"}
        </button>

        {/* Response Section */}
        {response && (
          <div className="rounded-lg border border-subtle bg-soft p-4">
            <h2 className="font-semibold mb-2">Response:</h2>
            <p className="text-secondary whitespace-pre-wrap text-sm">{response}</p>
          </div>
        )}
      </div>
    </div>
  );
}
