const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// The 404 page shows one of the demos of public/not-found/ in a full-page iframe
// (components/NotFound.jsx). The demos share devtools.css and devtools.js, and every link that
// leaves them must leave the iframe too.

const DIR = path.join(__dirname, '..', 'public', 'not-found')
const pages = fs.readdirSync(DIR).filter((f) => f.endsWith('.html'))
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8')

function listIn(file, name) {
  const source = fs.readFileSync(file, 'utf8')
  const match = source.match(new RegExp(`${name}\\s*=\\s*\\[([^\\]]*)\\]`))
  assert.ok(match, `${name} not found in ${file}`)
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1])
}

const componentList = listIn(path.join(__dirname, '..', 'components', 'NotFound.jsx'), 'NOT_FOUND_DEMOS')
const demoList = listIn(path.join(DIR, 'devtools.js'), 'demos')

test('the component and the demos list the same demos, and each one exists', () => {
  assert.deepEqual(componentList, demoList)
  for (const demo of demoList) assert.ok(pages.includes(demo), `${demo} is missing from public/not-found/`)
  assert.ok(pages.includes('index.html'), 'index.html, the list of all the demos, is missing')
})

test('every page loads the shared styles and script and stays out of search results', () => {
  for (const page of pages) {
    const html = read(page)
    assert.match(html, /<meta name="robots" content="noindex">/, `${page}: no noindex`)
    assert.match(html, /<link rel="stylesheet" href="devtools\.css">/, `${page}: no devtools.css`)
    assert.match(html, /<script src="devtools\.js"><\/script>/, `${page}: no devtools.js`)
  }
})

test('every link to the site leaves the iframe, and none names the production domain', () => {
  const files = [...pages, 'devtools.js']
  for (const file of files) {
    const source = read(file)
    for (const [tag] of source.matchAll(/<a\b[^>]*href="\/[^"]*"[^>]*>/g)) {
      assert.match(tag, /target="_top"/, `${file}: ${tag} opens inside the iframe`)
    }
    assert.doesNotMatch(source, /https?:\/\/webperf-snippets\.net/, `${file}: links to the production domain`)
  }
})
