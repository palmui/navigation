import {readFile} from 'node:fs/promises'
import {test,expect} from './coverage-fixture.mjs'

const tokens=await readFile(new URL(import.meta.resolve('@palmui/tokens/palm.css')),'utf8')
const styles=await readFile(new URL('../../styles/tree-view.css',import.meta.url),'utf8')

for(const mode of ['document','open','closed'])
for(const virtual of [false,true])
for(const selectionMode of ['single','check']){
  test('async tree loading delivers layout without errors in '+mode+' virtual='+virtual+' mode='+selectionMode,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto('/tests/browser/nav-menu-focus.html')
    await page.addStyleTag({content:tokens})
    const result=await page.evaluate(async({mode,virtual,selectionMode,styles})=>{
      const diagnostics=[]
      const onError=event=>diagnostics.push(event.message)
      window.addEventListener('error',onError)
      const {mountTreeView}=await import('/dist/index.js')
      const shell=document.createElement('section')
      document.body.append(shell)
      let scope=shell
      if(mode!=='document'){
        const shadow=shell.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const tree=document.createElement('div'),root=document.createElement('div'),style=document.createElement('style')
      tree.className='palm-ui-tree';tree.style.width='400px';style.textContent=styles
      scope.append(style,tree);tree.append(root)
      const requests=[],changes=[]
      const binding=mountTreeView(root,{
        nodes:[{id:'a',label:'Branch A',hasChildren:true},{id:'b',label:'Branch B',hasChildren:true}],
        selectionMode,expanded:['a','b'],checked:['a','b'],selected:['a'],
        ...(virtual?{virtual:{height:240}}:{}),
        loadChildren:(node,{signal})=>new Promise(resolve=>requests.push({id:node.id,signal,resolve})),
        onCheckedChange:keys=>changes.push([...keys].sort())
      })
      const frames=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>requestAnimationFrame(resolve))}
      const sample=()=>({
        rows:[...root.querySelectorAll('[role=treeitem]')].map(e=>[e.dataset.treeKey,e.getAttribute('aria-busy')]),
        focus:root.getRootNode().activeElement?.dataset.treeKey,
        geometry:[...root.querySelectorAll('.palm-ui-tree__item')].map(e=>{const r=e.getBoundingClientRect();return [r.top,r.bottom]})
      })
      try{
        await frames();root.querySelector('[data-tree-key="a"]').focus()
        const before=sample()
        requests[0].resolve([{id:'a-child',label:'Child A'}]);await frames()
        requests[1].resolve([{id:'b-child',label:'Child B'}]);await frames()
        const after=sample(),checked=[...binding.checked].sort()
        return {before,after,checked,changes,requests:requests.map(r=>[r.id,r.signal.aborted]),diagnostics}
      }finally{binding.destroy();shell.remove();await frames(2);window.removeEventListener('error',onError)}
    },{mode,virtual,selectionMode,styles})
    expect(result.before.rows).toEqual([['a','true'],['b','true']])
    expect(result.after.rows).toEqual([['a',null],['a-child',null],['b',null],['b-child',null]])
    expect(result.before.focus).toBe('a');expect(result.after.focus).toBe('a')
    expect(result.requests).toEqual([['a',false],['b',false]])
    if(selectionMode==='check'){
      expect(result.checked).toEqual(['a-child','b-child'])
      expect(result.changes).toEqual([['a-child','b'],['a-child','b-child']])
    }else expect(result.changes).toEqual([])
    if(virtual){
      expect(result.after.geometry).toHaveLength(4)
      for(const [index,[top,bottom]] of result.after.geometry.entries()){
        expect(bottom-top).toBeGreaterThan(0)
        if(index)expect(Math.abs(top-result.after.geometry[index-1][1])).toBeLessThanOrEqual(.02)
      }
    }
    expect(errors).toEqual([])
    expect(result.diagnostics).toEqual([])
  })
}
