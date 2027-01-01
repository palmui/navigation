import {test,expect} from './coverage-fixture.mjs'

const themes=['midnight','graphite','smoke','carbon','slate','ember','paper','porcelain']
const indicators=['none','underline-reveal','underline','pill']
const link=(page,label)=>page.getByRole('link',{name:label,exact:true})
const frames=page=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))})

async function current(page,label,value,activated=false){
  await expect(link(page,label)).toHaveAttribute('aria-current','page')
  await expect(page.locator('.palm-ui-nav-menu [aria-current="page"]')).toHaveCount(1)
  await expect.poll(()=>page.evaluate(()=>window.navCue.read())).toEqual({
    value,selections:activated?[{value:'1',trusted:true,prevented:false}]:[],updates:activated?['1']:[]
  })
}

async function geometry(page){
  return page.locator('.palm-ui-nav-menu').evaluate(root=>{
    const rect=element=>{const r=element.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}
    const list=root.querySelector('.palm-ui-nav-menu__list')
    return {root:rect(root),track:rect(list),links:[...list.querySelectorAll('a[href]')].map(rect),scroll:[scrollX,scrollY]}
  })
}

async function measure(page,images,rect){
  return page.evaluate(async({images,rect})=>{
    async function pixels(base64){
      const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0)
      return {width:image.width,height:image.height,data:ctx.getImageData(0,0,canvas.width,canvas.height).data}
    }
    const p=Object.fromEntries(await Promise.all(Object.entries(images).map(async([name,base64])=>[name,await pixels(base64)])))
    const rgb=(p,x,y)=>[...p.data.slice((y*p.width+x)*4,(y*p.width+x)*4+3)]
    const equal=(a,b)=>a.every((v,i)=>v===b[i])
    const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=3)
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    const ratio=(a,b)=>{const u=lum(a),v=lum(b);return (Math.max(u,v)+.05)/(Math.min(u,v)+.05)}
    const {left,top,right,bottom}=rect,w=right-left,h=bottom-top
    const swatches=Object.fromEntries(['canvas','canvasText','highlight','highlightText','linkText'].map((name,i)=>[name,rgb(p.swatch,i*12+6,6)]))
    const inside=(x,y)=>x+.5>=left&&x+.5<right&&y+.5>=top&&y+.5<bottom
    const center=(x,y)=>inside(x,y)&&x>=left+w*.17&&x<=right-w*.17&&y>=top+h*.2&&y<=bottom-h*.2
    function label(image){
      // Independent uniform backing in the label's central area. In forced
      // colors automatic link-color adjustment can override text transparency.
      const counts=new Map()
      for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++)if(center(x,y)){
        const key=rgb(image,x,y).join(',')
        counts.set(key,(counts.get(key)??0)+1)
      }
      const backing=[...counts].sort((a,b)=>b[1]-a[1])[0][0].split(',').map(Number)
      let readable=0,max=1
      for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++)if(center(x,y)){
        const ink=rgb(image,x,y),contrast=ratio(ink,backing)
        max=Math.max(max,contrast)
        if(contrast>=4.5)readable++
      }
      return {backing,readable,max}
    }
    function cue(candidate){
      let changed=0,centerChanged=0,bottomHighlight=0,strong=0,maxDelta=0,max=1,topStrong=0,bottomStrong=0,edgeMax=1
      for(let y=0;y<candidate.height;y++)for(let x=0;x<candidate.width;x++)if(inside(x,y)){
        const a=rgb(candidate,x,y),b=rgb(p.idle,x,y)
        if(equal(a,b))continue
        changed++
        const delta=Math.max(...a.map((v,i)=>Math.abs(v-b[i]))),contrast=ratio(a,b)
        maxDelta=Math.max(maxDelta,delta);max=Math.max(max,contrast)
        if(center(x,y)&&delta>=15)centerChanged++
        // Compare the horizontal edge strips against the same physical idle
        // backing, excluding the label and rounded corners.
        if(x>=left+w*.2&&x<=right-w*.2&&(y<top+4||y>=bottom-5)){
          edgeMax=Math.max(edgeMax,contrast)
          if(contrast>=3){if(y<top+4)topStrong++;else bottomStrong++}
        }
        if(contrast>=3){
          strong++
          if(x>=left+w*.2&&x<=right-w*.2&&y>=bottom-5&&near(a,swatches.highlight))bottomHighlight++
        }
      }
      return {changed,centerChanged,bottomHighlight,strong,maxDelta,max,topStrong,bottomStrong,edgeMax,label:label(candidate),
        matchesSelectionReference:p.selectionReference?same(candidate,p.selectionReference):null}
    }
    function same(a,b){
      return a.width===b.width&&a.height===b.height&&a.data.every((v,i)=>v===b.data[i])
    }
    let focusPixels=0
    for(let y=0;y<p.focused.height;y++)for(let x=0;x<p.focused.width;x++)if(inside(x,y)){
      const a=rgb(p.focused,x,y),b=rgb(p.selected,x,y)
      if(!equal(a,b)&&near(a,swatches.canvasText)&&ratio(a,b)>=3)focusPixels++
    }
    return {swatches,idle:label(p.idle),selected:cue(p.selected),keyboard:cue(p.keyboard),focusPixels,
      hoverOther:cue(p.hoverOther),selectedRestored:same(p.selected,p.selectedRestored),idleRestored:same(p.idle,p.idleRestored)}
  },{images,rect})
}

for(const theme of themes)for(const indicator of indicators)for(const palette of ['ordinary','forced-light','forced-dark']){
  test(`NavMenu current cue: ${theme} ${indicator} ${palette}`,async({page,browserName})=>{
    const forced=palette!=='ordinary'
    test.skip(forced&&browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.emulateMedia({forcedColors:forced?'active':'none',colorScheme:palette==='forced-dark'?'dark':'light',reducedMotion:'reduce'})
    await page.goto('/tests/browser/nav-menu-current-cue.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    await page.evaluate(async({theme,indicator})=>{
      await window.mountNavCue({theme,indicator})
      const sample=document.createElement('div')
      sample.id='system-swatches'
      sample.style.cssText='position:fixed;left:8px;top:300px;display:flex;width:60px;height:12px;forced-color-adjust:none;background:Canvas'
      for(const color of ['Canvas','CanvasText','Highlight','HighlightText','LinkText']){
        const el=document.createElement('span')
        el.style.cssText='display:block;width:12px;height:12px;forced-color-adjust:none;background:'+color
        sample.append(el)
      }
      document.body.append(sample)
    },{theme,indicator})
    await page.mouse.move(800,500)
    await expect(link(page,'Beta')).toBeVisible()
    await frames(page)
    const beta=link(page,'Beta'),before=page.locator('#before')
    const shared=indicator==='pill'||indicator==='underline'
    const align=async label=>{
      const marker=page.locator('.palm-ui-nav-menu__indicator')
      if(shared){
        await expect(marker).toBeVisible()
        await expect.poll(async()=>{
          const a=await link(page,label).boundingBox(),b=await marker.boundingBox()
          return !!a&&!!b&&Math.abs(a.x-b.x)<=1&&Math.abs(a.width-b.width)<=1
        }).toBe(true)
      }else await expect(marker).toBeHidden()
    }
    try{
      await page.keyboard.press('Tab');await expect(before).toBeFocused()
      await current(page,'Alpha','0');await align('Alpha')
      const original=await geometry(page)
      const [x,y,width,height]=original.root
      expect(width).toBe(640)
      for(const [a,b,w,h] of original.links){expect(a).toBeGreaterThanOrEqual(x-1);expect(a+w).toBeLessThanOrEqual(x+width+1);expect(b+h).toBeLessThanOrEqual(y+height+1)}
      expect(new Set(original.links.map(box=>box[1])).size).toBe(1)
      const box=await beta.boundingBox()
      expect(box).not.toBeNull()
      const clip={x:Math.floor(box.x),y:Math.floor(box.y),width:Math.ceil(box.x+box.width)-Math.floor(box.x),height:Math.ceil(box.y+box.height)-Math.floor(box.y)}
      const rect={left:box.x-clip.x,top:box.y-clip.y,right:box.x+box.width-clip.x,bottom:box.y+box.height-clip.y}
      const capture=async()=> (await page.screenshot({clip,scale:'css',animations:'disabled'})).toString('base64')
      const swatch=(await page.locator('#system-swatches').screenshot({scale:'css'})).toString('base64')
      const textOnlyForced=forced&&indicator==='none'
      if(textOnlyForced)await expect(beta).toHaveCSS('color',await page.locator('#system-swatches span').nth(4).evaluate(el=>getComputedStyle(el).backgroundColor))
      const idle=await capture()
      await page.evaluate(()=>window.navCue.set('1'));await current(page,'Beta','1');await align('Beta');await frames(page)
      await expect(before).toBeFocused()
      expect(await beta.evaluate(el=>!el.matches(':hover')&&!el.matches(':focus-visible'))).toBe(true)
      expect(await geometry(page)).toEqual(original)
      if(!forced&&indicator==='pill'){
        const marker=page.locator('.palm-ui-nav-menu__indicator')
        const fill=await marker.evaluate(el=>{
          const sample=document.createElement('span')
          sample.style.background='var(--palm-nav-menu-hover)'
          el.append(sample)
          const value=getComputedStyle(sample).backgroundColor
          sample.remove()
          return value
        })
        await expect(marker).toHaveCSS('outline-style','none')
        await expect(marker).toHaveCSS('background-color',fill)
      }
      const selected=await capture()
      let selectionReference
      if(textOnlyForced){
        const systemHighlight=await page.locator('#system-swatches span').nth(2).evaluate(el=>getComputedStyle(el).backgroundColor)
        await expect.soft(beta,'selected link computed system foreground').toHaveCSS('color',systemHighlight)
        // Rasterized glyphs need not contain any fully covered foreground pixels.
        // Paint a same-position reference using the independently sampled system
        // color, with the exact same font, subpixel origin and backing. Compare
        // the original capture before this diagnostic override with that image.
        const originalStyle=await beta.evaluate(el=>{
          const original=el.getAttribute('style')
          el.style.setProperty('color','Highlight','important')
          el.style.setProperty('forced-color-adjust','none','important')
          return original
        })
        try{await frames(page);selectionReference=await capture()}
        finally{await beta.evaluate((el,style)=>style===null?el.removeAttribute('style'):el.setAttribute('style',style),originalStyle);await frames(page)}
      }
      let focused=selected
      if(forced&&indicator==='none'){
        expect(['none','normal']).toContain(await beta.evaluate(el=>getComputedStyle(el,'::after').content))
        await page.keyboard.press('Tab');await expect(link(page,'Alpha')).toBeFocused()
        await page.keyboard.press('Tab');await expect(beta).toBeFocused()
        expect(await beta.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
        await expect(beta).toHaveCSS('outline-color',await page.locator('#system-swatches span').nth(1).evaluate(el=>getComputedStyle(el).backgroundColor))
        focused=await capture()
        await page.keyboard.press('Shift+Tab');await expect(link(page,'Alpha')).toBeFocused()
        await page.keyboard.press('Shift+Tab');await expect(before).toBeFocused()
        await current(page,'Beta','1')
      }
      // Hover must not change the actual current value or fire navigation callbacks.
      await link(page,'Gamma').hover();await current(page,'Beta','1');if(shared)await align('Gamma');await frames(page)
      expect(await beta.evaluate(el=>!el.matches(':hover')&&!el.matches(':focus-visible'))).toBe(true)
      const hoverOther=await capture()
      await page.mouse.move(800,500);await align('Beta');await frames(page)
      const selectedRestored=await capture()
      await page.evaluate(()=>window.navCue.set('0'));await current(page,'Alpha','0');await align('Alpha');await frames(page)
      const idleRestored=await capture()
      await expect(before).toBeFocused()
      // Real keyboard activation must perform the native same-document link navigation.
      // WebKit's default platform tab order may skip native anchors. Start at
      // Alpha and exercise the component's genuine ArrowRight path there;
      // Chromium must traverse both links via Tab without programmatic focus.
      if(browserName==='webkit'){
        await link(page,'Alpha').focus();await expect(link(page,'Alpha')).toBeFocused()
        await page.keyboard.press('ArrowRight')
      }else{
        await page.keyboard.press('Tab');await expect(link(page,'Alpha')).toBeFocused()
        await page.keyboard.press('Tab')
      }
      await expect(beta).toBeFocused()
      expect(await beta.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
      if(!forced&&indicator==='pill'){
        await expect(beta).toHaveCSS('outline-style','solid')
        await expect(beta).toHaveCSS('outline-width','2px')
      }
      await page.keyboard.press('Enter')
      await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#destination-1')
      await current(page,'Beta','1',true);await align('Beta')
      await before.focus();await frames(page)
      expect(await geometry(page)).toEqual(original)
      const keyboard=await capture()
      const result=await measure(page,{swatch,idle,selected,focused,hoverOther,selectedRestored,idleRestored,keyboard,...(selectionReference?{selectionReference}:{})},rect)
      expect(result.selectedRestored,'selected crop restored after hover').toBe(true)
      expect(result.idleRestored,'idle crop restored after silent selection').toBe(true)
      expect(result.idle.readable,'actual idle link glyph contrast').toBeGreaterThanOrEqual(10)
      if(forced){
        const light=palette==='forced-light'
        expect(result.swatches.canvas).toEqual(light?[255,255,255]:[0,0,0])
        expect(result.swatches.canvasText).toEqual(light?[0,0,0]:[255,255,255])
        expect(result.swatches.highlightText).toEqual(result.swatches.canvas)
        if(indicator==='none'){
          expect(result.focusPixels,'actual separate system focus ring').toBeGreaterThanOrEqual(Math.floor(box.width*.25))
        }
      }
      const assertCue=(name,cue)=>{
        expect.soft(cue.changed,name+' actual current paint '+JSON.stringify(cue)).toBeGreaterThanOrEqual(10)
        expect.soft(cue.label.readable,name+' actual label contrast '+JSON.stringify(cue.label)).toBeGreaterThanOrEqual(10)
        if(forced&&indicator==='none'){
          // Independently painted reference preserves platform glyph coverage
          // while requiring the actual label and selected-state distinction.
          expect.soft(cue.centerChanged,name+' changed label pixels '+JSON.stringify(cue)).toBeGreaterThanOrEqual(10)
          expect.soft(cue.matchesSelectionReference,name+' actual system selection paint matches independent reference').toBe(true)
        }else if(forced&&(indicator==='underline-reveal'||indicator==='underline')){
          expect.soft(cue.bottomHighlight,name+' visible system underline '+JSON.stringify(cue)).toBeGreaterThanOrEqual(Math.floor(box.width*.25))
        }else if(forced&&indicator==='pill'){
          expect.soft(cue.strong,name+' visible system selection surface '+JSON.stringify(cue)).toBeGreaterThanOrEqual(Math.floor(box.width*.25))
        }else if(!forced&&indicator==='pill'){
          // The historical pill uses the theme hover fill, not a permanent
          // foreground outline. Actual backing must differ from the idle row.
          expect.soft(cue.label.backing,name+' ordinary pill backing').not.toEqual(result.idle.backing)
        }else if(!forced&&(indicator==='underline'||indicator==='underline-reveal')){
          expect.soft(cue.bottomStrong,name+' ordinary underline cue '+JSON.stringify(cue)).toBeGreaterThanOrEqual(Math.floor(box.width*.25))
        }
      }
      assertCue('silent selection',result.selected)
      assertCue('keyboard selection',result.keyboard)
      if(forced&&(indicator==='none'||indicator==='underline-reveal'))assertCue('current link while another link is hovered',result.hoverOther)
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.navCue.destroy())}
  })
}


for(const colorScheme of ['light','dark'])for(const disabled of [false,true]){
  test(`NavMenu text-only current descendant and disabled root: ${colorScheme} disabled=${disabled}`,async({page,browserName})=>{
    test.skip(browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    await page.emulateMedia({forcedColors:'active',colorScheme,reducedMotion:'reduce'})
    await page.goto('/tests/browser/nav-menu-current-cue.html')
    await expect(page.locator('body')).toHaveAttribute('data-ready','true')
    const system=await page.evaluate(async({colorScheme,disabled})=>{
      await window.mountNavCue({theme:colorScheme==='light'?'midnight':'paper',indicator:'none',nested:true,disabled})
      return Object.fromEntries(['Highlight','ButtonText','GrayText'].map(color=>{
        const el=document.createElement('span');el.style.cssText='forced-color-adjust:none;color:'+color
        document.body.append(el);const result=getComputedStyle(el).color;el.remove();return [color,result]
      }))
    },{colorScheme,disabled})
    await page.mouse.move(800,500)
    const alpha=page.getByRole('button',{name:'Alpha',exact:true})
    try{
      await expect(alpha).toBeVisible()
      await expect(alpha).toHaveAttribute('aria-expanded','false')
      await expect(alpha).toHaveAttribute('data-active',/^(?:true)?$/)
      await expect(alpha).not.toHaveAttribute('aria-current','page')
      if(disabled)await expect(alpha).toBeDisabled()
      else await expect(alpha).toBeEnabled()
      await expect(alpha).toHaveCSS('color',disabled?system.GrayText:system.Highlight)
      expect(await page.evaluate(()=>window.navCue.read())).toEqual({value:'child',selections:[],updates:[]})
      await page.evaluate(()=>window.navCue.set('1'))
      await current(page,'Beta','1')
      await expect(alpha).not.toHaveAttribute('data-active',/.*/)
      await expect(alpha).toHaveAttribute('aria-expanded','false')
      await expect(alpha).toHaveCSS('color',disabled?system.GrayText:system.ButtonText)
    }finally{await page.evaluate(()=>window.navCue.destroy())}
  })
}
