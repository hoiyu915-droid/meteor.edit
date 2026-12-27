import { Decoration, ViewPlugin } from '@codemirror/view'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { jsonLanguage } from '@codemirror/lang-json'
import { createScanner, SyntaxKind as K } from 'jsonc-parser'

const selectors = [
  [tags.propertyName, 'key'],
  [tags.string, 'string'],
  [tags.number, 'number'],
  [tags.bool, 'boolean'],
  [tags.null, 'null'],
  [tags.bracket, 'bracket'],
  [tags.comment, 'comment'],
].map(([tag, kind]) => ({ tag, class: 'me-json-' + kind }))
export const nestedJSONColors = syntaxHighlighting(
  HighlightStyle.define(selectors, { scope: jsonLanguage })
)

const token = Object.freeze({
  [K.NumericLiteral]: 'number',
  [K.NullKeyword]: 'null',
  [K.TrueKeyword]: 'boolean',
  [K.FalseKeyword]: 'boolean',
  [K.OpenBraceToken]: 'bracket',
  [K.CloseBraceToken]: 'bracket',
  [K.OpenBracketToken]: 'bracket',
  [K.CloseBracketToken]: 'bracket',
  [K.LineCommentTrivia]: 'comment',
  [K.BlockCommentTrivia]: 'comment',
})
// JSON Lines, comments and partially typed records must not depend on a
// successful parse of the entire document. Only decorate visible text.
export function jsonTokens(source, json5 = false) {
  const tokens = []
  if (json5) {
    // JSON5 allows single-quoted strings, bare keys and hexadecimal numbers.
    const pattern =
      /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|[-+]?(?:0[xX][\da-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|Infinity|NaN)|[\p{L}_$][\p{L}\p{N}_$]*|[{}\[\]]/gu
    for (const m of source.matchAll(pattern)) {
      const s = m[0],
        from = m.index,
        to = from + s.length
      let kind = s.startsWith('/')
        ? 'comment'
        : /^[{}\[\]]$/.test(s)
          ? 'bracket'
          : /^\s*:/.test(source.slice(to, to + 128))
            ? 'key'
            : /^['"]/.test(s)
              ? 'string'
              : /^(?:true|false)$/.test(s)
                ? 'boolean'
                : s === 'null'
                  ? 'null'
                  : /^[\d+.\-]|Infinity|NaN/.test(s)
                    ? 'number'
                    : null
      if (kind) tokens.push({ from, to, kind })
    }
    return tokens
  }
  const scanner = createScanner(source, false)
  let lastString = null
  for (let t = scanner.scan(); t !== K.EOF; t = scanner.scan()) {
    const from = scanner.getTokenOffset(),
      to = from + scanner.getTokenLength()
    if (t === K.Trivia || t === K.LineBreakTrivia) continue
    if (t === K.ColonToken && lastString) lastString.kind = 'key'
    const kind = t === K.StringLiteral ? 'string' : token[t]
    const entry = { from, to, kind }
    if (kind && to > from) tokens.push(entry)
    if (kind !== 'comment') lastString = kind === 'string' ? entry : null
  }
  return tokens
}
const marks = new Map()
function decoration(kind) {
  if (!marks.has(kind)) marks.set(kind, Decoration.mark({ class: 'me-json-' + kind }))
  return marks.get(kind)
}
function visibleJSON(view, lang) {
  const ranges = []
  const doc = view.state.doc
  let end = -1
  for (const range of view.visibleRanges) {
    // Use the entire line when practical so horizontal scrolling in compact
    // JSON keeps the lexical context. Bound work on multi-megabyte lines.
    const first = doc.lineAt(range.from),
      last = doc.lineAt(range.to)
    const base = Math.max(end, first.from, range.from - 65536)
    const to = Math.min(last.to, range.to + 1024)
    if (to <= base) continue
    const src = doc.sliceString(base, to)
    for (const t of jsonTokens(src, lang === 'json5')) {
      if (t.to + base > range.from && t.from + base < range.to)
        ranges.push(decoration(t.kind).range(t.from + base, t.to + base))
    }
    end = to
  }
  return Decoration.set(ranges, true)
}
export function jsonColors(lang) {
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.decorations = visibleJSON(view, lang)
      }
      update(change) {
        if (change.docChanged || change.viewportChanged)
          this.decorations = visibleJSON(change.view, lang)
      }
    },
    { decorations: (p) => p.decorations }
  )
}
