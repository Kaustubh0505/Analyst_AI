export interface Preview {
  columns: string[];
  rows: string[][];
}

export async function readPreview(file: Blob): Promise<Preview> {
  const limit = 256 * 1024;
  const bytes = await file.slice(0, limit).arrayBuffer();
  const truncated = file.size > limit;
  const input = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: truncated });
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closed = false;

  function endField() {
    row.push(field);
    field = "";
    closed = false;
  }

  function endRow() {
    endField();
    if (row.length > 1 || row[0].trim()) records.push(row);
    row = [];
  }

  for (let i = 0; i < input.length && records.length < 26; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (input[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (char === ",") endField();
    else if (char === "\n" || char === "\r") {
      endRow();
      if (char === "\r" && input[i + 1] === "\n") i++;
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') throw new Error("Unexpected quote");
    else field += char;
  }

  if (records.length < 26 && !truncated) {
    if (quoted) throw new Error("Unclosed quoted field");
    if (row.length || field || closed) endRow();
  }

  const [columns, ...rows] = records;
  if (!columns || rows.some((cells) => cells.length !== columns.length)) {
    throw new Error("Preview unavailable");
  }
  return { columns, rows };
}
