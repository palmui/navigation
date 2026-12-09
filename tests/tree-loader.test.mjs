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
  assert.equal(calls,1)
  resolve([{id:'c',label:'Uncommitted',children:[{id:'d',label:'Uncommitted descendant'}]},{id:'b',label:'Duplicate'}])
  assert.equal(await first,false);assert.equal(loader.state(branch),'error');assert.equal(loader.children(branch),undefined)
  assert.equal(loader.has('c'),false);assert.equal(loader.get('c'),undefined);assert.equal(loader.has('d'),false)
  const accepted={id:'c',label:'Child',children:[{id:'d',label:'Descendant'}]},response=[accepted]
  const retry=loader.load(branch);resolve(response);assert.equal(await retry,true)
  assert.equal(loader.state(branch),'loaded');assert.deepEqual(loader.children(branch),[accepted]);assert.equal(loader.get('c'),accepted);assert.equal(loader.get('d'),accepted.children[0])
  response.length=0;assert.deepEqual(loader.children(branch),[accepted]);assert.equal(await loader.load(branch),false)
  assert.equal(calls,2);assert.deepEqual(states,['loading','error','loading','loaded'])
})
test('destroy aborts pending requests and suppresses late resolution and errors',async()=>{
  for(const outcome of ['resolve','reject']){
    let resolve,reject,signal;const states=[],errors=[]
    const loader=createTreeLoader({nodes:[branch],children,loadChildren:(_,ctx)=>{signal=ctx.signal;return new Promise((ok,fail)=>{resolve=ok;reject=fail})},onChange:(_,state)=>states.push(state),onError:(_,error)=>errors.push(error)})
    const task=loader.load(branch)
    assert.equal(signal.aborted,false);assert.equal(loader.state(branch),'loading')
    loader.destroy();loader.destroy()
    assert.equal(signal.aborted,true);assert.equal(await task,false)
    if(outcome==='resolve')resolve([{id:'late',label:'Late'}])
    else reject(new Error('late obsolete failure'))
    await new Promise(done=>setImmediate(done))
    assert.deepEqual(states,['loading']);assert.deepEqual(errors,[]);assert.equal(loader.has('late'),false)
    assert.equal(loader.has(branch.id),false);assert.equal(loader.children(branch),undefined);assert.equal(loader.state(branch),'idle')
    assert.equal(await loader.load(branch),false)
  }
})
test('cyclic or duplicate initial input is rejected before use',()=>{
  const cyclic={id:'cycle',label:'Cycle'};cyclic.children=[cyclic]
  assert.throws(()=>createTreeLoader({nodes:[cyclic],children}),/duplicate tree node ID/)
  const shared={id:'shared',label:'Shared'}
  assert.throws(()=>createTreeLoader({nodes:[{id:'first',label:'First',children:[shared]},{id:'last',label:'Last',children:[shared]}],children}),/duplicate tree node ID/)
  assert.throws(()=>createTreeLoader({nodes:[{id:'bad',label:'Bad',children:'not an array'}],children}),/children must be an array/)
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

test('concurrent branches commit globally unique IDs atomically and allow the losing branch to retry',async()=>{
  const a={id:'a',label:'A',hasChildren:true},b={id:'b',label:'B',hasChildren:true},requests=[],events=[],errors=[]
  const loader=createTreeLoader({nodes:[a,b],children,loadChildren:(node,{signal})=>new Promise(resolve=>requests.push({node,signal,resolve})),onChange:(node,state)=>events.push([node.id,state]),onError:(node,error)=>errors.push([node.id,error])})
  try{
    const first=loader.load(a),second=loader.load(b)
    assert.deepEqual(requests.map(request=>request.node),[a,b])
    assert.equal(loader.state(a),'loading');assert.equal(loader.state(b),'loading')
    const winner={id:'shared',label:'Winner'}
    requests[1].resolve([winner]);assert.equal(await second,true)
    assert.equal(loader.get('shared'),winner);assert.equal(loader.state(a),'loading')
    requests[0].resolve([{id:'candidate',label:'Candidate'},{id:'shared',label:'Losing duplicate'}])
    assert.equal(await first,false);assert.equal(loader.state(a),'error');assert.equal(loader.state(b),'loaded')
    assert.deepEqual(loader.children(b),[winner]);assert.equal(loader.has('candidate'),false);assert.equal(loader.get('shared'),winner)
    assert.equal(errors.length,1);assert.equal(errors[0][0],'a');assert.ok(errors[0][1] instanceof TypeError)
    const retry=loader.load(a),child={id:'candidate',label:'Accepted'}
    requests[2].resolve([child]);assert.equal(await retry,true)
    assert.deepEqual(loader.children(a),[child]);assert.equal(loader.get(child.id),child)
    assert.deepEqual(events,[['a','loading'],['b','loading'],['b','loaded'],['a','error'],['a','loading'],['a','loaded']])
  }finally{loader.destroy()}
})

test('ineligible nodes never start providers and a loading observer can dispose before invocation',async()=>{
  const leaf={id:'leaf',label:'Leaf'},disabled={id:'disabled',label:'Disabled',hasChildren:true,disabled:true},cached={id:'cached',label:'Cached',hasChildren:true,children:[]}
  const calls=[],events=[]
  const loader=createTreeLoader({nodes:[branch,leaf,disabled,cached],children,loadChildren:async node=>{calls.push(node);return []},onChange:(node,state)=>{events.push([node.id,state]);if(state==='loading')loader.destroy()}})
  for(const node of [leaf,disabled,cached,{...branch},{id:'foreign',label:'Foreign',hasChildren:true}])assert.equal(await loader.load(node),false)
  assert.deepEqual(calls,[]);assert.deepEqual(events,[])
  assert.equal(await loader.load(branch),false)
  assert.deepEqual(calls,[]);assert.deepEqual(events,[['a','loading']])
  assert.equal(loader.has(branch.id),false);assert.equal(await loader.load(branch),false)
})
