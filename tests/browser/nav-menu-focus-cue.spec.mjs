import {test,expect} from './coverage-fixture.mjs'

const themes=['midnight','graphite','smoke','carbon','slate','ember','paper','porcelain']
const indicators=['none','underline-reveal','underline','pill']
const frames=page=>page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))})

async function measure(page,images,rect){
  return page.evaluate(async({images,rect})=>{
    async function pixels(base64){
      const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode()
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0)
      return {width:image.width,height:image.height,data:ctx.getImageData(0,0,canvas.width,canvas.height).data}
    }
    const p=Object.fromEntries(await Promise.all(Object.entries(images).map(async([name,base64])=>[name,await pixels(base64)])))
    const rgb=(image,x,y)=>[...image.data.slice((y*image.width+x)*4,(y*image.width+x)*4+3)]
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    const ratio=(a,b)=>{const u=lum(a),v=lum(b);return (Math.max(u,v)+.05)/(Math.min(u,v)+.05)}
    const {left,right,top,bottom}=rect
    const width=right-left
    function focus(focused,idle){
      let changed=0,strong=0,topStrong=0,bottomStrong=0,sideStrong=0,max=1
      for(let y=0;y<idle.height;y++)for(let x=0;x<idle.width;x++){
        if(x+.5<left||x+.5>=right||y+.5<top||y+.5>=bottom)continue
        const a=rgb(focused,x,y),b=rgb(idle,x,y)
        if(a.every((v,i)=>v===b[i]))continue
        changed++
        const contrast=ratio(a,b);max=Math.max(max,contrast)
        if(contrast>=3){
          if(y>=top+(bottom-top)*.25&&y<=bottom-(bottom-top)*.25&&(x<left+4||x>=right-4))sideStrong++
          strong++
          // The horizontal inset ring, apart from rounded corners and text.
          if(x>=left+width*.2&&x<=right-width*.2){
            if(y<top+4)topStrong++
            if(y>=bottom-4)bottomStrong++
          }
        }
      }
      return {changed,strong,topStrong,bottomStrong,sideStrong,max}
    }
    const same=(a,b)=>a.width===b.width&&a.height===b.height&&a.data.every((v,i)=>v===b.data[i])
    return {
      canvas:rgb(p.swatches,6,6),highlight:rgb(p.swatches,18,6),highlightText:rgb(p.swatches,30,6),
      selectedBacking:rgb(p.selected,Math.floor((left+right)/2),Math.floor(top+6)),
      selected:focus(p.selectedFocus,p.selected),idle:focus(p.idleFocus,p.idle),
      selectedRestored:same(p.selected,p.selectedRestored),idleRestored:same(p.idle,p.idleRestored),
    }
  },{images,rect})
}

for(const theme of themes)for(const indicator of indicators)for(const palette of ['ordinary','forced-light','forced-dark']){
  test(`NavMenu focus cue: ${theme} ${indicator} ${palette}`,async({page,browserName})=>{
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
      sample.id='focus-swatches'
      sample.style.cssText='position:fixed;left:8px;top:300px;display:flex;width:36px;height:12px;forced-color-adjust:none'
      for(const color of ['Canvas','Highlight','HighlightText']){
        const el=document.createElement('span')
        el.style.cssText='display:block;width:12px;height:12px;forced-color-adjust:none;background:'+color
        sample.append(el)
      }
      document.body.append(sample)
      window.navCue.set('1')
    },{theme,indicator})
    await page.mouse.move(800,500)
    const before=page.locator('#before'),alpha=page.getByRole('link',{name:'Alpha',exact:true}),beta=page.getByRole('link',{name:'Beta',exact:true})
    const root=page.locator('.palm-ui-nav-menu')
    const marker=root.locator('.palm-ui-nav-menu__indicator')
    const shared=indicator==='pill'||indicator==='underline'
    const geometry=()=>root.evaluate(el=>[el,...el.querySelectorAll('a[href]')].map(e=>{
      const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height]
    }))
    async function current(label,value){
      await expect(label).toHaveAttribute('aria-current','page')
      await expect(root.locator('[aria-current="page"]')).toHaveCount(1)
      await expect.poll(()=>page.evaluate(()=>window.navCue.read())).toEqual({value,selections:[],updates:[]})
      if(shared){
        await expect(marker).toBeVisible()
        await expect(marker).toHaveCSS('opacity','1')
        await expect.poll(async()=>{
          const a=await label.boundingBox(),b=await marker.boundingBox()
          return !!a&&!!b&&Math.abs(a.x-b.x)<=1&&Math.abs(a.width-b.width)<=1&&(indicator!=='pill'||(Math.abs(a.y-b.y)<=1&&Math.abs(a.height-b.height)<=1))
        }).toBe(true)
      }else await expect(marker).toBeHidden()
    }
    async function focusBeta(){
      // Chromium genuinely traverses both native anchors. WebKit's platform
      // default skips native links, so exercise actual ArrowRight there.
      if(browserName==='webkit'){await alpha.focus();await expect(alpha).toBeFocused();await page.keyboard.press('ArrowRight')}
      else{await page.keyboard.press('Tab');await expect(alpha).toBeFocused();await page.keyboard.press('Tab')}
      await expect(beta).toBeFocused()
      expect(await beta.evaluate(el=>el.matches(':focus-visible')&&!el.matches(':hover'))).toBe(true)
      await frames(page)
    }
    async function leaveBeta(){
      if(browserName==='webkit')await before.focus()
      else{await page.keyboard.press('Shift+Tab');await expect(alpha).toBeFocused();await page.keyboard.press('Shift+Tab')}
      await expect(before).toBeFocused()
      expect(await beta.evaluate(el=>!el.matches(':focus-visible')&&!el.matches(':hover'))).toBe(true)
      await frames(page)
    }
    try{
      await page.keyboard.press('Tab');await expect(before).toBeFocused()
      await current(beta,'1');await page.evaluate(()=>document.fonts.ready);await frames(page)
      const original=await geometry()
      expect(original[0][2]).toBe(640)
      expect(new Set(original.slice(1).map(r=>r[1])).size).toBe(1)
      const box=await beta.boundingBox()
      expect(box).not.toBeNull()
      const clip={x:Math.floor(box.x),y:Math.floor(box.y),width:Math.ceil(box.x+box.width)-Math.floor(box.x),height:Math.ceil(box.y+box.height)-Math.floor(box.y)}
      const rect={left:box.x-clip.x,top:box.y-clip.y,right:box.x+box.width-clip.x,bottom:box.y+box.height-clip.y}
      const capture=async()=> (await page.screenshot({clip,scale:'css',animations:'disabled'})).toString('base64')
      async function stableCapture(){
        let previous
        await expect.poll(async()=>{
          const image=await capture(),stable=image===previous
          previous=image;return stable
        },{timeout:3000,intervals:[50,100,150]}).toBe(true)
        return previous
      }
      const swatches=(await page.locator('#focus-swatches').screenshot({scale:'css'})).toString('base64')
      const selected=await stableCapture()
      await focusBeta();await current(beta,'1')
      expect(await geometry()).toEqual(original)
      const selectedFocus=await capture()
      if(forced&&indicator==='pill'){
        // Computed color is supplementary to the rendered, paired-pixel oracle.
        expect.soft(await beta.evaluate(el=>getComputedStyle(el).outlineColor),'active outline uses system text on Highlight').toBe(await page.locator('#focus-swatches span').nth(2).evaluate(el=>getComputedStyle(el).backgroundColor))
      }
      await leaveBeta();await current(beta,'1')
      const selectedRestored=await stableCapture()
      await page.evaluate(()=>window.navCue.set('0'));await current(alpha,'0');await frames(page)
      await expect(before).toBeFocused()
      const idle=await stableCapture()
      await focusBeta();await current(alpha,'0')
      expect(await geometry()).toEqual(original)
      const idleFocus=await capture()
      await leaveBeta();await current(alpha,'0')
      const idleRestored=await stableCapture()
      expect(await geometry()).toEqual(original)
      const result=await measure(page,{swatches,selected,selectedFocus,selectedRestored,idle,idleFocus,idleRestored},rect)
      if(forced){
        expect(result.canvas).toEqual(palette==='forced-light'?[255,255,255]:[0,0,0])
        if(indicator==='pill')expect(result.selectedBacking).toEqual(result.highlight)
      }
      if(!result.selectedRestored||!result.idleRestored){
        for(const [name,base64] of Object.entries({selected,selectedRestored,idle,idleRestored})){
          await test.info().attach(name,{body:Buffer.from(base64,'base64'),contentType:'image/png'})
        }
      }
      expect(result.selectedRestored,'selected-only crop restored').toBe(true)
      expect(result.idleRestored,'unselected crop restored').toBe(true)
      for(const state of ['selected','idle']){
        const evidence=result[state],message=state+' focus paint '+JSON.stringify(evidence)
        expect.soft(evidence.topStrong,message).toBeGreaterThanOrEqual(Math.floor(box.width*.25))
        // An existing underline may occupy the bottom edge; distinguish the
        // separate outline from that line via its top and side paint.
        expect.soft(evidence.sideStrong,message).toBeGreaterThanOrEqual(Math.floor(box.height*.25))
        if(indicator==='pill')expect.soft(evidence.bottomStrong,message).toBeGreaterThanOrEqual(Math.floor(box.width*.25))
      }
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.navCue.destroy())}
  })
}
