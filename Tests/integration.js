const t = window.__me
const passed = []
const assert = (expr, desc) => {
  if (!expr) throw Error('FAIL ' + desc)
  passed.push(desc)
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const $ = (s) => document.querySelector(s)
const click = async (selector) => {
  const button = $(selector)
  if (!button || button.disabled || !button.getClientRects().length)
    throw Error('Unavailable control ' + selector)
  button.click()
  await wait(30)
}
const colors = () => {
  const kinds = ['key', 'string', 'number', 'boolean', 'null']
  return kinds.map((kind) => {
    const el = $('.cm-line .me-json-' + kind)
    if (!el) throw Error('Missing highlighted ' + kind + ' in ' + t.active.lang)
    return getComputedStyle(el.querySelector(':last-child') || el).color
  })
}
const select = (anchor, head = anchor) => t.view.dispatch({ selection: { anchor, head } })
const docText = () => t.view.state.doc.toString()
try {
  assert(t.booted, 'boot')
  t.command('welcome')
  await wait(100)
  assert(document.querySelector('#rendered h1')?.textContent === 'Meteor Edit', 'Markdown preview')
  assert(
    document.querySelector('#rendered .tok-keyword')?.textContent === 'def',
    'preview syntax colors'
  )
  const sel = t.active.state.doc.toString().indexOf('def greet')
  t.view.dispatch({ selection: { anchor: sel, head: sel + 8 } })
  await t.command('copyCode')
  const initialCopy = await t.native('paste')
  await t.refreshNotes()
  let note = document.querySelector('#noteList .note')
  assert(note?.textContent.includes('測試記事'), 'QuickNote read')
  await t.openPath(note.dataset.path)
  t.view.dispatch({ changes: { from: 0, insert: '新內容 ' } })
  await wait(650)
  assert(!t.active.dirty && t.active.note, 'QuickNote autosave')
  await t.openPath(sample)
  assert(t.active.lang === 'json' && t.active.ending === 'CRLF', 'native open')
  await wait(50)
  assert(
    $('.cm-line .me-json-key')?.textContent === '"answer"' &&
      $('.cm-line .me-json-number')?.textContent === '42',
    'opened JSON has key and number colours'
  )
  await t.command('format')
  assert(t.active.state.doc.toString().includes('\n  "answer": 42'), 'JSON formatting')
  await t.command('save')
  assert(!t.active.dirty, 'native save')
  await t.showFolder(project)
  assert(document.querySelector('#tree [data-path]'), 'project tree')
  const hidden = [...document.querySelectorAll('#tree [data-path]')].find((el) =>
    el.dataset.path.endsWith('/.env')
  )
  assert(hidden, 'hidden file in project tree')
  await t.openPath(hidden.dataset.path)
  assert(t.active.lang === 'env', 'dotenv syntax')
  await t.command('preferFile')
  assert(document.querySelector('#messageBody').textContent.includes('Finder 會以'), 'file-only default')
  await t.closeDoc(t.active)
  const py = t.makeDoc({ lang: 'python', content: 'def add(a,b):return a+b' })
  t.switchTo(py)
  await t.command('format')
  assert(
    py.state.doc.toString().includes('    return a + b'),
    'Python formatting ' + document.querySelector('#messageBody').textContent
  )
  t.command('undo')
  assert(py.state.doc.toString() === 'def add(a,b):return a+b', 'undo')
  t.command('redo')
  assert(py.state.doc.toString().includes('    return a + b'), 'redo')
  const ts = t.makeDoc({ lang: 'ts', content: 'const f=(a:number,b:number)=>{return a+b}' })
  t.switchTo(ts)
  await t.command('format')
  assert(ts.state.doc.toString().includes('a: number'), 'TypeScript formatting')
  t.command('find')
  assert(!!document.querySelector('input[name=search]'), 'search panel')
  const doc = t.makeDoc({ lang: 'jsonl', content: '{"id":1}\n{"id":}' })
  t.switchTo(doc)
  await t.command('validate')
  assert(document.querySelector('#messageBody').textContent.includes('第 2 行'), 'JSONL validation')
  t.view.dispatch({ changes: { from: doc.state.doc.length - 1, insert: '2' } })
  t.command('convert')
  assert(JSON.parse(t.active.state.doc.toString()).length === 2, 'JSONL conversion')
  const md = t.makeDoc({
    lang: 'md',
    content:
      '# X\n\n<img src="https://example.invalid" onerror="alert(1)"><script>throw 1</script><a href="javascript:void(0)" data-cmd="close">link</a>',
    preview: true,
  })
  t.switchTo(md)
  assert(
    !document.querySelector('#rendered img,#rendered script,#rendered [href],#rendered [data-cmd]'),
    'preview isolation'
  )
  t.switchTo(py)
  t.changePrefs({ theme: 'dark' })
  await wait(280)
  assert(document.querySelectorAll('.cm-line span').length > 1, 'highlighting')
  const xml = t.makeDoc({ lang: 'xml', content: '<row>text</row>' })
  t.switchTo(xml)
  assert(await t.command('validate'), 'XML validation')
  t.view.dispatch({ changes: { from: xml.state.doc.length, insert: '<bad>' } })
  assert(!(await t.command('validate')), 'malformed XML rejected')
  t.changePrefs({ sidebar: false, theme: 'light', tools: true, autoJSON: true })
  await click('.toolbar [data-cmd=new]')
  assert(t.active.lang === 'md' && $('#strip [data-cmd=bold]'), 'new Markdown toolbar')
  t.view.dispatch({ changes: { from: 0, insert: '月亮\n星星' } })
  select(0, 2)
  await click('#strip [data-cmd=bold]')
  assert(docText() === '**月亮**\n星星', 'toolbar wraps selection')
  await click('#strip [data-cmd=bold]')
  assert(docText() === '月亮\n星星', 'toolbar toggles bold')
  await click('.toolbar [data-cmd=undo]')
  assert(docText() === '**月亮**\n星星', 'single undo per click')
  await click('.toolbar [data-cmd=redo]')
  assert(docText() === '月亮\n星星', 'toolbar redo')
  select(0, docText().length)
  await click('#strip [data-cmd=tasks]')
  assert(docText() === '- [ ] 月亮\n- [ ] 星星', 'multiline task list')
  await click('#strip [data-cmd=numbersList]')
  assert(docText() === '1. 月亮\n2. 星星', 'change list style')
  await click('#strip [data-cmd=numbersList]')
  await click('#strip [data-cmd=heading]')
  await click('#popup [data-cmd="heading:2"]')
  assert(docText() === '## 月亮\n## 星星', 'heading menu')
  select(3, 5)
  assert((await t.command('share')) === '月亮', 'native share picker receives only selected text')
  await click('.toolbar [data-cmd=copyText]')
  assert((await t.native('paste')) === '月亮', 'toolbar copy selection')
  await click('.toolbar [data-cmd=cutText]')
  assert(docText() === '## \n## 星星', 'toolbar cut')
  await click('.toolbar [data-cmd=pasteText]')
  assert(docText() === '## 月亮\n## 星星', 'toolbar paste')
  select(docText().length)
  await click('#strip [data-cmd=curly]')
  assert(
    docText().endsWith('{}') && t.view.state.selection.main.head === docText().length - 1,
    'braces place caret inside'
  )
  const bar = $('#formatBar')
  bar.style.width = '390px'
  await wait(90)
  await click('#overflow')
  await click('#popup [data-cmd=percent]')
  assert(docText().endsWith('{%}'), 'narrow toolbar overflow')
  bar.style.width = ''
  t.command('tools')
  assert(bar.hidden, 'hide toolbar')
  t.command('tools')
  assert(!bar.hidden, 'show toolbar')
  await click('#langTop')
  await click('#languageList [data-lang=md]')
  select(0, docText().length)
  t.view.dispatch({ ...t.view.state.replaceSelection(jsonExample), userEvent: 'input.paste' })
  await wait(40)
  assert(t.active.lang === 'md', 'manual language overrides auto detection')
  t.command('new')
  await t.native('copy', { text: jsonExample })
  await click('.toolbar [data-cmd=pasteText]')
  await wait(100)
  assert(
    t.active.lang === 'json' && t.active.name.endsWith('.json') && docText() === jsonExample,
    'paste detects JSON in untitled file without modifying text'
  )
  assert(
    $('#langTop').textContent.includes('JSON') &&
      !$('#strip [data-cmd=bold]') &&
      $('#strip [data-cmd=compact]'),
    'JSON-specific toolbar'
  )
  const light = colors()
  assert(new Set(light).size === 5, 'five distinct light JSON colours')
  await click('#strip [data-cmd=compact]')
  assert(docText().trim().split('\n').length === 1 && JSON.parse(docText()).model.stream, 'compact JSON')
  await click('.toolbar [data-cmd=format]')
  assert(docText().includes('\n    "name":'), 'restore JSON indentation')
  await click('#strip [data-cmd=foldAll]')
  assert(!!$('.cm-foldPlaceholder'), 'fold JSON')
  await click('#strip [data-cmd=unfoldAll]')
  assert(!$('.cm-foldPlaceholder'), 'unfold JSON')
  t.changePrefs({ theme: 'dark' })
  await wait(80)
  const dark = colors()
  assert(
    new Set(dark).size === 5 && dark.every((color, i) => color !== light[i]),
    'five distinct dark JSON colours'
  )
  const sampleLine = '{"id":2,"label":"第二筆","active":false,"extra":null}'
  const embedded = t.makeDoc({
    lang: 'md',
    content: '# 範例\n\n\x60\x60\x60json\n' + sampleLine + '\n\x60\x60\x60',
    preview: true,
  })
  t.switchTo(embedded)
  await wait(70)
  assert(new Set(colors()).size === 5, 'JSON inside Markdown fences')
  assert(
    $('#rendered code').textContent.trim() === sampleLine &&
      new Set(
        [...document.querySelectorAll('#rendered .codeframe code span')].map(
          (el) => getComputedStyle(el).color
        )
      ).size >= 5,
    'JSON preview retains text and colours'
  )
  const large = t.makeDoc({ lang: 'jsonl', content: (sampleLine + '\n').repeat(47000) })
  t.switchTo(large)
  await wait(90)
  assert(large.large && new Set(colors()).size === 5, 'large JSONL visible colours')
  const bigBot = large.state.doc.line(46890).from
  t.view.dispatch({ selection: { anchor: bigBot }, scrollIntoView: true })
  await wait(125)
  assert(
    t.view.viewport.from > 1500000 && new Set(colors()).size === 5,
    'large JSONL colours after scrolling'
  )
  t.changePrefs({ autoJSON: false })
  t.command('new')
  t.view.dispatch({ changes: { from: 0, insert: sampleLine }, userEvent: 'input.paste' })
  await wait(40)
  assert(t.active.lang === 'md', 'automatic highlighting can be disabled')
  t.changePrefs({ autoJSON: true })
  assert(t.active.lang === 'json', 'automatic highlighting restored')
  t.view.dispatch({ changes: { from: 0, to: docText().length, insert: '' } })
  await wait(40)
  assert(t.active.lang === 'md', 'clearing an inferred document restores the original language')
  const noteWithJSON = t.makeDoc({
    lang: 'md',
    name: '快速記事.md',
    path: '/example/quick.md',
    note: true,
    content: sampleLine,
  })
  assert(
    noteWithJSON.lang === 'json' && noteWithJSON.name === '快速記事.md',
    'QuickNote detects JSON without renaming'
  )
  const actualMarkdown = t.makeDoc({
    lang: 'md',
    name: '文稿.md',
    path: '/example/doc.md',
    content: sampleLine,
  })
  assert(actualMarkdown.lang === 'md', 'explicit Markdown file retains language')
  for (const [lang, content] of [
    ['jsonl', '{"id":1}\n' + sampleLine],
    ['jsonc', '// 本機設定\n' + sampleLine],
    ['json5', "{id: 2, label:'內容', active:true, extra:null}"],
  ]) {
    t.command('new')
    t.view.dispatch({ changes: { from: 0, insert: content }, userEvent: 'input.paste' })
    await wait(65)
    assert(t.active.lang === lang && new Set(colors()).size === 5, lang + ' paste and highlighting')
  }
  const demo = t.makeDoc({ name: '模型設定.json', content: jsonExample })
  t.switchTo(demo)
  for (const tab of [...t.tabs]) if (tab !== demo) await t.closeDoc(tab, true)
  await t.native('copy', { text: initialCopy })
  t.command('dismiss')
  await wait(180)
  assert(!window.__errors.length, JSON.stringify(window.__errors))
  return { ok: true, passed }
} catch (e) {
  return {
    ok: false,
    passed,
    err: String(e),
    stack: e.stack,
    errors: JSON.stringify(window.__errors),
    message: document.querySelector('#messageBody')?.textContent,
  }
}
