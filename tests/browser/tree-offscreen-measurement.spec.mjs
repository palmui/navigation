import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed'])
for(const action of ['resolve','collapse','error','unchanged']){
  test('virtual tree retains the scroll anchor after offscreen '+action+' in '+mode,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const result=await page.evaluate(async({mode,action})=>{
      const {mountTreeView}=await import('/dist/index.js')
      const outer=document.createElement('section')
      document.body.append(outer)
      let scope=outer
      if(mode!=='document'){
        const shadow=outer.attachShadow({mode}),inner=document.createElement('div')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('div'),style=document.createElement('style')
      scope.append(style,root)
      root.style.width='400px';root.style.height='240px'
      style.textContent=`
        [role=tree]{overflow:auto;overflow-anchor:none;display:block;padding:0;border:0}
        .palm-ui-tree__window{position:relative;display:block;overflow-anchor:none}
        .palm-ui-tree__item{position:absolute;inset-inline:0;box-sizing:border-box;min-height:56px;padding:0;margin:0;gap:0;display:block}
        [role=treeitem]{height:56px;box-sizing:border-box;display:block;padding:0;margin:0}
        .palm-ui-tree__message{height:56px;box-sizing:border-box;padding:0;margin:0}
        .palm-ui-tree__message:has(button){height:112px}
      `
      let finish,fail,requests=0
      const nodes=[{id:'pinned',label:'Pinned'},{id:'branch',label:'Branch',hasChildren:true},
        ...Array.from({length:298},(_,i)=>({id:'r'+i,label:'Row '+i}))]
      const binding=mountTreeView(root,{nodes,expanded:['branch'],virtual:{height:240,overscan:0},
        loadChildren:()=>new Promise((resolve,reject)=>{requests++;finish=resolve;fail=reject})})
      const frames=async(n=8)=>{for(let i=0;i<n;i++)await new Promise(r=>requestAnimationFrame(r))}
      const sample=()=>{
        const rect=root.getBoundingClientRect()
        const visible=[...root.querySelectorAll('.palm-ui-tree__item')].map(e=>{
          const r=e.getBoundingClientRect()
          return {key:e.querySelector('[data-tree-key]').dataset.treeKey,top:r.top-rect.top,bottom:r.bottom-rect.top,height:r.height}
        }).filter(r=>r.bottom>0&&r.top<rect.height)
        const branch=root.querySelector('[data-tree-key="branch"]')
        return {total:parseFloat(root.firstElementChild.style.blockSize),scroll:root.scrollTop,
          first:visible[0]?.key,delta:visible[0]?.top,visible,branchMounted:!!branch,
          busy:branch?.getAttribute('aria-busy')??null,
          retry:!!root.querySelector('[data-tree-retry="branch"]'),requests,count:binding.visibleCount}
      }
      try{
        await frames();const before=sample()
        if(!finish||before.total!==16856)throw Error('Initial loading row not measured')
        root.scrollTop=5000;await frames();const offscreen=sample()
        if(offscreen.branchMounted)throw Error('Expected unmounted branch')
        if(action==='resolve')finish([])
        else if(action==='collapse')binding.setExpanded([])
        else if(action==='error')fail(new Error('offline'))
        else binding.setExpanded(['branch'])
        await frames();const after=sample()
        root.scrollTop=0;await frames();const returned=sample()
        return {before,offscreen,after,returned}
      }finally{binding.destroy();outer.remove()}
    },{mode,action})
    const {before,offscreen,after,returned}=result
    // Fixed independent CSS geometry: 300 * 56, plus a loading message
    // (56px) or a retry message (112px). Do not compute via treeOffsets.
    expect(before).toMatchObject({total:16856,branchMounted:true,busy:'true',requests:1,count:300})
    expect(offscreen).toMatchObject({total:16856,scroll:5000,first:'r86',delta:-16,branchMounted:false,requests:1,count:300})
    const unchanged=action==='unchanged'
    expect(after).toMatchObject({
      total:unchanged?16856:16800,scroll:unchanged?5000:4944,
      first:'r86',delta:-16,branchMounted:false,requests:1,count:300
    })
    expect(after.visible.length).toBeGreaterThan(0)
    expect(after.visible[0].top).toBeLessThanOrEqual(0)
    expect(after.visible.at(-1).bottom).toBeGreaterThanOrEqual(240)
    for(const [index,row] of after.visible.entries()){
      expect(row.height).toBe(56)
      if(index)expect(Math.abs(row.top-after.visible[index-1].bottom)).toBeLessThan(.02)
    }
    expect(returned).toMatchObject({
      total:action==='error'?16912:unchanged?16856:16800,scroll:0,
      branchMounted:true,busy:action==='collapse'||unchanged?'true':null,
      retry:action==='error',requests:1,count:300
    })
    expect(errors).toEqual([])
  })
}
