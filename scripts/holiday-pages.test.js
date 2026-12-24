const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// Greetings with a URL of their own, drawn as recordings of the Performance panel with the styles
// and the script of the demos of the 404 page (public/not-found/).

const PUBLIC = path.join(__dirname, '..', 'public')
const PAGES = ['/merry-xmas', '/happy-new-year']
const read = (page) => fs.readFileSync(path.join(PUBLIC, 'holidays', `${page.slice(1)}.html`), 'utf8')

test('each greeting is served at its path', async () => {
  const { default: config } = await import('../next.config.mjs')
  const rewrites = await config.rewrites()
  for (const page of PAGES) {
    const rewrite = rewrites.find((r) => r.source === page)
    assert.ok(rewrite, `no rewrite for ${page}`)
    assert.ok(fs.existsSync(path.join(PUBLIC, rewrite.destination)), `${rewrite.destination} is missing`)
  }
})

test('every file a greeting loads has an absolute path that exists, as its URL is not its folder', () => {
  for (const page of PAGES) {
    const files = [...read(page).matchAll(/<(?:link rel="stylesheet" href|script src)="([^"]+)"/g)].map((m) => m[1])
    assert.ok(files.length > 0)
    for (const file of files) {
      assert.match(file, /^\//, `${page}: ${file} is relative`)
      assert.ok(fs.existsSync(path.join(PUBLIC, file)), `${page}: ${file} is missing`)
    }
  }
})

test('the new year greeting names no year in its code, so it is right every year', () => {
  assert.doesNotMatch(read('/happy-new-year'), /\b20[2-9]\d\b/)
})

test('the greetings are not demos of the 404 page', () => {
  for (const file of ['components/NotFound.jsx', 'public/not-found/devtools.js', 'public/not-found/index.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), /merry-xmas|happy-new-year/)
  }
})
