import { EditorView } from '@codemirror/view'
import {
  undo,
  redo,
  undoDepth,
  redoDepth,
  indentMore,
  indentLess,
  toggleComment,
} from '@codemirror/commands'
import { foldAll, unfoldAll } from '@codemirror/language'
import { openSearchPanel, findNext, findPrevious, gotoLine } from '@codemirror/search'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import {
  formats,
  detect,
  structuredLanguage,
  fenced,
  check,
  canValidate,
  canFormat,
  prettify,
  minifyJSON,
  toJSONLines,
  fromJSONLines,
} from './core.mjs'
import { stateFor, configuration, languageSettings, highlightPreview } from './code.mjs'
import { $, $$, icon, esc, iconsForPage, fileIcon, guide, shortcuts } from './ui.mjs'
import { controls, fillStrip, toolbarEdit, clipboardEdit } from './toolbar.mjs'

const native = (op, args = {}) => window.webkit.messageHandlers.meteor.postMessage({ op, ...args })
const prefs = {
  theme: 'system',
  size: 14,
  wrap: true,
  numbers: true,
  sidebar: true,
  defaultLang: 'md',
  autoJSON: true,
  tools: true,
  indent: 2,
  width: 241,
  split: 46,
  pins: [],
}
const extraFormats = new Set([
  'python',
  'md',
  'js',
  'jsx',
  'ts',
  'tsx',
  'html',
  'css',
  'scss',
  'less',
  'vue',
  'yaml',
  'graphql',
  'json5',
])
const formatOK = (id) => canFormat(id) || extraFormats.has(id)
const validateOK = (id) => canValidate(id) || id === 'python'
const media = matchMedia('(prefers-color-scheme: dark)')
const tabs = [],
  closed = [],
  opening = new Map()
let active,
  view,
  serial = 0,
  notes = [],
  recents = [],
  project,
  sidebar = 'notes',
  hasKey = true,
  checkTimer,
  noticeTimer,
  previewTimer,
  listId = 0
let requests = Promise.resolve(),
  booted = false
const uid = () =>
  crypto.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (x) =>
    (((Math.random() * 16) & (x === 'x' ? 15 : 3)) | (x === 'x' ? 0 : 8)).toString(16)
  )
const text = (d) => d.state.doc.toString()
const title = (d) => (d.note ? noteName(d.state.doc.sliceString(0, 300)) : d.name)
const noteName = (s) =>
  (
    s
      .trim()
      .split('\n')[0]
      .replace(/^#{1,6}\s*/, '')
      .trim() || '未命名記事'
  ).slice(0, 90)
const isEmpty = (d) => !!d && !d.dirty && !d.path && !d.welcome && !d.state.doc.length
function notice(message, error = false, hold = false) {
  clearTimeout(noticeTimer)
  $('#messageBody').textContent = String(message)
  $('#message').hidden = !message
  $('#message').classList.toggle('error', error)
  if (message && !hold && !error) noticeTimer = setTimeout(() => notice(''), 3200)
}
function fail(e) {
  notice(e?.message || String(e), true)
  console.error(e)
}
window.addEventListener('error', (e) => fail(e.error || e.message))
window.addEventListener('unhandledrejection', (e) => fail(e.reason))
function later(fn) {
  return (...args) =>
    Promise.resolve()
      .then(() => fn(...args))
      .catch(fail)
}
function applyAppearance() {
  document.documentElement.dataset.theme =
    prefs.theme === 'system' ? (media.matches ? 'dark' : 'light') : prefs.theme
  document.documentElement.style.setProperty('--code-size', prefs.size + 'px')
  document.documentElement.style.setProperty(
    '--sidebar-width',
    Math.max(183, Math.min(innerWidth - 533, prefs.width)) + 'px'
  )
  document.documentElement.style.setProperty('--preview-width', prefs.split + '%')
  $('#app').classList.toggle('collapsed', !prefs.sidebar)
  view?.requestMeasure()
}
function storePrefs() {
  return native('prefs', { prefs: { ...prefs } })
}
function changePrefs(update, reconfigure = false) {
  Object.assign(prefs, update)
  applyAppearance()
  storePrefs().catch(fail)
  if (reconfigure) for (const d of tabs) reconfig(d)
  if (update.autoJSON) for (const d of tabs) inferDocument(d, d.state.doc)
  if (active) paintStatus()
}
media.addEventListener('change', applyAppearance)
window.addEventListener('resize', applyAppearance)
function reconfig(d) {
  const effects = configuration.reconfigure(languageSettings(d, prefs))
  if (d === active) view.dispatch({ effects })
  else d.state = d.state.update({ effects }).state
}
function untitled(id) {
  let n = 1
  while (tabs.some((d) => d.name.startsWith('未命名 ' + n + '.'))) n++
  return '未命名 ' + n + '.' + formats.get(id).ext[0]
}
function makeDoc(o = {}) {
  const n = ++serial,
    lang = o.lang || detect(o.name || '') || prefs.defaultLang
  const id = o.lang || (!o.name ? prefs.defaultLang : lang)
  const d = {
    rid: uid(),
    id: n,
    path: '',
    content: '',
    name: untitled(id),
    encoding: 'UTF-8',
    ending: 'LF',
    dirty: false,
    note: false,
    scroll: 0,
    x: 0,
    preview: false,
    lang: id,
    ...o,
  }
  d.large = d.content.length > 2000000
  if (!d.welcome && (id === 'text' || (id === 'md' && (!d.path || d.note)))) {
    d.autoBase = id
    const guessed = prefs.autoJSON && structuredLanguage(d.content)
    if (guessed) {
      d.lang = guessed
      if (!d.path) d.name = d.name.replace(/\.[^./]+$/, '') + '.' + formats.get(guessed).ext[0]
    }
  }
  d.indent = d.indent || (['python', 'swift', 'rust', 'java', 'cs'].includes(id) ? 4 : prefs.indent)
  d.tabs = d.tabs ?? ['go', 'make'].includes(id)
  d.state = stateFor(d, prefs, updateView)
  d.base = d.dirty ? null : d.state.doc
  delete d.content
  tabs.push(d)
  return d
}
function inferDocument(d, doc, wholeChange = false) {
  if (!d.autoBase || d.manual || !prefs.autoJSON || !tabs.includes(d) || d.state.doc !== doc) return
  const first = doc.sliceString(0, 128).trimStart()
  let id = null
  if (!doc.length || (!first.length && doc.length < 128)) id = d.autoBase
  else if (/^[{\[\/]/.test(first) || !first.length) {
    const sample = doc.length > 2000000 ? doc.sliceString(0, 2000001) : doc.toString()
    id = structuredLanguage(sample)
  }
  if (!id && wholeChange && d.lang.startsWith('json')) id = d.autoBase
  if (id && id !== d.lang) {
    switchLanguage(d, id, false)
    if (d === active && id !== d.autoBase)
      notice('已自動辨識為 ' + formats.get(id).label + '，可在上方切換語言。')
  }
}
function updateView(u) {
  if (!active) return
  const d = active
  d.state = u.state
  if (u.docChanged) {
    const doc = u.state.doc
    const big = doc.length > 2000000
    if (d.large !== big) {
      d.large = big
      queueMicrotask(() => {
        if (tabs.includes(d)) reconfig(d)
      })
    }
    if (d.autoBase && !d.manual && prefs.autoJSON && !u.view.composing) {
      const whole =
        u.startState.doc.length === 0 ||
        u.transactions.some((t) => t.isUserEvent('input.paste')) ||
        u.startState.selection.main.to - u.startState.selection.main.from === u.startState.doc.length
      if (
        whole ||
        !doc.length ||
        doc.length <= 1024 ||
        (!d.lang.startsWith('json') && doc.length < 64000 && doc.length % 32 === 0)
      ) {
        queueMicrotask(() => inferDocument(d, doc, whole))
      }
    }
    const was = d.dirty
    d.dirty = !d.base || !d.base.eq(u.state.doc)
    if (d.dirty !== was || d.note) {
      paintTabs()
      syncTitle()
    }
    clearTimeout(d.timer)
    if (!d.dirty) {
      if (d.recovering) native('discard', { rid: d.rid }).catch(fail)
    } else if (!view.composing) schedule(d)
    clearTimeout(previewTimer)
    if (d.preview) previewTimer = setTimeout(() => drawPreview(d), 190)
  }
  if (u.selectionSet || u.docChanged || u.focusChanged) paintStatus()
}
function schedule(d) {
  clearTimeout(d.timer)
  d.timer = setTimeout(
    later(async () => {
      if (!d.dirty || !tabs.includes(d)) return
      if (d.note) {
        try {
          if (await saveDoc(d, false, true)) return
        } catch (e) {
          fail(e)
        }
      }
      d.recovering = true
      await native('recovery', { draft: { rid: d.rid, name: d.name, lang: d.lang, content: text(d) } })
    }),
    d.note ? 260 : 750
  )
}
function switchTo(d, focus = true) {
  if (!d) return
  if (active !== d) {
    const prev = active
    if (prev && view) {
      prev.state = view.state
      prev.scroll = view.scrollDOM.scrollTop
      prev.x = view.scrollDOM.scrollLeft
      if (prev.note && prev.dirty) saveDoc(prev, false, true).catch(fail)
    }
    active = d
    if (!view) {
      view = new EditorView({ state: d.state, parent: $('#editor') })
      view.contentDOM.addEventListener('compositionend', () => {
        if (active.dirty) {
          schedule(active)
          inferDocument(active, active.state.doc)
        }
      })
    } else view.setState(d.state)
    view.scrollDOM.scrollTop = d.scroll || 0
    view.scrollDOM.scrollLeft = d.x || 0
    notice('')
    if (d.large)
      notice(
        d.lang.startsWith('json')
          ? '大型 JSON · 只為可見內容分色。'
          : '大型文件模式 · 已暫停語法分色、檢查及自動換行。',
        false,
        true
      )
  }
  if (focus) view.focus()
  paintTabs(true)
  paintStatus()
  syncTitle()
  drawPreview(d)
  paintLists()
  markTree()
}
function syncTitle() {
  if (active)
    native('title', { title: title(active), dirty: tabs.some((d) => d.dirty && !d.note) }).catch(fail)
}
function paintTabs(reveal = false) {
  const bar = $('#tabBar'),
    last = bar.scrollLeft
  bar.innerHTML = tabs
    .map(
      (d) =>
        '<div role="tab" tabindex="0" aria-selected="' +
        (active === d) +
        '" class="tab ' +
        (active === d ? 'active ' : '') +
        (d.dirty ? 'dirty' : '') +
        '" data-id="' +
        d.id +
        '" title="' +
        esc(d.path || d.name) +
        '">' +
        fileIcon(d.lang, d.note) +
        '<span class="tabname">' +
        esc(title(d)) +
        '</span><button class="close" title="關閉分頁  ⌘W" aria-label="關閉 ' +
        esc(title(d)) +
        '">' +
        icon('x', 13) +
        '</button></div>'
    )
    .join('')
  bar.scrollLeft = last
  if (reveal) $('#tabBar .active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function paintStatus() {
  const d = active
  if (!d || !view) return
  const sel = view.state.selection.main,
    doc = view.state.doc,
    line = doc.lineAt(sel.head)
  $('#cursor').textContent =
    '行 ' +
    line.number +
    '，列 ' +
    (sel.head - line.from + 1) +
    (sel.empty ? '' : '　選取 ' + (sel.to - sel.from))
  $('#indent').textContent = (d.tabs ? 'Tab' : '空格') + ' ' + d.indent
  $('#encoding').textContent = d.encoding
  $('#ending').textContent = d.ending
  $('#lang').innerHTML =
    fileIcon(d.lang) + esc(formats.get(d.lang)?.label || '純文字') + icon('down', 12)
  renderStrip(d)
  const state = d.note
    ? d.dirty
      ? '儲存中…'
      : '記事已儲存'
    : d.dirty
      ? '尚未儲存'
      : d.welcome
        ? '使用指南'
        : d.path
          ? '已儲存'
          : '本機草稿'
  $('#saveState').innerHTML =
    icon(d.dirty ? 'edit' : d.note || d.path ? 'check' : 'file', 13) + '<span>' + esc(state) + '</span>'
  $('#saveState').classList.toggle('dirty', d.dirty)
  $('#saveState').title = d.path || '儲存文件  ⌘S'
  $('.toolbar [data-cmd=wrap]').classList.toggle('active', prefs.wrap && !d.large)
  $('.toolbar [data-cmd=preview]').classList.toggle('active', d.preview)
  $('.toolbar [data-cmd=preview]').hidden = d.lang !== 'md'
  $('.toolbar [data-cmd=validate]').hidden = !validateOK(d.lang) || d.large
  $('.toolbar [data-cmd=format]').hidden = !formatOK(d.lang) || d.large
  $('.toolbar [data-cmd=undo]').disabled = !undoDepth(d.state)
  $('.toolbar [data-cmd=redo]').disabled = !redoDepth(d.state)
  $('.toolbar [data-cmd=cutText]').disabled = !view.state.selection.ranges.some((r) => !r.empty)
  $('.toolbar [data-cmd=copyText]').disabled = !view.state.selection.ranges.some((r) => !r.empty)
  const share = $('.toolbar [data-cmd=share]')
  share.disabled = !doc.length
  share.title = view.state.selection.ranges.every((r) => r.empty)
    ? '分享整份文件的文字…'
    : '分享選取的文字…'
  share.setAttribute('aria-label', share.title)
}
let stripLanguage = '',
  hiddenTools = []
function renderStrip(d) {
  $('#formatBar').hidden = !prefs.tools
  if (!prefs.tools) {
    stripLanguage = ''
    return
  }
  const layout = d.lang + (d.large ? '-large' : '')
  if (stripLanguage === layout) return
  stripLanguage = layout
  const label = formats.get(d.lang).label
  $('#langTop').innerHTML = fileIcon(d.lang) + '<span>' + esc(label) + '</span>' + icon('down', 12)
  $('#langTop').setAttribute('aria-label', '切換語法分色，目前為 ' + label)
  fillStrip($('#strip'), controls(d.lang, d.large))
  fitStrip()
}
function fitStrip() {
  const bar = $('#formatBar'),
    strip = $('#strip'),
    more = $('#overflow')
  if (!bar || bar.hidden || !active) return
  const groups = controls(active.lang, active.large),
    elements = [...strip.children]
  more.hidden = true
  for (const group of elements) group.hidden = false
  hiddenTools = []
  if (strip.scrollWidth <= strip.clientWidth + 1) return
  more.hidden = false
  for (let i = elements.length - 1; i >= 0 && strip.scrollWidth > strip.clientWidth + 1; i--) {
    elements[i].hidden = true
    hiddenTools.unshift(...groups[i], null)
  }
  if (hiddenTools.at(-1) === null) hiddenTools.pop()
}
function drawPreview(d) {
  if (d !== active) return
  d.preview = d.preview && d.lang === 'md'
  $('#preview').hidden = $('#splitter').hidden = !d.preview
  if (!d.preview) {
    $('#rendered').replaceChildren()
    return
  }
  const s = text(d)
  const codeTags = []
  const html = marked.parse(s, {
    gfm: true,
    breaks: false,
    async: false,
    walkTokens(t) {
      if (t.type === 'code') codeTags.push(t.lang || 'text')
    },
  })
  const fragment = DOMPurify.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'blockquote',
      'ul',
      'ol',
      'li',
      'code',
      'pre',
      'em',
      'strong',
      'b',
      'i',
      'br',
      'del',
      's',
      'table',
      'thead',
      'tbody',
      'tfoot',
      'tr',
      'th',
      'td',
      'hr',
      'a',
      'kbd',
      'sup',
      'sub',
      'details',
      'summary',
      'mark',
      'span',
      'input',
    ],
    ALLOWED_ATTR: ['type', 'checked', 'disabled', 'align', 'start', 'open'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  for (const input of fragment.querySelectorAll('input')) {
    input.type = 'checkbox'
    input.disabled = true
  }
  for (const [i, code] of [...fragment.querySelectorAll('pre>code')].entries()) {
    const tag = (codeTags[i] || 'text').split(/\s+/)[0].slice(0, 40),
      pre = code.parentNode
    const wrapper = document.createElement('div')
    wrapper.className = 'codeframe'
    const top = document.createElement('div')
    top.innerHTML =
      esc(tag) +
      '<span class="fill"></span><button title="複製純程式碼">' +
      icon('copyCode', 13) +
      '複製</button>'
    const raw = code.textContent
    try {
      highlightPreview(code, tag)
    } catch {}
    top.querySelector('button').onclick = later(async () => {
      if (await native('copy', { text: raw })) notice('已複製程式碼。')
    })
    pre.replaceWith(wrapper)
    wrapper.append(top, pre)
  }
  $('#rendered').replaceChildren(fragment)
  view.requestMeasure()
}
function switchLanguage(d, id, user = true) {
  if (!formats.has(id)) return
  const old = d.lang
  d.lang = id
  d.manual = user
  if (!d.path && old !== id) d.name = d.name.replace(/\.[^./]+$/, '') + '.' + formats.get(id).ext[0]
  d.indent = ['python', 'swift', 'rust', 'cs', 'java'].includes(id) ? 4 : prefs.indent
  d.tabs = ['go', 'make'].includes(id)
  if (id !== 'md') d.preview = false
  reconfig(d)
  if (d === active) {
    paintStatus()
    drawPreview(d)
    syncTitle()
  }
  paintTabs()
}
async function openPath(path, reload = false, discard = false) {
  let existing = tabs.find((x) => x.path === path)
  if (existing && !reload) {
    switchTo(existing)
    if (!existing.dirty && (await native('changed', { path }))) return openPath(path, true)
    return existing
  }
  if (opening.has(path)) return opening.get(path)
  const job = (async () => {
    const f = await native('read', { path, reload })
    if (existing && existing.dirty && !discard) return existing
    if (existing && discard) {
      clearTimeout(existing.timer)
      await native('discard', { rid: existing.rid })
    }
    if (existing) {
      const i = tabs.indexOf(existing)
      if (i >= 0) tabs.splice(i, 1)
    } else if (tabs.length === 1 && (isEmpty(active) || (active?.welcome && !active.dirty)))
      tabs.splice(0, 1)
    const d = makeDoc(f)
    switchTo(d)
    if (!d.note) {
      recents = await native('listRecent')
      paintLists()
    }
    return d
  })()
  opening.set(path, job)
  try {
    return await job
  } finally {
    opening.delete(path)
  }
}
async function saveDoc(d, as = false, quiet = false) {
  if (d.saving) {
    if (!(await d.saving)) return false
    if (!as && !d.dirty) return true
  }
  if (!d.dirty && d.path && !as) {
    if (!quiet && (await native('changed', { path: d.path })))
      notice('檔案已在其他程式變更，可從「檔案」重新讀取。', false, true)
    else if (!quiet) notice('已儲存')
    return true
  }
  clearTimeout(d.timer)
  d.saving = (async () => {
    const snap = d.state.doc,
      wasNote = d.note,
      oldPath = d.path
    const name = d.note && as ? noteName(text(d)).slice(0, 60) + '.md' : d.name
    const f = await native('save', { path: d.path, name, as, content: snap.toString() })
    if (!f) {
      if (d.dirty) schedule(d)
      return false
    }
    Object.assign(d, f)
    d.welcome = false
    d.base = snap
    d.dirty = !d.state.doc.eq(snap)
    if (!d.dirty) {
      await native('discard', { rid: d.rid })
      d.recovering = false
    } else schedule(d)
    if (as || !oldPath || d.path !== oldPath) {
      const id = detect(d.name)
      d.autoBase = d.note ? 'md' : id === 'text' ? 'text' : null
      if (id !== d.lang) switchLanguage(d, id, false)
      if (d.autoBase) inferDocument(d, d.state.doc)
    }
    if (wasNote || d.note) await refreshNotes()
    if (!d.note) recents = await native('listRecent')
    paintTabs()
    paintStatus()
    syncTitle()
    paintLists()
    if (wasNote && d.note && d.path !== oldPath)
      notice('原記事已由其他程式更動，已將你的版本儲存為另一筆。', false, true)
    else if (!quiet) notice('已儲存  ' + title(d))
    return true
  })()
  try {
    return await d.saving
  } catch (error) {
    if (d.dirty && !d.note) schedule(d)
    throw error
  } finally {
    d.saving = null
  }
}
async function discardDoc(d) {
  clearTimeout(d.timer)
  await native('discard', { rid: d.rid })
  if (d.path) await native('closed', { path: d.path })
}
async function allowClose(d) {
  if (d.saving) await d.saving
  if (!d.dirty) return true
  if (d.note) return saveDoc(d, false, true)
  const action = await native('confirmClose', { name: title(d) })
  if (action === 'save') return (await saveDoc(d)) && !d.dirty
  return action === 'discard'
}
async function closeDoc(d, force = false) {
  if (!d || !tabs.includes(d) || (!force && !(await allowClose(d)))) return false
  if (d.path && !force) {
    closed.unshift(d.path)
    closed.length = Math.min(closed.length, 30)
  }
  await discardDoc(d)
  const i = tabs.indexOf(d)
  tabs.splice(i, 1)
  if (active === d) {
    active = null
    switchTo(tabs[i] || tabs.at(-1) || makeDoc())
  } else {
    paintTabs()
    syncTitle()
    paintLists()
  }
  return true
}
async function closeAll(quit) {
  let ok = false
  try {
    for (const d of tabs)
      if (!(await allowClose(d))) {
        switchTo(d)
        return
      }
    for (const d of tabs) await discardDoc(d)
    if (!quit) {
      tabs.splice(0)
      active = null
      switchTo(makeDoc())
    }
    ok = true
  } finally {
    await native('approve', { ok })
  }
}
async function refreshNotes() {
  const seq = ++listId
  const list = await native('notes', { q: $('#noteQuery').value })
  if (seq !== listId) return
  notes = list
  paintLists()
}
function paintLists() {
  const list = $('#noteList')
  $('#noteCount').textContent = notes.length || ''
  const selected = active?.path
  const pinned = (p) => prefs.pins.includes(p)
  list.classList.toggle('isEmpty', !notes.length)
  list.innerHTML =
    notes
      .slice()
      .sort((a, b) => Number(pinned(b.path)) - Number(pinned(a.path)))
      .map((n) => {
        const date = new Date(n.modified)
        const when =
          date.toDateString() === new Date().toDateString()
            ? date.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
            : date.getMonth() + 1 + '/' + date.getDate()
        const snippet = n.snippet.trim().split('\n').slice(1).join(' ').trim()
        return (
          '<button data-path="' +
          esc(n.path) +
          '" class="note ' +
          (selected === n.path ? 'active' : '') +
          '" title="' +
          esc(n.snippet) +
          '"><div class="noteTitle">' +
          (pinned(n.path) ? icon('pin') : '') +
          '<span>' +
          esc(noteName(n.snippet)) +
          '</span></div><div class="noteMeta"><time>' +
          when +
          '</time><span>' +
          esc(snippet || 'Markdown') +
          '</span></div><span class="actions"><span data-note="pin" title="' +
          (pinned(n.path) ? '取消置頂' : '置頂') +
          '">' +
          icon(pinned(n.path) ? 'unpin' : 'pin') +
          '</span><span data-note="trash" title="移到垃圾桶">' +
          icon('trash') +
          '</span></span></button>'
        )
      })
      .join('') ||
    ($('#noteQuery').value
      ? '<div class="empty">找不到符合的記事</div>'
      : '<div class="empty">' +
        icon('notes', 27) +
        '<strong>隨時記下想法</strong><span>' +
        (hasKey ? '按 <kbd>⌥⌘N</kbd> 快速記事' : '按選單列的記事圖示') +
        '<br>內容會自動儲存在這裡</span><button data-cmd="quick">' +
        icon('plus', 14) +
        '新增記事</button></div>')
  $('#recents').innerHTML =
    recents
      .map(
        (p) =>
          '<button class="row ' +
          (selected === p ? 'active' : '') +
          '" data-path="' +
          esc(p) +
          '" title="' +
          esc(p) +
          '">' +
          fileIcon(detect(p)) +
          '<span>' +
          esc(p.split('/').pop()) +
          '</span></button>'
      )
      .join('') ||
    '<div class="empty"><span>開啟的檔案會出現在這裡</span><button data-cmd="open">' +
      icon('folderOpen', 14) +
      '開啟檔案…</button></div>'
  $('[data-cmd=clearRecent]').hidden = !recents.length
}
function chooseSide(id) {
  sidebar = id
  $('#noteSide').hidden = id !== 'notes'
  $('#projectSide').hidden = id !== 'project'
  for (const b of $$('[data-side]')) b.classList.toggle('active', b.dataset.side === id)
  if (!prefs.sidebar) changePrefs({ sidebar: true })
}
function markTree() {
  for (const b of $$('#tree [data-path]')) b.classList.toggle('active', b.dataset.path === active?.path)
}
async function fillTree(path, el, level) {
  el.innerHTML = '<div class="empty">讀取中…</div>'
  const rows = await native('children', { path })
  el.innerHTML =
    rows
      .map(
        (row) =>
          '<button title="' +
          esc(row.name) +
          '" data-level="' +
          level +
          '" style="padding-left:' +
          (8 + level * 13 + (row.dir ? 0 : 18)) +
          'px" ' +
          (row.dir ? 'class="directory" data-folder' : 'data-path') +
          '="' +
          esc(row.path) +
          '">' +
          (row.dir
            ? icon('right', 12) + '<span class="foldericon">' + icon('closed', 15) + '</span>'
            : fileIcon(detect(row.name))) +
          '<span>' +
          esc(row.name) +
          '</span></button>' +
          (row.dir ? '<div class="branch" hidden></div>' : '')
      )
      .join('') || '<div class="empty">資料夾是空的</div>'
  markTree()
}
async function showFolder(dir) {
  if (!dir) return
  project = dir
  chooseSide('project')
  $('#projectName').textContent = dir.name
  await fillTree(dir.path, $('#tree'), 0)
}
import { fencedLanguage } from './core.mjs'
let formatterPromise
async function formatter() {
  if (!formatterPromise)
    formatterPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'format.js'
      script.onload = () => resolve(window.MeteorFormat)
      script.onerror = () => {
        formatterPromise = null
        reject(Error('無法載入本機排版器。'))
      }
      document.head.append(script)
    })
  return formatterPromise
}
function issue(d, error) {
  if (d !== active) return
  const doc = d.state.doc
  const target = error.line ? doc.line(Math.min(Math.max(1, error.line), doc.lines)) : null
  const offset = target ? target.from + Math.max(0, (error.column || 1) - 1) : error.offset || 0
  const pos = Math.min(Math.max(0, offset), doc.length),
    line = doc.lineAt(pos)
  view.dispatch({ selection: { anchor: pos }, scrollIntoView: true })
  view.focus()
  notice('第 ' + line.number + ' 行，第 ' + (pos - line.from + 1) + ' 列　' + error.message, true)
}
async function validate(d) {
  if (!validateOK(d.lang)) {
    notice('目前語言沒有獨立的格式檢查器。')
    return
  }
  const snapshot = d.state.doc,
    source = text(d),
    id = d.lang
  const err = id === 'python' ? await (await formatter()).pythonErrors(source) : check(source, id)
  if (d !== active || d.state.doc !== snapshot || id !== d.lang) return
  if (err) {
    issue(d, err)
    return false
  }
  notice(
    '✓  ' +
      formats.get(id).label +
      ' 語法正確' +
      (id === 'jsonl' ? '，共 ' + source.trimEnd().split('\n').length + ' 筆' : '')
  )
  return true
}
async function formatDocument(d) {
  if (!formatOK(d.lang)) return notice('此格式可使用 Tab 或 ⇧Tab 調整縮排，沒有整份文件排版器。')
  if (d.large) return notice('大型文件模式下已暫停整份排版。')
  const original = d.state.doc,
    id = d.lang,
    source = text(d)
  if (!source.trim()) return
  try {
    if (validateOK(id) && !(await validate(d))) return
    const result = canFormat(id)
      ? prettify(source, id, d.indent)
      : await (await formatter()).run(source, id, d.indent, d.tabs)
    if (active !== d || d.state.doc !== original || d.lang !== id)
      return notice('文件已變動，請重新排版。')
    if (result === source) return notice('排版已符合格式。')
    const anchor = Math.min(view.state.selection.main.head, result.length)
    view.dispatch({
      changes: { from: 0, to: original.length, insert: result },
      selection: { anchor },
      userEvent: 'input.format',
    })
    view.focus()
    notice('已完成排版　⌘Z 可復原')
  } catch (e) {
    if (e.loc?.start) issue(d, { ...e.loc.start, message: e.message.split('\n')[0] })
    else fail(e)
  }
}
async function copyCode(d) {
  const sel = d.state.selection.main,
    source = text(d)
  if (!source) return notice('文件是空的。')
  const lang = fencedLanguage(source, sel.from, sel.to, d.lang)
  const result = fenced(sel.empty ? source : source.slice(sel.from, sel.to), lang)
  if (!(await native('copy', { text: result }))) throw Error('無法複製到剪貼簿。')
  notice(
    '已複製' + (sel.empty ? '整份文件' : '選取內容') + '為 ' + formats.get(lang).fence + ' 程式碼區塊'
  )
}
function insertFence(id) {
  const sel = view.state.selection.main,
    src = view.state.sliceDoc(sel.from, sel.to)
  const block = fenced(src, id),
    start = sel.from + block.indexOf('\n') + 1
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: block },
    selection: { anchor: start, head: start + src.length },
    scrollIntoView: true,
    userEvent: 'input',
  })
  view.focus()
}
function convert(d) {
  if (!['json', 'jsonl'].includes(d.lang)) return notice('請先切換至 JSON 或 JSON Lines。')
  if (d.large) return notice('大型文件模式下已暫停整份轉換。')
  const source = text(d),
    error = check(source, d.lang)
  if (error) return issue(d, error)
  const lang = d.lang === 'json' ? 'jsonl' : 'json'
  const content = lang === 'jsonl' ? toJSONLines(source) : fromJSONLines(source)
  const result = makeDoc({
    lang,
    content,
    name: d.name.replace(/\.[^.]+$/, '') + '.' + lang,
    dirty: true,
  })
  switchTo(result)
  schedule(result)
  notice('已在新分頁轉換，原始內容已保留。')
}
function dialog(title, html) {
  const d = $('#dialog')
  $('#dialogTitle').textContent = title
  $('#body').innerHTML = html
  if (!d.open) d.showModal()
  $('#body').scrollTop = 0
}
function menu(anchor, items) {
  const pop = $('#popup')
  if (!anchor) return
  pop.innerHTML = items
    .map((r) =>
      !r
        ? '<hr>'
        : '<button role="menuitem" data-cmd="' +
          r[0] +
          '">' +
          (r[2] ? icon(r[2], 15) : '') +
          esc(r[1]) +
          '<span class="fill"></span>' +
          (r[3] ? '<kbd>' + esc(r[3]) + '</kbd>' : '') +
          '</button>'
    )
    .join('')
  pop.hidden = false
  const r = anchor.getBoundingClientRect()
  pop.style.left =
    Math.max(6, Math.min(innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px'
  pop.style.top =
    (r.bottom + pop.offsetHeight + 8 > innerHeight
      ? Math.max(4, r.top - pop.offsetHeight - 5)
      : r.bottom + 4) + 'px'
}
function pickLanguage(inserting = false) {
  dialog(
    inserting ? '插入程式碼區塊' : '語法分色',
    '<input id="filterLang" placeholder="搜尋語言或副檔名" type="search" autocomplete="off"><div id="languageList"></div>'
  )
  const input = $('#filterLang')
  function load() {
    const q = input.value.toLowerCase().replace(/^\./, '').trim()
    const rows = [...formats.values()].filter((f) =>
      [f.id, f.label, ...f.ext, f.fence].join(' ').toLowerCase().includes(q)
    )
    $('#languageList').innerHTML =
      rows
        .map(
          (f) =>
            '<button class="option" data-lang="' +
            f.id +
            '">' +
            fileIcon(f.id) +
            esc(f.label) +
            '<span class="fill"></span>' +
            (active.lang === f.id && !inserting ? icon('check') : '<kbd>.' + esc(f.ext[0]) + '</kbd>') +
            '</button>'
        )
        .join('') || '<div class="empty">沒有符合的格式</div>'
  }
  input.oninput = load
  load()
  input.focus()
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      $('#languageList button')?.click()
    }
  }
  $('#languageList').onclick = (e) => {
    const id = e.target.closest('[data-lang]')?.dataset.lang
    if (!id) return
    $('#dialog').close()
    if (inserting) insertFence(id)
    else switchLanguage(active, id)
    view.focus()
  }
}
function settings() {
  const select = (k, label, items) =>
    '<label class="setting">' +
    label +
    '<select data-pref="' +
    k +
    '">' +
    items
      .map(
        ([v, l]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (v == prefs[k] ? 'selected' : '') +
          '>' +
          esc(l) +
          '</option>'
      )
      .join('') +
    '</select></label>'
  const toggle = (k, label) =>
    '<label class="setting">' +
    label +
    '<input type="checkbox" data-pref="' +
    k +
    '" ' +
    (prefs[k] ? 'checked' : '') +
    '></label>'
  dialog(
    '編輯器設定',
    select('theme', '外觀', [
      ['system', '跟隨系統'],
      ['light', '淺色'],
      ['dark', '深色'],
    ]) +
      select(
        'defaultLang',
        '新文件格式',
        [...formats.values()].map((f) => [f.id, f.label])
      ) +
      select(
        'size',
        '字體大小',
        Array.from({ length: 19 }, (_, i) => [i + 10, i + 10 + ' px'])
      ) +
      select(
        'indent',
        '預設縮排',
        [2, 4, 8].map((k) => [k, k + ' 個空格'])
      ) +
      toggle('autoJSON', '自動辨識 JSON 內容') +
      toggle('tools', '顯示編輯工具列') +
      toggle('numbers', '顯示行號') +
      toggle('wrap', '自動換行') +
      '<p class="detail">快速記事會自動保存在這台 Mac 的 QuickNotes 資料夾。一般文件按 ⌘S 儲存，未儲存的變更會暫存在本機供意外中斷時復原。</p><button class="option" data-cmd="noteFolder">' +
      icon('folderOpen') +
      '打開快速記事資料夾</button>'
  )
  for (const s of $$('[data-pref]'))
    s.onchange = () => {
      const k = s.dataset.pref,
        v =
          s.type === 'checkbox' ? s.checked : ['size', 'indent'].includes(k) ? Number(s.value) : s.value
      if (k === 'indent') {
        active.indent = v
        active.tabs = false
      }
      changePrefs({ [k]: v }, true)
    }
}
function command(cmd, anchor) {
  const d = active
  if (!d && cmd !== 'new' && cmd !== 'welcome') return
  if (d && toolbarEdit(view, cmd)) return
  if (cmd.startsWith('indent:')) {
    d.indent = Number(cmd.split(':')[1])
    d.tabs = false
    reconfig(d)
    paintStatus()
    view.focus()
    return
  }
  switch (cmd) {
    case 'pasteText':
    case 'copyText':
    case 'cutText':
      return clipboardEdit(view, cmd, native, notice)
    case 'tools':
      return changePrefs({ tools: !prefs.tools })
    case 'share': {
      const ranges = view.state.selection.ranges.filter((r) => !r.empty)
      const value = ranges.length
        ? ranges.map((r) => view.state.sliceDoc(r.from, r.to)).join('\n')
        : text(d)
      if (!value) return notice('請先輸入要分享的文字。')
      const point = $('.toolbar [data-cmd=share]').getBoundingClientRect()
      return native('share', {
        text: value,
        x: point.x + point.width / 2 || innerWidth - 25,
        y: point.bottom || 92,
      })
    }
    case 'overflow':
      return menu(anchor, hiddenTools)
    case 'heading':
      return menu(anchor?.closest('#popup') ? $('#overflow') : anchor, [
        ['heading:1', '一級標題', 'heading', 'H1'],
        ['heading:2', '二級標題', 'heading', 'H2'],
        ['heading:3', '三級標題', 'heading', 'H3'],
        ['heading:4', '四級標題', 'heading', 'H4'],
        ['heading:5', '五級標題', 'heading', 'H5'],
        ['heading:6', '六級標題', 'heading', 'H6'],
        null,
        ['heading:0', '一般段落', 'text'],
      ])
    case 'compact': {
      if (d.large) return notice('大型文件模式下已暫停整份壓縮。')
      const input = text(d),
        error = check(input, d.lang)
      if (error) return issue(d, error)
      const output = minifyJSON(input, d.lang)
      if (output !== input)
        view.dispatch({
          changes: { from: 0, to: input.length, insert: output },
          userEvent: 'input.format',
        })
      view.focus()
      return notice(d.lang === 'jsonl' ? '已壓縮每筆 JSON，保留各行。' : '已壓縮 JSON。')
    }
    case 'new':
      return switchTo(makeDoc())
    case 'open':
      return native('open')
    case 'folder':
      return native('folder').then(showFolder)
    case 'refreshTree':
      return project ? showFolder(project) : command('folder')
    case 'quick':
      return native('quick')
    case 'noteFolder':
      return native('noteFolder')
    case 'save':
      return saveDoc(d)
    case 'saveAs':
      return saveDoc(d, true)
    case 'saveAll':
      return (async () => {
        for (const item of [...tabs]) if (item.dirty && !(await saveDoc(item))) return
        notice('所有變更已儲存')
      })()
    case 'preferFile':
      if (!d.path || d.note) return notice('請先打開已儲存的檔案。')
      return native('preferFile', { path: d.path }).then(() =>
        notice('Finder 會以 Meteor Edit 開啟這個檔案。')
      )
    case 'reveal':
      return d.path ? native('reveal', { path: d.path }) : saveDoc(d)
    case 'reload':
      return (async () => {
        if (!d.path) return notice('目前文件尚未儲存。')
        if (d.dirty && !(await allowClose(d))) return
        return openPath(d.path, true, true)
      })()
    case 'close':
      return closeDoc(d)
    case 'reopen':
      return closed.length ? openPath(closed.shift()) : notice('沒有可以重開的分頁。')
    case 'nextTab':
    case 'prevTab':
      return switchTo(tabs[(tabs.indexOf(d) + (cmd === 'nextTab' ? 1 : -1) + tabs.length) % tabs.length])
    case 'undo':
    case 'redo':
      if (document.activeElement.tagName === 'INPUT') return document.execCommand(cmd)
      ;(cmd === 'undo' ? undo : redo)(view)
      view.focus()
      return
    case 'indent':
    case 'outdent':
    case 'comment':
      ;({ indent: indentMore, outdent: indentLess, comment: toggleComment })[cmd](view)
      view.focus()
      return
    case 'find':
      return openSearchPanel(view)
    case 'findNext':
      return findNext(view)
    case 'findPrevious':
      return findPrevious(view)
    case 'goLine':
      return gotoLine(view)
    case 'foldAll':
      return foldAll(view)
    case 'unfoldAll':
      return unfoldAll(view)
    case 'format':
      return formatDocument(d)
    case 'validate':
      return validate(d)
    case 'copyCode':
      return copyCode(d)
    case 'insertFence':
      return pickLanguage(true)
    case 'convert':
      return convert(d)
    case 'preview':
      if (d.lang !== 'md') return notice('請先切換至 Markdown。')
      d.preview = !d.preview
      drawPreview(d)
      paintStatus()
      return
    case 'sidebar':
      return changePrefs({ sidebar: !prefs.sidebar })
    case 'theme':
      return changePrefs({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })
    case 'wrap':
      return changePrefs({ wrap: !prefs.wrap }, true)
    case 'numbers':
      return changePrefs({ numbers: !prefs.numbers }, true)
    case 'larger':
    case 'smaller':
    case 'zoomReset':
      return changePrefs({
        size:
          cmd === 'zoomReset'
            ? 14
            : Math.max(10, Math.min(28, prefs.size + (cmd === 'larger' ? 1 : -1))),
      })
    case 'tabs':
      d.tabs = !d.tabs
      reconfig(d)
      paintStatus()
      return
    case 'clearRecent':
      recents = []
      paintLists()
      return native('clearRecent')
    case 'dismiss':
      return notice('')
    case 'languages':
      return pickLanguage(false)
    case 'settings':
      return settings()
    case 'help':
      return dialog(
        '鍵盤快捷鍵',
        shortcuts
          .map(
            ([desc, key]) => '<div class="setting">' + esc(desc) + '<kbd>' + esc(key) + '</kbd></div>'
          )
          .join('')
      )
    case 'welcome':
      return switchTo(
        tabs.find((t) => t.welcome) ||
          makeDoc({ content: guide, lang: 'md', name: '快速上手.md', preview: true, welcome: true })
      )
    case 'dialogClose':
      $('#dialog').close()
      return
    case 'indentMenu':
      return menu(anchor, [
        ['indent:2', '2 個空格'],
        ['indent:4', '4 個空格'],
        ['indent:8', '8 個空格'],
        ['tabs', '使用 Tab 字元', d.tabs ? 'check' : null],
      ])
    case 'more':
      return menu(anchor, [
        ['new', '新增文件', 'new', '⌘N'],
        ['folder', '開啟資料夾…', 'folder', '⇧⌘O'],
        ['saveAs', '另存新檔…', 'save', '⇧⌘S'],
        ['share', $('.toolbar [data-cmd=share]').title, 'share'],
        ...(d.path && !d.note ? [['preferFile', '將此檔案設為用 Meteor Edit 開啟', 'file']] : []),
        null,
        ['insertFence', '插入程式碼區塊', 'xml', '⇧⌘B'],
        ['convert', 'JSON 陣列與 JSONL 互轉', 'convert'],
        ['languages', '語法分色', 'code'],
        ['tools', prefs.tools ? '隱藏編輯工具列' : '顯示編輯工具列', 'strip'],
        null,
        ['foldAll', '摺疊全部', 'right'],
        ['unfoldAll', '展開全部', 'down'],
        ['settings', '編輯器設定', 'settings'],
      ])
  }
}
async function noteAction(path, action) {
  const d = tabs.find((x) => x.path === path)
  if (action === 'pin') {
    const pins = prefs.pins.filter((p) => p !== path)
    if (pins.length === prefs.pins.length) pins.push(path)
    changePrefs({ pins })
    paintLists()
  } else {
    if (d?.dirty && !(await saveDoc(d, false, true))) return
    if (await native('deleteNote', { path })) {
      if (d && d.path === path) await closeDoc(d, true)
      changePrefs({ pins: prefs.pins.filter((p) => p !== path) })
      await refreshNotes()
      notice('已移到垃圾桶。')
    }
  }
}
function listen() {
  iconsForPage()
  new ResizeObserver(fitStrip).observe($('#formatBar'))
  for (const bar of $$('.toolbar,#formatBar'))
    bar.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) e.preventDefault()
    })
  $('#noteQuery').addEventListener('input', () => {
    clearTimeout(checkTimer)
    checkTimer = setTimeout(later(refreshNotes), 130)
  })
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#popup')) $('#popup').hidden = true
  })
  document.addEventListener(
    'click',
    later(async (e) => {
      const el = e.target,
        cmd = el.closest('[data-cmd]'),
        side = el.closest('[data-side]'),
        tab = el.closest('.tab'),
        item = el.closest('button[data-path]'),
        dir = el.closest('[data-folder]')
      $('#popup').hidden = true
      if (cmd) return command(cmd.dataset.cmd, cmd)
      if (side) return chooseSide(side.dataset.side)
      if (tab) {
        const d = tabs.find((x) => x.id === Number(tab.dataset.id))
        if (el.closest('.close')) return closeDoc(d)
        switchTo(d)
        return
      }
      if (item) {
        const path = item.dataset.path,
          action = el.closest('[data-note]')?.dataset.note
        if (action) return noteAction(path, action)
        return openPath(path)
      }
      if (dir) {
        const branch = dir.nextElementSibling
        branch.hidden = !branch.hidden
        dir.firstElementChild.outerHTML = icon(branch.hidden ? 'right' : 'down', 12)
        if (!branch.hidden) await fillTree(dir.dataset.folder, branch, Number(dir.dataset.level) + 1)
      }
    })
  )
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.isComposing) {
      $('#popup').hidden = true
      notice('')
    }
    if (e.target.closest('.tab') && e.key === 'Enter') e.target.click()
    if (e.ctrlKey && e.key === 'Tab') {
      e.preventDefault()
      command(e.shiftKey ? 'prevTab' : 'nextTab')
    }
    if (e.metaKey && e.key === '+') {
      e.preventDefault()
      command('larger')
    }
  })
  $('#dialog').addEventListener('close', () => view?.focus())
  $('#dialog').addEventListener('click', (e) => {
    if (e.target === $('#dialog')) $('#dialog').close()
  })
  $('#tabBar').addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) $('#tabBar').scrollLeft += e.deltaY
    },
    { passive: true }
  )
  for (const bar of [$('#divider'), $('#splitter')]) {
    bar.onpointerdown = (e) => {
      bar.setPointerCapture(e.pointerId)
      bar.onpointermove = (ev) => {
        if (bar.id === 'divider') prefs.width = Math.round(Math.min(390, Math.max(183, ev.clientX)))
        else
          prefs.split = Math.max(
            24,
            Math.min(73, ((innerWidth - ev.clientX) / $('#work').clientWidth) * 100)
          )
        applyAppearance()
      }
      bar.onlostpointercapture = () => {
        bar.onpointermove = null
        storePrefs().catch(fail)
      }
    }
  }
  window.addEventListener('blur', () => {
    if (active?.dirty && active.note) saveDoc(active, false, true).catch(fail)
  })
}
async function receive(event) {
  switch (event.type) {
    case 'notes':
      return refreshNotes()
    case 'folder':
      return showFolder(event.folder)
    case 'paths':
      for (const path of event.paths)
        try {
          await openPath(path)
        } catch (e) {
          if (!active) switchTo(makeDoc())
          fail(e)
        }
      return
    case 'cmd':
      return command(event.name)
    case 'close':
      return closeAll(event.quit)
  }
}
window.receive = (event) => {
  requests = requests.then(() => receive(event)).catch(fail)
  return requests.then(() => true)
}
async function init() {
  listen()
  const env = await native('init')
  Object.assign(prefs, env.prefs)
  hasKey = env.hotkey
  if (!hasKey) {
    $('#quickKey').hidden = true
    $('.quick').title = '快捷鍵已被占用，點此快速記事。'
  }
  $('#tree').innerHTML =
    '<div class="empty">' +
    icon('tree', 28) +
    '<strong>瀏覽專案檔案</strong><button data-cmd="folder">' +
    icon('folderOpen', 14) +
    '開啟資料夾…</button><kbd>⇧⌘O</kbd></div>'
  recents = env.recent
  applyAppearance()
  for (const draft of env.recovery) {
    const d = makeDoc({
      rid: draft.rid,
      name: '復原－' + (draft.name || '草稿.md'),
      content: draft.content,
      lang: formats.has(draft.lang) ? draft.lang : 'text',
      dirty: true,
      recovering: true,
    })
    switchTo(d)
  }
  if (tabs.length) notice('已復原未儲存的草稿。請選擇位置另存，以保留原檔。', false, true)
  else if (env.welcome) command('welcome')
  else switchTo(makeDoc())
  await refreshNotes()
  if (!hasKey) notice('⌥⌘N 已被其他程式使用，可按選單列圖示開啟快速記事。', false, true)
  booted = true
  if (ME_TEST)
    window.__me = {
      tabs,
      openPath,
      command,
      makeDoc,
      switchTo,
      native,
      saveDoc,
      closeDoc,
      changePrefs,
      showFolder,
      refreshNotes,
      receive,
      get active() {
        return active
      },
      get view() {
        return view
      },
      get booted() {
        return booted
      },
    }
  await native('ready')
}
init().catch(fail)
