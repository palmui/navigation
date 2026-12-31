import {test,expect} from './coverage-fixture.mjs'

const scenarios=[]
for(const dir of ['ltr','rtl'])for(const font of [16,32])for(const total of [120,123456]){
  for(const [width,arrows] of [[288,false],[640,false],[640,true],[1100,true],[180,false]]){
    scenarios.push({dir,font,total,width,arrows})
  }
}
for(const dir of ['ltr','rtl'])for(const width of [180,640,1100]){
  scenarios.push({dir,font:32,total:Number.MAX_SAFE_INTEGER,width,arrows:width===1100})
}

async function install(page,scenario){
  await page.setViewportSize({width:Math.max(scenario.width+32,320),height:720})
  await page.goto('/tests/browser/pagination-label-layout.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(async({dir,font,total,width,arrows,initialPage,animated})=>{
    const {mountPagination}=await import('/dist/pagination-binding.js')
    document.documentElement.style.fontSize=font+'px'
    const before=document.createElement('button'),root=document.createElement('nav'),after=document.createElement('button')
    before.id='before';before.textContent='Before'
    after.id='after';after.textContent='After'
    root.id='pagination';root.dir=dir;root.style.width=width+'px'
    document.body.style.margin='16px'
    document.body.append(before,root,after)
    const changes=[]
    const binding=mountPagination(root,{total,page:initialPage??total-4,showPrevious:arrows,showNext:arrows,animated:animated??false,onChange:value=>changes.push(value)})
    window.paginationLayoutAudit={
      read:()=>({page:binding.page,total:binding.total,changes:[...changes]}),
      disable:()=>binding.setDisabled(true),
      setTotal:value=>binding.setTotal(value),
      setPage:value=>binding.setPage(value),
      destroy:()=>{binding.destroy();before.remove();root.remove();after.remove();delete window.paginationLayoutAudit}
    }
  },scenario)
  await page.mouse.move(1,1)
  await page.keyboard.press('Tab')
  await expect(page.locator('#before')).toBeFocused()
}

async function geometry(page){
  return page.locator('#pagination').evaluate(root=>{
    const box=node=>{
      const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}
    }
    const list=root.querySelector('.palm-ui-pagination__pages')
    const indicator=list.querySelector('.palm-ui-pagination__indicator')
    const destinations=[...list.querySelectorAll('.palm-ui-pagination__page')].map(button=>{
      const label=button.querySelector('span'),range=document.createRange()
      range.selectNodeContents(label)
      return {page:Number(label.textContent),name:button.getAttribute('aria-label'),box:box(button),label:box(label),
        textRects:[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom})),
        scrollWidth:label.scrollWidth,clientWidth:label.clientWidth,current:button.getAttribute('aria-current')==='page',
        disabled:button.matches(':disabled'),focused:button===document.activeElement}
    }).filter(d=>d.box.width>0&&d.box.height>0)
    const counter=root.querySelector('.palm-ui-pagination__counter')
    const digitNodes=[...counter.querySelectorAll('[data-pagination-digit]')]
    const counterRects=[...digitNodes,counter.lastElementChild].flatMap(node=>{const range=document.createRange();range.selectNodeContents(node);return [...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}))})
    return {root:box(root),list:box(list),indicator:box(indicator),destinations,counterRects,
      digits:digitNodes.map(el=>el.textContent).join(''),count:counter.lastElementChild.textContent,
      documentWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
      counter:root.querySelector('.palm-ui-pagination__counter').textContent,
      status:root.querySelector('[role=status]').textContent}
  })
}
const inside=(inner,outer)=>inner.left>=outer.left-1&&inner.right<=outer.right+1&&inner.top>=outer.top-1&&inner.bottom<=outer.bottom+1

function verify(g,scenario,selected){
  expect(g.scrollWidth,'page must not grow horizontally').toBe(g.documentWidth)
  expect(g.status).toBe('Page '+selected+' of '+scenario.total)
  expect(g.digits).toBe(String(selected));expect(g.count).toBe(String(scenario.total))
  for(const fragment of g.counterRects)expect(inside(fragment,g.root),'counter text '+JSON.stringify(fragment)).toBe(true)
  if(scenario.arrows&&scenario.width<=28*scenario.font){
    expect(g.destinations).toHaveLength(0)
    return
  }
  const expected=selected>=scenario.total-3?[1,scenario.total-4,scenario.total-3,scenario.total-2,scenario.total-1,scenario.total]:[1,selected-1,selected,selected+1,scenario.total]
  expect(g.destinations.map(d=>d.page)).toEqual(expected)
  for(const dest of g.destinations){
    expect(dest.name).toBe('Page '+dest.page)
    expect(inside(dest.box,g.root),JSON.stringify(dest)).toBe(true)
    expect(dest.textRects.length).toBeGreaterThan(0)
    if(scenario.total!==Number.MAX_SAFE_INTEGER&&(scenario.width>=1100||!scenario.arrows))expect(dest.textRects).toHaveLength(1)
    // Each rendered glyph run must fit the actual label and button. This
    // catches truncation even when the accessible name is still complete.
    for(const fragment of dest.textRects){
      expect(inside(fragment,dest.label)&&inside(fragment,dest.box),JSON.stringify(dest)).toBe(true)
    }
    expect(dest.scrollWidth,JSON.stringify(dest)).toBeLessThanOrEqual(dest.clientWidth+1)
  }
  const current=g.destinations.find(d=>d.current)
  expect(current?.page).toBe(selected)
  if(g.indicator.width>0&&g.indicator.height>0){
    for(const edge of ['left','right','top','bottom'])expect(Math.abs(g.indicator[edge]-current.box[edge]),'indicator '+edge).toBeLessThanOrEqual(1.5)
  }else expect(scenario.arrows||scenario.width>28*scenario.font,'indicator may be hidden only in wrapped arrow-free layout').toBe(false)
}

async function comparePaint(page,g){
  const targets=g.destinations.filter(d=>!d.current&&d.page>1).slice(0,3)
  if(targets.length<2)return
  const screenshots=[]
  for(const target of targets){
    const locator=page.getByRole('button',{name:'Page '+target.page,exact:true})
    screenshots.push((await locator.screenshot({animations:'disabled',scale:'css'})).toString('base64'))
  }
  const equal=await page.evaluate(async images=>{
    const pixels=[]
    for(const image of images){
      const img=new Image();img.src='data:image/png;base64,'+image;await img.decode()
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0)
      pixels.push({width:img.width,height:img.height,data:ctx.getImageData(0,0,img.width,img.height).data})
    }
    const pairs=[]
    for(let i=0;i<pixels.length;i++)for(let j=i+1;j<pixels.length;j++){
      const a=pixels[i],b=pixels[j]
      if(a.width!==b.width||a.height!==b.height)continue
      if(a.data.every((v,k)=>v===b.data[k]))pairs.push([i,j])
    }
    return pairs
  },screenshots)
  expect(equal,'distinct destinations must not have identical rendered pixels: '+targets.map(d=>d.page)).toEqual([])
}

test('Pagination keeps each rolling digit inside its window with increased line spacing',async({page})=>{
  await install(page,{dir:'ltr',font:32,total:120,width:288,arrows:false})
  try{
    await page.addStyleTag({content:'#pagination .palm-ui-pagination__counter { line-height: 1.5 }'})
    const digits=page.locator('#pagination [data-pagination-digit]')
    await expect(digits).toHaveText(['1','1','6'])
    const visible=await digits.evaluateAll(nodes=>nodes.map(node=>{
      const box=node.parentElement.getBoundingClientRect()
      const line=node.getBoundingClientRect()
      return line.top>=box.top-1&&line.bottom<=box.bottom+1
    }))
    expect(visible).toEqual([true,true,true])
  }finally{await page.evaluate(()=>window.paginationLayoutAudit.destroy())}
})

for(const scenario of scenarios){
  test('Pagination full destination labels '+JSON.stringify(scenario),async({page})=>{
    const selected=scenario.total-4
    await install(page,scenario)
    try{
      const initial=await geometry(page)
      await comparePaint(page,initial)
      verify(initial,scenario,selected)
      await page.keyboard.press('Tab')
      const first=page.locator(scenario.arrows?'#pagination .palm-ui-pagination__arrow[data-direction="previous"]':'#pagination .palm-ui-pagination__page').first()
      await expect(first).toBeFocused()
      await page.keyboard.press(scenario.dir==='ltr'?'ArrowRight':'ArrowLeft')
      expect(await page.evaluate(()=>window.paginationLayoutAudit.read())).toEqual({page:selected+1,total:scenario.total,changes:[selected+1]})
      const next=await geometry(page)
      verify(next,scenario,selected+1)
      if(next.destinations.length)expect(next.destinations.find(d=>d.current)?.focused).toBe(true)
      await page.evaluate(()=>window.paginationLayoutAudit.disable())
      const disabled=await geometry(page)
      verify(disabled,scenario,selected+1)
      expect(disabled.destinations.every(d=>d.disabled)).toBe(true)
    }finally{await page.evaluate(()=>window.paginationLayoutAudit.destroy())}
  })
}

for(const dir of ['ltr','rtl']){
  test('Pagination indicator follows intrinsic grid cells as count changes: '+dir,async({page})=>{
    const scenario={dir,font:32,total:7,width:1100,arrows:true,initialPage:3}
    await install(page,scenario)
    try{
      const assertMarker=async(total,selected)=>{
        const state=await geometry(page)
        expect(state.destinations).toHaveLength(total<=7?total:6)
        expect(state.destinations.find(d=>d.current)?.page).toBe(selected)
        const current=state.destinations.find(d=>d.current)
        for(const edge of ['left','right','top','bottom'])expect(Math.abs(state.indicator[edge]-current.box[edge]),'count '+total+' indicator '+edge).toBeLessThanOrEqual(1.5)
      }
      for(const total of [1,2,3,4,5,6,7,6,7,5,7,120,123456,6,7]){
        await page.evaluate(total=>{window.paginationLayoutAudit.setTotal(total);window.paginationLayoutAudit.setPage(total)},total)
        await assertMarker(total,total)
      }
      expect((await page.evaluate(()=>window.paginationLayoutAudit.read())).changes).toEqual([])
    }finally{await page.evaluate(()=>window.paginationLayoutAudit.destroy())}
  })

  test('Pagination retains an animated marker across wider cells: '+dir,async({page})=>{
    await page.emulateMedia({reducedMotion:'no-preference'})
    const scenario={dir,font:32,total:123456,width:1100,arrows:true,initialPage:3,animated:true}
    await install(page,scenario)
    const indicator=page.locator('#pagination .palm-ui-pagination__indicator')
    try{
      await page.locator('#pagination').evaluate(el=>el.style.setProperty('--palm-motion-duration-emphasis','2s'))
      const initial=await geometry(page)
      const original=await indicator.elementHandle()
      await page.keyboard.press('Tab')
      await page.keyboard.press(dir==='ltr'?'ArrowRight':'ArrowLeft')
      await expect.poll(()=>indicator.evaluate(el=>el.getAnimations().some(a=>['inset-inline-start','left','right'].includes(a.transitionProperty)&&a.playState==='running'))).toBe(true)
      await indicator.evaluate(el=>{for(const a of el.getAnimations())if(['inset-inline-start','left','right'].includes(a.transitionProperty))a.finish()})
      const settled=await geometry(page)
      const current=settled.destinations.find(d=>d.current)
      expect(current?.page).toBe(4)
      expect(Math.abs(settled.indicator.left-initial.indicator.left)).toBeGreaterThan(initial.indicator.width)
      for(const edge of ['left','right','top','bottom'])expect(Math.abs(settled.indicator[edge]-current.box[edge])).toBeLessThanOrEqual(1.5)
      expect(await indicator.evaluate((el,original)=>el===original,original)).toBe(true)
      expect(await page.evaluate(()=>window.paginationLayoutAudit.read())).toEqual({page:4,total:123456,changes:[4]})
    }finally{await page.evaluate(()=>window.paginationLayoutAudit.destroy())}
  })
}
