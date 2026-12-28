import {test,expect} from './coverage-fixture.mjs'

const tab=(page,label)=>page.getByRole('tab',{name:label,exact:true})
const frames=page=>page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r))})
const state=page=>page.evaluate(()=>window.tabAudit.state())
const geometry=(page,value)=>page.evaluate(value=>{
  const viewport=document.querySelector('.palm-ui-tabs-scroll'),button=viewport.querySelector('[data-value="'+value+'"]')
  const outer=viewport.getBoundingClientRect(),rect=button.getBoundingClientRect()
  const left=outer.left+viewport.clientLeft,right=left+viewport.clientWidth
  return {left:rect.left-left,right:rect.right-left,width:right-left,scroll:viewport.scrollLeft}
},value)
const fullyVisible=g=>g.left>=-1&&g.right<=g.width+1
async function expectVisible(page,value){
  await expect.poll(async()=>fullyVisible(await geometry(page,value)),{message:'tab '+value+' must be fully visible inside its scroll viewport'}).toBe(true)
}
async function expectSelection(page,label,value,changes){
  await expect(tab(page,label)).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('tab',{selected:true})).toHaveCount(1)
  await expect(tab(page,label)).toHaveAttribute('tabindex','0')
  await expect(page.locator('[role=tab][tabindex="0"]')).toHaveCount(1)
  await expect(page.getByRole('tabpanel')).toHaveCount(1)
  await expect(page.getByRole('tabpanel').getByRole('button',{name:'Action '+value})).toBeVisible()
  expect(await state(page)).toEqual({value,changes})
}
for(const dir of ['ltr','rtl'])for(const width of [180,288,640])for(const origin of ['tab','external','panel']){
  test(`Tabs keep ${origin} focus usable on external selection ${dir} ${width}px`,async({page})=>{
    await page.goto('/tests/browser/tabs-external-selection.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(s=>window.mountTabAudit(s),{dir,width})
    try{
      await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
      await page.keyboard.press('Tab');await expect(tab(page,'Alpha')).toBeFocused()
      await expectVisible(page,'0')
      if(origin!=='tab'){
        await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
        await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Action 0'})).toBeFocused()
        if(origin==='external'){await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()}
      }
      await page.evaluate(()=>window.tabAudit.set('4'));await frames(page)
      await expectSelection(page,'Epsilon','4',[])
      if(origin==='tab'){
        await expect(tab(page,'Alpha')).toBeFocused()
        await expectVisible(page,'0')
        // Continue from the actual focused tab, not the externally selected tab.
        await page.keyboard.press(dir==='rtl'?'ArrowLeft':'ArrowRight')
        await expect(tab(page,'Beta')).toBeFocused();await expectVisible(page,'1')
        await expectSelection(page,'Beta','1',['1'])
        await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
      }else if(origin==='external'){
        await expect(page.locator('#after')).toBeFocused();await expectVisible(page,'4')
        await page.keyboard.press('Shift+Tab');await expect(page.getByRole('button',{name:'Action 4'})).toBeFocused()
      }else{
        await expect(tab(page,'Epsilon')).toBeFocused();await expectVisible(page,'4')
        await page.keyboard.press('Tab');await expect(page.getByRole('tabpanel')).toBeFocused()
      }
    }finally{await page.evaluate(()=>window.tabAudit.destroy())}
  })
}
