import test from 'node:test'
import assert from 'node:assert/strict'
import {treeOffsets,treeIndexAt,treeWindowIndices} from '../dist/index.js'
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
