import { parse, printParseErrorCode, format, applyEdits, createScanner, SyntaxKind } from 'jsonc-parser'
import JSON5 from 'json5'
import { parseAllDocuments, LineCounter } from 'yaml'
import { parse as parseTOML } from 'smol-toml'
import definitions from './formats.json' with { type: 'json' }

export const formats = new Map(
  definitions.map(([id, label, ext, fence]) => [id, { id, label, ext: ext.split(' '), fence }])
)
const names = new Map([...formats.values()].flatMap((f) => f.ext.map((e) => [e, f.id])))
export function detect(name = '') {
  const n = name.split('/').pop().toLowerCase()
  if (/^\.env(\.|$)/.test(n)) return 'env'
  if (/^dockerfile(\.|$)/.test(n)) return 'docker'
  if (n === 'cmakelists.txt') return 'cmake'
  if (/^\.(zshrc|bashrc|bash_profile|zprofile|profile)$/.test(n)) return 'sh'
  if (
    /^\.(prettierrc|eslintrc|babelrc|swcrc)$/.test(n) ||
    n === 'tsconfig.json' ||
    n === 'jsconfig.json'
  )
    return 'jsonc'
  if (n === '.cursorrules' || n === '.windsurfrules') return 'md'
  if (n === 'requirements.txt' || n === '.npmrc' || n === '.gitconfig') return 'ini'
  if (n.endsWith('.mts')) return 'ts'
  return names.get(n.split('.').pop()) || 'text'
}
export function fenced(text, language) {
  let size = 3
  for (const m of text.matchAll(/\x60+/g)) size = Math.max(size, m[0].length + 1)
  const fence = '\x60'.repeat(size)
  return (
    fence +
    (formats.get(language)?.fence || 'text') +
    '\n' +
    text +
    (text.endsWith('\n') ? '' : '\n') +
    fence
  )
}
export const canValidate = (id) =>
  ['json', 'jsonl', 'jsonc', 'json5', 'yaml', 'toml', 'xml'].includes(id)
export const canFormat = (id) => ['json', 'jsonc', 'jsonl'].includes(id)
const errorMessages = {
  InvalidSymbol: '無效的符號',
  InvalidNumberFormat: '數字格式錯誤',
  PropertyNameExpected: '屬性名稱必須使用雙引號',
  ValueExpected: '缺少值',
  ColonExpected: '缺少冒號',
  CommaExpected: '缺少逗號',
  CloseBraceExpected: '缺少右大括號',
  CloseBracketExpected: '缺少右方括號',
  EndOfFileExpected: '結尾有多餘內容',
  InvalidCommentToken: '此格式不允許註解',
  UnexpectedEndOfComment: '註解未結束',
  UnexpectedEndOfString: '字串未結束',
  UnexpectedEndOfNumber: '數字不完整',
  InvalidUnicode: 'Unicode 格式錯誤',
  InvalidEscapeCharacter: '無效的跳脫字元',
  InvalidCharacter: '無效的字元',
}
function jsonError(s, comments = false) {
  const errors = []
  parse(s, errors, { allowTrailingComma: comments, disallowComments: !comments })
  if (errors.length) {
    const { offset, error } = errors[0],
      key = printParseErrorCode(error)
    return { offset, message: errorMessages[key] || key }
  }
  if (!comments)
    try {
      JSON.parse(s)
    } catch (e) {
      return { offset: 0, message: e.message }
    }
}
function pos(s, line, col) {
  let n = 0
  for (let i = 1; i < line; i++) {
    const t = s.indexOf('\n', n)
    if (t < 0) return s.length
    n = t + 1
  }
  return Math.min(s.length, n + Math.max(0, (col || 1) - 1))
}
export function check(s, id) {
  try {
    if (id === 'json' || id === 'jsonc') return jsonError(s, id === 'jsonc')
    if (id === 'json5') {
      JSON5.parse(s)
      return
    }
    if (id === 'jsonl') {
      const lines = s.split('\n')
      if (lines.length > 1 && lines.at(-1) === '') lines.pop()
      let offset = 0
      for (const line of lines) {
        const err = line.trim()
          ? jsonError(line)
          : { offset: 0, message: 'JSON Lines 每行都需要一筆 JSON' }
        if (err) return { ...err, offset: err.offset + offset }
        offset += line.length + 1
      }
      return
    }
    if (id === 'yaml') {
      const docs = parseAllDocuments(s, {
        lineCounter: new LineCounter(),
        prettyErrors: false,
        uniqueKeys: true,
      })
      for (const d of docs)
        if (d.errors.length) return { offset: d.errors[0].pos[0], message: d.errors[0].message }
      return
    }
    if (id === 'toml') {
      parseTOML(s)
      return
    }
    if (id === 'xml') {
      const bad = new DOMParser().parseFromString(s, 'application/xml').querySelector('parsererror')
      if (bad) {
        const message = bad.textContent.trim().slice(0, 300),
          m = /line (\d+).*column (\d+)/i.exec(message)
        return { offset: m ? pos(s, +m[1], +m[2]) : 0, message }
      }
    }
  } catch (e) {
    return {
      offset: pos(s, e.lineNumber || e.line || 1, e.columnNumber || e.column || 1),
      message: e.message.split('\n')[0],
    }
  }
}
function compactLine(s) {
  const scanner = createScanner(s, true),
    tokens = []
  while (scanner.scan() !== SyntaxKind.EOF)
    tokens.push(s.slice(scanner.getTokenOffset(), scanner.getTokenOffset() + scanner.getTokenLength()))
  return tokens.join('')
}
export function minifyJSON(s, id) {
  if (id !== 'json' && id !== 'jsonl') throw new Error('只支援 JSON 或 JSON Lines。')
  const error = check(s, id)
  if (error) throw new Error(error.message)
  return id === 'jsonl'
    ? s.split('\n').map(compactLine).join('\n')
    : compactLine(s) + (s.endsWith('\n') ? '\n' : '')
}
export function prettify(s, id, spaces = 2) {
  if (!canFormat(id)) throw new Error('目前格式不支援排版')
  const error = check(s, id)
  if (error) throw new Error(error.message)
  if (id === 'jsonl') return s.split('\n').map(compactLine).join('\n')
  const result = applyEdits(
    s,
    format(s, undefined, {
      tabSize: spaces,
      insertSpaces: true,
      eol: '\n',
      insertFinalNewline: s.endsWith('\n'),
    })
  )
  if (check(result, id)) throw new Error('排版後語法不符，已保留原文')
  return result
}
export function toJSONLines(s) {
  if (check(s, 'json')) throw new Error('請先檢查 JSON 語法')
  if (!s.trimStart().startsWith('[')) throw new Error('請使用 JSON 陣列')
  const scanner = createScanner(s, true),
    result = []
  let level = 0,
    row = ''
  for (let t = scanner.scan(); t !== SyntaxKind.EOF; t = scanner.scan()) {
    if (t === SyntaxKind.CloseBracketToken || t === SyntaxKind.CloseBraceToken) level--
    if (t === SyntaxKind.CommaToken && level === 1) {
      result.push(row)
      row = ''
      continue
    }
    if (level > 0)
      row += s.slice(scanner.getTokenOffset(), scanner.getTokenOffset() + scanner.getTokenLength())
    if (t === SyntaxKind.OpenBracketToken || t === SyntaxKind.OpenBraceToken) level++
  }
  if (row) result.push(row)
  if (!result.length) throw new Error('陣列沒有資料')
  return result.join('\n') + '\n'
}
export function fromJSONLines(s) {
  const e = check(s, 'jsonl')
  if (e) throw new Error(e.message)
  return prettify('[' + s.trimEnd().split('\n').join(',') + ']\n', 'json')
}
export function fencedLanguage(doc, from, to, lang) {
  if (lang !== 'md' || from === to) return lang
  let open = null
  const pattern = /^ {0,3}(\x60{3,}|~{3,})([^\n]*)$/gm
  for (const m of doc.matchAll(pattern)) {
    if (m.index >= to) break
    if (open) {
      if (m[1][0] === open.ch && m[1].length >= open.size && !m[2].trim()) open = null
    } else if (m.index < from)
      open = { ch: m[1][0], size: m[1].length, tag: m[2].trim().split(/\s+/)[0].toLowerCase() }
  }
  if (!open) return lang
  const alias =
    { bash: 'sh', shell: 'sh', yml: 'yaml', py: 'python', jsx: 'jsx', tsx: 'tsx' }[open.tag] || open.tag
  return (
    [...formats.values()].find((f) => f.id === alias || f.fence === alias || f.ext.includes(alias))
      ?.id || 'text'
  )
}

// Only infer structured documents. A date, a single number, a Markdown link,
// a quoted phrase or a fenced example should stay in the user's prose mode.
export function structuredLanguage(input) {
  const s = input.trim()
  if (!s || !/^(?:[\[{]|\/\/|\/\*)/.test(s)) return null
  const size = s.length
  const prefix = s.slice(0, 8192)
  // A training record can be much longer than a preview line. Look at
  // exactly two records before inferring JSONL, even if later rows are bad.
  const rows = s.slice(0, 2000000).split('\n', 2)
  if (rows.length > 1 && /^[\[{]/.test(rows[0]) && /^\s*[\[{]/.test(rows[1])) {
    try {
      JSON.parse(rows[0])
      JSON.parse(rows[1])
      return 'jsonl'
    } catch {
      // Incomplete records still get colour and validation as the user types.
      if (/[\]}]\s*$/.test(rows[0]) && /^\s*\{\s*"/.test(rows[1])) return 'jsonl'
    }
  }
  if (size <= 2000000) {
    try {
      JSON.parse(s)
      return 'json'
    } catch {}
    if (/\/[*/]|,\s*[}\]]/.test(s) && !check(s, 'jsonc')) return 'jsonc'
    if (/^(?:\[\s*)?\{\s*(?:'|[a-zA-Z_$])/.test(prefix) && !check(s, 'json5')) return 'json5'
  }
  if (/^(?:\[\s*)?\{\s*"(?:[^"\\]|\\.)*"\s*:/.test(prefix)) return 'json'
  if (size > 2000000 && /^\[\s*(?:-?\d|["{\[]|true\b|false\b|null\b)/.test(prefix)) return 'json'
  return null
}
