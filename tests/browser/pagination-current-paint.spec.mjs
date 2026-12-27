import {test,expect} from './coverage-fixture.mjs'

async function install(page,{dir,width,arrows,theme}){
  await page.setViewportSize({width:Math.max(width+32,760),height:480})
  await page.goto('/tests/browser/pagination-label-layout.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(async({dir,width,arrows,theme})=>{
    const {mountPagination}=await import('/dist/pagination-binding.js')
    document.documentElement.dataset.palmTheme=theme
    const before=document.createElement('button'),root=document.createElement('nav'),after=document.createElement('button')
    before.id='before';before.textContent='Before';after.id='after';after.textContent='After'
    root.id='pagination';root.dir=dir;root.style.width=width+'px'
    document.body.style.margin='16px';document.body.append(before,root,after)
    const changes=[],binding=mountPagination(root,{total:5,page:3,animated:false,showPrevious:arrows,showNext:arrows,onChange:value=>changes.push(value)})
    window.paginationPaintAudit={read:()=>({page:binding.page,changes:[...changes],status:root.querySelector('[role=status]').textContent}),destroy:()=>binding.destroy()}
  },{dir,width,arrows,theme})
  await page.mouse.move(735,450)
}

async function capture(locator){
  const box=await locator.boundingBox()
  return {box,png:(await locator.screenshot({animations:'disabled',scale:'css'})).toString('base64')}
}

async function captureWithOutline(page,locator){
  const box=await locator.boundingBox(),x=Math.floor(box.x)-6,y=Math.floor(box.y)-6
  const clip={x,y,width:Math.ceil(box.x+box.width)+6-x,height:Math.ceil(box.y+box.height)+6-y}
  return {box,png:(await page.screenshot({clip,animations:'disabled',scale:'css'})).toString('base64')}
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
    if(x.width!==y.width||x.height!==y.height)throw Error('Button capture geometry changed')
    const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    let contrasting=0
    for(let i=0;i<x.data.length;i+=4){
      const l1=lum([...x.data.slice(i,i+3)]),l2=lum([...y.data.slice(i,i+3)])
      if((Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)>=3)contrasting++
    }
    return {contrasting,area:x.width*x.height}
  },{a,b})
}

for(const colorScheme of ['light','dark'])for(const dir of ['ltr','rtl'])for(const theme of ['midnight','paper'])for(const [width,arrows] of [[180,false],[640,true]]){
  test(`Pagination current page remains painted without focus in forced colors: ${colorScheme} ${theme} ${dir} ${width}`,async({page,browserName})=>{
    test.skip(browserName!=='chromium','Forced-colors paint is validated in Chromium')
    await page.emulateMedia({forcedColors:'active',colorScheme,reducedMotion:'reduce'})
    await install(page,{dir,width,arrows,theme})
    const root=page.locator('#pagination'),before=page.locator('#before'),third=root.getByRole('button',{name:'Page 3',exact:true}),fourth=root.getByRole('button',{name:'Page 4',exact:true})
    const read=()=>page.evaluate(()=>window.paginationPaintAudit.read())
    try{
      await page.keyboard.press('Tab');await expect(before).toBeFocused()
      await expect(third).toHaveAttribute('aria-current','page');await expect(fourth).not.toHaveAttribute('aria-current','page')
      const initial3=await capture(third),initial4=await capture(fourth)
      for(let i=0;i<8;i++){if(await fourth.evaluate(el=>el===document.activeElement))break;await page.keyboard.press('Tab')}
      await expect(fourth).toBeFocused()
      await page.keyboard.press('Space');await expect(fourth).toHaveAttribute('aria-current','page')
      expect(await read()).toEqual({page:4,changes:[4],status:'Page 4 of 5'})
      await expect(fourth).toBeFocused()
      expect(await fourth.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
      const focused=await captureWithOutline(page,fourth)
      for(let i=0;i<8;i++){if(await before.evaluate(el=>el===document.activeElement))break;await page.keyboard.press('Shift+Tab')}
      await expect(before).toBeFocused();await expect(third).not.toHaveAttribute('aria-current','page')
      for(const [name,old,current] of [['Page 3',initial3,await capture(third)],['Page 4',initial4,await capture(fourth)]]){
        const result=await contrastPixels(page,old,current)
        // Both actual selected/unselected images must visibly differ without keyboard
        // focus or geometry changes: require a substantial contrasting painted region.
        expect(result.contrasting,name+': '+JSON.stringify(result)).toBeGreaterThanOrEqual(Math.ceil(result.area*.05))
      }
      const ring=await contrastPixels(page,focused,await captureWithOutline(page,fourth))
      expect(ring.contrasting,'selected page retains a distinct focus cue').toBeGreaterThanOrEqual(Math.ceil(ring.area*.01))
    }finally{await page.evaluate(()=>window.paginationPaintAudit.destroy())}
  })
}
