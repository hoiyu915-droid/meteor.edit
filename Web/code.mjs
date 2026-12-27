import { EditorState, Compartment, Prec } from '@codemirror/state'
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  highlightSpecialChars,
  placeholder,
} from '@codemirror/view'
import {
  syntaxHighlighting,
  HighlightStyle,
  StreamLanguage,
  foldGutter,
  foldKeymap,
  bracketMatching,
  indentOnInput,
  indentUnit,
  codeFolding,
} from '@codemirror/language'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
} from '@codemirror/autocomplete'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { lintKeymap, lintGutter, linter } from '@codemirror/lint'
import { tags as t } from '@lezer/highlight'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { html } from '@codemirror/lang-html'
import { javascript, javascriptLanguage } from '@codemirror/lang-javascript'
import { nestedJSONColors, jsonColors, jsonTokens } from './json-colors.mjs'
import { json } from '@codemirror/lang-json'
import { css } from '@codemirror/lang-css'
import { less } from '@codemirror/lang-less'
import { python } from '@codemirror/lang-python'
import { yaml } from '@codemirror/lang-yaml'
import { xml } from '@codemirror/lang-xml'
import { sql } from '@codemirror/lang-sql'
import { rust } from '@codemirror/lang-rust'
import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { go } from '@codemirror/lang-go'
import { php } from '@codemirror/lang-php'
import { vue } from '@codemirror/lang-vue'
import { sass } from '@codemirror/lang-sass'
import * as clike from '@codemirror/legacy-modes/mode/clike'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { properties } from '@codemirror/legacy-modes/mode/properties'
import { diff } from '@codemirror/legacy-modes/mode/diff'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
import { powerShell } from '@codemirror/legacy-modes/mode/powershell'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { perl } from '@codemirror/legacy-modes/mode/perl'
import { lua } from '@codemirror/legacy-modes/mode/lua'
import { r } from '@codemirror/legacy-modes/mode/r'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { jinja2 } from '@codemirror/legacy-modes/mode/jinja2'
import { protobuf } from '@codemirror/legacy-modes/mode/protobuf'
import { julia } from '@codemirror/legacy-modes/mode/julia'
import { clojure } from '@codemirror/legacy-modes/mode/clojure'
import { groovy } from '@codemirror/legacy-modes/mode/groovy'
import { cmake } from '@codemirror/legacy-modes/mode/cmake'
import { http } from '@codemirror/legacy-modes/mode/http'
import { check, canValidate, formats } from './core.mjs'

const style = HighlightStyle.define([
  {
    tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword, t.bool, t.null, t.atom],
    color: 'var(--kw)',
    fontWeight: '550',
  },
  { tag: [t.name, t.variableName, t.self, t.labelName], color: 'var(--ink)' },
  { tag: [t.propertyName, t.attributeName, t.definition(t.propertyName)], color: 'var(--prop)' },
  {
    tag: [t.typeName, t.className, t.namespace, t.constant(t.name), t.number, t.unit, t.color],
    color: 'var(--num)',
  },
  {
    tag: [
      t.function(t.variableName),
      t.function(t.propertyName),
      t.definition(t.function(t.variableName)),
      t.macroName,
    ],
    color: 'var(--func)',
  },
  { tag: [t.string, t.character, t.attributeValue, t.regexp, t.special(t.string)], color: 'var(--str)' },
  {
    tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
    color: 'var(--comment)',
    fontStyle: 'italic',
  },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator, t.angleBracket], color: 'var(--punct)' },
  { tag: [t.meta, t.processingInstruction, t.annotation, t.escape], color: 'var(--num)' },
  { tag: [t.tagName, t.special(t.variableName)], color: 'var(--kw)' },
  {
    tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6],
    color: 'var(--head)',
    fontWeight: '700',
  },
  { tag: t.strong, fontWeight: '700', color: 'var(--head)' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: [t.monospace, t.inserted], color: 'var(--str)' },
  { tag: [t.deleted, t.invalid], color: 'var(--err)' },
  { tag: [t.url, t.link], color: 'var(--func)', textDecoration: 'underline' },
  { tag: [t.quote, t.list], color: 'var(--prop)' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
])
const tokenModes = {
  log: [
    [/^(?:ERROR|FATAL|CRITICAL|FAIL(?:ED)?)\b/i, 'deleted'],
    [/^(?:INFO|OK|SUCCESS|DEBUG|TRACE)\b/i, 'inserted'],
    [/^WARN(?:ING)?\b/i, 'keyword'],
    [/^\d{4}-\d\d-\d\d[\d:T. +\-Z]+/, 'number'],
  ],
  csv: [
    [/^"(?:""|[^"])*"/, 'string'],
    [/^,/, 'keyword'],
    [/^[^,"\n]+/, 'propertyName'],
  ],
  tsv: [
    [/^\t/, 'keyword'],
    [/^[^\t\n]+/, 'propertyName'],
  ],
  graphql: [
    [/^#.*/, 'comment'],
    [
      /^(?:type|query|mutation|fragment|on|input|interface|schema|enum|union|scalar|subscription|extend)\b/,
      'keyword',
    ],
    [/^[$@]\w+/, 'variableName.special'],
  ],
  make: [
    [/^#.*/, 'comment'],
    [/^\S+(?=\s*:)/, 'keyword'],
    [/^\$\([^)]+\)/, 'string'],
  ],
  mermaid: [
    [/^%%.*/, 'comment'],
    [
      /^(?:graph|flowchart|subgraph|end|classDef|style|sequenceDiagram|participant|loop|alt|else|stateDiagram|classDiagram|erDiagram|gantt|pie)\b/,
      'keyword',
    ],
    [/^(?:-->|==>|---|->>|-->>)/, 'number'],
  ],
  hcl: [
    [/^(?:#|\/\/).*/, 'comment'],
    [
      /^(?:resource|data|module|terraform|provider|variable|locals|output|for|in|if|true|false)\b/,
      'keyword',
    ],
  ],
  bat: [
    [/^(?:rem |::).*/i, 'comment'],
    [/^(?:echo|set|if|else|call|goto|for|in|do|endlocal|setlocal|exit)\b/i, 'keyword'],
    [/^%[^%]+%/, 'string'],
  ],
  rst: [
    [/^(\.{2} .*|={3,}|-{3,})/, 'heading'],
    [/^\*\*.*?\*\*/, 'strong'],
  ],
  git: [
    [/^#.*/, 'comment'],
    [/^!.*$/, 'keyword'],
    [/^\*+/, 'string'],
  ],
}
function simple(id) {
  return StreamLanguage.define({
    token(s) {
      for (const [pattern, tag] of tokenModes[id]) if (s.match(pattern)) return tag
      if (s.match(/^"(?:\\.|[^"\\])*"/)) return 'string'
      if (s.match(/^-?\d+(?:\.\d+)?/)) return 'number'
      if (!s.match(/^[\w-]+/)) s.next()
      return null
    },
  })
}
const modes = {
  js: () => javascript(),
  jsx: () => javascript({ jsx: true }),
  ts: () => javascript({ typescript: true }),
  tsx: () => javascript({ typescript: true, jsx: true }),
  json,
  jsonl: json,
  jsonc: () => javascriptLanguage.configure({ top: 'SingleExpression' }),
  json5: () => javascriptLanguage.configure({ top: 'SingleExpression' }),
  python,
  xml,
  yaml,
  html,
  astro: html,
  svelte: html,
  css,
  less,
  scss: sass,
  sass: () => sass({ indented: true }),
  sql,
  rust,
  cpp,
  java,
  go,
  php,
  vue,
}
const legacy = {
  ini: properties,
  env: properties,
  sh: shell,
  toml,
  swift,
  diff,
  docker: dockerFile,
  ps: powerShell,
  ruby,
  perl,
  lua,
  r,
  tex: stex,
  jinja: jinja2,
  protobuf,
  julia,
  clj: clojure,
  groovy,
  cmake,
  http,
  c: clike.c,
  cs: clike.csharp,
  objc: clike.objectiveC,
  kotlin: clike.kotlin,
  dart: clike.dart,
  scala: clike.scala,
}
const cache = new Map()
const byName = new Map(
  [...formats.values()].flatMap((x) => [x.id, x.fence, ...x.ext].map((k) => [k, x.id]))
)
export function mode(id) {
  if (cache.has(id)) return cache.get(id)
  let result = []
  if (id === 'md')
    result = markdown({
      base: markdownLanguage,
      pasteURLAsLink: false,
      codeLanguages: (info) => {
        const key = byName.get(info.toLowerCase().split(/\s+/)[0])
        if (!key || key === 'md') return null
        const m = mode(key)
        return m.language || (m.parser && m) || null
      },
    })
  else if (modes[id]) result = modes[id]()
  else if (legacy[id]) result = StreamLanguage.define(legacy[id])
  else if (tokenModes[id]) result = simple(id)
  cache.set(id, result)
  return result
}
export const configuration = new Compartment()
export const translations = {
  Find: '尋找',
  Replace: '取代為',
  next: '下一個',
  previous: '上一個',
  all: '全選',
  'match case': '區分大小寫',
  regexp: '正規表示式',
  'by word': '完整單字',
  replace: '取代',
  'replace all': '全部取代',
  close: '關閉',
  'Go to line': '前往行號',
  go: '前往',
  'Fold line': '摺疊',
  'Unfold line': '展開',
  'folded code': '已摺疊',
  'No diagnostics': '未發現問題',
  'No matching options': '無符合項目',
  Completions: '自動完成',
}
export function languageSettings(doc, prefs) {
  const big = doc.large,
    id = doc.lang
  let depth = doc.indent || prefs.indent || 2
  const settings = [EditorState.tabSize.of(depth), indentUnit.of(doc.tabs ? '\t' : ' '.repeat(depth))]
  if (id.startsWith('json')) settings.push(jsonColors(id))
  if (prefs.numbers) settings.push(lineNumbers(), highlightActiveLineGutter())
  if (prefs.wrap && !big) settings.push(EditorView.lineWrapping)
  if (!big) {
    settings.push(
      mode(id),
      bracketMatching(),
      codeFolding(),
      foldGutter({ openText: '⌄', closedText: '›' }),
      indentOnInput()
    )
    if (!['text', 'log', 'csv', 'tsv', 'md', 'rst', 'diff', 'git'].includes(id))
      settings.push(closeBrackets(), autocompletion({ activateOnTyping: true, maxRenderedOptions: 10 }))
    if (canValidate(id))
      settings.push(
        lintGutter(),
        linter(
          (view) => {
            if (view.state.doc.length > 800000 || !view.state.doc.length) return []
            const err = check(view.state.doc.toString(), id)
            if (!err) return []
            const from = Math.min(view.state.doc.length, err.offset || 0)
            return [
              {
                from,
                to: Math.min(view.state.doc.length, from + 1),
                severity: 'error',
                message: err.message,
              },
            ]
          },
          { delay: 600 }
        )
      )
  }
  settings.push(placeholder(doc.note ? '記下想法…' : '開始輸入，或貼上程式碼…'))
  return settings
}
export function stateFor(doc, prefs, onUpdate) {
  return EditorState.create({
    doc: doc.content,
    extensions: [
      EditorState.phrases.of(translations),
      EditorState.allowMultipleSelections.of(true),
      EditorState.readOnly.of(!!doc.readonly),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      dropCursor(),
      rectangularSelection(),
      crosshairCursor(),
      syntaxHighlighting(style),
      nestedJSONColors,
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      configuration.of(languageSettings(doc, prefs)),
      EditorView.contentAttributes.of({
        'aria-label': '程式碼編輯器',
        spellcheck: 'false',
        autocapitalize: 'off',
        autocorrect: 'off',
        translate: 'no',
      }),
      Prec.low(
        keymap.of([
          ...closeBracketsKeymap,
          ...completionKeymap,
          indentWithTab,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...lintKeymap,
        ])
      ),
      EditorView.updateListener.of(onUpdate),
    ],
  })
}
import { highlightCode, classHighlighter } from '@lezer/highlight'
export function highlightPreview(block, tag) {
  const lang = byName.get((tag || '').toLowerCase().split(/\s+/)[0])
  if (!lang || lang === 'md') return
  const parser = mode(lang).language?.parser || mode(lang).parser
  const code = block.textContent
  if (!parser || code.length > 160000) return
  const contents = document.createDocumentFragment()
  if (lang.startsWith('json')) {
    let end = 0
    for (const t of jsonTokens(code, lang === 'json5')) {
      if (end < t.from) contents.append(code.slice(end, t.from))
      const token = document.createElement('span')
      token.className = 'me-json-' + t.kind
      token.textContent = code.slice(t.from, t.to)
      contents.append(token)
      end = t.to
    }
    contents.append(code.slice(end))
    block.replaceChildren(contents)
    return
  }
  highlightCode(
    code,
    parser.parse(code),
    classHighlighter,
    (s, cls) => {
      if (!cls) {
        contents.append(s)
        return
      }
      const el = document.createElement('span')
      el.className = cls
      el.textContent = s
      contents.append(el)
    },
    () => contents.append('\n')
  )
  block.replaceChildren(contents)
}
