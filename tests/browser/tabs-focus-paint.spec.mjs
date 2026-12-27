import {test,expect} from './coverage-fixture.mjs'

async function install(page,variant){
  await page.goto('/tests/browser/tabs-focus-preservation.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(async variant=>{
    const {mountTabs}=await import('/dist/tabs-binding.js')
    document.body.classList.add('palm-ui')
    const before=document.createElement('button'),root=document.createElement('div'),scroll=document.createElement('div'),list=document.createElement('div'),indicator=document.createElement('span')
    before.id='before';before.textContent='Before'
    root.className='tabs-root';root.style.width='360px'
    scroll.className='palm-ui-tabs-scroll';list.className='palm-ui-tabs';list.dataset.variant=variant
    indicator.className='palm-ui-tabs__indicator';list.append(indicator);scroll.append(list);root.append(scroll);document.body.append(before,root)
    const entries=['Overview','Details','History'].map((label,i)=>{
      const tab=document.createElement('button'),panel=document.createElement('div')
      tab.id='paint-tab-'+i;tab.className='palm-ui-tab';tab.textContent=label
      panel.id='paint-panel-'+i;panel.className='palm-ui-tabpanel';panel.textContent='Panel '+label
      list.append(tab);root.append(panel);return {value:String(i),tab,panel}
    })
    const changes=[],binding=mountTabs(root,list,entries,{value:'0',animateContent:false,onChange:value=>changes.push(value)})
    const swatches={}
    for(const [name,color] of Object.entries({theme:'var(--palm-color-focus)',highlight:'Highlight',highlightText:'HighlightText'})){
      const swatch=document.createElement('span');swatch.id='paint-swatch-'+name;swatch.style.cssText='position:fixed;left:'+Object.keys(swatches).length*12+'px;top:200px;width:8px;height:8px;forced-color-adjust:none;background:'+color
      document.body.append(swatch);swatches[name]=swatch
    }
    window.tabPaintAudit={
      read:()=>({selection:binding.value,changes:[...changes],focus:document.activeElement?.id,
        selected:entries.filter(e=>e.tab.getAttribute('aria-selected')==='true').map(e=>e.value)}),
      select:value=>binding.setValue(value),
      color:name=>getComputedStyle(swatches[name]).backgroundColor,
      destroy:()=>{binding.destroy();before.remove();root.remove();Object.values(swatches).forEach(s=>s.remove());delete window.tabPaintAudit}
    }
  },variant)
  await page.mouse.move(700,500)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
}

async function clipFor(page,id){
  return page.locator('#'+id).evaluate(tab=>{
    const r=tab.getBoundingClientRect(),scroll=tab.closest('.palm-ui-tabs-scroll').getBoundingClientRect()
    const x=Math.floor(r.left)-6,y=Math.floor(r.top)-6,width=Math.ceil(r.right)+6-x,height=Math.ceil(r.bottom)+6-y
    return {clip:{x,y,width,height},rect:{left:r.left-x,top:r.top-y,right:r.right-x,bottom:r.bottom-y},
      actual:{left:r.left,top:r.top,right:r.right,bottom:r.bottom},scroll:{left:scroll.left,top:scroll.top,right:scroll.right,bottom:scroll.bottom}}
  })
}
async function capture(page,id){
  const bounds=await clipFor(page,id)
  const png=await page.screenshot({clip:bounds.clip,animations:'disabled',scale:'css'})
  const css=await page.locator('#'+id).evaluate(el=>({focus:el.matches(':focus-visible'),color:getComputedStyle(el).outlineColor,style:getComputedStyle(el).outlineStyle,width:getComputedStyle(el).outlineWidth}))
  return {...bounds,png:png.toString('base64'),css}
}

async function focusPaint(page,id,idle,active,swatch){
  expect(active.actual).toEqual(idle.actual)
  expect(active.scroll).toEqual(idle.scroll)
  expect(idle.css.focus).toBe(false);expect(active.css.focus).toBe(true)
  const expected=await page.evaluate(name=>window.tabPaintAudit.color(name),swatch)
  const swatchPng=(await page.locator('#paint-swatch-'+swatch).screenshot({scale:'css'})).toString('base64')
  const result=await page.evaluate(async({idle,active,expected,swatchPng})=>{
    async function pixels(base64){
      const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode()
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
      return {width:img.width,height:img.height,data:ctx.getImageData(0,0,img.width,img.height).data}
    }
    const a=await pixels(idle.png),b=await pixels(active.png)
    const sample=await pixels(swatchPng),center=(Math.floor(sample.height/2)*sample.width+Math.floor(sample.width/2))*4
    const color=[...sample.data.slice(center,center+3)]
    const {left,top,right,bottom}=active.rect,w=right-left,h=bottom-top
    const edges={top:0,bottom:0,left:0,right:0}
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    let changed=0,contrastPixels=0
    for(let y=0;y<b.height;y++)for(let x=0;x<b.width;x++){
      const offset=(y*b.width+x)*4,prev=[...a.data.slice(offset,offset+3)],next=[...b.data.slice(offset,offset+3)]
      if(!next.every((v,i)=>Math.abs(v-color[i])<=1)||prev.every((v,i)=>v===next[i]))continue
      changed++
      const l1=lum(prev),l2=lum(next),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)
      if(ratio<3)continue
      contrastPixels++
      if(x>=left+w*.3&&x<=right-w*.3){
        if(y>=top-5&&y<=top+7)edges.top++
        if(y>=bottom-7&&y<=bottom+5)edges.bottom++
      }
      if(y>=top+h*.3&&y<=bottom-h*.3){
        if(x>=left-5&&x<=left+7)edges.left++
        if(x>=right-7&&x<=right+5)edges.right++
      }
    }
    return {edges,changed,contrastPixels,expected}
  },{idle,active,expected,swatchPng})
  // Match actual foreground ink to the independent swatch and require a
  // high-contrast changed segment on each edge, not just computed focus.
  expect(active.css.color,`${id} focus color`).toBe(expected)
  expect(active.css.style).toBe('solid')
  const w=active.rect.right-active.rect.left,h=active.rect.bottom-active.rect.top
  for(const name of ['top','bottom','left','right'])expect(result.edges[name],`${id} ${name} focus paint: ${JSON.stringify(result)}`).toBeGreaterThanOrEqual(Math.floor((name==='top'||name==='bottom'?w:h)*.2))
}

for(const variant of ['underline','pill','segmented','segmented-flush'])
for(const palette of ['ordinary','forced-light','forced-dark']){
  test(`Tabs focus ring remains visible on every edge: ${variant} ${palette}`,async({page,browserName})=>{
    test.skip(palette!=='ordinary'&&browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    const forced=palette!=='ordinary'
    await page.emulateMedia({forcedColors:forced?'active':'none',colorScheme:palette==='forced-light'?'light':'dark',reducedMotion:'reduce'})
    await install(page,variant)
    const selectedSwatch=forced?(variant==='underline'?'highlight':'highlightText'):'theme'
    const unselectedSwatch=forced?'highlight':'theme'
    const state=()=>page.evaluate(()=>window.tabPaintAudit.read())
    try{
      await page.keyboard.press('Tab');expect((await state()).focus).toBe('before')
      const firstIdle=await capture(page,'paint-tab-0')
      await page.keyboard.press('Tab');expect(await state()).toEqual({selection:'0',changes:[],focus:'paint-tab-0',selected:['0']})
      const firstActive=await capture(page,'paint-tab-0')
      await focusPaint(page,'paint-tab-0',firstIdle,firstActive,selectedSwatch)
      await page.keyboard.press('ArrowRight');expect(await state()).toEqual({selection:'1',changes:['1'],focus:'paint-tab-1',selected:['1']})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      const middleActive=await capture(page,'paint-tab-1')
      await page.keyboard.press('Shift+Tab');expect((await state()).focus).toBe('before')
      const middleIdle=await capture(page,'paint-tab-1')
      await focusPaint(page,'paint-tab-1',middleIdle,middleActive,selectedSwatch)
      await page.keyboard.press('Tab');expect((await state()).focus).toBe('paint-tab-1')
      // A caller-driven value update can leave keyboard focus on an unselected tab.
      await page.evaluate(()=>window.tabPaintAudit.select('0'))
      expect(await state()).toEqual({selection:'0',changes:['1'],focus:'paint-tab-1',selected:['0']})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
      const unselectedActive=await capture(page,'paint-tab-1')
      await page.locator('#before').focus()
      const unselectedIdle=await capture(page,'paint-tab-1')
      await focusPaint(page,'paint-tab-1',unselectedIdle,unselectedActive,unselectedSwatch)
    }finally{await page.evaluate(()=>window.tabPaintAudit.destroy())}
  })
}
