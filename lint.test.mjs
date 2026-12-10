import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inspectText, previewText, scanText } from "./encoding.mjs";

const cli = fileURLToPath(new URL("./cli.mjs", import.meta.url));
const legacy = "ေနေကာင္းလား";
const unicode = "နေကောင်းလား";
const ambiguous = "မဂၤလာပါ";

function run(cwd, ...args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
}

function workspace(t) {
  const folder = mkdtempSync(join(tmpdir(), "myanmar-lint-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

test("finds Zawgyi and distinguishes uncertain text", () => {
  const [high, low] = scanText(`${legacy} ${ambiguous}`);
  assert.equal(high.code, "likely-zawgyi");
  assert.equal(high.replacement, unicode);
  assert.equal(low.code, "review");
  assert.equal(low.replacement, undefined);
});

test("does not modify standard Burmese, Shan, digits or unchanged ambiguous text", () => {
  const source = "မြန်မာစာကို ယူနီကုဒ်ဖြင့် ရေးသားပါ။ ႁၢၼ်ႉၶၢႆၶူဝ်း ၁၂၃၄ စာ";
  assert.deepEqual(scanText(source), []);
  assert.equal(previewText(source), source);
});

test("keeps BOM, line endings, punctuation and neighboring Unicode intact", () => {
  const source = `\uFEFF🙂 ${legacy}။${unicode}\r\n${ambiguous}\r${legacy}\n`;
  const result = scanText(source);
  assert.equal(result[0].line, 1);
  assert.equal(result[0].column, 3);
  assert.equal(result[0].offsetUtf16, 4);
  assert.equal(source.slice(result[0].offsetUtf16, result[0].endOffsetUtf16), legacy);
  assert.equal(result[2].line, 3);
  assert.equal(previewText(source), `\uFEFF🙂 ${unicode}။${unicode}\r\n${ambiguous}\r${unicode}\n`);
});

test("grapheme inspection reports supplementary code points and offsets", () => {
  const inspected = inspectText("🙂မြ");
  assert.deepEqual(inspected.map(({ offsetUtf16 }) => offsetUtf16), [0, 2]);
  assert.deepEqual(inspected.map(({ codePoints }) => codePoints), [["U+1F642"], ["U+1019", "U+103C"]]);
});

test("directory scan is deterministic, deduplicates overlaps and skips dependencies and links", (t) => {
  const folder = workspace(t);
  writeFileSync(join(folder, "a.txt"), legacy);
  writeFileSync(join(folder, "b.json"), JSON.stringify({ translation: legacy }));
  mkdirSync(join(folder, "node_modules"));
  writeFileSync(join(folder, "node_modules", "ignored.txt"), legacy);
  symlinkSync(join(folder, "a.txt"), join(folder, "linked.txt"));
  const result = run(folder, "scan", ".", "a.txt", "--format", "json");
  assert.equal(result.status, 1, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.summary.scannedFiles, 2);
  assert.deepEqual(report.diagnostics.map(({ path }) => path), ["a.txt", "b.json"]);
});

test("input and option errors are distinct from findings", (t) => {
  const folder = workspace(t);
  writeFileSync(join(folder, "invalid.txt"), Buffer.from([0xc3, 0x28]));
  const result = run(folder, "scan", "invalid.txt", "--format", "json");
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).summary.errors, 1);
  assert.equal(run(folder, "scan", ".", "--threshold", "nan").status, 2);
});

test("review only fails a scan in strict mode and preview leaves the file untouched", (t) => {
  const folder = workspace(t);
  const source = join(folder, "review.txt");
  writeFileSync(source, ambiguous);
  assert.equal(run(folder, "scan", "review.txt").status, 0);
  assert.equal(run(folder, "scan", "review.txt", "--strict").status, 1);
  writeFileSync(source, legacy);
  const preview = run(folder, "preview", "review.txt");
  assert.equal(preview.stdout, unicode);
  assert.equal(readFileSync(source, "utf8"), legacy);
});
