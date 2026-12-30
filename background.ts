// TypeScript browser entry point. The worker sees only a 320px copy of the layer.
type PackedModel = { model: string; wasm: string; runtime: string }
interface Window {
  cutoutData?: PackedModel
}
declare const ort: {
  env: { wasm: { numThreads: number; simd: boolean; wasmPaths: Record<string, string> } }
  Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown
  InferenceSession: {
    create(
      data: Uint8Array,
      config: object,
    ): Promise<{
      inputNames: string[]
      outputNames: string[]
      run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array }>>
    }>
  }
}
async function unpackAsset(data: string) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
function runForegroundModel() {
  self.onmessage = async ({
    data,
  }: {
    data: { model: string; wasm: string; pixels: Uint8ClampedArray }
  }) => {
    try {
      const size = 320,
        n = size * size,
        values = new Float32Array(n * 3)
      const mean = [0.485, 0.456, 0.406],
        sd = [0.229, 0.224, 0.225]
      for (let k = 0; k < 3; k++)
        for (let i = 0; i < n; i++) values[k * n + i] = (data.pixels[4 * i + k] / 255 - mean[k]) / sd[k]
      const wasm = await unpackAsset(data.wasm)
      const url = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }))
      ort.env.wasm.numThreads = 1
      ort.env.wasm.simd = true
      ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': url }
      const session = await ort.InferenceSession.create(await unpackAsset(data.model), {
        executionProviders: ['wasm'],
      })
      URL.revokeObjectURL(url)
      const outputs = await session.run({
        [session.inputNames[0]]: new ort.Tensor('float32', values, [1, 3, size, size]),
      })
      const mask = outputs[session.outputNames[0]].data
      let min = 1,
        max = 0
      for (const v of mask) {
        min = Math.min(min, v)
        max = Math.max(max, v)
      }
      if (max - min < 0.08 || !Number.isFinite(max))
        throw Error('No clear subject detected. Try a different layer or a closer crop.')
      const alpha = Uint8ClampedArray.from(mask, (v) => ((v - min) * 255) / (max - min))
      self.postMessage({ alpha })
    } catch (e) {
      self.postMessage({ error: String(e) })
    }
  }
}
let loadingModel: Promise<PackedModel> | undefined
function localModel(): Promise<PackedModel> {
  if (window.cutoutData) return Promise.resolve(window.cutoutData)
  return (loadingModel ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.onload = () =>
      window.cutoutData ? resolve(window.cutoutData) : reject(Error('Model unavailable'))
    script.onerror = () => {
      loadingModel = undefined
      reject(Error('Missing model. Include vendor/cutout.js with this site.'))
    }
    script.src = 'vendor/cutout.js'
    document.head.append(script)
  }))
}
async function foregroundMask(
  image: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<Uint8ClampedArray> {
  const { runtime, model, wasm } = await localModel()
  const code = await unpackAsset(runtime)
  signal.throwIfAborted()
  const url = URL.createObjectURL(
    new Blob([code, '\n', unpackAsset.toString(), '\n(', runForegroundModel.toString(), ')()'], {
      type: 'text/javascript',
    }),
  )
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  const scaled = document.createElement('canvas')
  scaled.width = scaled.height = 320
  const c = scaled.getContext('2d')!
  c.fillStyle = 'white'
  c.fillRect(0, 0, 320, 320)
  c.imageSmoothingQuality = 'high'
  c.drawImage(image, 0, 0, 320, 320)
  const pixels = c.getImageData(0, 0, 320, 320).data
  try {
    return await new Promise<Uint8ClampedArray>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data.alpha))
      worker.onerror = (e) => reject(Error(e.message || 'Background removal requires WebAssembly SIMD.'))
      worker.postMessage({ model, wasm, pixels }, [pixels.buffer])
    })
  } finally {
    worker.terminate()
  }
}
function renderCutout(
  source: HTMLCanvasElement,
  mask: Uint8ClampedArray,
  threshold: number,
  softness: number,
  invert: boolean,
  out: HTMLCanvasElement,
) {
  const matte = document.createElement('canvas')
  matte.width = matte.height = 320
  const m = matte.getContext('2d')!,
    a = m.createImageData(320, 320)
  for (let i = 0; i < mask.length; i++) {
    const t = Math.max(0, Math.min(1, (mask[i] / 255 - threshold) / softness + 0.5))
    const v = t * t * (3 - 2 * t)
    a.data[4 * i + 3] = 255 * (invert ? 1 - v : v)
  }
  m.putImageData(a, 0, 0)
  const c = out.getContext('2d')!
  c.save()
  c.clearRect(0, 0, out.width, out.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(source, 0, 0, out.width, out.height)
  c.globalCompositeOperation = 'destination-in'
  c.drawImage(matte, 0, 0, out.width, out.height)
  c.restore()
}
