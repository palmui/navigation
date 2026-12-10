import test from 'node:test'
import assert from 'node:assert/strict'
import { createTreeLoader } from '../dist/tree-loader.js'

const branch = () => ({ id: 'parent', label: 'Parent', hasChildren: true })

test('a pending load rejects duplicate requests without reentering the consumer resolver', async () => {
  const parent = branch(), changes = []
  let rejectResolver = false, finish
  const loader = createTreeLoader({ nodes: [parent],
    children(node) {
      if (rejectResolver) throw new Error('Resolver cannot be called while loading')
      return node.children
    },
    loadChildren: () => new Promise(resolve => { finish = resolve }),
    onChange: (_, state) => changes.push(state)
  })
  try {
    const first = loader.load(parent)
    assert.equal(loader.state(parent), 'loading')
    rejectResolver = true
    assert.equal(await loader.load(parent), false)
    rejectResolver = false
    const child = { id: 'child', label: 'Child' }
    finish([child])
    assert.equal(await first, true)
    assert.deepEqual(loader.children(parent), [child])
    assert.deepEqual(changes, ['loading', 'loaded'])
  } finally { loader.destroy() }
})

test('the first request owns eligibility even when its resolver requests the same node again', async () => {
  const parent = branch(), changes = [], requests = []
  let armed = false, nested, loader
  loader = createTreeLoader({ nodes: [parent],
    children(node) {
      if (armed && node === parent) { armed = false; nested = loader.load(parent) }
      return node.children
    },
    loadChildren: () => new Promise(resolve => requests.push(resolve)),
    onChange: (_, state) => changes.push(state)
  })
  try {
    armed = true
    const first = loader.load(parent)
    assert.equal(requests.length, 1)
    const child = { id: 'child', label: 'Child' }
    requests[0]([child])
    assert.equal(await first, true)
    assert.equal(await nested, false)
    assert.deepEqual(loader.children(parent), [child])
    assert.deepEqual(changes, ['loading', 'loaded'])
  } finally { loader.destroy() }
})

test('a failed eligibility resolver does not reserve the node for future requests', async () => {
  const parent = branch(), failure = new Error('Resolver failed'), changes = []
  let armed = false
  const loader = createTreeLoader({ nodes: [parent],
    children(node) {
      if (armed) { armed = false; throw failure }
      return node.children
    },
    loadChildren: async () => [],
    onChange: (_, state) => changes.push(state)
  })
  try {
    armed = true
    await assert.rejects(loader.load(parent), error => error === failure)
    assert.equal(loader.state(parent), 'idle')
    assert.deepEqual(changes, [])
    assert.equal(await loader.load(parent), true)
    assert.equal(loader.state(parent), 'loaded')
    assert.deepEqual(changes, ['loading', 'loaded'])
  } finally { loader.destroy() }
})

test('a retry requested from the failure observer settles independently of the failed attempt', async () => {
  const parent = branch(), failure = new Error('Offline'), errors = [], changes = [], requests = []
  let retry, loader
  loader = createTreeLoader({ nodes: [parent], children: node => node.children,
    loadChildren: (_, {signal}) => new Promise((resolve, reject) => requests.push({ resolve, reject, signal })),
    onChange(node, state) { changes.push(state); if (state === 'error') retry = loader.load(node) },
    onError(node, error) { errors.push([node, error]) }
  })
  try {
    const first = loader.load(parent)
    requests[0].reject(failure)
    assert.equal(await first, false)
    assert.equal(loader.state(parent), 'loading')
    assert.equal(requests.length, 2)
    assert.notEqual(requests[0].signal, requests[1].signal)
    assert.deepEqual(errors, [[parent, failure]])
    const child = { id: 'child', label: 'Child' }
    requests[1].resolve([child])
    assert.equal(await retry, true)
    assert.equal(loader.state(parent), 'loaded')
    assert.deepEqual(loader.children(parent), [child])
    assert.deepEqual(changes, ['loading', 'error', 'loading', 'loaded'])
    assert.deepEqual(errors, [[parent, failure]])
  } finally { loader.destroy() }
})
