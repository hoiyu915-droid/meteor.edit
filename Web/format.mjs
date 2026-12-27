import { format } from 'prettier/standalone'
import * as babel from 'prettier/plugins/babel'
import * as estree from 'prettier/plugins/estree'
import * as ts from 'prettier/plugins/typescript'
import * as postcss from 'prettier/plugins/postcss'
import * as html from 'prettier/plugins/html'
import * as markdown from 'prettier/plugins/markdown'
import * as yaml from 'prettier/plugins/yaml'
import * as graphql from 'prettier/plugins/graphql'
import { initSync, Workspace, PositionEncoding } from '@astral-sh/ruff-wasm-web'

let ws
async function python() {
  if (!ws) {
    const bytes = Uint8Array.from(
      atob(await window.webkit.messageHandlers.meteor.postMessage({ op: 'ruff' })),
      (s) => s.charCodeAt(0)
    )
    initSync({ module: bytes })
    ws = new Workspace({}, PositionEncoding.Utf16)
  }
  return ws
}
export async function pythonErrors(text) {
  const err = (await python())
    .check(text)
    .find((x) => x.code === 'invalid-syntax' || x.code === 'unsupported-syntax')
  return err
    ? { message: err.message, line: err.start_location.row, column: err.start_location.column }
    : null
}
const parsers = {
  md: 'markdown',
  js: 'babel',
  jsx: 'babel',
  ts: 'typescript',
  tsx: 'typescript',
  html: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  vue: 'vue',
  yaml: 'yaml',
  graphql: 'graphql',
  json5: 'json5',
}
export async function run(text, lang, indent, tabs) {
  if (lang === 'python') return (await python()).format(text)
  return format(text, {
    parser: parsers[lang],
    plugins: [babel, estree, ts, postcss, html, markdown, yaml, graphql],
    tabWidth: indent,
    useTabs: !!tabs,
    endOfLine: 'lf',
    printWidth: 92,
    proseWrap: 'preserve',
    embeddedLanguageFormatting: lang === 'md' ? 'off' : 'auto',
  })
}
