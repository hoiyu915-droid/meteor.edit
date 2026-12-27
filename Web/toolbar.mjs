import { EditorSelection } from '@codemirror/state'
import {
  cursorCharLeft,
  cursorCharRight,
  cursorLineStart,
  cursorLineEnd,
  selectAll,
  copyLineDown,
  moveLineUp,
  moveLineDown,
  isolateHistory,
} from '@codemirror/commands'
import { icon, esc } from './ui.mjs'

const indent = [
  ['outdent', '減少縮排', 'outdent', '⇧Tab'],
  ['indent', '增加縮排', 'indent', 'Tab'],
]
const cursor = [
  ['charLeft', '向左移動一個字元', 'left'],
  ['charRight', '向右移動一個字元', 'right'],
  ['lineStart', '移到行首', 'first'],
  ['lineEnd', '移到行尾', 'last'],
]
const pairs = [
  ['round', '圓括號 ( )', 'round'],
  ['square', '方括號 [ ]', 'square'],
  ['curly', '大括號 { }', 'braces'],
  ['double', '雙引號 " "', '', '""'],
  ['single', "單引號 ' '", '', "''"],
]
const commonSymbols = [
  ['at', '插入 @', 'at'],
  ['percent', '插入 %', 'percent'],
]
const markdown = [
  [
    ['heading', '標題層級', 'heading'],
    ['bold', '粗體', 'bold'],
    ['italic', '斜體', 'italic'],
    ['strike', '刪除線', 'strike'],
  ],
  [
    ['bullets', '項目清單', 'bullets'],
    ['numbersList', '編號清單', 'ordered'],
    ['tasks', '待辦清單', 'tasks'],
    ['quote', '引用', 'quote'],
  ],
  [
    ['link', '插入連結', 'link'],
    ['image', '插入圖片語法', 'image'],
    ['inline', '行內程式碼', 'inline'],
    ['insertFence', '插入程式碼區塊', 'fence', '⇧⌘B'],
  ],
]
const codeTools = [
  ['moveUp', '上移目前行', 'up'],
  ['moveDown', '下移目前行', 'down'],
  ['duplicate', '複製目前行到下一行', 'duplicate'],
]
const folding = [
  ['foldAll', '摺疊全部', 'foldAll'],
  ['unfoldAll', '展開全部', 'unfoldAll'],
]
const navigation = [
  ['goLine', '前往行號', 'hash', '⌘L'],
  ['selectAll', '全選', 'selectAll', '⌘A'],
]
const jsonTools = [
  ['convert', 'JSON 陣列與 JSONL 互轉', 'convert'],
  ['compact', '壓縮 JSON', 'compact'],
]
export function controls(lang, large = false) {
  if (lang === 'md' || lang === 'text' || lang === 'rst')
    return [indent, ...markdown, pairs, cursor, commonSymbols]
  if (large) return [indent, pairs, codeTools, cursor, navigation]
  if (lang.startsWith('json'))
    return [
      indent,
      folding,
      ...(['json', 'jsonl'].includes(lang) ? [jsonTools] : []),
      pairs,
      [
        ['colon', '插入冒號', '', ':'],
        ['comma', '插入逗號', '', ','],
      ],
      codeTools,
      cursor,
      navigation,
    ]
  return [
    indent,
    [['comment', '切換行註解', 'comment', '⌘/']],
    folding,
    codeTools,
    pairs,
    [['inline', '反引號', 'inline']],
    cursor,
    navigation,
    commonSymbols,
  ]
}
export function fillStrip(el, groups) {
  el.innerHTML = groups
    .map(
      (g, index) =>
        '<div class="stripGroup" data-group="' +
        index +
        '">' +
        g
          .map(([cmd, label, symbol, hint]) => {
            const title = label + (symbol && hint ? '  ' + hint : '')
            return (
              '<button type="button" data-cmd="' +
              cmd +
              '" title="' +
              esc(title) +
              '" aria-label="' +
              esc(label) +
              '">' +
              (symbol ? icon(symbol, 16) : '<b>' + esc(hint) + '</b>') +
              '</button>'
            )
          })
          .join('') +
        '</div>'
    )
    .join('')
}
// Preserve the entire selection and history. Each toolbar press is one undo.
const edit = (view, spec) => {
  view.dispatch({
    ...spec,
    scrollIntoView: true,
    userEvent: 'input.toolbar',
    annotations: isolateHistory.of('full'),
  })
  view.focus()
}
const pairChars = {
  round: ['(', ')'],
  square: ['[', ']'],
  curly: ['{', '}'],
  double: ['"', '"'],
  single: ["'", "'"],
  bold: ['**', '**'],
  italic: ['*', '*'],
  strike: ['~~', '~~'],
  inline: ['\x60', '\x60'],
}
const insertions = { at: '@', percent: '%', colon: ':', comma: ',' }
const navigationActions = {
  charLeft: cursorCharLeft,
  charRight: cursorCharRight,
  lineStart: cursorLineStart,
  lineEnd: cursorLineEnd,
  moveUp: moveLineUp,
  moveDown: moveLineDown,
  duplicate: copyLineDown,
  selectAll,
}
const linePrefixes = { bullets: '- ', numbersList: '1. ', tasks: '- [ ] ', quote: '> ' }
export function wrapSpec(state, cmd) {
  const [left, right] = pairChars[cmd]
  return state.changeByRange((range) => {
    const { from, to } = range
    const selected = state.sliceDoc(from, to)
    const inside =
      from >= left.length &&
      state.sliceDoc(from - left.length, from) === left &&
      state.sliceDoc(to, to + right.length) === right
    if (inside && ['bold', 'italic', 'strike', 'inline'].includes(cmd)) {
      return {
        changes: [
          { from: from - left.length, to: from, insert: '' },
          { from: to, to: to + right.length, insert: '' },
        ],
        range: EditorSelection.range(from - left.length, to - left.length),
      }
    }
    const start = from + left.length
    return {
      changes: { from, to, insert: left + selected + right },
      range: EditorSelection.range(start, start + selected.length),
    }
  })
}
export function lineSpec(state, cmd) {
  const { from, to } = state.selection.main
  const first = state.doc.lineAt(from),
    last = state.doc.lineAt(to > from && state.doc.lineAt(to).from === to ? to - 1 : to)
  const lines = state.sliceDoc(first.from, last.to).split('\n')
  const heading = cmd.startsWith('heading:')
  const level = heading ? Math.max(0, Math.min(6, Number(cmd.split(':')[1]))) : 0
  const marker = (n) =>
    heading
      ? level
        ? '#'.repeat(level) + ' '
        : ''
      : cmd === 'numbersList'
        ? n + '. '
        : linePrefixes[cmd]
  const matches = heading
    ? new RegExp('^#{' + level + '}\\s+')
    : cmd === 'bullets'
      ? /^[-*+]\s+(?!\[[ xX]\]\s)/
      : cmd === 'numbersList'
        ? /^\d+[.)]\s+/
        : cmd === 'tasks'
          ? /^[-*+]\s+\[[ xX]\]\s+/
          : /^>\s?/
  const remove = (heading && !level) || lines.every((line) => matches.test(line.trimStart()))
  const strip = heading
    ? /^#{1,6}\s+/
    : cmd === 'quote'
      ? /^>\s?/
      : /^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/
  const changed = lines.map((s, i) => {
    const whitespace = s.match(/^[\t ]*/)[0]
    const body = s.slice(whitespace.length).replace(strip, '')
    return whitespace + (remove ? '' : marker(i + 1)) + body
  })
  const insert = changed.join('\n')
  const next = Math.max(
    first.from,
    Math.min(first.from + insert.length, from + changed[0].length - lines[0].length)
  )
  return {
    changes: { from: first.from, to: last.to, insert },
    selection: from === to ? { anchor: next } : { anchor: first.from, head: first.from + insert.length },
  }
}
function insertReference(view, image = false) {
  const { from, to } = view.state.selection.main
  const selected = view.state.sliceDoc(from, to)
  const isURL = /^(?:https?:\/\/|\.{0,2}\/)\S+$/.test(selected)
  const label = (!isURL && selected) || (image ? '圖片說明' : '連結文字')
  const url = isURL ? selected : 'https://'
  const prefix = image ? '![' : '['
  const insert = prefix + label + '](' + url + ')'
  const start = from + prefix.length + (isURL ? 0 : label.length + 2)
  edit(view, {
    changes: { from, to, insert },
    selection: { anchor: start, head: start + (isURL ? label.length : url.length) },
  })
}
export function toolbarEdit(view, cmd) {
  if (Object.hasOwn(navigationActions, cmd)) {
    navigationActions[cmd](view)
    view.focus()
  } else if (Object.hasOwn(pairChars, cmd)) edit(view, wrapSpec(view.state, cmd))
  else if (Object.hasOwn(linePrefixes, cmd) || cmd.startsWith('heading:'))
    edit(view, lineSpec(view.state, cmd))
  else if (Object.hasOwn(insertions, cmd)) edit(view, view.state.replaceSelection(insertions[cmd]))
  else if (cmd === 'link' || cmd === 'image') insertReference(view, cmd === 'image')
  else return false
  return true
}
export async function clipboardEdit(view, cmd, native, notice) {
  const { state } = view
  const ranges = state.selection.ranges
  if (cmd === 'pasteText') {
    const s = await native('paste')
    if (view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) return
    if (!s) {
      notice('剪貼簿沒有可貼上的文字。')
      return
    }
    edit(view, state.replaceSelection(s.replace(/\r\n?/g, '\n')))
    return
  }
  const value = ranges
    .filter((r) => !r.empty)
    .map((r) => state.sliceDoc(r.from, r.to))
    .join('\n')
  if (!value) {
    notice('請先選取文字。')
    view.focus()
    return
  }
  if (!(await native('copy', { text: value }))) throw Error('複製失敗，原文已保留。')
  if (cmd === 'cutText' && view.state.doc === state.doc && view.state.selection.eq(state.selection))
    edit(view, state.replaceSelection(''))
  else view.focus()
}
