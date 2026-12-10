# Myanmar Unicode Lint

Find likely Zawgyi text in Myanmar-language files and preview Unicode replacements from your terminal.

မြန်မာစာထဲမှာ ဇော်ဂျီဖြစ်နိုင်တဲ့ စာသားတွေကို ရှာပြီး ယူနီကုဒ်နဲ့ ဘယ်လိုပြောင်းမလဲဆိုတာ ကြိုကြည့်နိုင်ပါတယ်။

## Quick start

Requires Node.js 20+. The detector and converter ship with the project and run offline.

```sh
node cli.mjs scan mixed.txt
node cli.mjs preview mixed.txt
node cli.mjs inspect 'မြန်မာ'
npm test
```

```text
"mixed.txt":2:9  likely-zawgyi (100.0%)  "ေနေကာင္းလား"
  → "နေကောင်းလား"
"mixed.txt":3:9  review (53.8%)  "မဂၤလာပါ"
Scanned 1 file(s) · 1 likely Zawgyi · 1 to review · 0 error(s)
```

`preview` prints a plain-text copy with high-confidence changes. The source file stays untouched, and the preview preserves punctuation, line endings, and any UTF-8 byte-order mark. Use `inspect` to see the code points and grapheme boundaries for a quoted string.

## Scan a codebase

```sh
node cli.mjs scan ./locales ./content --format json
```

Directory scans pick up common UTF-8 source, localization, and document files. They skip hidden entries, build artifacts, dependencies, and symlinks. You can pass an individual UTF-8 file explicitly. Each file is limited to 2 MiB.

JSON reports include zero-based UTF-16 offsets for slicing strings and one-based line and code-point columns for display. End positions are exclusive. The scan reads literal text, so escaped strings such as `\u1019` need to be decoded before scanning.

| Status | Meaning |
| --- | --- |
| 0 | No high-confidence findings |
| 1 | High-confidence findings, or review findings when using `--strict` |
| 2 | Invalid input, unreadable files, or invalid command options |

## How detection works

The scanner scores contiguous Myanmar-script spans. A replacement is offered when the conversion changes the span, the score is at least 0.98, and the span has at least four code points. Scores of 0.50 or higher that fall short of those conditions are listed for review if conversion would change the text. Use `--threshold` to tune the high-confidence cutoff for your own corpus.

Short spans and mixed encodings can be hard to classify. Review suggestions before applying them, especially in multilingual files. The Myanmar script is used by Burmese, Shan, Mon, Karen, and other languages. [Unicode Myanmar FAQ](https://www.unicode.org/faq/myanmar.html)

Detection uses the Myanmar Tools model, and conversion uses its implementation of CLDR rules. [Myanmar Tools](https://github.com/google/myanmar-tools)

## Bundled code

`vendor/` contains the upstream [detector](https://ajax.googleapis.com/ajax/libs/myanmar-tools/1.2.1/zawgyi_detector.min.js) and [converter](https://ajax.googleapis.com/ajax/libs/myanmar-tools/1.2.1/zawgyi_converter.min.js) from Myanmar Tools 1.2.1. Their [Apache 2.0 license](vendor/LICENSE-APACHE-2.0.txt) is included.
