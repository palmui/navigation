import {test,expect} from './coverage-fixture.mjs'

const tab=(page,value)=>page.locator('[role=tab][data-value="'+value+'"]')
const action=(page,value)=>page.getByRole('button',{name:'Action '+value,exact:true})
const frames=page=>page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r))})
const state=page=>page.evaluate(()=>window.tabMutationAudit.state())
async function visible(page,value){
  await expect.poll(()=>tab(page,value).evaluate(button=>{
    const host=button.closest('.palm-ui-tabs-scroll'),a=host.getBoundingClientRect(),r=button.getBoundingClientRect()
    const left=a.left+host.clientLeft,right=left+host.clientWidth
    return r.left>=left-1&&r.right<=right+1
  })).toBe(true)
}
async function selection(page,value,stop,changes){
  await expect(tab(page,value)).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('tab',{selected:true})).toHaveCount(1)
  await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(stop===null?0:1)
  if(stop!==null)await expect(tab(page,stop)).toHaveAttribute('tabindex','0')
  await expect(page.getByRole('tabpanel')).toHaveCount(1);await expect(action(page,value)).toBeVisible()
  expect(await state(page)).toEqual({value,changes})
}
async function mount(page,dir,width){
  await page.goto('/tests/browser/tabs-dynamic-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(s=>window.mountTabMutationAudit(s),{dir,width})
  await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
  await page.keyboard.press('Tab');await expect(tab(page,'0')).toBeFocused()
  await page.keyboard.press(dir==='rtl'?'ArrowLeft':'ArrowRight');await expect(tab(page,'1')).toBeFocused()
  await selection(page,'1','1',['1']);await visible(page,'1')
}
async function update(page,reason){await page.evaluate(reason=>window.tabMutationAudit.update(reason),reason);await frames(page)}
async function arrow(page,dir,value){
  await page.keyboard.press(dir==='rtl'?'ArrowLeft':'ArrowRight')
  await expect(tab(page,value)).toBeFocused();await visible(page,value)
  await selection(page,value,value,['1',value])
  await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
}
const mutations=['disable-select','disable-only','equal']
for (const dir of ['ltr','rtl']) for (const width of [288,640]) for (const origin of ['tab','panel','external']) for(const reason of mutations){
  test(`Tabs maintain ${origin} focus through ${reason} ${dir} ${width}px`,async({page})=>{
    await mount(page,dir,width)
    try{
      if(origin!=='tab'){
        await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
        await page.keyboard.press('Tab');await expect(action(page,'1')).toBeFocused()
        if(origin==='external'){await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()}
      }
      const selected=reason==='disable-select'||reason==='remove-select'?'2':'1'
      const stop=reason==='disable-only'?'0':selected
      await update(page,reason);await selection(page,selected,stop,['1'])
      if(reason.startsWith('disable'))await expect(tab(page,'1')).toBeDisabled()
      if(reason==='remove-select')await expect(tab(page,'1')).toHaveCount(0)
      if(reason==='reorder')await expect(page.getByRole('tab').last()).toHaveAttribute('data-value','1')
      if(origin==='external'){
        await expect(page.locator('#after')).toBeFocused()
        await page.keyboard.press('Shift+Tab');await expect(action(page,selected)).toBeFocused()
      }else if(origin==='panel'&&selected==='1'){
        await expect(action(page,'1')).toBeFocused()
        await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()
      }else{
        const focus=origin==='panel'?'2':reason==='disable-only'?'0':selected
        await expect(tab(page,focus)).toBeFocused();await visible(page,focus)
        const next=reason==='reorder'?'0':reason==='reorder-other'?'4':focus==='2'?'3':'2'
        await arrow(page,dir,next)
      }
    }finally{await page.evaluate(()=>window.tabMutationAudit.destroy())}
  })
}
for(const dir of ['ltr','rtl']){
  test(`Tabs recover to the tablist when every tab is disabled ${dir}`,async({page})=>{
    await mount(page,dir,288)
    try{
      await update(page,'all-disabled');await selection(page,'1',null,['1'])
      await expect(page.getByRole('tablist')).toBeFocused()
      await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
    }finally{await page.evaluate(()=>window.tabMutationAudit.destroy())}
  })
  test(`Tabs do not steal an application focus handoff during disable ${dir}`,async({page})=>{
    await mount(page,dir,288)
    try{
      await update(page,'handoff');await selection(page,'2','2',['1'])
      await expect(page.locator('#after')).toBeFocused()
    }finally{await page.evaluate(()=>window.tabMutationAudit.destroy())}
  })
  test(`Tabs do not restore stale tab focus after an external handoff blurs ${dir}`,async({page})=>{
    await mount(page,dir,288)
    try{
      await update(page,'handoff-blur');await selection(page,'2','2',['1'])
      expect(await page.evaluate(()=>window.tabMutationAudit.handoffs())).toBe(1)
      await expect.poll(()=>page.evaluate(()=>document.activeElement===document.body)).toBe(true)
    }finally{await page.evaluate(()=>window.tabMutationAudit.destroy())}
  })
}
