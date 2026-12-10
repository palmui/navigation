import test from 'node:test'
import assert from 'node:assert/strict'
import { createTreeLoader } from '../dist/tree-loader.js'

for (const mutation of ['append', 'replace', 'clear']) {
  test(`loaded children match the validated batch when the resolver mutates the response (${mutation})`, async () => {
    const parent = { id: 'parent', label: 'Parent', hasChildren: true }
    const child = { id: 'child', label: 'Child' }
    const unexpected = { id: 'unexpected', label: 'Unexpected' }
    const response = [child], events = []
    const loader = createTreeLoader({ nodes: [parent],
      children(node) {
        if (node === child) {
          if (mutation === 'append') response.push(parent, unexpected)
          else if (mutation === 'replace') response.splice(0, 1, unexpected)
          else response.length = 0
        }
        return node.children
      },
      loadChildren: async () => response,
      onChange: (_, state) => events.push(state)
    })
    try {
      assert.equal(await loader.load(parent), true)
      assert.deepEqual(loader.children(parent), [child])
      assert.equal(loader.get(child.id), child)
      assert.equal(loader.has(unexpected.id), false)
      assert.equal(loader.state(parent), 'loaded')
      assert.deepEqual(events, ['loading', 'loaded'])
      assert.equal(await loader.load(parent), false)
    } finally { loader.destroy() }
  })
}
