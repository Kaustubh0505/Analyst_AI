/**
 * Converts a subset of Markdown in LLM responses into React elements.
 * Currently supports:
 *   - **bold** → <strong>bold</strong>
 *   - `code` → <code>code</code>
 */
export function renderMarkdown(text: string): React.ReactNode[] {
  // Split on **...** and `...` patterns
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i}>{part.slice(1, -1)}</code>
      );
    }
    return part;
  });
}
