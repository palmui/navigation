import {test,expect} from './coverage-fixture.mjs'

const scenarios=[]
for(const dir of ['ltr','rtl'])for(const font of [16,32]){
  for(const [target,resize,arrows,transition] of [
    ['selected','container',true,'cross'],['neighbor','container',true,'cross'],
    ['selected','viewport',true,'cross'],['neighbor','viewport',true,'cross'],
    ['previous','container',true,'cross'],['outside','container',true,'cross'],
    ['selected','container',false,'cross'],['selected','container',true,'same'],
  ])scenarios.push({dir,font,target,resize,arrows,transition})
}

// The same host/viewport crossings also run in nested owning trees.
for(const mode of ['open','closed'])for(const dir of ['ltr','rtl'])for(const font of [16,32]){
  for(const [target,resize,arrows,transition] of [
    ['selected','container',true,'cross'],['neighbor','viewport',true,'cross'],
    ['previous','container',true,'cross'],['outside','container',true,'cross'],
    ['selected','container',false,'cross'],['selected','container',true,'same'],
  ])scenarios.push({mode,dir,font,target,resize,arrows,transition})
}

async function setup(page,scenario){
  const wide=scenario.font===16?640:1100,narrow=scenario.font===16?288:640
  const final=scenario.transition==='cross'?narrow:scenario.font===16?520:1000
  await page.setViewportSize({width:wide+32,height:700})
  await page.goto('/tests/browser/pagination-responsive-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(options=>window.mountPaginationResponsiveAudit(options),{scenario,wide,final})
  for(let i=0;i<12;i++){
    await page.keyboard.press('Tab')
    if(await page.evaluate(()=>window.paginationResizeAudit.targetFocused()))return {wide,final}
  }
  throw Error('Could not establish genuine Tab focus')
}

const state=page=>page.evaluate(()=>window.paginationResizeAudit.read())
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))))
const shrink=page=>page.evaluate(()=>window.paginationResizeAudit.shrink())

for(const scenario of scenarios)test('responsive Pagination keyboard focus '+JSON.stringify(scenario),async({page})=>{
  const {wide,final}=await setup(page,scenario)
  try{
    const before=await state(page)
    expect(before.focus).toBe(before.target);expect(before.targetRects).toBeGreaterThan(0)
    if(scenario.resize==='viewport')await page.setViewportSize({width:final+32,height:700})
    else await page.evaluate(()=>window.paginationResizeAudit.shrink())
    await expect.poll(async()=>(await state(page)).rootWidth).toBe(final)
    await frames(page)
    const after=await state(page)
    expect(after.status).toBe('Page 6 of 12');expect(after.hash).toBe('')
    expect(after.page).toBe(6);expect(after.changes).toEqual([]);expect(after.targetConnected).toBe(true)
    const hidden=scenario.arrows&&scenario.transition==='cross'
    expect(after.listRects===0).toBe(hidden)
    if(hidden&&['selected','neighbor'].includes(scenario.target)){
      expect(after.targetRects).toBe(0)
      expect(['previous','next'],JSON.stringify(after)).toContain(after.focus)
      await page.keyboard.press(scenario.dir==='ltr'?'ArrowRight':'ArrowLeft')
      expect((await state(page)).changes).toEqual([7])
      const focused=(await state(page)).focus
      expect(['previous','next']).toContain(focused)
      if(scenario.resize==='viewport')await page.setViewportSize({width:wide+32,height:700})
      else await page.evaluate(()=>window.paginationResizeAudit.expand())
      await expect.poll(async()=>(await state(page)).rootWidth).toBe(wide)
      expect((await state(page)).focus).toBe(focused)
      expect((await state(page)).changes).toEqual([7])
    }else{
      expect(after.focus,JSON.stringify(after)).toBe(before.focus)
      if(scenario.target!=='outside'){
        await page.keyboard.press(scenario.dir==='ltr'?'ArrowRight':'ArrowLeft')
        expect((await state(page)).changes).toEqual([7])
      }
    }
  }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
})

for(const mode of ['document','open','closed']){
  const scenario={mode,dir:'ltr',font:16,target:'selected',resize:'container',arrows:true,transition:'cross'}
  for(const action of ['local','local-blur','outer','outer-blur','outside','outside-blur','grow','destroy']){
    test('responsive Pagination deferred handoff respects '+action+' in '+mode,async({page})=>{
      const errors=[];page.on('pageerror',error=>errors.push(error.message))
      const {wide}=await setup(page,scenario)
      try{
        await page.evaluate(action=>window.paginationResizeAudit.arm(action),action)
        await shrink(page)
        await expect.poll(async()=>(await state(page)).reactions).toBe(1)
        await frames(page)
        const result=await state(page)
        expect(result.page).toBe(6);expect(result.changes).toEqual([])
        if(action==='local')expect(result.focus).toBe('local')
        else if(action==='outer')expect(result.focus).toBe('outer')
        else if(action==='outside')expect(result.focus).toBe('after')
        else expect(['previous','next','root']).not.toContain(result.focus)
        if(action.endsWith('-blur'))expect(result.focus).toBe('BODY')
        if(action==='grow')expect(result.rootWidth).toBe(wide)
        if(action==='destroy')expect(result.targetConnected).toBe(false)
        expect(errors).toEqual([])
      }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
    })
  }
  test('responsive Pagination does not recover intentional blur in '+mode,async({page})=>{
    await setup(page,scenario)
    try{
      await page.evaluate(()=>window.paginationResizeAudit.blur())
      await shrink(page);await frames(page)
      const result=await state(page)
      expect(result.focus,JSON.stringify(result)).toBe('BODY')
      expect(result.changes).toEqual([])
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination does not recover an entirely hidden host in '+mode,async({page})=>{
    await setup(page,scenario)
    try{
      await page.evaluate(()=>window.paginationResizeAudit.hide());await frames(page)
      const result=await state(page)
      expect(result.rootWidth).toBe(0)
      expect(result.focus,JSON.stringify(result)).toBe('BODY')
      expect(result.changes).toEqual([])
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination resumes observation after a prevented outside pointer in '+mode,async({page})=>{
    await setup(page,scenario)
    try{
      await page.evaluate(()=>window.paginationResizeAudit.preventOutsidePointer())
      await page.locator('#before').click()
      await frames(page)
      expect((await state(page)).focus).toBe('page-6')
      await shrink(page);await frames(page)
      expect(['previous','next'],JSON.stringify(await state(page))).toContain((await state(page)).focus)
      expect((await state(page)).changes).toEqual([])
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination respects an outside pointer that changes layout in '+mode,async({page})=>{
    await setup(page,scenario)
    try{
      await page.evaluate(()=>window.paginationResizeAudit.preventOutsidePointerAndShrink())
      await page.locator('#before').click()
      await frames(page)
      const result=await state(page)
      expect(result.listRects).toBe(0)
      expect(result.focus,JSON.stringify(result)).toBe('BODY')
      expect(result.changes).toEqual([])
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination observes only owned focus and releases on blur and destroy in '+mode,async({page})=>{
    await setup(page,{...scenario,instrumentObserver:true})
    try{
      expect((await state(page)).observed).toBe(1)
      await page.evaluate(()=>window.paginationResizeAudit.blur())
      expect((await state(page)).observed).toBe(0)
      await page.evaluate(()=>window.paginationResizeAudit.focusTarget())
      expect((await state(page)).observed).toBe(1)
      await page.evaluate(()=>window.paginationResizeAudit.destroyBinding())
      expect((await state(page)).observed).toBe(0)
      await frames(page)
      expect((await state(page)).observed).toBe(0)
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination hands off a focused native page link in '+mode,async({page})=>{
    await setup(page,{...scenario,links:true})
    try{
      await shrink(page);await frames(page)
      const result=await state(page)
      expect(['previous','next'],JSON.stringify(result)).toContain(result.focus)
      expect(result.changes).toEqual([]);expect(result.hash).toBe('')
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
  test('responsive Pagination uses its existing root fallback with no enabled arrows in '+mode,async({page})=>{
    await setup(page,{...scenario,page:1,singleArrow:'previous'})
    try{
      await shrink(page);await frames(page)
      const result=await state(page)
      expect(result.focus,JSON.stringify(result)).toBe('root')
      expect(result.page).toBe(1);expect(result.changes).toEqual([])
      await page.keyboard.press('ArrowRight')
      expect((await state(page)).page).toBe(2)
      expect((await state(page)).changes).toEqual([2])
      expect((await state(page)).focus).toBe('previous')
    }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
  })
}

test('responsive Pagination focusout also recovers without ResizeObserver in Chromium',async({page,browserName})=>{
  test.skip(browserName!=='chromium','Synthetic no-ResizeObserver control for the observed Chromium focusout sequence')
  await setup(page,{dir:'ltr',font:16,target:'selected',resize:'container',arrows:true,transition:'cross',noObserver:true})
  try{
    await shrink(page);await frames(page)
    const result=await state(page)
    expect(['previous','next'],JSON.stringify(result)).toContain(result.focus)
    expect(result.changes).toEqual([])
  }finally{await page.evaluate(()=>window.paginationResizeAudit.destroy())}
})
