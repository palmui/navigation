import {test,expect} from './coverage-fixture.mjs'

const themes=['midnight','graphite','smoke','carbon','slate','ember','paper','porcelain']
const variants=['underline','pill','segmented','segmented-flush']
const tab=(page,label)=>page.getByRole('tab',{name:label,exact:true})
const frames=page=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))})

async function selection(page,label,value,changes){
  await expect(tab(page,label)).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('tab',{selected:true})).toHaveCount(1)
  await expect(tab(page,label)).toHaveAttribute('tabindex','0')
  await expect(page.getByRole('tabpanel').getByRole('button',{name:'Action '+value})).toBeVisible()
  expect(await page.evaluate(()=>window.tabAudit.state())).toEqual({value,changes})
  const indicator=page.locator('.palm-ui-tabs__indicator')
  await expect(indicator).toBeVisible()
  await expect.poll(async()=>{
    const active=await tab(page,label).boundingBox(),rect=await indicator.boundingBox()
    return !!active&&!!rect&&Math.abs(active.x-rect.x)<=1&&Math.abs(active.width-rect.width)<=1
  }).toBe(true)
}

async function geometry(page){
  return page.locator('.palm-ui-tabs-scroll').evaluate(scroll=>{
    const rect=element=>{const r=element.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}
    return {viewport:rect(scroll),scroll:scroll.scrollLeft,tabs:[...scroll.querySelectorAll('[role=tab]')].map(rect)}
  })
}

async function paint(page,button,expected,name){
  const read=()=>button.evaluate(el=>({color:getComputedStyle(el).color,focus:el.matches(':focus-visible'),hover:el.matches(':hover')}))
  const state=await read()
  const box=await button.boundingBox()
  expect(box).not.toBeNull()
  const clip={x:Math.floor(box.x),y:Math.floor(box.y),width:Math.ceil(box.x+box.width)-Math.floor(box.x),height:Math.ceil(box.y+box.height)-Math.floor(box.y)}
  const capture=async()=> (await page.screenshot({clip,scale:'css',animations:'disabled'})).toString('base64')
  const original=await capture()
  const old=await button.evaluate(el=>{
    const value=el.style.getPropertyValue('-webkit-text-fill-color'),priority=el.style.getPropertyPriority('-webkit-text-fill-color')
    el.style.setProperty('-webkit-text-fill-color','transparent','important')
    return {value,priority}
  })
  let blank
  try{blank=await capture()}finally{
    await button.evaluate((el,{value,priority})=>{
      if(value)el.style.setProperty('-webkit-text-fill-color',value,priority)
      else el.style.removeProperty('-webkit-text-fill-color')
    },old)
  }
  const restored=await capture()
  expect(await read()).toEqual(state)
  expect(await button.boundingBox()).toEqual(box)
  const result=await page.evaluate(async({original,blank,restored})=>{
    async function pixels(base64){
      const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,canvas.width,canvas.height).data
    }
    const [ink,back,again]=await Promise.all([pixels(original),pixels(blank),pixels(restored)])
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    let changed=0,readable=0,max=0,restoredExactly=ink.length===again.length
    for(let i=0;i<ink.length;i+=4){
      const a=[...ink.slice(i,i+3)],b=[...back.slice(i,i+3)]
      if(!a.every((v,j)=>v===again[i+j]))restoredExactly=false
      if(a.every((v,j)=>v===b[j]))continue
      changed++
      const l1=lum(a),l2=lum(b),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)
      max=Math.max(max,ratio)
      if(ratio>=4.5)readable++
    }
    return {changed,readable,max,restoredExactly}
  },{original,blank,restored})
  expect(result.restoredExactly,name+' restored pixels').toBe(true)
  expect(result.changed,name+' actual glyph pixels').toBeGreaterThan(10)
  expect.soft(state.color,name+' resolved foreground').toBe(expected)
  expect.soft(result.readable,name+' contrast: '+JSON.stringify(result)).toBeGreaterThanOrEqual(10)
}

for(const theme of themes)for(const variant of variants)for(const palette of ['forced-light','forced-dark','ordinary']){
  test(`Tabs label contrast: ${theme} ${variant} ${palette}`,async({page,browserName})=>{
    const forced=palette!=='ordinary'
    test.skip(forced&&browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    await page.emulateMedia({forcedColors:forced?'active':'none',colorScheme:palette==='forced-dark'?'dark':'light',reducedMotion:'reduce'})
    await page.goto('/tests/browser/tabs-external-selection.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(async({theme,variant})=>{
      document.documentElement.dataset.palmTheme=theme
      await window.mountTabAudit({dir:'ltr',width:640,variant})
    },{theme,variant})
    await page.mouse.move(800,500)
    await frames(page)
    const swatches=await page.evaluate(()=>{
      const colors={canvas:'Canvas',canvasText:'CanvasText',highlightText:'HighlightText',
        active:'var(--palm-tabs-active-foreground)',idle:'var(--palm-tabs-foreground)'}
      return Object.fromEntries(Object.entries(colors).map(([name,color])=>{
        const el=document.createElement('span')
        el.style.cssText='position:fixed;left:0;top:0;width:8px;height:8px;forced-color-adjust:none;background:'+color
        document.querySelector('.tabs-root').append(el)
        const resolved=getComputedStyle(el).backgroundColor
        el.remove()
        return [name,resolved]
      }))
    })
    if(forced){
      const light=palette==='forced-light'
      expect(swatches.canvas).toBe(light?'rgb(255, 255, 255)':'rgb(0, 0, 0)')
      expect(swatches.canvasText).toBe(light?'rgb(0, 0, 0)':'rgb(255, 255, 255)')
      expect(swatches.highlightText).toBe(swatches.canvas)
    }
    const beta=tab(page,'Beta')
    const selected=forced?(variant==='underline'?swatches.canvasText:swatches.highlightText):swatches.active
    const idle=forced?swatches.canvasText:swatches.idle
    const hover=forced?swatches.canvasText:swatches.active
    const check=async(button,color,name)=>{
      if(forced)await paint(page,button,color,name)
      else await expect(button).toHaveCSS('color',color)
    }
    try{
      const before=await geometry(page)
      expect(before.scroll).toBe(0)
      const [x,,width]=before.viewport
      for(const [left,,w] of before.tabs){expect(left).toBeGreaterThanOrEqual(x-1);expect(left+w).toBeLessThanOrEqual(x+width+1)}
      await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
      await page.keyboard.press('Tab');await expect(tab(page,'Alpha')).toBeFocused()
      await page.keyboard.press('ArrowRight');await expect(beta).toBeFocused()
      await selection(page,'Beta','1',['1']);await frames(page)
      expect(await beta.evaluate(el=>el.matches(':focus-visible')&&!el.matches(':hover'))).toBe(true)
      await check(beta,selected,'focused selected')
      await page.keyboard.press('Shift+Tab');await expect(page.locator('#before')).toBeFocused()
      expect(await beta.evaluate(el=>!el.matches(':focus-visible')&&!el.matches(':hover'))).toBe(true)
      await check(beta,selected,'selected without focus or hover')
      await check(tab(page,'Gamma'),idle,'ordinary unselected')
      await page.evaluate(()=>window.tabAudit.set('0'));await selection(page,'Alpha','0',['1']);await frames(page)
      await beta.hover()
      expect(await beta.evaluate(el=>el.matches(':hover')&&!el.matches(':focus-visible'))).toBe(true)
      await check(beta,hover,'hovered unselected')
      await selection(page,'Alpha','0',['1'])
      expect(await geometry(page)).toEqual(before)
      await expect(page.locator('#before')).toBeFocused()
    }finally{await page.evaluate(()=>window.tabAudit.destroy())}
  })
}

