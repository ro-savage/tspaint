// Optional portable build. The normal multi-file app needs no build step.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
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
page = page.replace("connect-src 'none'", "connect-src 'none'; script-src " + hashes.join(' '))
page +=
  '\n<!--\n' +
  read('LICENSE') +
  '\n' +
  read('vendor/lucide-LICENSE') +
  '\n' +
  read('vendor/fflate-LICENSE') +
  '\n-->\n'
writeFileSync(new URL('tspaint.html', import.meta.url), page)
// Publish only the application. Tests, local settings, and source stay out of the asset directory.
mkdirSync(new URL('dist/', import.meta.url), { recursive: true })
writeFileSync(new URL('dist/index.html', import.meta.url), page)
