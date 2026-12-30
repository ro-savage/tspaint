const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const tmp = mkdtempSync(join(tmpdir(), 'tspaint-'))
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
;(async () => {
  let b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    let p = await b.newPage({ viewport: { width: 1280, height: 800 } }),
      errors = []
    p.setDefaultTimeout(4000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e)
    })
    p.on('console', (msg) => {
      if (msg.type() === 'error') console.log(msg.text())
    })
    let requests = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    await p.goto(pathToFileURL(resolve(process.argv[2] || 'index.html')).href)
    await p.screenshot({ path: join(tmp, 'desktop.png') })
    let click = (k) =>
        p
          .locator('[data-id="' + k + '"]:visible')
          .first()
          .click(),
      run = (code) => p.evaluate(code)
    let draw = async (x, y, u, v) => {
      let r = await p.locator('#paper').boundingBox()
      await p.mouse.move(r.x + x, r.y + y)
      await p.mouse.down()
      await p.mouse.move(r.x + u, r.y + v, { steps: 5 })
      await p.mouse.up()
    }
    let pixel = () => run('[...ctx(screenCanvas).getImageData(50,50,1,1).data]')
    let download = async (fn, name) => {
      let a = p.waitForEvent('download')
      await fn()
      let file = await a
      await file.saveAs(tmp + '/' + name)
      console.log(file.suggestedFilename())
    }
    let submit = () => p.click('dialog .primary')
    await p.keyboard.press('t')
    assert.equal(await run('tool'), 'Type')
    for (const shortcut of ['Control+t', 'Meta+t', 'Shift+t']) {
      await p.keyboard.press(shortcut)
      await p.waitForSelector('#transformBox')
      assert.equal(await p.locator('[data-handle]').count(), 9)
      await p.fill('#Rotation', '45')
      await p.keyboard.press('Escape')
      await p.waitForSelector('#transformBox', { state: 'detached' })
    }
    await p.keyboard.press('?')
    await p.fill('#searchKeys', 'transform')
    assert.equal(await p.locator('.binding:visible').count(), 1)
    await submit()
    await click('menuHelp')
    const linked = await p.evaluate(() => {
      const open = window.open
      let url
      window.open = (href) => {
        url = href
      }
      document.querySelector('#menu [data-id="GitHub"]').click()
      window.open = open
      return url
    })
    assert.equal(linked, 'https://github.com/ro-savage/tspaint')
    await click('menuAbout')
    await click('About TSPaint')
    assert.equal(await p.locator('form a').getAttribute('href'), 'https://github.com/ro-savage/tspaint')
    await submit()
    await click('Brush')
    // Test alpha and odd row widths for both palette bit depths, plus full-color quantization.
    const results = await p.evaluate(async () => {
      let a = canvas(321, 100),
        c = ctx(a),
        results = []
      for (const limit of [16, 256]) {
        c.clearRect(0, 0, a.width, a.height)
        c.fillStyle = '#3f6699'
        c.fillRect(0, 0, 100, 100)
        c.fillStyle = 'rgba(20,200,70,.5)'
        c.fillRect(110, 0, 100, 100)
        const gradient = c.createLinearGradient(210, 0, 321, 100)
        gradient.addColorStop(0, 'red')
        gradient.addColorStop(1, 'blue')
        c.fillStyle = gradient
        c.fillRect(210, 0, 111, 100)
        const blob = await smallerPNG(a, limit, new AbortController().signal)
        const b = await decode(blob)
        const pixel = (x) => ctx(b).getImageData(x, 50, 1, 1).data[3]
        results.push([b.width, b.height, pixel(0), pixel(105), pixel(120), pixel(320)])
      }
      return results
    })
    for (let [w, h, opaque, clear, semi, last] of results) {
      assert.deepEqual([w, h, opaque, clear, last], [321, 100, 255, 0, 255])
      assert.ok(Math.abs(128 - semi) <= 1)
    }
    console.time('sample draw')
    await draw(120, 120, 555, 320)
    await click('Undo')
    console.timeEnd('sample draw')
    await click('Export')
    await p.waitForSelector('#original:enabled')
    assert.match(await p.textContent('#estimate'), /smaller than lossless/)
    await p.click('#zoomPreview')
    await p.hover('#original')
    await p.mouse.down()
    await p.waitForSelector('#comparison canvas:visible')
    await p.mouse.up()
    await p.waitForSelector('#result:visible')
    await download(submit, 'sample.png')
    await p.setInputFiles('#files', tmp + '/sample.png')
    await p.waitForFunction(() => d.name === 'sample.png')
    assert.equal(await run('d.w'), 1600)
    assert.equal(await run('d.layers.length'), 1)
    await p.click('#actions [data-id=New]')
    await p.fill('#width', '240')
    await p.fill('#height', '160')
    await submit()
    assert.equal(await run('d.w'), 240)
    await click('Add layer')
    await draw(20, 50, 80, 50)
    assert.deepEqual(await pixel(), [54, 219, 180, 255])
    await click('Undo')
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('Redo')
    await click('vis1')
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('vis1')
    await p.keyboard.press('Shift+t')
    assert.ok(await run('transformSession.initial.w < d.w && transformSession.initial.h < d.h'))
    await p.fill('#Rotation', '90')
    await click('Apply transform')
    assert.deepEqual(
      await run('[...ctx(screenCanvas).getImageData(50,24,1,1).data]'),
      [54, 219, 180, 255],
    )
    await click('Undo')
    await click('SquareDashed')
    await draw(10, 10, 110, 90)
    // Use real pointer gestures on a known selection at 100% zoom.
    const dragHandle = async (key, dx, dy, modifier) => {
      const node = key ? '[data-handle="' + key + '"]' : '#transformBox'
      const r = await p.locator(node).boundingBox()
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2
      if (modifier) await p.keyboard.down(modifier)
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x + dx, y + dy, { steps: 4 })
      await p.mouse.up()
      if (modifier) await p.keyboard.up(modifier)
      await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))
    }
    const previous = await run('d.idx')
    const pose = () => run('transformSession.pose')
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1.1, a + ' vs ' + b)
    await p.keyboard.press('Shift+t')
    assert.equal(await run('transformSession.initial.w'), 100)
    await dragHandle('se', 25, 20)
    let state = await pose()
    near(state.w, 125)
    near(state.h, 100)
    near(state.x - state.w / 2, 10)
    near(state.y - state.h / 2, 10)
    await dragHandle('e', 15, 0)
    near((await pose()).w, 140)
    near((await pose()).h, 100)
    await dragHandle('rotate', 76, 76, 'Shift')
    near(((await pose()).angle * 180) / Math.PI, 90)
    const before = await pose()
    await dragHandle('e', 0, 20)
    const after = await pose()
    near(after.w, before.w + 20)
    near(after.y - after.w / 2, before.y - before.w / 2)
    await click('Reset transform')
    await dragHandle('e', -50, 50, 'Alt')
    near(((await pose()).angle * 180) / Math.PI, 90)
    await p.keyboard.press('Escape')
    assert.equal(await run('d.idx'), previous)
    assert.deepEqual(await pixel(), [54, 219, 180, 255])
    await p.keyboard.press('Shift+t')
    await dragHandle(null, 100, 0)
    await p.keyboard.press('Enter')
    assert.equal(await run('d.idx'), previous + 1)
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    assert.deepEqual(
      await run('[...ctx(screenCanvas).getImageData(150,50,1,1).data]'),
      [54, 219, 180, 255],
    )
    await click('Undo')
    // Exercise copy without changing the user's system clipboard.
    await run(`Object.defineProperty(navigator,'clipboard',{value:{
      write:async ([item])=>{window.copied=await item.getType('image/png')}
    }})`)
    await p.keyboard.press('Control+c')
    await p.waitForFunction(() => window.copied instanceof Blob)
    assert.equal(await run('clipboard.width'), 100)
    await click('Move')
    await draw(50, 50, 150, 50)
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('Undo')
    await click('Deselect')
    await click('menuAdjustments')
    await click('Invert colors')
    assert.deepEqual(await pixel(), [201, 36, 75, 255])
    await click('menuEffects')
    await click('Gaussian blur')
    await p.click('#cancel')
    await p.waitForTimeout(80)
    await click('menuFile')
    await download(() => click('Save project'), 'test.tspaint')
    for (let ext of ['png', 'jpg']) {
      await click('Export')
      await p.selectOption('#Format', ext)
      await download(submit, 'test.' + ext)
      await p.setInputFiles('#files', tmp + '/test.' + ext)
      await p.waitForFunction((name) => d.name === name, 'test.' + ext)
      let actual = await pixel()
      let allowedError = ext === 'jpg' ? 5 : 0
      assert.ok(actual.every((v, i) => Math.abs(v - [201, 36, 75, 255][i]) <= allowedError))
      assert.equal(await run('d.w'), 240)
    }
    await p.setInputFiles('#files', tmp + '/test.tspaint')
    await p.waitForFunction(() => d.layers.length === 2)
    assert.equal(await run('d.layers.length'), 2)
    assert.deepEqual(await pixel(), [201, 36, 75, 255])
    await click('Crop')
    await draw(10, 10, 110, 90)
    await click('Crop to selection')
    assert.equal(await run('d.w'), 100)
    await click('menuImage')
    await click('Rotate right')
    assert.equal(await run('d.w'), 80)
    await click('Type')
    await draw(10, 10, 10, 10)
    await p.fill('#words', 'Hi')
    await submit()
    assert.equal(await run('active().text.words'), 'Hi')
    await click('editType2')
    await p.fill('#words', 'MX')
    await p.fill('#pointSize', '20')
    await p.check('#italic')
    await submit()
    assert.equal(await run('active().text.words'), 'MX')
    await click('Undo')
    assert.equal(await run('active().text.words'), 'Hi')
    await click('Redo')
    await p.keyboard.press('Shift+t')
    await p.fill('#Rotation', '15')
    await click('Apply transform')
    const matrix = await run('active().text.matrix')
    assert.ok(matrix[1] > 0.2)
    const paper = await p.locator('#paper').boundingBox()
    const ruler = await p.locator('#leftRuler').boundingBox()
    await p.mouse.move(ruler.x + 6, paper.y + 65)
    await p.mouse.down()
    await p.mouse.move(paper.x + 51, paper.y + 65, { steps: 5 })
    await p.mouse.up()
    assert.deepEqual(await run('d.guides'), [{ axis: 'x', value: 51 }])
    await click('menuFile')
    await download(() => click('Save project'), 'text.tspaint')
    const prev = await run('docs.length')
    await p.setInputFiles('#files', tmp + '/text.tspaint')
    await p.waitForFunction((n) => docs.length > n, prev)
    assert.equal(await run('active().text.italic'), true)
    assert.deepEqual(await run('active().text.matrix'), matrix)
    assert.equal(await run('d.guides[0].value'), 51)
    await click('editType2')
    assert.equal(await p.inputValue('#words'), 'MX')
    await p.fill('#words', 'Abc')
    await submit()
    await click('RectangleHorizontal')
    await p.selectOption('#Style', 'Fill')
    await p.fill('#Roundness', '6')
    await draw(12, 50, 48, 80)
    assert.equal(await run('d.a'), 3)
    assert.equal(await run('boundsOf(active().img).x+boundsOf(active().img).w'), 51)
    await click('Move')
    await click('layer0')
    await draw(25, 65, 25, 65)
    assert.equal(await run('d.a'), 3)
    await draw(25, 65, 25, 48)
    assert.equal(await run('boundsOf(active().img).y'), 33)
    await click('menuView')
    await click('Clear guides')
    await click('Add layer')
    const firstStep = await run('d.idx')
    for (let t of [
      'Brush',
      'Eraser',
      'Pencil',
      'Slash',
      'Square',
      'Circle',
      'Triangle',
      'ArrowUp',
      'Star',
      'Hexagon',
      'Spline',
      'Blend',
      'PaintBucket',
      'Replace',
      'Lasso',
      'WandSparkles',
      'CircleDashed',
    ]) {
      await click(t)
      await draw(5, 5, 55, 65)
    }
    assert.ok((await run('d.idx')) >= firstStep + 17)
    await run('command("Deselect")')
    for (let name of await run('[...effects,...adjustments]')) {
      await run('command(' + JSON.stringify(name) + ')')
      if (await p.locator('dialog').isVisible()) await submit()
      await p.waitForTimeout(35)
    }
    console.log('History length', await run('d.history.length'))
    await run(
      `(async()=>{document.activeElement.blur();let a=new DataTransfer();a.items.add(new File([await blobOf(screenCanvas)],'clip.png',{type:'image/png'}));document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:a}))})()`,
    )
    await p.waitForFunction(() => active().name === 'clip.png')
    assert.equal(await run('active().name'), 'clip.png')
    await p.keyboard.press('ArrowRight')
    await click('menuLayers')
    await click('Duplicate layer')
    await click('Merge down')
    await click('menuImage')
    await click('Resize')
    await p.fill('#width', '400')
    await submit()
    assert.equal(await run('d.h'), 500)
    await click('tab0')
    await p.setViewportSize({ width: 390, height: 820 })
    await p.waitForTimeout(300)
    await p.screenshot({ path: join(tmp, 'phone.png') })
    await click('menuMain')
    await click('menuFile')
    await click('New')
    assert.equal(await p.locator('dialog').isVisible(), true)
    console.log('Passed. Test output in', tmp)
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
  } finally {
    await b.close()
  }
})()
