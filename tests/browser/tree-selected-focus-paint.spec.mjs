import {test,expect} from './coverage-fixture.mjs'

async function capture(locator){
  const box=await locator.boundingBox()
  return {box,png:(await locator.screenshot({animations:'disabled',scale:'css'})).toString('base64')}
}

async function contrastPixels(page,a,b){
  expect(b.box).toEqual(a.box)
  return page.evaluate(async({a,b})=>{
    async function pixels(png){
      const image=new Image();image.src='data:image/png;base64,'+png;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0)
      return {data:ctx.getImageData(0,0,canvas.width,canvas.height).data,width:canvas.width,height:canvas.height}
    }
    const x=await pixels(a.png),y=await pixels(b.png)
    if(x.width!==y.width||x.height!==y.height)throw Error('Row capture geometry changed')
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    let contrasting=0
    for(let i=0;i<x.data.length;i+=4){
      const l1=lum([...x.data.slice(i,i+3)]),l2=lum([...y.data.slice(i,i+3)])
      if((Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)>=3)contrasting++
    }
    return {contrasting,area:x.width*x.height}
  },{a,b})
}

for(const colorScheme of ['light','dark'])for(const theme of ['midnight','paper'])for(const dir of ['ltr','rtl'])for(const virtual of [false,true])test(`TreeView preserves selected and keyboard focus paint: ${colorScheme} ${theme} ${dir} ${virtual?'virtual':'static'}`,async({page,browserName})=>{
  test.skip(browserName!=='chromium','Forced-colors paint is validated in Chromium')
  await page.emulateMedia({forcedColors:'active',colorScheme,reducedMotion:'reduce'})
  await page.setViewportSize({width:760,height:480})
  await page.goto('/tests/browser/tree-label-layout.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(({theme,dir,virtual})=>{
    document.documentElement.dataset.palmTheme=theme
    window.mountTreeLabelAudit({dir,width:320,font:16,depth:1,virtual,selectionMode:'single'})
  },{theme,dir,virtual})
  await page.mouse.move(735,450)
  const alpha=page.getByRole('treeitem',{name:'Alpha',exact:true}),beta=page.getByRole('treeitem',{name:'Beta',exact:true})
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))))
  const distinguish=async(a,b,label)=>{const pixels=await contrastPixels(page,a,b);expect(pixels.contrasting,label+': '+JSON.stringify(pixels)).toBeGreaterThanOrEqual(Math.ceil(pixels.area*.01))}
  try{
    await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused();await settle()
    await expect(alpha).toHaveAttribute('aria-selected','false');const initial=await capture(alpha)
    await page.keyboard.press('Tab');await expect(page.getByRole('treeitem',{name:'G1',exact:true})).toBeFocused()
    await page.keyboard.press('ArrowDown');await expect(alpha).toBeFocused();await settle();const unselectedFocused=await capture(alpha)
    await page.keyboard.press('Space');await expect(alpha).toHaveAttribute('aria-selected','true');await expect(alpha).toBeFocused();await settle();const selectedFocused=await capture(alpha)
    await page.keyboard.press('ArrowDown');await expect(beta).toBeFocused();await expect(beta).toHaveAttribute('aria-selected','false');await settle()
    const selectedUnfocused=await capture(alpha),adjacentFocused=await capture(beta)
    await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused();await settle();const adjacentUnfocused=await capture(beta)
    await expect(alpha).toHaveAttribute('aria-selected','true')
    expect(await page.evaluate(()=>window.treeLabelAudit.read())).toEqual({selected:['alpha'],checked:[],changes:[['alpha']]})
    await distinguish(initial,selectedUnfocused,'selection remains visible without focus')
    await distinguish(unselectedFocused,selectedFocused,'selection remains visible with focus')
    await distinguish(adjacentFocused,adjacentUnfocused,'unselected focused row has a focus cue')
    await distinguish(selectedFocused,selectedUnfocused,'selected row has a separate focus cue')
  }finally{await page.evaluate(()=>window.treeLabelAudit.destroy())}
})
