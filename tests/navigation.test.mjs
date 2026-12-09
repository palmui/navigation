import test from 'node:test'
import assert from 'node:assert/strict'
import { pageCount, clampPage, paginationItems, pageKey, tabStop, nextTab, filterTree, visibleTreeRows, selectableLeaves, createTreeCheckIndex, activeMenuRoot, effectiveMenuValue, openMenuItem } from '../dist/index.js'
test('pagination is bounded, supports large counts and never duplicates page numbers', () => {
  assert.equal(pageCount(Infinity), 0)
  assert.equal(clampPage(NaN, 5), 1)
  assert.equal(clampPage(8, 0), 0)
  assert.deepEqual(paginationItems(20, 10), [1,'start-gap',9,10,11,'end-gap',20])
  assert.deepEqual(paginationItems(20, 1), [1,2,3,4,5,'end-gap',20])
  assert.deepEqual(paginationItems(20, 20), [1,'start-gap',16,17,18,19,20])
  for (let total=0;total<100;total++) for(let page=0;page<=total+1;page++) {
    const entries = paginationItems(total,page)
    const numbers = entries.filter(n=>typeof n==='number')
    assert.equal(new Set(numbers).size,numbers.length)
    assert.ok(entries.length<=7)
    if(!total){assert.deepEqual(entries,[]);continue}
    const current=Math.max(1,Math.min(total,page))
    assert.ok(numbers.includes(current))
    assert.equal(numbers[0],1);assert.equal(numbers.at(-1),total)
    assert.ok(numbers.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=total&&(i===0||n>numbers[i-1])))
    if(total<=7)assert.deepEqual(entries,Array.from({length:total},(_,i)=>i+1))
    else{
      assert.equal(entries.length,7)
      for(const gap of ['start-gap','end-gap']){
        const i=entries.indexOf(gap)
        if(i!==-1)assert.ok(typeof entries[i-1]==='number'&&typeof entries[i+1]==='number'&&entries[i+1]-entries[i-1]>1)
      }
      for(let i=1;i<entries.length;i++)if(typeof entries[i]==='number'&&typeof entries[i-1]==='number')assert.equal(entries[i]-entries[i-1],1)
    }
  }
  assert.equal(paginationItems(Number.MAX_SAFE_INTEGER, 100).length,7)
  assert.equal(pageKey('ArrowRight', 2, 5, true), 1)
  assert.equal(pageKey('Home', 4, 5), 1)
})
test('tabs skip disabled, wrap and handle RTL and missing selection', () => {
  const items = [{value:'a'}, {value:'b',disabled:true}, {value:'c'}, {value:'d'}]
  assert.equal(tabStop(items,'b'),0)
  assert.equal(tabStop(items,'missing'),0)
  assert.equal(tabStop(items,'d'),3)
  assert.equal(tabStop([items[1]],'b'),-1)
  const enabled=[items[0],items[2],items[3]]
  for(const [rtl,key,expected] of [
    [false,'ArrowRight',[items[2],items[3],items[0]]],
    [false,'ArrowLeft',[items[3],items[0],items[2]]],
    [true,'ArrowRight',[items[3],items[0],items[2]]],
    [true,'ArrowLeft',[items[2],items[3],items[0]]],
  ]){
    enabled.forEach((item,index)=>assert.equal(nextTab(items,item.value,key,rtl),expected[index],key+' '+rtl))
  }
  assert.equal(nextTab(items,'missing','ArrowLeft'),items[3])
  assert.equal(nextTab(items,'missing','ArrowRight'),items[0])
  assert.equal(nextTab(items,'c','Home'),items[0])
  assert.equal(nextTab(items,'c','End'),items[3])
  assert.equal(nextTab([items[1]],'b','Home'),undefined)
  assert.equal(nextTab(items,'a','Escape'),undefined)
})
test('tree filtering retains ancestors, ARIA indices and enabled leaves', () => {
  const nodes=[{id:'p',label:'Parent',children:[{id:'a',label:'Apple'},{id:'b',label:'Banana',disabled:true}]},{id:'x',label:'Other'}]
  const children=n=>n.children
  const match=filterTree(nodes,'apple',children)
  assert.deepEqual([...match],['a','p'])
  assert.deepEqual(visibleTreeRows(nodes,children,new Set(),match).map(r=>[r.node.id,r.level,r.position,r.siblingCount]),[['p',1,1,1],['a',2,1,1]])
  assert.deepEqual(selectableLeaves(nodes,children).get('p'),['a'])
  assert.deepEqual(visibleTreeRows(nodes,children,new Set(['p']),null).map(r=>r.node.id),['p','a','b','x'])
})
test('menu derives selected root and ignores disabled open panels', () => {
  const items=[{value:'a',panel:{groups:[{items:[{kind:'heading',label:'Heading'},{value:'b',href:'/b'}]}]}},{value:'c',disabled:true,panel:{groups:[]}}]
  assert.equal(effectiveMenuValue(items,'/b',null),'b')
  assert.equal(activeMenuRoot(items,'b').value,'a')
  assert.equal(openMenuItem(items,'c'),undefined)
})

test('tree algorithms handle deep nesting without overflowing the call stack and reject cycles',()=>{
  let node={id:'leaf',label:'Target'},opened=new Set()
  for(let i=0;i<20000;i++){const id='node-'+i;opened.add(id);node={id,label:id,children:[node]}}
  const children=n=>n.children
  const matches=filterTree([node],'target',children)
  assert.equal(matches.size,20001)
  const rows=visibleTreeRows([node],children,opened,matches)
  assert.equal(rows.length,20001);assert.equal(rows.at(-1).level,20001)
  const leaves=selectableLeaves([node],children)
  assert.deepEqual(leaves.get(node.id),['leaf'])
  const cyclic={id:'cycle',label:'Cycle'};cyclic.children=[cyclic]
  assert.throws(()=>filterTree([cyclic],'cycle',children),TypeError)
  assert.throws(()=>selectableLeaves([cyclic],children),TypeError)
  assert.throws(()=>visibleTreeRows([cyclic],children,new Set(['cycle']),null),TypeError)
})
test('featured menu entries participate in current route and root selection',()=>{
  const items=[{value:'parent',panel:{groups:[],featured:{value:'featured',href:'/feature'}}}]
  assert.equal(effectiveMenuValue(items,'/feature',null),'featured')
  assert.equal(activeMenuRoot(items,'featured'),items[0])
})

test('tree check index preserves disabled subtrees and leaf order',()=>{
 const nodes=[{id:'p',label:'Parent',children:[{id:'a',label:'A'},{id:'d',label:'Disabled',disabled:true,children:[{id:'x',label:'X'}]},{id:'b',label:'B'}]}]
 const index=createTreeCheckIndex(nodes,n=>n.children)
 const expected={a:['a'],x:['x'],d:[],b:['b'],p:['a','b']}
 const legacy=selectableLeaves(nodes,n=>n.children)
 assert.deepEqual(Object.fromEntries(legacy),expected)
 for(const [id,keys] of Object.entries(expected))assert.deepEqual(index.getLeaves(id),keys)
 const states=index.getStates(new Set(['a','x']))
 assert.deepEqual(Object.fromEntries(states),{a:'true',x:'true',d:'false',b:'false',p:'mixed'})
 assert.deepEqual(Object.fromEntries(index.getStates(new Set(['a','b']))),{a:'true',x:'false',d:'false',b:'true',p:'true'})
 assert.deepEqual(Object.fromEntries(index.getStates(new Set(['p','d','foreign']))),{a:'false',x:'false',d:'false',b:'false',p:'false'})
 assert.deepEqual(index.getLeaves('missing'),[])
})
test('tree check index handles a deep branching tree without quadratic leaf arrays',()=>{
 let node={id:'leaf',label:'leaf'}
 for(let i=0;i<12000;i++)node={id:'branch'+i,label:'branch',children:[node,{id:'side'+i,label:'side'}]}
 const index=createTreeCheckIndex([node],n=>n.children)
 assert.equal(index.getLeaves(node.id).length,12001)
 const states=index.getStates(new Set(['leaf']))
 assert.equal(states.size,24001);assert.equal(states.get(node.id),'mixed')
 const cyclic={id:'cycle',label:'cycle'};cyclic.children=[cyclic]
 assert.throws(()=>createTreeCheckIndex([cyclic],n=>n.children),TypeError)
})

test('pagination normalizes counts and values and keeps exact edge windows', () => {
  for (const [total, expected] of [[-2, 0], [0, 0], [0.9, 0], [5.9, 5], [NaN, 0], [-Infinity, 0], [Infinity, 0], [Number.MAX_SAFE_INTEGER + 2, Number.MAX_SAFE_INTEGER]]) {
    assert.equal(pageCount(total), expected)
  }
  for (const [value, expected] of [[-1, 1], [0, 1], [1.9, 1], [4.9, 4], [9, 5], [NaN, 1], [Infinity, 1], [-Infinity, 1]]) {
    assert.equal(clampPage(value, 5.9), expected)
  }
  assert.deepEqual(paginationItems(8, 4), [1, 2, 3, 4, 5, 'end-gap', 8])
  assert.deepEqual(paginationItems(8, 5), [1, 'start-gap', 4, 5, 6, 7, 8])
  for (const [page, expected] of [
    [4, [1, 2, 3, 4, 5, 'end-gap', 12]],
    [5, [1, 'start-gap', 4, 5, 6, 'end-gap', 12]],
    [8, [1, 'start-gap', 7, 8, 9, 'end-gap', 12]],
    [9, [1, 'start-gap', 8, 9, 10, 11, 12]],
  ]) assert.deepEqual(paginationItems(12, page), expected)
})

test('pagination and tabs distinguish supported keys, missing focus and direction at every edge', () => {
  for (const [rtl, key, expected] of [
    [false, 'ArrowLeft', [1, 1, 4]], [false, 'ArrowRight', [2, 3, 5]],
    [true, 'ArrowLeft', [2, 3, 5]], [true, 'ArrowRight', [1, 1, 4]],
    [false, 'Home', [1, 1, 1]], [true, 'Home', [1, 1, 1]],
    [false, 'End', [5, 5, 5]], [true, 'End', [5, 5, 5]],
  ]) assert.deepEqual([1, 2, 5].map(page => pageKey(key, page, 5, rtl)), expected)
  for (const key of ['Home', 'End', 'ArrowLeft', 'ArrowRight']) assert.equal(pageKey(key, 1, 0), undefined)
  assert.equal(pageKey('ArrowLeft', 100, 5), 4)
  assert.equal(pageKey('ArrowRight', NaN, 5), 2)
  const first = Object.freeze({ value: 'first', disabled: false }), last = Object.freeze({ value: 'last' })
  const items = Object.freeze([{ value: 'disabled', disabled: true }, first, last])
  for (const key of ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', ' ', 'Escape', 'PageUp']) {
    assert.equal(pageKey(key, 3, 5), undefined)
    assert.equal(nextTab(items, 'first', key), undefined)
  }
  assert.equal(tabStop(items, 'disabled'), 1)
  assert.equal(tabStop(items, 'missing'), 1)
  assert.equal(tabStop([], ''), -1)
  assert.equal(nextTab(items, 'missing', 'ArrowLeft', true), first)
  assert.equal(nextTab(items, 'disabled', 'ArrowRight', true), last)
  assert.equal(nextTab(items, 'disabled', 'ArrowLeft'), last)
})

test('menu selection follows exact paths and ignores noninteractive entries with route metadata', () => {
  const home = Object.freeze({ value: 'home', href: '/' })
  const disabled = Object.freeze({ value: 'disabled', href: '/disabled', disabled: true, panel: { groups: [] } })
  const parent = Object.freeze({ value: 'parent', href: '/parent', panel: { groups: [{ items: [
    { kind: 'heading', label: 'Heading', href: '/heading', value: 'heading' },
    { kind: 'separator', href: '/separator', value: 'separator' },
    { kind: 'link', value: 'child', href: '/child' },
  ] }], featured: { value: 'feature', href: '/feature' } } })
  const items = Object.freeze([home, disabled, parent])
  for (const path of [undefined, '']) assert.equal(effectiveMenuValue(items, path, 'parent'), 'parent')
  for (const [path, expected] of [['/', 'home'], ['/parent', 'parent'], ['/disabled', 'disabled'], ['/child', 'child'], ['/feature', 'feature']]) {
    assert.equal(effectiveMenuValue(items, path, 'other'), expected)
  }
  for (const path of ['/par', '/children', '/heading', '/separator', '/missing']) assert.equal(effectiveMenuValue(items, path, 'home'), null)
  for (const [value, expected] of [['home', home], ['disabled', disabled], ['parent', parent], ['child', parent], ['feature', parent]]) assert.equal(activeMenuRoot(items, value), expected)
  for (const value of ['heading', 'separator', 'missing', null]) assert.equal(activeMenuRoot(items, value), undefined)
  assert.equal(openMenuItem(items, 'parent'), parent)
  for (const value of ['home', 'child', 'disabled', 'missing', null]) assert.equal(openMenuItem(items, value), undefined)
})

test('tree rows expose exact parentage, branch and expansion state for unloaded and loaded children', () => {
  const nodes = [
    { id: 'p', label: 'Parent', children: [
      { id: 'a', label: 'First', description: 'NEEDLE detail' },
      { id: 'b', label: 'Second', hasChildren: true, children: [] },
      { id: 'c', label: 'Needle branch', children: [{ id: 'd', label: 'Hidden leaf' }] },
    ] },
    { id: 'lazy', label: 'Lazy', hasChildren: true },
    { id: 'plain', label: 'Plain' },
  ]
  const children = node => node.children
  const rows = (opened, matches = null) => visibleTreeRows(nodes, children, new Set(opened), matches).map(({ node, parent, level, position, siblingCount, branch, expanded }) => [node.id, parent, level, position, siblingCount, branch, expanded])
  assert.deepEqual(rows([]), [['p', null, 1, 1, 3, true, false], ['lazy', null, 1, 2, 3, true, false], ['plain', null, 1, 3, 3, false, false]])
  assert.deepEqual(rows(['p', 'lazy', 'plain', 'b']), [
    ['p', null, 1, 1, 3, true, true],
    ['a', 'p', 2, 1, 3, false, false],
    ['b', 'p', 2, 2, 3, false, false],
    ['c', 'p', 2, 3, 3, true, false],
    ['lazy', null, 1, 2, 3, true, true],
    ['plain', null, 1, 3, 3, false, false],
  ])
  const matches = filterTree(nodes, 'needle', children)
  assert.deepEqual([...matches], ['a', 'c', 'p'])
  assert.deepEqual(rows(['c'], matches), [
    ['p', null, 1, 1, 1, true, true],
    ['a', 'p', 2, 1, 2, false, false],
    ['c', 'p', 2, 2, 2, true, false],
  ])
  assert.deepEqual(rows([], new Set()), [])
})

test('a branch containing only disabled descendants cannot dilute enabled sibling selection', () => {
  const nodes = [{ id: 'root', label: 'Root', children: [
    { id: 'only-disabled', label: 'Unavailable branch', children: [{ id: 'blocked', label: 'Blocked', disabled: true }] },
    { id: 'enabled', label: 'Enabled' },
  ] }]
  const children = node => node.children
  const index = createTreeCheckIndex(nodes, children)
  for (const [id, expected] of [['root', ['enabled']], ['only-disabled', []], ['blocked', []], ['enabled', ['enabled']]]) {
    assert.deepEqual(index.getLeaves(id), expected)
    assert.deepEqual(selectableLeaves(nodes, children).get(id), expected)
  }
  assert.deepEqual(Object.fromEntries(index.getStates(new Set(['enabled', 'blocked']))), {
    blocked: 'false', 'only-disabled': 'false', enabled: 'true', root: 'true',
  })
  const duplicate = [{ id: 'same', label: 'First' }, { id: 'same', label: 'Second' }]
  assert.throws(() => filterTree(duplicate, '', children), TypeError)
  assert.throws(() => visibleTreeRows(duplicate, children, new Set(), null), TypeError)
  assert.throws(() => selectableLeaves(duplicate, children), TypeError)
  assert.throws(() => createTreeCheckIndex(duplicate, children), TypeError)
})
