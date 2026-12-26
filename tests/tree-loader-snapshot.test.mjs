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

import { visibleTreeRows, selectableLeaves } from '../dist/tree.js'

for (const mutation of ['append-fresh', 'append-collision', 'replace', 'clear', 'late-replace']) {
  test(`loaded descendants retain the validated topology and identity (${mutation})`, async () => {
    const parent = { id: 'parent', label: 'Parent', hasChildren: true }
    const original = { id: 'original', label: 'Original' }
    const unexpected = { id: 'unexpected', label: 'Unexpected' }
    const branch = { id: 'branch', label: 'Branch', children: [original] }
    let raw = branch.children, changed = false, loader, published
    const events = [], errors = []
    function assertTopology() {
      assert.deepEqual(loader.children(parent), [branch])
      assert.deepEqual(loader.children(branch), [original])
      assert.equal(loader.get(branch.id), branch)
      assert.equal(loader.get(original.id), original)
      assert.equal(loader.has(unexpected.id), false)
      assert.equal(loader.get(parent.id), parent)
      assert.deepEqual(visibleTreeRows([parent], loader.children, new Set(['parent','branch']),null).map(row=>row.node), [parent,branch,original])
      assert.deepEqual(selectableLeaves([parent],loader.children).get(parent.id), [original.id])
    }
    loader = createTreeLoader({nodes:[parent],
      children(node) {
        if(node===original && !changed) {
          changed=true
          if(mutation==='append-fresh') raw.push(unexpected)
          else if(mutation==='append-collision') raw.push(parent)
          else if(mutation==='replace') raw.splice(0,1,unexpected)
          else if(mutation==='clear') raw.length=0
        }
        return node===branch?raw:node.children
      },
      loadChildren: async()=>[branch],
      onChange(_,state) {
        events.push(state)
        if(state==='loaded') {
          if(mutation==='late-replace') raw=[unexpected]
          published = { children:loader.children(branch), indexed:loader.get(original.id),
            rows:visibleTreeRows([parent],loader.children,new Set(['parent','branch']),null).map(row=>row.node) }
        }
      },
      onError:(_,error)=>errors.push(error)
    })
    try {
      assert.equal(await loader.load(parent),true)
      assert.equal(loader.state(parent),'loaded')
      assert.equal(loader.state(branch),'loaded')
      assertTopology()
      assert.deepEqual(published,{children:[original],indexed:original,rows:[parent,branch,original]})
      parent.children=[unexpected]
      raw=[unexpected,parent]
      assertTopology()
      assert.deepEqual(events,['loading','loaded'])
      assert.deepEqual(errors,[])
    }finally{loader.destroy()}
  })
}

test('loaded lazy descendants can load later but cannot publish unvalidated live resolver changes',async()=>{
  const parent={id:'parent',label:'Parent',hasChildren:true}
  const nested={id:'nested',label:'Nested',hasChildren:true}
  const child={id:'child',label:'Child'}
  const injected={id:'injected',label:'Injected'}
  const requests=[],changes=[]
  const loader=createTreeLoader({nodes:[parent],children:node=>node.children,
    loadChildren:async node=>{requests.push(node);return node===parent?[nested]:[child]},
    onChange:(node,state)=>changes.push([node.id,state])})
  try{
    assert.equal(await loader.load(parent),true)
    nested.children=[injected]
    assert.equal(loader.children(nested),undefined)
    assert.equal(loader.state(nested),'idle')
    assert.equal(await loader.load(nested),true)
    assert.deepEqual(loader.children(nested),[child])
    assert.equal(loader.get(child.id),child)
    assert.equal(loader.has(injected.id),false)
    assert.deepEqual(requests,[parent,nested])
    assert.deepEqual(changes,[['parent','loading'],['parent','loaded'],['nested','loading'],['nested','loaded']])
  }finally{loader.destroy()}
})

test('a duplicate actually present in a nested snapshot rejects the entire batch and can be retried',async()=>{
  const parent={id:'parent',label:'Parent',hasChildren:true},child={id:'child',label:'Child'}
  const branch={id:'branch',label:'Branch',children:[child,parent]}
  const events=[],errors=[]
  const loader=createTreeLoader({nodes:[parent],children:node=>node.children,
    loadChildren:async()=>[branch],onChange:(_,state)=>events.push(state),onError:(_,error)=>errors.push(error)})
  try{
    assert.equal(await loader.load(parent),false)
    assert.equal(loader.state(parent),'error')
    assert.equal(loader.children(parent),undefined)
    assert.equal(loader.has(branch.id),false)
    assert.equal(loader.has(child.id),false)
    assert.equal(errors.length,1);assert.ok(errors[0] instanceof TypeError)
    branch.children=[child]
    assert.equal(await loader.load(parent),true)
    assert.deepEqual(loader.children(branch),[child])
    assert.equal(loader.get(child.id),child)
    assert.deepEqual(events,['loading','error','loading','loaded'])
  }finally{loader.destroy()}
})
