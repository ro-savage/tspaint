// Repackage the pinned runtime and model files as a static script (including file:// use).
// Usage: node pack-model.mjs path/to/u2netp.onnx path/to/onnxruntime-web/dist
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const [model, runtime] = process.argv.slice(2)
const pack = (path) => gzipSync(readFileSync(path), { level: 9 }).toString('base64')
const asset = {
  model: pack(model),
  wasm: pack(join(runtime, 'ort-wasm-simd.wasm')),
  runtime: pack(join(runtime, 'ort.wasm.min.js')),
}
const notices = ['onnxruntime-LICENSE', 'onnxruntime-NOTICES', 'u2net-LICENSE', 'rembg-LICENSE']
  .map((file) => readFileSync('vendor/' + file, 'utf8'))
  .join('\n')
const script =
  '/* ONNX Runtime Web 1.17.3 (Microsoft), U²-Net-p (Xuebin Qin et al.) via rembg. */\nwindow.cutoutData=' +
  JSON.stringify(asset) +
  ';\n/*' +
  notices.replaceAll('*/', '* /') +
  '*/\n'
writeFileSync('vendor/cutout.js', script)
console.log('Model SHA256:', createHash('sha256').update(readFileSync(model)).digest('hex'))
