import test from 'node:test'
import assert from 'node:assert/strict'
import {createTreeLoader} from '../dist/index.js'
const branch={id:'a',label:'Branch',hasChildren:true}
const children=node=>node.children
test('lazy children load once, remain cached and keep IDs unique',async()=>{
  let resolve,calls=0
  const states=[]
  const loader=createTreeLoader({nodes:[branch,{id:'b',label:'Existing'}],children,loadChildren:()=>{calls++;return new Promise(r=>resolve=r)},onChange:(_,state)=>states.push(state)})
  const first=loader.load(branch)
  assert.equal(loader.state(branch),'loading')
  assert.equal(await loader.load(branch),false)
  resolve([{id:'b',label:'Duplicate'}])
  assert.equal(await first,false);assert.equal(loader.state(branch),'error');assert.equal(loader.children(branch),undefined)
  const retry=loader.load(branch);resolve([{id:'c',label:'Child'}]);assert.equal(await retry,true)
  assert.equal(loader.state(branch),'loaded');assert.equal(loader.has('c'),true);assert.equal(await loader.load(branch),false)
  assert.equal(calls,2);assert.deepEqual(states,['loading','error','loading','loaded'])
})
test('destroy aborts pending requests and suppresses late resolution and errors',async()=>{
  let resolve,signal;const states=[]
  const loader=createTreeLoader({nodes:[branch],children,loadChildren:(_,ctx)=>{signal=ctx.signal;return new Promise(r=>resolve=r)},onChange:(_,state)=>states.push(state)})
  const task=loader.load(branch)
  loader.destroy();loader.destroy()
  assert.equal(signal.aborted,true)
  resolve([{id:'late',label:'Late'}]);assert.equal(await task,false)
  assert.deepEqual(states,['loading']);assert.equal(loader.has('late'),false)
})
test('cyclic or duplicate initial input is rejected before use',()=>{
  const cyclic={id:'cycle',label:'Cycle'};cyclic.children=[cyclic]
  assert.throws(()=>createTreeLoader({nodes:[cyclic],children}),TypeError)
})

test('destroy settles load even if the provider ignores abort',async()=>{
  let signal
  const loader=createTreeLoader({nodes:[branch],children,loadChildren:(_,ctx)=>{signal=ctx.signal;return new Promise(()=>{})}})
  const pending=loader.load(branch)
  loader.destroy()
  assert.equal(signal.aborted,true)
  assert.equal(await pending,false)
  assert.equal(loader.state(branch),'idle')
})
test('throwing observers cannot strand the tree loading state',async()=>{
  const errors=[]
  let attempts=0
  const loader=createTreeLoader({nodes:[branch],children,loadChildren:async()=>{if(++attempts===1)throw new Error('offline');return [{id:'loaded',label:'Loaded'}]},onChange(){throw new Error('render failed')},onError(){throw new Error('report failed')},onObserverError:error=>errors.push(error.message)})
  assert.equal(await loader.load(branch),false)
  assert.equal(loader.state(branch),'error')
  assert.equal(await loader.load(branch),true)
  assert.equal(loader.state(branch),'loaded')
  assert.equal(loader.has('loaded'),true)
  assert.deepEqual(errors,['render failed','render failed','report failed','render failed','render failed'])
  loader.destroy()
})
