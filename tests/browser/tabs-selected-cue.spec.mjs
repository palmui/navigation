import {test,expect} from './coverage-fixture.mjs'

const themes=['midnight','graphite','smoke','carbon','slate','ember','paper','porcelain']
const variants=['underline','pill','segmented','segmented-flush']
const tab=(page,label)=>page.getByRole('tab',{name:label,exact:true})
const frames=page=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))})

async function selection(page,label,value){
  await expect(tab(page,label)).toHaveAttribute('aria-selected','true')
  await expect(page.getByRole('tab',{selected:true})).toHaveCount(1)
  await expect(tab(page,label)).toHaveAttribute('tabindex','0')
  await expect(page.getByRole('tabpanel').getByRole('button',{name:'Action '+value})).toBeVisible()
  expect(await page.evaluate(()=>window.tabAudit.state())).toEqual({value,changes:['1']})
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

async function withoutText(button,capture){
  const old=await button.evaluate(el=>{
    const value=el.style.getPropertyValue('-webkit-text-fill-color'),priority=el.style.getPropertyPriority('-webkit-text-fill-color')
    el.style.setProperty('-webkit-text-fill-color','transparent','important')
    return {value,priority}
  })
  try{return await capture()}finally{
    await button.evaluate((el,{value,priority})=>{
      if(value)el.style.setProperty('-webkit-text-fill-color',value,priority)
      else el.style.removeProperty('-webkit-text-fill-color')
    },old)
  }
}

async function measure(page,images,rect){
  return page.evaluate(async({images,rect})=>{
    async function pixels(base64){
      const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0)
      return {width:image.width,height:image.height,data:ctx.getImageData(0,0,canvas.width,canvas.height).data}
    }
    const names=Object.keys(images)
    const p=Object.fromEntries(await Promise.all(names.map(async name=>[name,await pixels(images[name])])))
    const color=(p,x,y)=>[...p.data.slice((y*p.width+x)*4,(y*p.width+x)*4+3)]
    const equal=(a,b)=>a.every((v,i)=>v===b[i])
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    const ratio=(a,b)=>{const u=lum(a),v=lum(b);return (Math.max(u,v)+.05)/(Math.min(u,v)+.05)}
    const {left,top,right,bottom}=rect,w=right-left,h=bottom-top
    const token=color(p.swatch,Math.floor(p.swatch.width/2),Math.floor(p.swatch.height/2))
    function cue(candidate){
      const edges={top:0,bottom:0,left:0,right:0}
      let max=1,changed=0,tokenPixels=0
      for(let y=0;y<p.selectedBlank.height;y++)for(let x=0;x<p.selectedBlank.width;x++){
        if(x+.5<left||x+.5>=right||y+.5<top||y+.5>=bottom)continue
        const a=color(p.selectedBlank,x,y),b=color(candidate,x,y)
        if(equal(a,b))continue
        changed++
        const contrast=ratio(a,b);max=Math.max(max,contrast)
        if(contrast<3)continue
        if(a.every((v,i)=>Math.abs(v-token[i])<=3))tokenPixels++
        // Analyze only the central section of each edge, away from text and
        // rounded corners. The result is independent of the label ink.
        if(x>=left+w*.3&&x<=right-w*.3){
          if(y>=top-1&&y<=top+5)edges.top++
          if(y>=bottom-6&&y<=bottom+1)edges.bottom++
        }
        if(y>=top+h*.3&&y<=bottom-h*.3){
          if(x>=left-1&&x<=left+5)edges.left++
          if(x>=right-6&&x<=right+1)edges.right++
        }
      }
      return {edges,changed,max,tokenPixels}
    }
    function glyph(ink,blank){
      let changed=0,readable=0,max=1
      for(let y=0;y<ink.height;y++)for(let x=0;x<ink.width;x++){
        const a=color(ink,x,y),b=color(blank,x,y)
        if(equal(a,b))continue
        changed++
        const contrast=ratio(a,b);max=Math.max(max,contrast)
        if(contrast>=4.5)readable++
      }
      return {changed,readable,max}
    }
    function matching(a,b){
      return a.width===b.width&&a.height===b.height&&a.data.every((v,i)=>v===b.data[i])
    }
    let selectedHoverIdentical=true
    for(let y=0;y<p.selected.height;y++)for(let x=0;x<p.selected.width;x++){
      if(x+.5<left||x+.5>=right||y+.5<top||y+.5>=bottom)continue
      if(!equal(color(p.selected,x,y),color(p.hover,x,y)))selectedHoverIdentical=false
    }
    return {idle:cue(p.idleBlank),hover:cue(p.hoverBlank),selectedGlyph:glyph(p.selected,p.selectedBlank),
      hoverGlyph:glyph(p.hover,p.hoverBlank),restored:matching(p.selected,p.restored),selectedHoverIdentical,token}
  },{images,rect})
}

for(const theme of themes)for(const variant of variants)for(const palette of ['ordinary','forced-light','forced-dark']){
  test(`Tabs selected cue differs from idle and hover: ${theme} ${variant} ${palette}`,async({page,browserName})=>{
    const forced=palette!=='ordinary'
    test.skip(forced&&browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    await page.emulateMedia({forcedColors:forced?'active':'none',colorScheme:palette==='forced-dark'?'dark':'light',reducedMotion:'reduce'})
    await page.goto('/tests/browser/tabs-external-selection.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(async({theme,variant,forced})=>{
      document.documentElement.dataset.palmTheme=theme
      await window.mountTabAudit({dir:'ltr',width:640,variant})
      const sample=document.createElement('span')
      sample.id='selected-cue-swatch'
      sample.style.cssText='position:fixed;left:8px;top:200px;width:8px;height:8px;forced-color-adjust:none;background:'+(forced?'Highlight':'var(--palm-tabs-underline)')
      document.querySelector('.tabs-root').append(sample)
    },{theme,variant,forced})
    await page.mouse.move(800,500)
    await frames(page)
    const beta=tab(page,'Beta')
    try{
      const before=await geometry(page)
      expect(before.scroll).toBe(0)
      const [x,,width]=before.viewport
      for(const [left,,w] of before.tabs){expect(left).toBeGreaterThanOrEqual(x-1);expect(left+w).toBeLessThanOrEqual(x+width+1)}
      await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
      await page.keyboard.press('Tab');await expect(tab(page,'Alpha')).toBeFocused()
      await page.keyboard.press('ArrowRight');await expect(beta).toBeFocused()
      await selection(page,'Beta','1')
      expect(await beta.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
      await page.keyboard.press('Shift+Tab');await expect(page.locator('#before')).toBeFocused()
      await frames(page)
      expect(await beta.evaluate(el=>!el.matches(':focus-visible')&&!el.matches(':hover'))).toBe(true)
      const box=await beta.boundingBox()
      expect(box).not.toBeNull()
      const clip={x:Math.floor(box.x)-1,y:Math.floor(box.y)-1,width:Math.ceil(box.x+box.width)-Math.floor(box.x)+2,height:Math.ceil(box.y+box.height)-Math.floor(box.y)+2}
      const rect={left:box.x-clip.x,top:box.y-clip.y,right:box.x+box.width-clip.x,bottom:box.y+box.height-clip.y}
      const capture=async()=> (await page.screenshot({clip,scale:'css',animations:'disabled'})).toString('base64')
      const selected=await capture(),selectedBlank=await withoutText(beta,capture)
      const swatch=(await page.locator('#selected-cue-swatch').screenshot({scale:'css'})).toString('base64')
      await page.evaluate(()=>window.tabAudit.set('0'));await selection(page,'Alpha','0');await frames(page)
      expect(await beta.evaluate(el=>!el.matches(':hover')&&!el.matches(':focus-visible'))).toBe(true)
      expect((await beta.boundingBox())).toEqual(box)
      const idleBlank=await withoutText(beta,capture)
      await beta.hover()
      expect(await beta.evaluate(el=>el.matches(':hover')&&!el.matches(':focus-visible'))).toBe(true)
      const hover=await capture(),hoverBlank=await withoutText(beta,capture)
      await selection(page,'Alpha','0')
      expect(await geometry(page)).toEqual(before)
      await page.mouse.move(800,500)
      await page.evaluate(()=>window.tabAudit.set('1'));await selection(page,'Beta','1');await frames(page)
      await expect(page.locator('#before')).toBeFocused()
      expect(await geometry(page)).toEqual(before)
      const restored=await capture()
      const result=await measure(page,{selected,selectedBlank,swatch,idleBlank,hover,hoverBlank,restored},rect)
      expect(result.restored,'restored same-position tab pixels').toBe(true)
      for(const [name,glyph] of Object.entries({selected:result.selectedGlyph,hover:result.hoverGlyph})){
        expect(glyph.changed,name+' label paints glyphs').toBeGreaterThan(10)
        expect(glyph.readable,name+' label contrast '+JSON.stringify(glyph)).toBeGreaterThanOrEqual(10)
      }
      for(const [name,comparison] of Object.entries({idle:result.idle,hover:result.hover})){
        // A visible cue must be present in addition to the readable label.
        // 3:1 is a regression threshold for a painted edge segment, not a
        // claim of a WCAG requirement for every pair of states.
        const edges=variant==='underline'?['bottom']:['top','bottom','left','right']
        for(const edge of edges){
          const span=edge==='top'||edge==='bottom'?box.width:box.height
          expect.soft(comparison.edges[edge],name+' '+edge+' selection cue '+JSON.stringify(comparison)).toBeGreaterThanOrEqual(Math.floor(span*.18))
        }
        if(!forced)expect.soft(comparison.tokenPixels,name+' independent selection-token swatch '+JSON.stringify(comparison)).toBeGreaterThanOrEqual(8)
      }
      expect.soft(result.selectedHoverIdentical,'selected and hovered tab must differ visually').toBe(false)
    }finally{await page.evaluate(()=>window.tabAudit.destroy())}
  })
}

