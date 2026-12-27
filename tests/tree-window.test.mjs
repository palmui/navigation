import test from 'node:test'
import assert from 'node:assert/strict'
import {treeOffsets,treeIndexAt,treeWindowIndices,treeRowInViewport} from '../dist/index.js'
test('variable row heights preserve exact prefix positions and boundary lookup',()=>{
 const offsets=treeOffsets(['a','b','c'],new Map([['b',80]]),40)
 assert.deepEqual(offsets,[0,40,120,160]);assert.equal(treeIndexAt(offsets,40),1);assert.equal(treeIndexAt(offsets,119.9),1);assert.equal(treeIndexAt(offsets,10000),2)
 assert.deepEqual(treeWindowIndices(offsets,40,40,0,[0,2]),[0,1,2])
 assert.throws(()=>treeOffsets([],new Map(),0),RangeError)
})
test('large windows stay bounded and retain only valid pinned rows',()=>{
 const offsets=treeOffsets(Array.from({length:10000},(_,i)=>String(i)),new Map(),40)
 assert.deepEqual(treeWindowIndices(offsets,2000,80,2,[0,9999,10000,-1,50]),[0,48,49,50,51,52,53,54,9999])
 assert.deepEqual(treeWindowIndices([0],0,100),[])
})

test('focus visibility requires the fitting row or tall row start, not mere intersection',()=>{
 assert.equal(treeRowInViewport(48,92,0,240),true)
 assert.equal(treeRowInViewport(196,240,0,240),true)
 assert.equal(treeRowInViewport(196,241,0,240),true) // browser CSS-pixel rounding
 assert.equal(treeRowInViewport(196,242,0,240),false)
 assert.equal(treeRowInViewport(-2,42,0,240),false)
 assert.equal(treeRowInViewport(300,344,0,240),false)
 assert.equal(treeRowInViewport(120,420,120,240),true)
 assert.equal(treeRowInViewport(80,380,120,240),false)
 assert.equal(treeRowInViewport(12,12,0,240),false)
 assert.equal(treeRowInViewport(12,48,0,0),false)
})

test('variable-height lookup and windowing agree with an independent linear interval oracle',()=>{
 const keys=['a','b','c','d','e','f','g'],heights=[16,24,44,12,100,36,28]
 const offsets=treeOffsets(keys,new Map(keys.map((key,i)=>[key,heights[i]])),40)
 const intervals=heights.map((height,index)=>({index,top:heights.slice(0,index).reduce((sum,h)=>sum+h,0),height}))
 assert.deepEqual(offsets,[0,16,40,84,96,196,232,260])
 const referenceIndex=point=>{
   const hit=intervals.find(row=>point>=row.top&&point<row.top+row.height)
   return hit?.index??(point<0?0:intervals.length-1)
 }
 for(let point=-1;point<=265;point+=.5)assert.equal(treeIndexAt(offsets,point),referenceIndex(point),'offset '+point)
 for(let top=0;top<=260;top+=3.5)for(const viewport of [0,1.25,24.5,72.25,300])for(const overscan of [0,1,3]){
   const pinned=[6,0,6,-1,7,1.5]
   const first=referenceIndex(top),last=referenceIndex(top+viewport)
   const expected=intervals.filter(row=>row.index>=first-overscan&&row.index<=last+overscan||row.index===0||row.index===6).map(row=>row.index)
   assert.deepEqual(treeWindowIndices(offsets,top,viewport,overscan,pinned),expected,JSON.stringify({top,viewport,overscan}))
 }
})
test('unmeasured or invalid row measurements fall back without mutating caller data',()=>{
 const keys=Object.freeze(['a','b','c','d','e','f','g'])
 const measured=new Map([['a',20],['b',0],['c',-1],['d',NaN],['e',Infinity],['g',10.5]])
 const before=[...measured]
 assert.deepEqual(treeOffsets(keys,measured,12),[0,20,32,44,56,68,80,90.5])
 assert.deepEqual([...measured],before)
 assert.deepEqual(treeOffsets([],measured,12),[0])
 for(const estimate of [0,-1,NaN,Infinity,-Infinity])assert.throws(()=>treeOffsets(keys,measured,estimate),RangeError)
})
