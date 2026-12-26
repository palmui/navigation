import { test, expect } from './coverage-fixture.mjs'

async function install({ virtual, searchKind, originalTabIndex, initialEmpty }) {
  const {mountTreeView}=await import('/dist/tree-binding.js')
  const container=document.createElement('section')
  container.className='palm-ui-tree'
  container.style.width='400px'
  const before=document.createElement('input'),after=document.createElement('input')
  before.id='before';after.id='after'
  const root=document.createElement('div')
  root.id='tree'
  if(virtual)root.style.height="320px"
  if(originalTabIndex!==undefined)root.setAttribute('tabindex',originalTabIndex)
  const search=searchKind==='absent'?undefined:document.createElement('input')
  if(search){
    search.id='search'
    search.disabled=searchKind==='disabled'
    search.hidden=searchKind==='hidden'
    search.inert=searchKind==='inert'
    if(initialEmpty)search.value='nothing'
    container.append(search)
  }
  let statusAction,blurHandoffs=0
  customElements.define('tree-focus-status',class extends HTMLElement{
    static observedAttributes=['hidden']
    attributeChangedCallback(name,oldValue,newValue){
      if(statusAction&&newValue===null){const action=statusAction;statusAction=undefined;action()}
    }
  })
  const status=document.createElement('tree-focus-status')
  container.append(root,status)
  document.body.append(before,container,after)
  const changes=[]
  const binding=mountTreeView(root,{
    nodes:initialEmpty&&!search?[]:[{id:'a',label:'Alpha'},{id:'b',label:'Beta'}],
    ...(search?{searchInput:search}:{}),statusElement:status,
    ...(virtual?{virtual:{height:320,estimatedRowHeight:56}}:{}),
    onSelectedChange:keys=>changes.push([...keys])
  })
  window.treeEmpty={
    read:()=>({focus:document.activeElement?.dataset.treeKey??document.activeElement?.id??'',
      count:binding.visibleCount,tabIndex:root.getAttribute('tabindex'),height:root.getBoundingClientRect().height,
      rowStops:[...root.querySelectorAll('[data-tree-key][tabindex="0"]')].map(el=>el.dataset.treeKey),
      selected:[...binding.selected],changes:[...changes],blurHandoffs}),
    query:value=>binding.setQuery(value),
    focusRow:key=>root.querySelector('[data-tree-key="'+key+'"]').focus(),
    searchHandoff:()=>search.addEventListener('focus',()=>after.focus(),{once:true}),
    statusHandoff:()=>{statusAction=()=>after.focus()},
    statusDestroy:()=>{statusAction=()=>binding.destroy()},
    blurHandoff:()=>root.querySelector('[data-tree-key="b"]').addEventListener('blur',()=>{blurHandoffs++;after.focus()},{once:true}),
    destroy:()=>binding.destroy()
  }
}

async function setup(page,options){
  await page.goto('/tests/browser/tree-empty-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(install,options)
  return ()=>page.evaluate(()=>treeEmpty.read())
}

for(const virtual of [false,true]){
  for(const searchKind of ['absent','disabled','hidden','inert','enabled']){
    test(`TreeView restores keyboard focus after empty filtering: ${searchKind}, virtual=${virtual}`,async({page})=>{
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      const read=await setup(page,{virtual,searchKind})
      await page.evaluate(()=>treeEmpty.focusRow('a'))
      await page.evaluate(()=>treeEmpty.query('beta'))
      expect(await read()).toMatchObject({focus:'b',count:1,rowStops:['b'],tabIndex:null})
      await page.evaluate(()=>treeEmpty.query('nothing'))
      if(searchKind==='enabled'){
        expect(await read()).toMatchObject({focus:'search',count:0,rowStops:[],tabIndex:null})
        await page.evaluate(()=>treeEmpty.query(''))
        expect(await read()).toMatchObject({focus:'search',count:2,rowStops:['a'],tabIndex:null})
        await page.keyboard.press('ArrowDown')
      }else{
        expect(await read()).toMatchObject({focus:'tree',count:0,rowStops:[],tabIndex:'0'})
        expect((await read()).height).toBeGreaterThan(0)
        await page.keyboard.press('Tab')
        expect((await read()).focus).toBe('after')
        await page.keyboard.press('Shift+Tab')
        expect((await read()).focus).toBe('tree')
        await expect(page.locator('#tree')).toHaveCSS('outline-style','solid')
        await page.evaluate(()=>treeEmpty.query(''))
      }
      expect(await read()).toMatchObject({focus:'a',count:2,rowStops:['a'],tabIndex:null,selected:[],changes:[]})
      await page.keyboard.press('ArrowDown')
      expect((await read()).focus).toBe('b')
      await page.keyboard.press('Tab')
      expect((await read()).focus).toBe('after')
      await page.keyboard.press('Shift+Tab')
      expect((await read()).focus).toBe('b')
      await page.keyboard.press('Shift+Tab')
      expect((await read()).focus).toBe(searchKind==='enabled'?'search':'before')
      expect(errors).toEqual([])
    })
  }
  for(const searchKind of ['absent','disabled','enabled']){
    test(`TreeView respects application focus handoff: ${searchKind}, virtual=${virtual}`,async({page})=>{
      const read=await setup(page,{virtual,searchKind})
      await page.evaluate(()=>{treeEmpty.focusRow('b');treeEmpty.statusHandoff();treeEmpty.query('nothing')})
      expect(await read()).toMatchObject({focus:'after',count:0})
      await page.evaluate(()=>treeEmpty.query(''))
      expect(await read()).toMatchObject({focus:'after',count:2,rowStops:['a'],tabIndex:null})
    })
    test(`TreeView respects native removal blur if delivered: ${searchKind}, virtual=${virtual}`,async({page})=>{
      const read=await setup(page,{virtual,searchKind})
      await page.evaluate(()=>{treeEmpty.focusRow('b');treeEmpty.blurHandoff();treeEmpty.query('nothing')})
      const empty=await read()
      // Some engines omit blur when the focused item is removed. In that case
      // no app handoff ran and the normal recovery path must still take effect.
      expect(empty.focus).toBe(empty.blurHandoffs?'after':searchKind==='enabled'?'search':'tree')
      expect(empty.count).toBe(0)
      await page.evaluate(()=>treeEmpty.query(''))
      expect((await read()).focus).toBe(empty.blurHandoffs?'after':searchKind==='enabled'?'search':'a')
    })
  }
  test(`TreeView respects focus redirected by search handler, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{virtual,searchKind:'enabled'})
    await page.evaluate(()=>{treeEmpty.focusRow('b');treeEmpty.searchHandoff();treeEmpty.query('nothing')})
    expect(await read()).toMatchObject({focus:'after',count:0,tabIndex:null})
    await page.evaluate(()=>treeEmpty.query(''))
    expect(await read()).toMatchObject({focus:'after',count:2,rowStops:['a'],tabIndex:null})
  })
  test(`TreeView restores caller tabindex on result return, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{virtual,searchKind:'absent',originalTabIndex:'-1'})
    await page.evaluate(()=>{treeEmpty.focusRow('a');treeEmpty.query('nothing')})
    expect(await read()).toMatchObject({focus:'tree',tabIndex:'0'})
    await page.evaluate(()=>treeEmpty.query(''))
    expect(await read()).toMatchObject({focus:'a',count:2,rowStops:['a'],tabIndex:'-1'})
  })
  test(`TreeView restores caller tabindex on destroy while empty, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{virtual,searchKind:'disabled',originalTabIndex:'-1'})
    await page.evaluate(()=>{treeEmpty.focusRow('a');treeEmpty.query('nothing')})
    expect(await read()).toMatchObject({focus:'tree',tabIndex:'0'})
    await page.evaluate(()=>treeEmpty.destroy())
    expect((await read()).tabIndex).toBe('-1')
  })
  test(`TreeView does not restore focus after status callback destroys it, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{virtual,searchKind:'absent'})
    await page.evaluate(()=>{treeEmpty.focusRow('b');treeEmpty.statusDestroy();treeEmpty.query('nothing')})
    expect(await read()).toMatchObject({count:0,tabIndex:null,rowStops:[]})
    await expect(page.locator('#tree')).not.toHaveAttribute('data-tree-focus-fallback')
    await expect(page.locator('#tree')).not.toHaveAttribute('role')
  })
  test(`Initially empty tree has a usable fallback stop, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{virtual,searchKind:'absent',initialEmpty:true})
    await page.locator('#before').focus()
    await page.keyboard.press('Tab')
    expect(await read()).toMatchObject({focus:'tree',count:0,tabIndex:'0',rowStops:[]})
    await page.keyboard.press('Tab')
    expect((await read()).focus).toBe('after')
  })
}
