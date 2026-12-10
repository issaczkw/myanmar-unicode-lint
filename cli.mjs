#!/usr/bin/env node
import { extname, relative } from "node:path";
import { parseArgs } from "node:util";
import { DEFAULT_THRESHOLD, inspectText, previewText, scanText } from "./encoding.mjs";
import { discoverFiles, readText } from "./files.mjs";

const HELP = `Myanmar Unicode Lint

  myanmar-lint scan <path...> [--format text|json] [--threshold 0.98] [--strict]
  myanmar-lint preview <file.txt> [--threshold 0.98]
  myanmar-lint inspect <text>

scan       Report likely Zawgyi spans and low-confidence matches.
preview    Print proposed fixes for a plain text file. Leave the source untouched.
inspect    Show Unicode code points and grapheme boundaries.
`;

function parseThreshold(value = String(DEFAULT_THRESHOLD)) {
  const threshold = Number(value);
  if (!Number.isFinite(threshold) || threshold < 0.5 || threshold > 1) {
    throw new Error("--threshold must be between 0.5 and 1");
  }
  return threshold;
}

function displayPath(path) {
  return relative(process.cwd(), path) || ".";
}

function printReport(report, format) {
  if (format === "json") {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  for (const { path, line, column, code, score, text, replacement } of report.diagnostics) {
    console.log(`${JSON.stringify(path)}:${line}:${column}  ${code} (${(score * 100).toFixed(1)}%)  ${JSON.stringify(text)}`);
    if (replacement !== undefined) console.log(`  → ${JSON.stringify(replacement)}`);
  }
  for (const { path, message } of report.errors) console.error(`${JSON.stringify(path)}: ${message}`);
  const { scannedFiles, likelyZawgyi, review, errors } = report.summary;
  console.log(`Scanned ${scannedFiles} file(s) · ${likelyZawgyi} likely Zawgyi · ${review} to review · ${errors} error(s)`);
}

async function scan(paths, values) {
  if (!paths.length) throw new Error("provide at least one path to scan");
  const threshold = parseThreshold(values.threshold);
  const format = values.format ?? "text";
  if (format !== "text" && format !== "json") throw new Error("--format must be text or json");
  const { files, errors } = await discoverFiles(paths);
  const diagnostics = [];
  let scannedFiles = 0;
  for (const file of files) {
    try {
      const content = await readText(file);
      const path = displayPath(file);
      for (const issue of scanText(content, threshold)) diagnostics.push({ path, ...issue });
      scannedFiles++;
    } catch (error) {
      errors.push({ path: file, message: error.message });
    }
  }
  const likelyZawgyi = diagnostics.filter((issue) => issue.code === "likely-zawgyi").length;
  const review = diagnostics.length - likelyZawgyi;
  printReport({
    schemaVersion: 1,
    summary: { scannedFiles, likelyZawgyi, review, errors: errors.length },
    diagnostics,
    errors: errors.map((error) => ({ ...error, path: displayPath(error.path) })),
  }, format);
  if (errors.length) return 2;
  return likelyZawgyi > 0 || (values.strict && review > 0) ? 1 : 0;
}

async function main(args) {
  const [command, ...rest] = args;
  if (!command || command === "--help" || command === "-h") {
    console.log(HELP.trimEnd());
    return 0;
  }
  if (command === "inspect") {
    if (rest.length !== 1) throw new Error("provide one quoted string to inspect");
    console.log(JSON.stringify(inspectText(rest[0]), null, 2));
    return 0;
  }
  if (command !== "scan" && command !== "preview") throw new Error(`unknown command: ${command}`);
  const options = { threshold: { type: "string" } };
  if (command === "scan") {
    options.format = { type: "string" };
    options.strict = { type: "boolean" };
  }
  const { positionals, values } = parseArgs({ args: rest, allowPositionals: true, options });
  if (command === "scan") return scan(positionals, values);
  if (positionals.length !== 1 || extname(positionals[0]).toLowerCase() !== ".txt") {
    throw new Error("preview requires one .txt file");
  }
  process.stdout.write(previewText(await readText(positionals[0]), parseThreshold(values.threshold)));
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
