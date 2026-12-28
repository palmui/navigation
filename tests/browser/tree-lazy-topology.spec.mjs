import {test,expect} from './coverage-fixture.mjs'

const frames=page=>page.evaluate(async()=>{for(let i=0;i<10;i++)await new Promise(r=>requestAnimationFrame(r))})
const state=page=>page.evaluate(()=>window.topologyAudit.state())
const geometry=page=>page.evaluate(()=>{
  const tree=document.querySelector('[role=tree]'),active=document.activeElement,box=active.getBoundingClientRect(),viewport=tree.getBoundingClientRect(),virtual=tree.hasAttribute('data-virtual')
  const top=virtual?viewport.top:0,bottom=virtual?viewport.bottom:innerHeight
  const first=[...tree.querySelectorAll('.palm-ui-tree__item')].find(el=>{const r=el.getBoundingClientRect();return r.bottom>top+.01&&r.top<bottom})
  const anchor=first?.querySelector('[role=treeitem]')?.getAttribute('data-tree-key')??first?.getAttribute('data-tree-key')
  return {key:active.getAttribute('data-tree-key')??active.id,top:box.top-top,bottom:box.bottom-top,height:bottom-top,anchor,within:first?top-first.getBoundingClientRect().top:null,scroll:virtual?tree.scrollTop:scrollY}
})
const fullyVisible=s=>s.top>=-1&&s.bottom<=s.height+1
const row=(page,i)=>page.getByRole('treeitem',{name:'Item '+(i+1),exact:true})
async function mount(page,scenario){
  await page.setViewportSize({width:900,height:480})
  await page.goto('/tests/browser/tree-lazy-topology.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(s=>window.mountTopologyAudit(s),scenario)
  await expect.poll(async()=> (await state(page)).requests).toBe(1);await frames(page)
}
async function select(page,position){
  await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
  await page.keyboard.press('Tab');await expect(row(page,0)).toBeFocused()
  for(let i=1;i<=position;i++){await page.keyboard.press('ArrowDown');await expect(row(page,i)).toBeFocused()}
  await frames(page);expect(fullyVisible(await geometry(page)),'initial target is visible').toBe(true)
  await page.keyboard.press('Space');await expect(row(page,position)).toHaveAttribute('aria-selected','true')
  expect(await state(page)).toEqual({selected:['r'+position],changes:[['r'+position]],requests:1})
}
async function resolve(page,count){
  await page.evaluate(count=>window.topologyAudit.release(count),count)
  // The earlier branch may leave the rendered virtual window. Assert the
  // public logical count rather than requiring its DOM row to stay mounted.
  await expect.poll(()=>page.evaluate(()=>window.topologyAudit.visibleCount())).toBe(60+count)
  await frames(page)
}
async function verifyNext(page,position){
  await page.keyboard.press('ArrowDown');await expect(row(page,position+1)).toBeFocused();await frames(page)
  const g=await geometry(page);expect(fullyVisible(g),'next root row must be visible: '+JSON.stringify(g)).toBe(true)
  await page.keyboard.press('Space');await expect(row(page,position+1)).toHaveAttribute('aria-selected','true')
  expect(await state(page)).toEqual({selected:['r'+(position+1)],changes:[['r'+position],['r'+(position+1)]],requests:1})
  await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()
}
for(const dir of ['ltr','rtl'])for(const width of [288,640])for(const position of [3,6])for(const count of [4,12]){
  test(`TreeView preserves visible selected focus across lazy insertion ${dir} ${width}px row ${position} children ${count}`,async({page})=>{
    await mount(page,{dir,width,virtual:true,branch:1});try{
      await select(page,position);await resolve(page,count);await expect(row(page,position)).toBeFocused()
      await expect(row(page,position)).toHaveAttribute('aria-selected','true')
      const g=await geometry(page);expect(fullyVisible(g),'focused root row after insertion: '+JSON.stringify(g)).toBe(true)
      expect(await state(page)).toEqual({selected:['r'+position],changes:[['r'+position]],requests:1})
      await verifyNext(page,position)
    }finally{await page.evaluate(()=>window.topologyAudit.destroy())}
  })
}
for(const dir of ['ltr','rtl'])for(const count of [4,12])test(`TreeView retains static document focus visibility after lazy insertion ${dir} children ${count}`,async({page})=>{
  await mount(page,{dir,width:288,virtual:false,branch:1});try{
    await select(page,6);await resolve(page,count);await expect(row(page,6)).toBeFocused()
    const g=await geometry(page);expect(fullyVisible(g),'static focused row after insertion: '+JSON.stringify(g)).toBe(true)
    expect(await state(page)).toEqual({selected:['r6'],changes:[['r6']],requests:1})
    await verifyNext(page,6)
  }finally{await page.evaluate(()=>window.topologyAudit.destroy())}
})
for(const dir of ['ltr','rtl'])for(const count of [4,12])for(const branch of [1,45])test(`TreeView retains manual viewport anchor ${dir} children ${count} branch ${branch}`,async({page})=>{
  await mount(page,{dir,width:288,virtual:true,branch});try{
    await select(page,6)
    // Establish the scrolled-away state independently of platform wheel scaling.
    // This test checks the lazy topology update, not the browser's wheel delta.
    await page.locator('[role=tree]').evaluate(tree=>tree.scrollBy({top:480,behavior:'instant'}))
    await expect.poll(async()=> (await geometry(page)).bottom<=0).toBe(true)
    await frames(page)
    const before=await geometry(page);expect(before.bottom<=0).toBe(true);expect(before.anchor).toMatch(/^r/)
    await resolve(page,count)
    const after=await geometry(page);expect(after.bottom<=0,'must not steal deliberate scroll').toBe(true)
    expect(after.anchor,'preserve logical first visible row').toBe(before.anchor);expect(Math.abs(after.within-before.within)).toBeLessThanOrEqual(1)
    await expect(row(page,6)).toBeFocused();expect(await state(page)).toEqual({selected:['r6'],changes:[['r6']],requests:1})
    await verifyNext(page,6)
  }finally{await page.evaluate(()=>window.topologyAudit.destroy())}
})
for(const dir of ['ltr','rtl'])for(const count of [4,12])test(`TreeView does not steal external focus on lazy insertion ${dir} children ${count}`,async({page})=>{
  await mount(page,{dir,width:288,virtual:true,branch:1});try{
    await select(page,6);await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()
    await resolve(page,count);await expect(page.locator('#after')).toBeFocused()
    expect(await state(page)).toEqual({selected:['r6'],changes:[['r6']],requests:1})
  }finally{await page.evaluate(()=>window.topologyAudit.destroy())}
})
