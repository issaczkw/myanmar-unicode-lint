import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const engine = createContext({ atob });
for (const name of ["detector", "converter"]) {
  const url = new URL(`./vendor/zawgyi_${name}.min.js`, import.meta.url);
  runInContext(readFileSync(url, "utf8"), engine, { filename: url.pathname });
}
const detector = new engine.google_myanmar_tools.ZawgyiDetector();
const converter = new engine.google_myanmar_tools.ZawgyiConverter();

const MYANMAR_RUN = /[\u1000-\u103f\u1050-\u108f\u109a-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff\u{116d0}-\u{116ff}\u200c\u200d]+/gu;
const MYANMAR_EXTENSION = /[\uaa60-\uaa7f\ua9e0-\ua9ff\u{116d0}-\u{116ff}]/u;
const HAS_LETTER = /\p{Letter}/u;
const REVIEW_THRESHOLD = 0.5;
export const DEFAULT_THRESHOLD = 0.98;

function isEdgePunctuation(char) {
  return char !== undefined && /[\p{Punctuation}\p{Number}\u200c\u200d]/u.test(char);
}

function trimCandidate(run) {
  const chars = [...run];
  let left = 0;
  let right = chars.length;
  while (left < right && isEdgePunctuation(chars[left])) left++;
  while (right > left && isEdgePunctuation(chars[right - 1])) right--;
  return {
    text: chars.slice(left, right).join(""),
    removed: chars.slice(0, left).join("").length,
  };
}

export function scanText(source, threshold = DEFAULT_THRESHOLD) {
  if (!Number.isFinite(threshold) || threshold < REVIEW_THRESHOLD || threshold > 1) {
    throw new RangeError("threshold must be between 0.5 and 1");
  }
  const diagnostics = [];
  const lines = source.split(/(\r\n|\n|\r)/);
  let lineOffset = 0;
  for (let index = 0; index < lines.length; index += 2) {
    const bomWidth = index === 0 && lines[index].startsWith("\uFEFF") ? 1 : 0;
    const line = lines[index].slice(bomWidth);
    let cursor = 0;
    let column = 1;
    for (const match of line.matchAll(MYANMAR_RUN)) {
      const { text, removed } = trimCandidate(match[0]);
      if (!HAS_LETTER.test(text) || MYANMAR_EXTENSION.test(text)) continue;

      const score = detector.getZawgyiProbability(text);
      if (!(score >= REVIEW_THRESHOLD)) continue;
      const replacement = converter.zawgyiToUnicode(text);
      if (replacement === text) continue;

      const start = match.index + removed;
      const offset = lineOffset + bomWidth + start;
      column += [...line.slice(cursor, start)].length;
      cursor = start;
      const length = [...text].length;
      const confident = score >= threshold && length >= 4;
      diagnostics.push({
        code: confident ? "likely-zawgyi" : "review",
        line: index / 2 + 1,
        column,
        endColumn: column + length,
        offsetUtf16: offset,
        endOffsetUtf16: offset + text.length,
        score,
        text,
        ...(confident ? { replacement } : {}),
      });
    }
    lineOffset += lines[index].length + (lines[index + 1]?.length ?? 0);
  }
  return diagnostics;
}

export function previewText(source, threshold = DEFAULT_THRESHOLD) {
  let cursor = 0;
  const output = [];
  for (const issue of scanText(source, threshold)) {
    if (issue.replacement === undefined) continue;
    output.push(source.slice(cursor, issue.offsetUtf16), issue.replacement);
    cursor = issue.endOffsetUtf16;
  }
  return output.join("") + source.slice(cursor);
}

export function inspectText(source) {
  return [...new Intl.Segmenter("my", { granularity: "grapheme" }).segment(source)].map(
    ({ segment, index }) => ({
      text: segment,
      offsetUtf16: index,
      codePoints: [...segment].map((char) => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`),
    }),
  );
}
