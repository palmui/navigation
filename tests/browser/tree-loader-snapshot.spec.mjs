import { test, expect } from './coverage-fixture.mjs'

async function install({ mutation, virtual }) {
  const { mountTreeView } = await import('/dist/tree-binding.js')
  const root = document.createElement('div')
  root.style.cssText = 'width:400px;margin:12px' + (virtual ? ';height:320px' : '')
  document.body.append(root)
  const parent = { id:'parent',label:'Parent',hasChildren:true }
  const unexpected = { id:'unexpected',label:'Unexpected' }
  let changed = false, calls=0
  const leaf = { id:'original',label:'Original',get children() {
    if (!changed) {
      changed=true
      if(mutation==='fresh') raw.push(unexpected)
      if(mutation==='duplicate') raw.push(parent)
      if(mutation==='replace') raw.splice(0,1,unexpected)
    }
    return undefined
  }}
  const raw=[leaf], branch={id:'branch',label:'Branch',children:raw}
  const errors=[], changes=[]
  const binding=mountTreeView(root,{nodes:[parent],selectionMode:'multiple',expanded:['parent'],
    ...(virtual?{virtual:{height:320,estimatedRowHeight:56}}:{}),
    loadChildren:async()=>{calls++;return [branch]},
    onLoadError:(node,error)=>errors.push([node.id,String(error)]),
    onSelectedChange:keys=>changes.push([...keys])
  })
  window.treeSnapshot={
    loaded:()=>!!root.querySelector('[data-tree-key="branch"]'),
    expand:()=>binding.setExpanded(['parent','branch']),
    select:()=>binding.setSelected(['original','unexpected']),
    query:()=>binding.setQuery('original'),
    read:()=>({calls,errors:[...errors],changes:[...changes],selected:[...binding.selected],visibleCount:binding.visibleCount,
      rows:[...root.querySelectorAll('[role=treeitem]')].map(row=>[row.dataset.treeKey,row.getAttribute('aria-selected')])}),
    dispose:()=>{binding.destroy();root.remove()}
  }
}

for(const mutation of ['ordinary','fresh','duplicate','replace']) for(const virtual of [false,true]) {
  test(`TreeView publishes only the validated lazy topology: ${mutation} virtual=${virtual}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.goto('/tests/browser/tree-loader-snapshot.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(install,{mutation,virtual})
    const read=()=>page.evaluate(()=>treeSnapshot.read())
    try{
      await expect.poll(()=>page.evaluate(()=>treeSnapshot.loaded())).toBe(true)
      await page.evaluate(()=>treeSnapshot.expand())
      await page.evaluate(()=>treeSnapshot.select())
      const expected={calls:1,errors:[],changes:[],selected:['original'],visibleCount:3,
        rows:[['parent','false'],['branch','false'],['original','true']]}
      await expect.poll(read).toEqual(expected)
      await page.evaluate(()=>treeSnapshot.query())
      await expect.poll(read).toEqual(expected)
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>treeSnapshot.dispose())}
  })
}
