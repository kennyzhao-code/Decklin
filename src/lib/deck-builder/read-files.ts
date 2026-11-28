import type { SourceFile, SourceFileRole, SourceTable } from "./types";

export const MAX_SOURCE_TEXT_CHARS = 50_000;
export const MAX_TABLE_ROWS = 200;

/** File types the "Build with Decklin" flow accepts. */
export const BUILDER_ACCEPT = ".md,.markdown,.txt,.csv,.tsv,.json,.pdf,image/*";

const ext = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export function inferRole(file: Pick<File, "name" | "type">): SourceFileRole {
  const e = ext(file.name);
  if (e === "csv" || e === "tsv") return "metrics";
  if (file.type.startsWith("image/")) return "media";
  return "context";
}

/** RFC 4180-style parser: quoted fields, escaped quotes, commas/newlines inside quotes. */
export function parseDelimited(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  row.push(field.trim());
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

export function parseTable(text: string, delimiter = ","): SourceTable {
  const [headers = [], ...rows] = parseDelimited(text, delimiter);
  return { headers, rows: rows.slice(0, MAX_TABLE_ROWS) };
}

const isTextLike = (file: File) =>
  file.type.startsWith("text/") ||
  ["md", "markdown", "txt", "csv", "tsv", "json"].includes(ext(file.name));

let seq = 0;
const newId = () => `src-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Read one dropped file into a SourceFile. Never throws: problems go in `unreadableReason`. */
export async function readSourceFile(
  file: File,
  role: SourceFileRole = inferRole(file)
): Promise<SourceFile> {
  const base: SourceFile = {
    id: newId(),
    name: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    role,
  };

  if (file.type.startsWith("image/")) {
    return { ...base, objectUrl: URL.createObjectURL(file) };
  }

  if (!isTextLike(file)) {
    return {
      ...base,
      unreadableReason:
        ext(file.name) === "pdf"
          ? "PDF text extraction isn't supported yet. The file is attached but not used for slides."
          : "This file type can't be read as text.",
    };
  }

  try {
    const raw = await file.text();
    const truncated = raw.length > MAX_SOURCE_TEXT_CHARS;
    const text = truncated ? raw.slice(0, MAX_SOURCE_TEXT_CHARS) : raw;
    const e = ext(file.name);
    const table =
      e === "csv" || e === "tsv" ? parseTable(text, e === "tsv" ? "\t" : ",") : undefined;
    return { ...base, text, truncated, table };
  } catch {
    return { ...base, unreadableReason: "The file could not be read." };
  }
}

/** Change a file's role, parsing it as a table if it becomes metrics. */
export function withRole(file: SourceFile, role: SourceFileRole): SourceFile {
  if (role === file.role) return file;
  if (role === "metrics" && !file.table && file.text) {
    const delimiter = ext(file.name) === "tsv" ? "\t" : ",";
    return { ...file, role, table: parseTable(file.text, delimiter) };
  }
  return { ...file, role };
}

export function releaseSourceFile(file: SourceFile) {
  if (file.objectUrl) URL.revokeObjectURL(file.objectUrl);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
