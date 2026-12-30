// Run as a self-contained worker so the portable file works from file:// too.
function paletteWorker() {
  function chunk(type, bytes) {
    const out = new Uint8Array(bytes.length + 12),
      view = new DataView(out.buffer)
    view.setUint32(0, bytes.length)
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    )
    out.set(bytes, 8)
    let crc = -1
    for (let i = 4; i < out.length - 4; i++) {
      crc ^= out[i]
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    view.setUint32(out.length - 4, ~crc)
    return out
  }
  // Preserve solid artwork exactly when it already fits the requested palette.
  // Otherwise build a bounded histogram in premultiplied RGBA space.
  function quantize(pixels, limit) {
    const words = new Uint32Array(pixels.buffer)
    const exact = new Map(),
      palette = []
    for (let i = 0; i < words.length; i++) {
      if (!exact.has(words[i])) {
        if (exact.size === limit) break
        exact.set(words[i], palette.length)
        palette.push(Array.from(pixels.subarray(i * 4, i * 4 + 4)))
      }
      if (i === words.length - 1) return { palette, index: (i) => exact.get(words[i]) }
    }
    palette.length = 0
    const bins = 1 << 18,
      counts = new Uint32Array(bins),
      used = []
    const channels = Array.from({ length: 4 }, () => new Float64Array(bins))
    const [red, green, blue, alpha] = channels
    const key = (i) =>
      ((pixels[i] >> 3) << 13) |
      ((pixels[i + 1] >> 3) << 8) |
      ((pixels[i + 2] >> 3) << 3) |
      (pixels[i + 3] === 255 ? 7 : 1 + Math.floor((pixels[i + 3] * 6) / 255))
    let clear = false
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3]
      if (!a) {
        clear = true
        continue
      }
      const id = key(i)
      if (counts[id]++ === 0) used.push(id)
      red[id] += (pixels[i] * a) / 255
      green[id] += (pixels[i + 1] * a) / 255
      blue[id] += (pixels[i + 2] * a) / 255
      alpha[id] += a
    }
    if (clear) palette.push([0, 0, 0, 0])
    const weights = [0.85, 1.25, 0.65, 1.5]
    for (const id of used) for (const c of channels) c[id] /= counts[id]
    // Split the highest-error cluster along the axis of greatest variance.
    function box(ids) {
      let mass = 0
      const mean = [0, 0, 0, 0],
        variance = [0, 0, 0, 0]
      for (const id of ids) {
        const n = counts[id]
        mass += n
        for (let k = 0; k < 4; k++) {
          const v = channels[k][id]
          mean[k] += n * v
          variance[k] += n * v * v
        }
      }
      let axis = 0
      for (let k = 0; k < 4; k++) {
        mean[k] /= mass
        variance[k] = (variance[k] - mass * mean[k] ** 2) * weights[k]
        if (variance[k] > variance[axis]) axis = k
      }
      return { ids, mean, axis, score: ids.length === 1 ? 0 : variance[axis] / Math.pow(mass, 0.22) }
    }
    const boxes = []
    const solid = used.filter((id) => alpha[id] === 255),
      soft = used.filter((id) => alpha[id] !== 255)
    if (solid.length) boxes.push(box(solid))
    if (soft.length) boxes.push(box(soft))
    while (boxes.length + palette.length < limit) {
      let best = 0
      for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[best].score) best = i
      const { ids, score, axis, mean } = boxes[best]
      if (score <= 0) break
      const lo = [],
        hi = []
      for (const id of ids) (channels[axis][id] < mean[axis] ? lo : hi).push(id)
      if (!lo.length || !hi.length) {
        boxes[best].score = 0
        continue
      }
      boxes[best] = box(lo)
      boxes.push(box(hi))
    }
    // Refine the palette against the histogram and cache nearest-color indices.
    const lookup = new Uint8Array(bins)
    for (let pass = 0; pass < 3; pass++) {
      const sums = boxes.map(() => [0, 0, 0, 0, 0])
      for (const id of used) {
        let nearest = 0,
          best = Infinity
        for (let j = 0; j < boxes.length; j++) {
          const m = boxes[j].mean
          if ((alpha[id] === 255) !== (m[3] === 255)) continue
          const error =
            0.85 * (red[id] - m[0]) ** 2 +
            1.25 * (green[id] - m[1]) ** 2 +
            0.65 * (blue[id] - m[2]) ** 2 +
            1.5 * (alpha[id] - m[3]) ** 2
          if (error < best) {
            nearest = j
            best = error
          }
        }
        lookup[id] = nearest + palette.length
        const sum = sums[nearest]
        sum[4] += counts[id]
        for (let k = 0; k < 4; k++) sum[k] += channels[k][id] * counts[id]
      }
      sums.forEach((s, i) => {
        if (s[4]) for (let k = 0; k < 4; k++) boxes[i].mean[k] = s[k] / s[4]
      })
    }
    for (const { mean } of boxes) {
      const a = mean[3]
      palette.push([
        ...mean.slice(0, 3).map((x) => Math.min(255, Math.round((255 * x) / a))),
        Math.round(a),
      ])
    }
    return { palette, index: (i) => (pixels[i * 4 + 3] ? lookup[key(i * 4)] : 0) }
  }
  self.onmessage = async ({ data: { pixels, width, height, limit } }) => {
    try {
      const { palette, index } = quantize(pixels, limit)
      const depth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8
      const stride = 1 + Math.ceil((width * depth) / 8),
        raw = new Uint8Array(stride * height)
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const bit = x * depth
          raw[y * stride + 1 + (bit >> 3)] |= index(y * width + x) << (8 - depth - (bit % 8))
        }
      const header = new Uint8Array(13),
        v = new DataView(header.buffer)
      v.setUint32(0, width)
      v.setUint32(4, height)
      header[8] = depth
      header[9] = 3
      const parts = [
        new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', header),
        chunk('sRGB', [0]),
        chunk(
          'PLTE',
          palette.flatMap((c) => c.slice(0, 3)),
        ),
      ]
      if (palette.some((c) => c[3] !== 255))
        parts.push(
          chunk(
            'tRNS',
            palette.map((c) => c[3]),
          ),
        )
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
      parts.push(chunk('IDAT', compressed), chunk('IEND', []))
      self.postMessage({ blob: new Blob(parts, { type: 'image/png' }) })
    } catch (error) {
      self.postMessage({ error: error.message })
    }
  }
}
function smallerPNG(canvas, limit, signal) {
  return new Promise((resolve, reject) => {
    const code = new Blob(['(' + paletteWorker.toString() + ')()'], { type: 'text/javascript' })
    const url = URL.createObjectURL(code)
    const worker = new Worker(url)
    URL.revokeObjectURL(url)
    const stop = () => {
      worker.terminate()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    signal.addEventListener('abort', stop, { once: true })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      signal.removeEventListener('abort', stop)
      if (data.error) reject(Error(data.error))
      else resolve(data.blob)
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(Error(e.message))
    }
    const { width, height } = canvas
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data
    worker.postMessage({ pixels, width, height, limit }, [pixels.buffer])
  })
}
