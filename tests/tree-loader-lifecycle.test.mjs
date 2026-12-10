import test from 'node:test'
import assert from 'node:assert/strict'
import { createTreeLoader } from '../dist/tree-loader.js'

const branch = id => ({ id, label: id, hasChildren: true })

test('destroying during eligibility cannot start or announce a load', async () => {
  const parent = branch('parent'), changes = [], requests = []
  let armed = false, loader
  loader = createTreeLoader({ nodes: [parent],
    children(node) {
      if (armed && node === parent) { armed = false; loader.destroy() }
      return node.children
    },
    loadChildren: async node => { requests.push(node); return [] },
    onChange: (_, state) => changes.push(state)
  })
  try {
    armed = true
    assert.equal(await loader.load(parent), false)
    assert.deepEqual({ changes, requests, state: loader.state(parent), known: loader.has(parent.id) },
      { changes: [], requests: [], state: 'idle', known: false })
    assert.equal(await loader.load(parent), false)
  } finally { loader.destroy() }
})

test('destroying during validation stops resolving remaining children', async () => {
  const parent = branch('parent'), first = { id: 'first', label: 'First' }, second = { id: 'second', label: 'Second' }
  const visited = [], changes = [], errors = []
  let loader
  loader = createTreeLoader({ nodes: [parent],
    children(node) {
      if (node !== parent) visited.push(node.id)
      if (node === first) loader.destroy()
      return node.children
    },
    loadChildren: async () => [first, second],
    onChange: (_, state) => changes.push(state),
    onError: (_, error) => errors.push(error)
  })
  try {
    assert.equal(await loader.load(parent), false)
    assert.deepEqual({ visited, changes, errors, first: loader.has(first.id), second: loader.has(second.id), state: loader.state(parent) },
      { visited: ['first'], changes: ['loading'], errors: [], first: false, second: false, state: 'idle' })
  } finally { loader.destroy() }
})
