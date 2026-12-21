const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')

// The Action of this repository, kept for the workflows that use its path: it runs the one in its own
// repository with the same inputs and outputs
const ACTION_DIR = path.join(__dirname, '..', '.github', 'actions', 'webperf-snippets')
const yml = fs.readFileSync(path.join(ACTION_DIR, 'action.yml'), 'utf8')

// The keys of a top-level block, such as inputs:, at two spaces of indentation
function keysOf(block) {
  const body = yml.split(new RegExp(`^${block}:\\n`, 'm'))[1]?.split(/^\S/m)[0] ?? ''
  return [...body.matchAll(/^ {2}([a-z][a-z-]*):/gm)].map(([, key]) => key)
}

test('runs the Action of nucliweb/webperf-snippets-action at v1, and no script of its own', () => {
  assert.match(yml, /^\s+uses: nucliweb\/webperf-snippets-action@v1$/m)
  assert.doesNotMatch(yml, /^\s+run:/m)
  assert.deepEqual(fs.readdirSync(ACTION_DIR), ['action.yml'])
})

test('passes every input it declares, by its name', () => {
  const inputs = keysOf('inputs')
  assert.ok(inputs.includes('url') && inputs.includes('cli-version'), inputs.join(', '))
  for (const input of inputs) assert.match(yml, new RegExp(`^\\s+${input}: \\$\\{\\{ inputs\\.${input} \\}\\}$`, 'm'), input)
})

test('gives the markdown and the exit code of the Action it runs', () => {
  assert.deepEqual(keysOf('outputs'), ['markdown', 'exit-code'])
  for (const output of ['markdown', 'exit-code']) assert.match(yml, new RegExp(`value: \\$\\{\\{ steps\\.action\\.outputs\\.${output} \\}\\}`), output)
})

test('says where the Action lives', () => {
  assert.match(yml, /^description: .*nucliweb\/webperf-snippets-action/m)
})
