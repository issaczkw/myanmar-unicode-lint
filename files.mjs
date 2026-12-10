import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";

const TEXT_EXTENSIONS = new Set([
  ".txt", ".md", ".mdx", ".json", ".jsonl", ".yaml", ".yml", ".toml", ".csv",
  ".po", ".xml", ".html", ".css", ".js", ".mjs", ".jsx", ".ts", ".tsx", ".vue",
  ".svelte", ".py", ".dart", ".rs", ".go", ".java", ".kt", ".swift",
]);
const IGNORED_DIRECTORIES = new Set(["node_modules", "dist", "build", "vendor", "coverage"]);
const MAX_BYTES = 2 * 1024 * 1024;
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export async function readText(file) {
  const info = await lstat(file);
  if (!info.isFile()) throw new Error("expected a regular file");
  if (info.size > MAX_BYTES) throw new Error("file exceeds the 2 MiB limit");
  const data = await readFile(file);
  if (data.length > MAX_BYTES) throw new Error("file exceeds the 2 MiB limit");
  if (data.includes(0)) throw new Error("file contains a NUL byte");
  return decoder.decode(data);
}

export async function discoverFiles(inputs) {
  const files = new Set();
  const errors = [];
  async function visit(path, explicit) {
    try {
      const info = await lstat(path);
      if (info.isDirectory()) {
        if (!explicit && (basename(path).startsWith(".") || IGNORED_DIRECTORIES.has(basename(path)))) return;
        const entries = await readdir(path);
        for (const name of entries.sort()) {
          if (!name.startsWith(".")) await visit(join(path, name), false);
        }
      } else if (info.isFile()) {
        if (explicit || TEXT_EXTENSIONS.has(extname(path).toLowerCase())) files.add(path);
      } else if (explicit) {
        throw new Error("expected a regular file or directory");
      }
    } catch (error) {
      errors.push({ path, message: error.message });
    }
  }
  for (const input of inputs) await visit(resolve(input), true);
  return { files: [...files].sort(), errors };
}
