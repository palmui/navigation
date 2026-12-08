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
    if(total) assert.ok(numbers.includes(clampPage(page,total)))
  }
  assert.equal(paginationItems(Number.MAX_SAFE_INTEGER, 100).length,7)
  assert.equal(pageKey('ArrowRight', 2, 5, true), 1)
  assert.equal(pageKey('Home', 4, 5), 1)
})
test('tabs skip disabled, wrap and handle RTL and missing selection', () => {
  const items = [{value:'a'}, {value:'b',disabled:true}, {value:'c'}]
  assert.equal(tabStop(items,'b'),0)
  assert.equal(nextTab(items,'a','ArrowRight').value,'c')
  assert.equal(nextTab(items,'a','ArrowLeft').value,'c')
  assert.equal(nextTab(items,'missing','ArrowLeft').value,'c')
  assert.equal(nextTab(items,'a','ArrowRight',true).value,'c')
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
 const legacy=selectableLeaves(nodes,n=>n.children)
 for(const [id,keys] of legacy)assert.deepEqual(index.getLeaves(id),keys)
 const states=index.getStates(new Set(['a','x']))
 assert.equal(states.get('p'),'mixed');assert.equal(states.get('d'),'false');assert.equal(states.get('x'),'true')
 assert.equal(index.getStates(new Set(['a','b'])).get('p'),'true')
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
