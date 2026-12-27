import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
const test = process.env.ME_TEST === '1'
const out = process.argv[2] || 'Build/Resources'
mkdirSync(path.join(out, 'Editor'), { recursive: true })
for (const f of ['editor.css', 'index.html', 'mark.svg']) copyFileSync('Web/' + f, out + '/Editor/' + f)
const mods = new Set()
for (const [entry, dest, globalName] of [
  ['main', 'editor', undefined],
  ['format', 'format', 'MeteorFormat'],
]) {
  const result = await build({
    entryPoints: ['Web/' + entry + '.mjs'],
    format: 'iife',
    globalName,
    bundle: true,
    minify: !test,
    metafile: true,
    target: 'safari17',
    outfile: out + '/Editor/' + dest + '.js',
    legalComments: 'eof',
    define: { ME_TEST: String(test) },
    logLevel: 'error',
  })
  for (const f of Object.keys(result.metafile.inputs)) {
    if (!f.includes('node_modules/')) continue
    const parts = f.slice(f.lastIndexOf('node_modules/') + 13).split('/')
    const id = parts.slice(0, parts[0][0] === '@' ? 2 : 1).join('/')
    mods.add(id)
  }
}
copyFileSync('node_modules/@astral-sh/ruff-wasm-web/ruff_wasm_bg.wasm', out + '/ruff.wasm')
const notices = []
for (const mod of [...mods].sort()) {
  const base = 'node_modules/' + mod
  const info = JSON.parse(readFileSync(base + '/package.json', 'utf8'))
  const file = readdirSync(base).find((f) => /^licen[cs]e(\..*)?$/i.test(f))
  const license = file
    ? readFileSync(path.join(base, file), 'utf8')
    : 'License: ' + info.license + ' ' + (info.homepage || '')
  notices.push(mod + '  ' + info.version + '\n' + license)
  if (!file) console.warn('Check license: ' + mod)
}
writeFileSync(out + '/ThirdParty.txt', notices.join('\n\n' + '='.repeat(65) + '\n\n'))
