// Optional portable build. The normal multi-file app needs no build step.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const hashes = []
let page = read('index.html')
  .replace(
    '<link rel="stylesheet" href="style.css" />',
    () => '<style>' + read('style.css') + '</style>',
  )
  .replace(/<script src="([^"]+)"><\/script>/g, (_, file) => {
    const script = read(file).replace(/\r\n/g, '\n').replaceAll('</script', '<\\/script')
    hashes.push("'sha256-" + createHash('sha256').update(script).digest('base64') + "'")
    return '<script>' + script + '</script>'
  })
function secure(html, extra = []) {
  return html.replace(
    "script-src 'self' 'wasm-unsafe-eval'",
    "script-src 'self' 'wasm-unsafe-eval' " + [...hashes, ...extra].join(' '),
  )
}
page +=
  '\n<!--\n' +
  read('LICENSE') +
  '\n' +
  read('vendor/lucide-LICENSE') +
  '\n' +
  read('vendor/fflate-LICENSE') +
  '\n-->\n'
// The portable file works offline. The hosted build loads model data only on demand.
const asset = 'vendor/cutout.js'
const model = read(asset).replace(/\r\n/g, '\n').replaceAll('</script', '<\\/script')
const modelHash = "'sha256-" + createHash('sha256').update(model).digest('base64') + "'"
writeFileSync(
  new URL('tspaint.html', import.meta.url),
  secure(
    page.replace('</body>', () => '<script>' + model + '</script></body>'),
    [modelHash],
  ),
)
mkdirSync(new URL('dist/vendor/', import.meta.url), { recursive: true })
copyFileSync(new URL(asset, import.meta.url), new URL('dist/' + asset, import.meta.url))
writeFileSync(new URL('dist/index.html', import.meta.url), secure(page))
