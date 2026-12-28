import {test,expect} from '@playwright/test'

const themes=['midnight','graphite','smoke','carbon','slate','ember','paper','porcelain']
const root=page=>page.locator('.palm-ui-top-menu')
const part=(page,name)=>root(page).locator('.palm-ui-top-menu__'+name)
async function open(page,{theme='midnight',width,viewport={width:1100,height:720}}={}){
  await page.setViewportSize(viewport)
  await page.goto('/examples/top-menu.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(({theme,width})=>{
    document.documentElement.dataset.palmTheme=theme
    if(width!==undefined)document.querySelector('#top-menu').style.width=width+'px'
  },{theme,width})
  await expect(root(page)).toBeVisible()
}
async function insideViewport(locator){
  const box=await locator.boundingBox()
  expect(box).not.toBeNull()
  const size=await locator.page().evaluate(()=>({width:innerWidth,height:innerHeight}))
  expect(box.x).toBeGreaterThanOrEqual(-1)
  expect(box.x+box.width).toBeLessThanOrEqual(size.width+1)
  expect(box.width).toBeGreaterThan(0)
  expect(box.y+box.height).toBeLessThanOrEqual(size.height+1)
}
async function activateSummary(page,summary){
  // The actual native summary owns disclosure. Do not call .open or synthesize
  // a click to create the successful state in the test.
  await summary.focus()
  await page.keyboard.press('Space')
}

for(const theme of ['midnight','paper'])for(const width of [320,375,420,421,780,781,960]){
  test(`top menu container breakpoints: ${theme} ${width}px`,async({page})=>{
    await open(page,{theme,width})
    const bar=part(page,'bar'),brand=part(page,'brand'),search=part(page,'search'),actions=part(page,'actions'),mobile=part(page,'mobile')
    await expect(bar).toHaveCSS('height',width<=420?'60px':'70px')
    expect((await root(page).boundingBox()).width).toBe(width)
    await expect(brand).toBeVisible()
    await expect(search).toHaveAccessibleName('Search navigation')
    if(width<=420){
      await expect(part(page,'search-text')).toBeHidden()
      await expect(part(page,'shortcut')).toBeHidden()
      expect((await search.boundingBox()).width).toBe(43)
    }else{
      await expect(part(page,'search-text')).toBeVisible()
      await expect(part(page,'shortcut')).toBeVisible()
    }
    if(width<=780){await expect(actions).toBeHidden();await expect(mobile).toBeVisible()}
    else{await expect(actions).toBeVisible();await expect(mobile).toBeHidden()}
    const b=await bar.boundingBox()
    for(const element of [brand,search,width<=780?mobile:actions]){
      const r=await element.boundingBox()
      expect(r.x).toBeGreaterThanOrEqual(b.x-1)
      expect(r.x+r.width).toBeLessThanOrEqual(b.x+b.width+1)
      expect(r.y).toBeGreaterThanOrEqual(b.y-1)
      expect(r.y+r.height).toBeLessThanOrEqual(b.y+b.height+1)
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(1100)
  })
}

for(const width of [320,960]){
  test(`top menu keyboard tab order: ${width}px`,async({page,browserName})=>{
    test.skip(browserName!=='chromium','Native anchor tab order is platform-dependent in WebKit')
    await open(page,{width})
    await page.keyboard.press('Tab');await expect(part(page,'brand')).toBeFocused()
    await page.keyboard.press('Tab');await expect(part(page,'search')).toBeFocused()
    if(width>780){
      await page.keyboard.press('Tab');await expect(part(page,'actions').getByRole('link',{name:'Home'})).toBeFocused()
      await page.keyboard.press('Tab');await expect(part(page,'dropdown').locator('summary')).toBeFocused()
    }else{
      await page.keyboard.press('Tab');await expect(part(page,'mobile').locator('summary')).toBeFocused()
    }
  })
}
for(const theme of themes)for(const mode of ['desktop','mobile']){
  test(`top menu native disclosure and current links: ${theme} ${mode}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await open(page,{theme,width:mode==='desktop'?960:320})
    const details=part(page,mode==='desktop'?'dropdown':'mobile')
    const summary=details.locator('summary'),panel=part(page,mode==='desktop'?'panel':'mobile-panel')
    await expect(details).not.toHaveAttribute('open','')
    await expect(panel).toBeHidden()
    await activateSummary(page,summary)
    await expect(details).toHaveAttribute('open','')
    await expect(summary).toBeFocused()
    await expect(panel).toBeVisible()
    await insideViewport(panel)
    if(mode==='mobile'){
      const container=await root(page).boundingBox(),popup=await panel.boundingBox()
      expect(popup.x).toBeGreaterThanOrEqual(container.x-1)
      expect(popup.x+popup.width).toBeLessThanOrEqual(container.x+container.width+1)
    }
    const components=panel.getByRole('link',{name:'Components',exact:true})
    await expect(components).toBeVisible()
    expect(await summary.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
    if(mode==='desktop'){
      const chevron=part(page,'chevron')
      await expect(chevron).toHaveCSS('transform','matrix(-1, 0, 0, -1, 0, 0)')
    }
    await activateSummary(page,summary)
    await expect(panel).toBeHidden()
    await activateSummary(page,summary)
    await components.focus()
    await page.keyboard.press('Enter')
    await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#components')
    await expect(details).not.toHaveAttribute('open','')
    // Route state is supplied by the example, not magically by the CSS.
    await activateSummary(page,summary)
    await expect(components).toHaveAttribute('aria-current','page')
    await expect(panel.locator('[aria-current="page"]')).toHaveCount(1)
    await expect(components).toHaveCSS('background-color',await components.evaluate(el=>{
      const sample=document.createElement('span');sample.style.backgroundColor='var(--palm-color-bg-row-hover)'
      el.append(sample);const color=getComputedStyle(sample).backgroundColor;sample.remove();return color
    }))
    expect(errors).toEqual([])
  })
}

for(const theme of ['midnight','paper'])for(const width of [320,960]){
  test(`top menu search modal: ${theme} ${width}px`,async({page})=>{
    const viewport={width:width===320?352:1100,height:720}
    await open(page,{theme,width,viewport})
    const search=part(page,'search'),dialog=part(page,'search-dialog'),input=dialog.getByRole('searchbox',{name:'Search pages'}),dismiss=dialog.getByRole('button',{name:'Close'})
    await expect(dialog).toBeHidden()
    await search.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(input).toBeFocused()
    expect(await dialog.evaluate(el=>el.matches(':modal'))).toBe(true)
    await insideViewport(dialog)
    await expect(dialog.getByRole('link')).toHaveCount(4)
    await input.fill('theme')
    const result=dialog.getByRole('link',{name:'Themes'})
    await expect(result).toBeVisible()
    await expect(dialog.getByRole('link')).toHaveCount(1)
    await result.evaluate(el=>el.dataset.active='true')
    await expect(result).toHaveCSS('background-color',await result.evaluate(el=>{
      const sample=document.createElement('span');sample.style.backgroundColor='var(--palm-color-bg-selected)'
      el.append(sample);const color=getComputedStyle(sample).backgroundColor;sample.remove();return color
    }))
    await input.fill('missing result')
    await expect(dialog.getByRole('link')).toHaveCount(0)
    await expect(part(page,'search-empty')).toHaveText('No matching pages')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(search).toBeFocused()
    await page.keyboard.press('Control+k')
    await expect(dialog).toBeVisible()
    await expect(input).toHaveValue('')
    await dismiss.click()
    await expect(dialog).toBeHidden()
    await expect(search).toBeFocused()
    await search.click()
    await input.fill('theme')
    await result.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    await expect.poll(()=>page.evaluate(()=>location.hash)).toBe('#themes')
  })
}

for(const theme of ['midnight','paper'])for(const colorScheme of ['light','dark']){
  test(`top menu forced-colors border and focus: ${theme} ${colorScheme}`,async({page,browserName})=>{
    test.skip(browserName!=='chromium','Forced-colors emulation is validated in Chromium')
    await page.emulateMedia({forcedColors:'active',colorScheme})
    await open(page,{theme,width:960})
    const system=await page.evaluate(()=>{
      const sample=document.createElement('span')
      sample.style.cssText='forced-color-adjust:none;background:Canvas;color:CanvasText'
      document.body.append(sample)
      const style=getComputedStyle(sample),result={canvas:style.backgroundColor,text:style.color}
      sample.remove();return result
    })
    expect(system.canvas).toBe(colorScheme==='light'?'rgb(255, 255, 255)':'rgb(0, 0, 0)')
    const bar=part(page,'bar'),search=part(page,'search'),summary=part(page,'dropdown').locator('summary')
    for(const element of [bar,search])await expect(element).toHaveCSS('border-top-color',system.text)
    await activateSummary(page,summary)
    await expect(part(page,'panel')).toHaveCSS('border-top-color',system.text)
    await expect(summary).toBeFocused()
    expect(await summary.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
    await expect(summary).toHaveCSS('outline-style','solid')
    await expect(summary).toHaveCSS('outline-width','2px')
    await activateSummary(page,summary)
    await search.focus()
    await page.keyboard.press('Enter')
    await expect(part(page,'search-dialog')).toHaveCSS('border-top-color',system.text)
    const input=part(page,'search-line').locator('input')
    await expect(input).toBeFocused()
    expect(await input.evaluate(el=>el.matches(':focus-visible'))).toBe(true)
    await expect(input).toHaveCSS('outline-style','solid')
    await page.keyboard.press('Escape')
    await expect(search).toBeFocused()
    await root(page).evaluate(el=>el.style.width='320px')
    const mobile=part(page,'mobile').locator('summary')
    await activateSummary(page,mobile)
    await expect(part(page,'mobile-panel')).toHaveCSS('border-top-color',system.text)
    await insideViewport(part(page,'mobile-panel'))
  })
}
