import {test,expect} from './coverage-fixture.mjs'

const frames=page=>page.evaluate(async()=>{for(let i=0;i<10;i++)await new Promise(r=>requestAnimationFrame(r))})
const read=page=>page.evaluate(()=>{
  const root=document.querySelector('[role=tree]'),row=document.activeElement,viewport=root.getBoundingClientRect(),rect=row.getBoundingClientRect()
  return {key:row.dataset.treeKey,top:rect.top-viewport.top,bottom:rect.bottom-viewport.top,height:viewport.height,scroll:root.scrollTop,selected:[...window.remeasureAudit.binding.selected],changes:[...window.remeasureAudit.changes]}
})
function fullyVisible(s){return s.top>=-1&&s.bottom<=s.height+1}
async function mount(page,{dir,width,variable=true,load=false}){
  await page.setViewportSize({width:900,height:700})
  await page.goto('/tests/browser/tree-label-layout.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(async({dir,width,variable,load})=>{
    const {mountTreeView}=await import('/dist/index.js')
    const before=document.createElement('button'),after=document.createElement('button'),host=document.createElement('div'),root=document.createElement('div')
    before.id='before';before.textContent='Before';after.id='after';after.textContent='After';host.id='host';host.className='palm-ui-tree';host.dir=dir;host.style.width=width+'px';host.append(root);document.body.append(before,host,after)
    const nodes=Array.from({length:60},(_,i)=>({id:String(i),label:'Item '+i+(variable&&i%3===0?' a longer label with several words that wraps at compact widths':''),description:variable&&i%3===0?'Description with several additional words that must wrap across lines when the viewport becomes narrow.':undefined}))
    if(load)Object.assign(nodes[2],{hasChildren:true})
    const changes=[];let release
    const binding=mountTreeView(root,{nodes,selectionMode:'single',virtual:{height:240},expanded:load?['2']:[],loadChildren:load?()=>new Promise((resolve,reject)=>{release={resolve,reject}}):undefined,onSelectedChange:keys=>changes.push([...keys])})
    window.remeasureAudit={binding,changes,release:error=>error?release.reject(Error(error)):release.resolve([])}
  },{dir,width,variable,load});await frames(page)
}
async function navigate(page,index){
  await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
  await page.keyboard.press('Tab');await expect(page.locator('[data-tree-key="0"]')).toBeFocused()
  for(let i=1;i<=index;i++){await page.keyboard.press('ArrowDown');await expect(page.locator(`[data-tree-key="${i}"]`)).toBeFocused()}
  await frames(page);expect(fullyVisible(await read(page)),'initial row visible').toBe(true)
}
async function verifyNext(page,index){
  await page.keyboard.press('ArrowDown');await expect(page.locator(`[data-tree-key="${index}"]`)).toBeFocused();await frames(page)
  const sample=await read(page);expect(fullyVisible(sample),'next row visible: '+JSON.stringify(sample)).toBe(true)
  await page.keyboard.press('Space');expect(await read(page)).toMatchObject({selected:[String(index)],changes:[[String(index)]]})
  await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()
}
for(const dir of ['ltr','rtl'])for(const position of [10,25,40])test(`TreeView keeps visible keyboard focus after width remeasurement ${dir} ${position}`,async({page})=>{
  await mount(page,{dir,width:640});try{
    await navigate(page,position)
    await page.locator('#host').evaluate(el=>el.style.width='288px');await frames(page)
    const sample=await read(page);expect(fullyVisible(sample),'focused row visible after shrink: '+JSON.stringify(sample)).toBe(true)
    await verifyNext(page,position+1)
  }finally{await page.evaluate(()=>window.remeasureAudit.binding.destroy())}
})
for(const dir of ['ltr','rtl'])test(`TreeView respects manual scrolling and reveals next keyboard target ${dir}`,async({page})=>{
  await mount(page,{dir,width:640});try{
    await navigate(page,25);await page.locator('[role=tree]').hover();await page.mouse.wheel(0,-2500);await frames(page)
    expect(fullyVisible(await read(page)),'manual scroll left focused row offscreen').toBe(false)
    await page.locator('#host').evaluate(el=>el.style.width='288px');await frames(page)
    expect(fullyVisible(await read(page)),'resize must not override manual scroll').toBe(false)
    await verifyNext(page,26)
  }finally{await page.evaluate(()=>window.remeasureAudit.binding.destroy())}
})
for(const dir of ['ltr','rtl'])for(const error of [null,'A longer load error message that wraps across several lines'])test(`TreeView preserves keyboard focus when a deferred load ${error?'fails':'succeeds'} ${dir}`,async({page})=>{
  await mount(page,{dir,width:288,variable:false,load:true});try{
    await navigate(page,4);await page.evaluate(error=>window.remeasureAudit.release(error),error);await frames(page)
    const sample=await read(page);expect(fullyVisible(sample),'focused row visible after load settles: '+JSON.stringify(sample)).toBe(true)
    await verifyNext(page,5)
  }finally{await page.evaluate(()=>window.remeasureAudit.binding.destroy())}
})
