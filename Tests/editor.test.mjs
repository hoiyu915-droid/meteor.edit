import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  formats,
  detect,
  check,
  fenced,
  fencedLanguage,
  prettify,
  toJSONLines,
  fromJSONLines,
} from '../Web/core.mjs'
import { stateFor, mode } from '../Web/code.mjs'
import { run, pythonErrors } from '../Web/format.mjs'
import { insertNewlineAndIndent, indentMore, indentLess } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import { highlightTree, classHighlighter } from '@lezer/highlight'

test('all 63 language profiles load and parse', () => {
  assert.equal(formats.size, 63)
  const extensions = new Set()
  for (const [lang, profile] of formats) {
    const s = stateFor(
      { lang, content: 'hello world\nunit = 21\n# 測試\n' },
      { numbers: true, wrap: true },
      () => {}
    )
    assert.equal(s.doc.lines, 4)
    assert.ok(syntaxTree(s))
    for (const ext of profile.ext) {
      assert.equal(detect('Test.' + ext.toUpperCase()), lang, ext)
      assert(!extensions.has(ext))
      extensions.add(ext)
    }
  }
})
test('LLM and project-specific filenames', () => {
  const expected = {
    'AGENTS.md': 'md',
    'CLAUDE.md': 'md',
    '.github/copilot-instructions.md': 'md',
    '.env': 'env',
    '.env.development': 'env',
    '.gitignore': 'git',
    Dockerfile: 'docker',
    Makefile: 'make',
    'tsconfig.json': 'jsonc',
    'Demo.ipynb': 'json',
    'Chat.NDJSON': 'jsonl',
    'vite.config.ts': 'ts',
    'Module.mts': 'ts',
    'no-extension': 'text',
    'CMakeLists.txt': 'cmake',
    '.cursorrules': 'md',
  }
  for (const [file, lang] of Object.entries(expected)) assert.equal(detect(file), lang, file)
})
test('Python semantic tokens and Markdown embedded syntax', () => {
  const source = 'def total(x):\n    # 註解\n    return "金額", x + 25'
  for (const [id, s] of [
    ['python', source],
    ['md', '\x60\x60\x60python\n' + source + '\n\x60\x60\x60'],
  ]) {
    const parser = mode(id).language.parser
    const tags = []
    highlightTree(parser.parse(s), classHighlighter, (a, b, cls) => tags.push([s.slice(a, b), cls]))
    for (const [keyword, cls] of [
      ['def', 'keyword'],
      ['# 註解', 'comment'],
      ['"金額"', 'string'],
      ['25', 'number'],
    ]) {
      assert(
        tags.some(([str, c]) => str === keyword && c.toLowerCase().includes(cls)),
        JSON.stringify({ id, keyword, tags })
      )
    }
  }
})
test('Enter indentation and block indent / outdent', () => {
  const ctx = {
    state: stateFor({ lang: 'python', content: 'if ready:', indent: 4 }, { numbers: true }, () => {}),
    dispatch(tr) {
      ctx.state = tr.state
    },
  }
  ctx.state = ctx.state.update({ selection: { anchor: 9 } }).state
  assert(insertNewlineAndIndent(ctx))
  assert.equal(ctx.state.doc.toString(), 'if ready:\n    ')
  ctx.state = ctx.state.update({
    changes: { from: 14, insert: 'run()' },
    selection: { anchor: 0, head: 19 },
  }).state
  assert(indentMore(ctx))
  assert.equal(ctx.state.doc.toString(), '    if ready:\n        run()')
  assert(indentLess(ctx))
  assert.equal(ctx.state.doc.toString(), 'if ready:\n    run()')
})
test('Markdown fences preserve text and nested fences', () => {
  const s = 'one\n\x60\x60\x60ts\nconst x = 1\n\x60\x60\x60\nend'
  assert(fenced(s, 'md').startsWith('\x60\x60\x60\x60markdown\n'))
  assert.equal(fencedLanguage(s, s.indexOf('const'), s.indexOf('1') + 1, 'md'), 'ts')
  assert.equal(fencedLanguage(s, 0, s.length, 'md'), 'md')
  assert.equal(fencedLanguage(s, 0, 0, 'md'), 'md')
  assert.equal(fenced('你好\n', 'python'), '\x60\x60\x60python\n你好\n\x60\x60\x60')
})
test('JSON layout does not round integers or reorder keys', () => {
  const input = '{"z":90071992547409931234567890,"n":-1.2500e+05,"a":1,"a":2,"s":"  a b  "}\n'
  const result = prettify(input, 'json', 2)
  assert.match(result, /90071992547409931234567890/)
  assert.match(result, /-1\.2500e\+05/)
  assert.equal(result.match(/"a":/g).length, 2)
  assert(result.includes('"  a b  "'))
  assert(result.endsWith('\n'))
  assert.equal(prettify(result, 'json'), result)
  assert.throws(() => prettify('{"a":}', 'json'))
})
test('JSONC and JSON5 recognize comments, strict JSON rejects them', () => {
  const c = '{\n// sample\n"x":42,\n}\n'
  assert(check(c, 'json'))
  assert(!check(c, 'jsonc'))
  assert(!check(c, 'json5'))
  assert.match(prettify(c, 'jsonc'), /\/\/ sample/)
  assert(check('{"x":', 'json5'))
})
test('JSONL validation reports row, rejects blanks and keeps literal precision', () => {
  const data = '{"id": 9007199254740993, "x": "two words"}\n  [ 1, 2 ]\n'
  assert.equal(prettify(data, 'jsonl'), '{"id":9007199254740993,"x":"two words"}\n[1,2]\n')
  assert(check('{}\n\n{}', 'jsonl'))
  assert(check('', 'jsonl'))
  assert(check('{"a":"筆記"}\n{"b":}', 'jsonl').offset > 10)
  assert(!check('true\nfalse\nnull\n0\n"str"\n', 'jsonl'))
})
test('JSON array to JSONL preserves strings, nested structures and integers', () => {
  const input = '[{"id": 9007199254740993123,"v":[1,2,3]},"x,y",false,1.24e-7,null,{"q":"a\\"b"}]'
  const lines = toJSONLines(input)
  assert.equal(lines.trimEnd().split('\n').length, 6)
  assert(lines.includes('9007199254740993123'))
  assert.equal(toJSONLines(fromJSONLines(lines)), lines)
  assert.throws(() => toJSONLines('{}'))
  assert.throws(() => toJSONLines('[]'))
})
test('YAML, TOML validation', () => {
  assert(!check('version: 1\nnames:\n  - 星\n  - 月\n', 'yaml'))
  assert(check('bad: [unclosed', 'yaml'))
  assert(!check('[app]\nname="Meteor"\n', 'toml'))
  assert(check('[app\nname=', 'toml'))
})
test('all bundled Prettier parsers produce stable output', async () => {
  const samples = {
    js: 'const x={a:1}',
    ts: 'let x:number=2',
    jsx: 'const X=()=> <b>ok</b>',
    tsx: 'const X=(x:string)=> <b>{x}</b>',
    css: 'body{color:red}',
    html: '<div><p>Hi</p></div>',
    md: '# Hi\n\n-   test',
    yaml: 'key:    value',
    graphql: 'query X{foo{bar}}',
    scss: '$x: red; a {color:$x}',
    less: '@x: red; a {color:@x}',
    vue: '<template><div>ok</div></template>',
    json5: "{color: '橘色'}",
  }
  for (const [id, sample] of Object.entries(samples)) {
    const out = await run(sample, id, 2, false)
    assert(out.trim())
    assert.equal(await run(out, id, 2, false), out, id)
  }
})
test('Python formatter works entirely from the bundled WebAssembly module', async () => {
  globalThis.window = {
    webkit: {
      messageHandlers: {
        meteor: {
          postMessage: async ({ op }) => {
            assert.equal(op, 'ruff')
            return fs
              .readFileSync('node_modules/@astral-sh/ruff-wasm-web/ruff_wasm_bg.wasm')
              .toString('base64')
          },
        },
      },
    },
  }
  assert.equal(await run('def f(x):return x+1', 'python', 4, false), 'def f(x):\n    return x + 1\n')
  assert((await pythonErrors('def bad(:')).line === 1)
  assert.equal(await pythonErrors('x = "正常"\n'), null)
  delete globalThis.window
})
