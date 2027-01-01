const fs = require('fs')
const path = require('path')
const { readMeta } = require('../scripts/read-meta')
const { readPageInfo } = require('./page-info')

// The pages of a category of snippets, as its catalog shows them: in the order of the sidebar (its
// _meta.js), each with the title and the description of its page. Read at build time, so a new page
// is in the catalog as soon as it is in _meta.js.
function categoryCatalog(contentDir, category) {
  const rootMeta = readMeta(contentDir)
  const meta = readMeta(path.join(contentDir, category))
  const pages = Object.keys(meta)
    .filter((slug) => slug !== 'index')
    .map((slug) => {
      const { title, description } = readPageInfo(contentDir, `${category}/${slug}`)
      return { slug, title, description, url: `/${category}/${slug}` }
    })
  return { category, title: rootMeta[category]?.title ?? category, pages }
}

// The folders of the site that have a page of their own (an index.mdx), in the order of the sidebar:
// the review guide, the snippet categories and DevTools Overrides. Each with its title, URL, description and number of pages.
function siteCategories(contentDir) {
  const rootMeta = readMeta(contentDir)
  return Object.keys(rootMeta)
    .filter((category) => fs.existsSync(path.join(contentDir, category, 'index.mdx')))
    .map((category) => ({
      category,
      title: rootMeta[category].title ?? category,
      url: `/${category}`,
      description: readPageInfo(contentDir, `${category}/index`).description,
      count: categoryCatalog(contentDir, category).pages.length,
    }))
}

// The categories of snippets, the ones the home lists. The other folders have a page of their own and
// are not a category of measurements: the review guide describes a method, and DevTools Overrides a technique to run
// a snippet before the page
const NOT_SNIPPETS = new Set(['review', 'DevTools-Overrides'])
function snippetCategories(contentDir) {
  return siteCategories(contentDir).filter((c) => !NOT_SNIPPETS.has(c.category))
}

// The demos the pages embed with <Demo>, in the order of the sidebar: each with the title and URL of its
// page, and the title of the embed, which describes what the demo shows
function demoCatalog(contentDir) {
  return siteCategories(contentDir).flatMap(({ category }) =>
    categoryCatalog(contentDir, category).pages.flatMap((page) => {
      const mdx = fs.readFileSync(path.join(contentDir, category, `${page.slug}.mdx`), 'utf8')
      return [...mdx.matchAll(/<Demo\s+src="([^"]+)"\s+title="([^"]+)"/g)].map(([, src, description]) => ({
        src,
        description,
        title: page.title,
        url: page.url,
      }))
    }),
  )
}

module.exports = { categoryCatalog, siteCategories, snippetCategories, demoCatalog }
