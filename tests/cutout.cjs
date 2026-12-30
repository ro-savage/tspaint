// Intercept a synthetic origin to exercise the deployed asset paths without a server.
const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    for (const portable of [false, true]) {
      const p = await browser.newPage()
      const requests = [],
        errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route(/^https?:/, (route) => {
        const req = route.request()
        requests.push([req.method(), req.url()])
        if (req.method() === 'GET' && req.url() === 'https://tspaint.test/')
          return route.fulfill({ path: resolve('dist/index.html') })
        if (req.method() === 'GET' && req.url() === 'https://tspaint.test/vendor/cutout.js')
          return route.fulfill({ path: resolve('dist/vendor/cutout.js') })
        return route.abort()
      })
      await p.goto(portable ? pathToFileURL(resolve('tspaint.html')).href : 'https://tspaint.test/')
      assert.equal(requests.length, portable ? 0 : 1)
      if (process.argv[2]) {
        await p.setInputFiles('#files', process.argv[2])
        await p.waitForFunction(() => docs.length === 2)
      } else {
        await p.evaluate(() => {
          blank(512, 512)
          const c = ctx(active().img)
          c.fillStyle = '#f86022'
          c.beginPath()
          c.arc(256, 256, 140, 0, 2 * Math.PI)
          c.fill()
          c.fillStyle = '#497729'
          c.fillRect(242, 64, 28, 70)
          refresh()
        })
      }
      await p.click('[data-id=menuImage]')
      await p.click('[data-id="Remove background"]')
      await p.waitForFunction(
        () =>
          !document.querySelector('form .primary').disabled ||
          !document.getElementById('cutStatus').textContent.startsWith('Finding'),
        null,
        { timeout: 30000 },
      )
      assert.equal(await p.isEnabled('form .primary'), true, await p.textContent('#cutStatus'))
      await p.click('form .primary')
      assert.deepEqual(await p.evaluate(() => [d.layers.length, d.layers[0].visible, d.a]), [
        2,
        false,
        1,
      ])
      const coverage = await p.evaluate(() => {
        const a = ctx(active().img).getImageData(0, 0, d.w, d.h).data
        let sum = 0
        for (let i = 3; i < a.length; i += 4) sum += a[i]
        return sum / (d.w * d.h * 255)
      })
      assert.ok(coverage > 0.02 && coverage < 0.98, coverage)
      await p.click('[data-id=Undo]')
      assert.deepEqual(await p.evaluate(() => [d.layers.length, active().visible]), [1, true])
      assert.deepEqual(errors, [])
      assert.deepEqual(
        requests,
        portable
          ? []
          : [
              ['GET', 'https://tspaint.test/'],
              ['GET', 'https://tspaint.test/vendor/cutout.js'],
            ],
      )
      console.log(portable ? 'Portable' : 'Hosted', coverage, requests)
      await p.close()
    }
  } finally {
    await browser.close()
  }
})()
