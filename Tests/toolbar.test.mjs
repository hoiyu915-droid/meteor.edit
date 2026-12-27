import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EditorState, EditorSelection } from '@codemirror/state'
import { jsonTokens } from '../Web/json-colors.mjs'
import { controls, wrapSpec, lineSpec, clipboardEdit } from '../Web/toolbar.mjs'
import { formats, minifyJSON, structuredLanguage } from '../Web/core.mjs'

test('JSON detection distinguishes LLM records from notes and Markdown', () => {
  for (const [source, lang] of [
    [' \n { "language": "中文" }\n', 'json'],
    ['[true, false, null, 2.5]', 'json'],
    ['{"incomplete":', 'json'],
    ['{"row": 1}\n{"row":2}\n', 'jsonl'],
    ['{"long":"' + 'a'.repeat(9000) + '"}\n{"another":true}', 'jsonl'],
    ['{"list":[1,2,],// example\n}', 'jsonc'],
    ["{code:'ok', version:0x10}", 'json5'],
    ["[{code:'ok'}]", 'json5'],
    ['[1,' + '2,'.repeat(1000000) + '3]', 'json'],
    ['[]\n\n# 我的筆記', null],
    ['[範例](./demo.json)', null],
    ['[ ] 工作清單', null],
    ['\x60\x60\x60json\n{"answer":42}\n\x60\x60\x60', null],
    ['記錄\n{"x":1}', null],
    ['"字串"', null],
    ['2026', null],
    ['true', null],
    ['null', null],
    ['// comment', null],
  ])
    assert.equal(structuredLanguage(source), lang, source.slice(0, 60))
})

test('JSON colours handle escapes, comments, exponents and invalid lines', () => {
  const source =
    '{"a\\"b" /* key */ : "abc:123", "n": -0.4e+3}\n{"on":true, "off":false, "empty":null}\n{"broken":'
  const pairs = jsonTokens(source)
    .filter((el) => el.kind !== 'bracket')
    .map(({ kind, from, to }) => [kind, source.slice(from, to)])
  assert.deepEqual(pairs, [
    ['key', '"a\\"b"'],
    ['comment', '/* key */'],
    ['string', '"abc:123"'],
    ['key', '"n"'],
    ['number', '-0.4e+3'],
    ['key', '"on"'],
    ['boolean', 'true'],
    ['key', '"off"'],
    ['boolean', 'false'],
    ['key', '"empty"'],
    ['null', 'null'],
    ['key', '"broken"'],
  ])
  const json5 = "{模型:'小星', number:0xFA, enabled:true, extra:null, /* 註 */}"
  assert.deepEqual(
    jsonTokens(json5, true).map((t) => t.kind),
    ['bracket', 'key', 'string', 'key', 'number', 'key', 'boolean', 'key', 'null', 'comment', 'bracket']
  )
})

test('compaction preserves long integers, repeated keys and spaces inside strings', () => {
  const raw = '{ "a": 900719925474099312345, "a": 1.20e+2, "text": "a  b" }\n'
  const compact = '{"a":900719925474099312345,"a":1.20e+2,"text":"a  b"}\n'
  assert.equal(minifyJSON(raw, 'json'), compact)
  assert.equal(minifyJSON(raw + raw, 'jsonl'), compact + compact)
  assert.throws(() => minifyJSON('{"a":}', 'json'))
  assert.throws(() => minifyJSON('{"a":1}\n\n{}', 'jsonl'))
  assert.throws(() => minifyJSON(raw, 'json5'))
})

test('all language toolbars have unique commands and accessible text', () => {
  for (const id of formats.keys()) {
    const tools = controls(id).flat()
    assert.equal(new Set(tools.map((t) => t[0])).size, tools.length)
    for (const [cmd, label, icon, text] of tools) assert.ok(cmd && label && (text || icon))
  }
})

test('brackets and inline styles wrap multiple selections without losing Unicode', () => {
  const state = EditorState.create({
    doc: '星星 / 🌙',
    selection: EditorSelection.create([EditorSelection.range(0, 2), EditorSelection.range(5, 7)]),
    extensions: [EditorState.allowMultipleSelections.of(true)],
  })
  for (const [cmd, left, right] of [
    ['round', '(', ')'],
    ['square', '[', ']'],
    ['curly', '{', '}'],
    ['single', "'", "'"],
    ['double', '"', '"'],
    ['bold', '**', '**'],
    ['strike', '~~', '~~'],
    ['italic', '*', '*'],
    ['inline', '\x60', '\x60'],
  ]) {
    const changed = state.update(wrapSpec(state, cmd)).state
    assert.equal(changed.doc.toString(), left + '星星' + right + ' / ' + left + '🌙' + right)
    assert.deepEqual(
      changed.selection.ranges.map((sel) => changed.sliceDoc(sel.from, sel.to)),
      ['星星', '🌙']
    )
    if (['bold', 'strike', 'italic', 'inline'].includes(cmd))
      assert.equal(changed.update(wrapSpec(changed, cmd)).state.doc.toString(), state.doc.toString())
  }
})

test('Markdown prefixes preserve indentation and exclude the next unselected line', () => {
  const state = EditorState.create({ doc: '  甲\n  乙\n丙', selection: { anchor: 0, head: 8 } })
  for (const [cmd, prefix] of [
    ['heading:3', '### '],
    ['bullets', '- '],
    ['quote', '> '],
    ['tasks', '- [ ] '],
  ]) {
    const applied = state.update(lineSpec(state, cmd)).state
    assert.equal(applied.doc.toString(), '  ' + prefix + '甲\n  ' + prefix + '乙\n丙')
    assert.equal(applied.update(lineSpec(applied, cmd)).state.doc.toString(), state.doc.toString())
  }
})

test('a delayed paste or cut leaves a changed document alone', async () => {
  for (const cmd of ['cutText', 'pasteText']) {
    const view = {
      state: EditorState.create({ doc: 'old', selection: { anchor: 0, head: 3 } }),
      focus() {},
      dispatch() {
        assert.fail('changed an unrelated selection')
      },
    }
    await clipboardEdit(
      view,
      cmd,
      async () => {
        view.state = EditorState.create({ doc: 'new' })
        return cmd === 'pasteText' ? 'pasted' : true
      },
      () => {}
    )
    assert.equal(view.state.doc.toString(), 'new')
  }
})
