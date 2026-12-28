import {test,expect} from './coverage-fixture.mjs'
test.beforeEach(async({page})=>{await page.goto('/tests/browser/fixture.html');await expect(page.locator('body')).toHaveAttribute('data-ready','true')})
test('tabs update ARIA and skip disabled with roving focus',async({page})=>{
  const first=page.getByRole('tab',{name:'General'}),last=page.getByRole('tab',{name:'History'})
  await expect(first).toHaveAttribute('aria-selected','true');await first.focus();await page.keyboard.press('ArrowRight');await expect(last).toBeFocused();await expect(last).toHaveAttribute('aria-selected','true');await expect(page.locator('#pa')).toBeHidden()
  await page.evaluate(()=>tabs.setValue('a'));await page.getByRole('textbox',{name:'Name'}).focus();await page.evaluate(()=>tabs.setValue('c'));await expect(last).toBeFocused()
  await page.evaluate(()=>{tabs.destroy();tabs.destroy()});await first.click();await expect(last).toHaveAttribute('aria-selected','true')
  await expect(first).toHaveAttribute('aria-selected','false')
  expect(await page.evaluate(()=>tabs.value)).toBe('c')
  await page.evaluate(()=>{window.tabs=mountTabsFixture('c')})
  await first.click();await expect(first).toHaveAttribute('aria-selected','true')
  await expect(last).toHaveAttribute('aria-selected','false')
  expect(await page.evaluate(()=>tabs.value)).toBe('a')
})
test('pagination clamps count and restores keyboard focus',async({page})=>{
  const nav=page.locator('#pagination')
  await expect(nav.getByRole('button',{name:'Page 4',exact:true})).toHaveAttribute('aria-current','page')
  await nav.getByRole('button',{name:'Next',exact:true}).click()
  await expect(nav.getByRole('button',{name:'Page 5',exact:true})).toHaveAttribute('aria-current','page')
  await page.keyboard.press('End');await expect(nav.getByRole('button',{name:'Page 12',exact:true})).toHaveAttribute('aria-current','page')
  await page.evaluate(()=>pagination.setTotal(0));await expect(nav.getByRole('button',{name:'Next'})).toBeDisabled()
  await expect(nav.getByRole('status')).toHaveText('Page 0 of 0')
})
test('tree supports expansion, check state, disabled rows, search and cleanup',async({page})=>{
  const root=page.locator('#tree'),parent=root.getByRole('treeitem',{name:'Parent'}),apple=root.getByRole('treeitem',{name:'Apple'})
  await expect(parent).toHaveAttribute('aria-expanded','true');await parent.focus();await page.keyboard.press('ArrowDown');await expect(apple).toBeFocused()
  const disabled=root.getByRole('treeitem',{name:'Banana',exact:true})
  await expect(disabled).toHaveAttribute('aria-disabled','true')
  await page.keyboard.press('Space');await expect(parent).toHaveAttribute('aria-checked','true');await expect(apple).toHaveAttribute('aria-checked','true')
  await expect(disabled).toHaveAttribute('aria-checked','false')
  expect(await page.evaluate(()=>tree.checked)).toEqual(['a'])
  await disabled.evaluate(el=>el.click())
  expect(await page.evaluate(()=>tree.checked)).toEqual(['a'])
  await expect(apple).toBeFocused()
  await page.keyboard.press('ArrowLeft');await expect(parent).toBeFocused();await page.keyboard.press('ArrowLeft');await expect(apple).toHaveCount(0)
  await page.evaluate(()=>tree.setQuery('apple'));await expect(apple).toBeVisible();await expect(root.getByRole('treeitem',{name:'Other'})).toHaveCount(0)
  await page.evaluate(()=>tree.destroy());await expect(root.getByRole('treeitem')).toHaveCount(0)
})

test('native nav menu positions popovers, switches panels, restores focus and supports inline mode',async({page})=>{
  const products=page.locator('#products'),docs=page.locator('#docs'),panel=page.locator('#products-panel')
  await products.focus();await page.keyboard.press('ArrowDown');await expect(panel).toBeVisible();await expect(page.getByRole('button',{name:'First product'})).toBeFocused()
  await page.keyboard.press('Escape');await expect(products).toBeFocused();await expect(panel).toBeHidden()
  await docs.focus();await page.keyboard.press('ArrowDown');await expect(page.locator('#docs-panel')).toBeVisible()
  await page.locator('#outside').click();await expect(page.locator('#docs-panel')).toBeHidden()
  await page.evaluate(()=>{menu.setMode('inline');menu.setOpen('products')});await expect(panel).toBeVisible()
  await expect(products).toHaveAttribute('aria-expanded','true')
  await page.evaluate(()=>menu.destroy());await expect(panel).toBeHidden();await products.click();await expect(panel).toBeHidden()
})

test('native lazy tree retries errors, reconciles cascade selection, and aborts on destruction',async({page})=>{
  const root=page.getByRole('tree',{name:'Async tree'}),branch=root.getByRole('treeitem',{name:'Lazy branch'})
  await branch.focus();await page.keyboard.press('Space');await expect(branch).toHaveAttribute('aria-checked','true')
  await page.keyboard.press('ArrowRight');await expect(branch).toHaveAttribute('aria-busy','true')
  await expect(root.getByRole('status')).toHaveText('Loading…')
  await page.evaluate(()=>loadRequests[0].reject(new Error('offline')))
  await expect(root.getByRole('button',{name:'Retry'})).toBeVisible()
  await root.getByRole('button',{name:'Retry'}).click();await expect(branch).toHaveAttribute('aria-busy','true')
  await page.evaluate(()=>loadRequests[1].resolve([{id:'child',label:'Loaded child'},{id:'next',label:'Next branch',hasChildren:true}]))
  const child=root.getByRole('treeitem',{name:'Loaded child'})
  await expect(child).toHaveAttribute('aria-checked','true')
  expect(await page.evaluate(()=>asyncTree.checked)).toEqual(['child','next'])
  const next=root.getByRole('treeitem',{name:'Next branch'})
  await next.focus();await page.keyboard.press('ArrowRight');await expect(next).toHaveAttribute('aria-busy','true')
  await page.evaluate(()=>asyncTree.destroy());expect(await page.evaluate(()=>loadRequests[2].signal.aborted)).toBe(true)
  await page.evaluate(async()=>{loadRequests[2].resolve([{id:'late',label:'Late result'}]);await new Promise(resolve=>setTimeout(resolve,0))})
  await expect(root.getByRole('treeitem')).toHaveCount(0)
  expect(await page.evaluate(()=>({visible:asyncTree.visibleCount,requests:loadRequests.length}))).toEqual({visible:0,requests:3})
})

test('native virtual tree mounts a bounded window, reveals distant keyboard targets and retains focus on scroll',async({page})=>{
  const root=page.getByRole('tree',{name:'Virtual tree'}),first=root.getByRole('treeitem',{name:/^Row 0 /}),last=root.getByRole('treeitem',{name:'Row 999',exact:true})
  await expect(first).toBeVisible()
  expect(await root.getByRole('treeitem').count()).toBeLessThan(30)
  await first.focus();await page.keyboard.press('End');await expect(last).toBeFocused()
  expect(await root.getByRole('treeitem').count()).toBeLessThan(30)
  expect(await root.evaluate(el=>el.scrollTop)).toBeGreaterThan(10000)
  await root.evaluate(el=>el.scrollTop=0)
  await expect(first).toBeAttached();await expect(last).toBeFocused()
  await page.keyboard.press('Home');await expect(first).toBeFocused()
  await page.evaluate(()=>virtualTree.setQuery('Row 999'))
  await expect(last).toBeFocused();await expect(root.getByRole('treeitem')).toHaveCount(1)
  await page.evaluate(()=>virtualTree.destroy());await expect(page.locator('#virtual-tree')).not.toHaveAttribute('data-virtual');await expect(page.locator('#virtual-tree [role="treeitem"]')).toHaveCount(0)
})

test('responsive drawer reuses the same navigation DOM and closes through the modal lifecycle',async({page})=>{
  const root=page.locator('#responsive'),trigger=page.locator('#responsive-product'),toggle=page.locator('#mobile-toggle'),drawer=page.locator('#mobile-drawer')
  await expect(toggle).toBeHidden();await trigger.focus();await page.keyboard.press('ArrowDown')
  await expect(page.locator('#responsive-panel')).toBeVisible()
  await page.getByRole('textbox',{name:'Persistent field'}).fill('retained')
  const original=await page.evaluateHandle(()=>({content:responsiveElements.content,trigger:responsiveEntries[0].trigger,input:document.querySelector('#responsive-inner input')}))
  try{
  await page.evaluate(()=>responsiveElements.root.style.width='360px')
  await expect(toggle).toBeVisible();await expect(toggle).toBeFocused()
  await toggle.click();await expect(drawer).toBeVisible();await expect(toggle).toHaveAttribute('aria-expanded','true')
  await expect(trigger).toBeFocused()
  expect(await drawer.evaluate(el=>el.matches(':modal'))).toBe(true)
  await page.keyboard.press('ArrowDown');await expect(page.getByRole('textbox',{name:'Persistent field'})).toHaveValue('retained')
  expect(await page.evaluate(initial=>initial.content===document.querySelector('#drawer-host #mobile-content')&&initial.trigger===document.getElementById('responsive-product')&&initial.input===document.querySelector('#responsive-inner input'),original)).toBe(true)
  await page.keyboard.press('Escape');await expect(page.locator('#responsive-panel')).toBeHidden();await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape');await expect(drawer).toBeHidden();await expect(toggle).toBeFocused()
  expect(await page.evaluate(()=>mobileChanges)).toEqual([true,false])
  await toggle.click();await expect(drawer).toBeVisible()
  await page.evaluate(()=>responsiveElements.root.style.width='800px')
  await expect(drawer).toBeHidden();await expect(toggle).toBeHidden();await expect(trigger).toBeFocused()
  expect(await page.locator('#desktop-host #mobile-content').count()).toBe(1)
  expect(await page.evaluate(initial=>initial.content===document.querySelector('#desktop-host #mobile-content')&&initial.trigger===document.getElementById('responsive-product')&&initial.input===document.querySelector('#responsive-inner input')&&initial.input.value==='retained',original)).toBe(true)
  await page.evaluate(()=>responsive.destroy());await expect(root).not.toHaveAttribute('data-native-mobile')
  expect(await page.evaluate(initial=>initial.content===document.querySelector('#desktop-host #mobile-content'),original)).toBe(true)
  }finally{await original.dispose()}
})
test('inline navigation does not open a dialog and releases its listeners on destroy',async({page})=>{
  await page.evaluate(()=>{responsive.destroy();responsiveElements.root.style.width='360px';window.responsive=mountInline()})
  const toggle=page.locator('#mobile-toggle'),drawer=page.locator('#mobile-drawer'),inline=page.locator('#mobile-inline')
  await toggle.click();await expect(inline).toBeVisible();await expect(drawer).toBeHidden()
  await page.locator('#responsive-product').click();await expect(page.locator('#responsive-panel')).toBeVisible()
  await page.getByRole('button',{name:'Purchase'}).click();await expect(inline).toBeHidden()
  await toggle.click();await expect(inline).toBeVisible();await page.keyboard.press('Escape');await expect(inline).toBeHidden()
  await page.evaluate(()=>responsive.destroy());await expect(page.locator('#desktop-host #mobile-content')).toBeAttached()
})

test('native navigation selects active routes and measures shared indicator against the active trigger',async({page})=>{
  const root=page.locator('#menu'),products=root.locator('#products'),docs=root.locator('#docs'),about=root.locator('#about'),marker=root.locator('#menu-indicator')
  await expect(products).toHaveAttribute('data-active')
  await expect(root.locator('[data-nav-value="details"]')).toHaveAttribute('aria-current','page')
  await expect(marker).toBeVisible()
  expect(await marker.evaluate(el=>parseFloat(el.style.getPropertyValue('--palm-nav-width')))).toBeGreaterThan(0)
  await page.evaluate(()=>menu.setCurrentPath('#about'))
  await expect(about).toHaveAttribute('aria-current','page')
  await expect(products).not.toHaveAttribute('data-active')
  await page.evaluate(()=>{menu.setCurrentPath(undefined);menu.setValue('details')})
  await docs.focus();await page.keyboard.press('ArrowDown');await expect(root.locator('#docs-panel')).toBeVisible()
  await page.getByRole('button',{name:'API',exact:true}).click()
  expect(await page.evaluate(()=>({value:menu.value,active:menu.activeValue,changes:selectionChanges}))).toEqual({value:'api',active:'api',changes:['api']})
  await expect(docs).toHaveAttribute('data-active')
  await page.evaluate(()=>menu.setMode('inline'));await expect(marker).toBeHidden()
})

test('native shared indicator fades without losing geometry and slides from the previous hover',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  const root=page.locator('#menu'),marker=root.locator('#menu-indicator'),about=root.locator('#about'),docs=root.locator('#docs'),outside=page.locator('#outside')
  await root.evaluate(el=>el.style.setProperty('--palm-nav-menu-motion-duration','400ms'))
  await page.evaluate(()=>menu.setValue(null))
  await about.hover()
  await expect(marker).toHaveCSS('opacity','1')
  const geometry=()=>marker.evaluate(el=>['x','y','width','height'].map(key=>el.style.getPropertyValue('--palm-nav-'+key)))
  const previous=await geometry()
  await outside.hover()
  await expect(marker).toHaveCSS('opacity','0')
  await expect(marker).toHaveAttribute('data-indicator-hidden','')
  await expect(marker).not.toHaveAttribute('hidden')
  expect(await geometry()).toEqual(previous)
  expect(await root.locator('[data-active], [aria-current="page"]').count()).toBe(0)
  await marker.evaluate(el=>{
    el.dataset.transitions=''
    el.addEventListener('transitionrun',event=>{el.dataset.transitions+=event.propertyName+' '})
  })
  await docs.hover()
  await expect(marker).toHaveCSS('opacity','1')
  await expect.poll(()=>marker.getAttribute('data-transitions')).toContain('transform')
  await expect.poll(async()=>{const a=await marker.boundingBox(),b=await docs.boundingBox();return a&&b?Math.abs(a.x-b.x)+Math.abs(a.width-b.width):Infinity}).toBeLessThan(1)
  expect(await geometry()).not.toEqual(previous)
  await page.emulateMedia({reducedMotion:'reduce'})
  await outside.hover()
  await expect(marker).toHaveCSS('opacity','0')
  expect(await marker.evaluate(el=>el.getAnimations().length)).toBe(0)
  await page.evaluate(()=>menu.setMode('inline'))
  await expect(marker).toBeHidden()
})

// The fixture mounts its bindings in beforeEach. Set the starting preference
// on the context, before that navigation creates any MediaQueryList objects.
test.describe(()=>{
  test.use({reducedMotion:'no-preference'})
  test('native tabs animate actual content, preserve panel DOM and honor reduced motion',async({page})=>{
    const root=page.locator('#tabs'),first=page.locator('#ta'),last=page.locator('#tc'),panel=page.locator('#pc')
    const motion=await page.evaluateHandle(()=>matchMedia('(prefers-reduced-motion: reduce)'))
    const original=await page.evaluateHandle(()=>({
      first:document.getElementById('pa'),last:document.getElementById('pc'),input:document.querySelector('#pa input'),
    }))
    const owned=()=>root.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.id==='palm-ui-tabs-content').length)
    try{
      expect(await motion.evaluate(query=>query.matches)).toBe(false)
      await root.evaluate(el=>el.style.setProperty('--palm-tabs-motion-duration','60s'))
      await first.focus();await page.keyboard.press('ArrowRight')
      await expect(last).toHaveAttribute('aria-selected','true')
      await expect(last).toBeFocused()
      await expect(panel).toBeVisible()
      await expect(page.locator('#pa')).toBeHidden()
      expect(await page.evaluate(()=>tabs.value)).toBe('c')
      await expect.poll(()=>panel.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.id==='palm-ui-tabs-content'))).toBe(true)
      await expect(panel).toHaveAttribute('data-animating')
      // Hold the real animation so natural completion cannot satisfy the
      // cancellation assertion, even if the browser is busy.
      const animation=await panel.evaluateHandle(el=>{
        const current=el.getAnimations({subtree:true}).find(a=>a.id==='palm-ui-tabs-content')
        if(!current)throw Error('Missing owned content animation')
        current.pause()
        return current
      })
      try{
        await expect.poll(()=>animation.evaluate(a=>a.playState)).toBe('paused')
        await page.emulateMedia({reducedMotion:'reduce'})
        // Observe an existing query, not a fresh one that can update earlier.
        await expect.poll(()=>motion.evaluate(query=>query.matches)).toBe(true)
        await expect.poll(()=>animation.evaluate(a=>a.playState)).toBe('idle')
        await expect.poll(owned).toBe(0)
        await expect(panel).not.toHaveAttribute('data-animating')
        await expect(last).toBeFocused()
        await expect(last).toHaveAttribute('aria-selected','true')
        await expect(panel).toBeVisible()
      }finally{await animation.dispose()}
      await expect(panel.locator('[aria-label="Name"]')).toHaveCount(0)
      await page.evaluate(()=>tabs.setValue('a'))
      await expect(first).toHaveAttribute('aria-selected','true')
      await page.getByRole('textbox',{name:'Name'}).fill('retained')
      for(const value of ['c','a']){
        await page.evaluate(value=>tabs.setValue(value),value)
        await expect(page.locator('#t'+value)).toHaveAttribute('aria-selected','true')
        await expect(page.locator('#p'+value)).toBeVisible()
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        expect(await owned()).toBe(0)
        await expect(root.locator('[data-animating]')).toHaveCount(0)
      }
      await expect(page.getByRole('textbox',{name:'Name'})).toHaveValue('retained')
      expect(await page.evaluate(initial=>initial.first===document.getElementById('pa')&&initial.last===document.getElementById('pc')&&initial.input===document.querySelector('#pa input'),original)).toBe(true)
    }finally{await original.dispose();await motion.dispose()}
  })
})

test('native pagination retains indicator, arrows and live region with an animated counter',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  const nav=page.locator('#pagination'),indicator=nav.locator('.palm-ui-pagination__indicator'),next=nav.getByRole('button',{name:'Next',exact:true}),status=nav.getByRole('status')
  await nav.evaluate(el=>el.style.setProperty('--palm-motion-duration-emphasis','2s'))
  const original=await page.evaluateHandle(()=>{const root=document.getElementById('pagination');return {indicator:root.querySelector('.palm-ui-pagination__indicator'),arrow:root.querySelector('button[aria-label="Next"]'),status:root.querySelector('[role="status"]')}})
  try{
  await next.click()
  await expect(next).toBeFocused()
  expect(await indicator.evaluate((node,initial)=>node===initial.indicator,original)).toBe(true)
  expect(await next.evaluate((node,initial)=>node===initial.arrow,original)).toBe(true)
  expect(await status.evaluate((node,initial)=>node===initial.status,original)).toBe(true)
  await expect(status).toHaveText('Page 5 of 12')
  await expect.poll(()=>nav.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.id==='palm-ui-pagination-digit'))).toBe(true)
  await page.emulateMedia({reducedMotion:'reduce'})
  await expect.poll(()=>nav.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.id==='palm-ui-pagination-digit'))).toBe(false)
  await nav.evaluate(el=>el.style.width='240px')
  await expect(next.locator('svg')).toBeVisible()
  await expect(next.locator('span')).toBeHidden()
  const box=await next.locator('svg').boundingBox();expect(box.width).toBeGreaterThan(0)
  await next.click();await expect(status).toHaveText('Page 6 of 12')
  expect(await indicator.evaluate((node,initial)=>node===initial.indicator,original)).toBe(true)
  expect(await next.evaluate((node,initial)=>node===initial.arrow,original)).toBe(true)
  expect(await status.evaluate((node,initial)=>node===initial.status,original)).toBe(true)
  }finally{await original.dispose()}
})

test('native tree renders rotating disclosure glyph and folder/file icons without exposing them as names',async({page})=>{
  const root=page.locator('#tree'),branch=root.getByRole('treeitem',{name:'Parent',exact:true})
  const expander=branch.locator('.palm-ui-tree__expander svg')
  await expect(expander).toBeVisible()
  expect(await expander.evaluate(el=>getComputedStyle(el).transform)).not.toBe('none')
  await expect(branch.locator('.palm-ui-tree__icon svg')).toBeVisible()
  await expect(root.getByRole('treeitem',{name:'Apple',exact:true}).locator('.palm-ui-tree__icon svg')).toBeVisible()
  await expander.click();await expect(branch).toHaveAttribute('aria-expanded','false')
  await expect.poll(()=>expander.evaluate(el=>getComputedStyle(el).transform)).toBe('none')
})

test('native tree search announces empty results and restores keyboard entry into the tree',async({page})=>{
  const search=page.getByRole('searchbox',{name:'Search tree'}),root=page.locator('#tree'),status=page.locator('#tree-status')
  await expect(search).toHaveAttribute('aria-controls','tree');await expect(status).toBeHidden()
  await search.fill('missing');await expect(status).toHaveText('No matching items');await expect(status).toBeVisible()
  expect(await page.evaluate(()=>tree.visibleCount)).toBe(0)
  await search.fill('Apple')
  await expect(status).toBeHidden()
  await expect(root.getByRole('treeitem',{name:'Apple'})).toBeVisible()
  await page.keyboard.press('ArrowDown');await expect(root.getByRole('treeitem',{name:'Parent'})).toBeFocused()
  await page.evaluate(()=>tree.setQuery('Other'));await expect(search).toHaveValue('Other')
  await expect(root.getByRole('treeitem',{name:'Other'})).toBeFocused()
  await page.evaluate(()=>tree.destroy());await expect(search).not.toHaveAttribute('aria-controls');await expect(status).toBeHidden()
  await search.fill('Apple');await expect(root.locator('[role="treeitem"]')).toHaveCount(0)
})

test('native navigation glyphs use stable outline geometry and remain decorative',async({page})=>{
  const tree=page.locator('#tree'),branch=tree.getByRole('treeitem',{name:'Parent',exact:true})
  const folder=branch.locator('.palm-ui-tree__icon svg')
  await expect(folder).toHaveAttribute('aria-hidden','true')
  await expect(folder.locator('path')).toHaveAttribute('d','M5 19l2.757 -7.351a1 1 0 0 1 .936 -.649h12.307a1 1 0 0 1 .986 1.164l-.996 5.211a2 2 0 0 1 -1.964 1.625h-14.026a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2')
  await branch.locator('.palm-ui-tree__expander').click()
  await expect(folder.locator('path')).toHaveAttribute('d','M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2')
  const gap=page.locator('#pagination .palm-ui-pagination__gap svg')
  await expect(gap.first()).toHaveAttribute('aria-hidden','true')
  await expect(gap.first().locator('path')).toHaveCount(3)
})

test('responsive breakpoint is strict and fractional, and desktop restoration retains sibling order',async({page})=>{
  const root=page.locator('#responsive'),toggle=page.locator('#mobile-toggle')
  await page.evaluate(()=>{
    responsive.destroy()
    const sibling=document.createElement('span')
    sibling.id='desktop-sibling';responsiveElements.desktopHost.append(sibling)
    responsiveElements.root.style.width='600px'
    window.responsive=mountInline()
  })
  await expect(toggle).toBeHidden()
  await root.evaluate(el=>el.style.width='599.5px')
  await expect(toggle).toBeVisible()
  await toggle.click();await expect(page.locator('#mobile-inline')).toBeVisible()
  await root.evaluate(el=>el.style.width='600px')
  await expect(toggle).toBeHidden()
  expect(await page.locator('#desktop-host').evaluate(el=>[...el.children].map(c=>c.id))).toEqual(['mobile-content','desktop-sibling'])
  await root.evaluate(el=>el.style.width='600.5px')
  await expect(toggle).toBeHidden()
})
test('modified native link clicks preserve navigation and do not select or close the active panel',async({page})=>{
  const products=page.locator('#products'),panel=page.locator('#products-panel'),details=panel.locator('[data-nav-value="details"]')
  await products.focus();await page.keyboard.press('ArrowDown');await expect(panel).toBeVisible()
  await page.evaluate(()=>{
    window.modifiedDefault=[]
    document.addEventListener('click',event=>{
      if(event.ctrlKey&&event.target.closest('a[href]')){modifiedDefault.push(event.defaultPrevented);event.preventDefault()}
    })
  })
  await details.dispatchEvent('click',{button:0,ctrlKey:true,bubbles:true,cancelable:true})
  await expect(panel).toBeVisible()
  await page.locator('#about').dispatchEvent('click',{button:0,ctrlKey:true,bubbles:true,cancelable:true})
  await expect(panel).toBeVisible()
  expect(await page.evaluate(()=>({value:menu.value,changes:selectionChanges,defaults:modifiedDefault}))).toEqual({value:'details',changes:[],defaults:[false,false]})
})

test('native tabs reveal the selected control on resize and selection in LTR and RTL',async({page})=>{
  const viewport=page.locator('#tab-scroll'),last=page.locator('#tc'),first=page.locator('#ta'),outside=page.locator('#tree-search')
  const visible=async(tab)=>tab.evaluate(el=>{
    const host=el.closest('.palm-ui-tabs-scroll'),a=host.getBoundingClientRect(),r=el.getBoundingClientRect()
    const scale=a.width/host.offsetWidth,left=a.left+host.clientLeft*scale
    return r.left>=left-1.1&&r.right<=left+host.clientWidth*scale+1.1
  })
  for(const direction of ['ltr','rtl']){
    // Each selection-reveal scenario starts outside the tablist.
    await outside.focus();await expect(outside).toBeFocused()
    await page.evaluate(dir=>{
      const root=document.getElementById('tabs')
      root.dir=dir;root.style.width='600px'
      tabs.setValue('c')
    },direction)
    await expect.poll(()=>visible(last)).toBe(true)
    await page.evaluate(()=>{
      const root=document.getElementById('tabs'),a=document.getElementById('ta'),c=document.getElementById('tc')
      root.style.width=(Math.max(a.offsetWidth,c.offsetWidth)+8)+'px'
    })
    await expect.poll(()=>visible(last)).toBe(true)
    await expect.poll(()=>viewport.evaluate(el=>Math.abs(el.scrollLeft))).toBeGreaterThan(1)
    await page.evaluate(()=>tabs.setValue('a'))
    await expect.poll(()=>visible(first)).toBe(true)
    await expect.poll(()=>viewport.evaluate(el=>Math.abs(el.scrollLeft))).toBeLessThanOrEqual(1)
    await first.focus();await page.keyboard.press('End')
    await expect(last).toBeFocused();await expect.poll(()=>visible(last)).toBe(true)
    await page.evaluate(async()=>{tabs.setValue('a');for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))})
    await expect(first).toHaveAttribute('aria-selected','true')
    await expect(last).toBeFocused();await expect.poll(()=>visible(last)).toBe(true)
    await outside.focus();await expect(outside).toBeFocused()
  }
  await page.evaluate(()=>{
    tabs.destroy()
    document.querySelector('#tablist .palm-ui-tabs__indicator').remove()
    window.tabs=mountTabsFixture('a')
    tabs.setValue('c')
  })
  await expect.poll(()=>visible(last)).toBe(true)
})

test('invalid custom motion tokens cannot interrupt tab and pagination state updates',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  const errors=[];page.on('pageerror',error=>errors.push(error.message))
  await page.evaluate(()=>{
    const tabs=document.getElementById('tabs'),nav=document.getElementById('pagination')
    tabs.style.setProperty('--palm-tabs-motion-duration','2s')
    tabs.style.setProperty('--palm-tabs-motion-easing','invalid-easing')
    nav.style.setProperty('--palm-motion-duration-emphasis','2s')
    nav.style.setProperty('--palm-motion-easing-standard','invalid-easing')
  })
  const first=page.getByRole('tab',{name:'General'}),last=page.getByRole('tab',{name:'History'})
  await first.focus();await first.press('ArrowRight')
  await expect(last).toHaveAttribute('aria-selected','true');await expect(last).toBeFocused()
  await expect(page.locator('#pc')).not.toHaveAttribute('data-animating')
  const nav=page.locator('#pagination')
  await nav.getByRole('button',{name:'Next',exact:true}).click()
  await expect(nav.getByRole('status')).toHaveText('Page 5 of 12')
  await expect(nav.locator('.palm-ui-pagination__digits')).toHaveText('5')
  await expect(nav.getByRole('button',{name:'Page 5',exact:true})).toHaveAttribute('aria-current','page')
  expect(errors).toEqual([])
})

test('native tree check updates keep the focused node and untouched rows',async({page})=>{
 const root=page.locator('#tree'),parent=root.getByRole('treeitem',{name:'Parent',exact:true}),other=root.getByRole('treeitem',{name:'Other',exact:true})
 await parent.focus()
 const original=await page.evaluateHandle(()=>({parent:document.querySelector('#tree [data-tree-key="p"]'),other:document.querySelector('#tree [data-tree-key="o"]')}))
 try{
  const retained=()=>page.evaluate(initial=>initial.parent===document.querySelector('#tree [data-tree-key="p"]')&&initial.other===document.querySelector('#tree [data-tree-key="o"]'),original)
  await page.keyboard.press('Space')
  await expect(parent).toBeFocused()
  await expect(parent).toHaveAttribute('aria-checked','true')
  expect(await retained()).toBe(true)
  await page.evaluate(()=>tree.setChecked([]))
  await expect(parent).toHaveAttribute('aria-checked','false')
  expect(await retained()).toBe(true)
  await expect(parent).toBeFocused()
 }finally{await original.dispose()}
})

test('native tree structural updates retain unrelated rows',async({page})=>{
 const root=page.locator('#tree'),parent=root.getByRole('treeitem',{name:'Parent',exact:true}),other=root.getByRole('treeitem',{name:'Other',exact:true})
 await page.evaluate(()=>tree.setExpanded([]))
 await expect(parent).toHaveAttribute('aria-expanded','false')
 const original=await other.elementHandle()
 try{
  await parent.focus();await page.keyboard.press('ArrowRight')
  await expect(parent).toHaveAttribute('aria-expanded','true')
  await expect(root.getByRole('treeitem',{name:'Apple',exact:true})).toBeVisible()
  expect(await other.evaluate((node,initial)=>node===initial,original)).toBe(true)
  await expect(parent).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(parent).toHaveAttribute('aria-expanded','false')
  await expect(root.getByRole('treeitem',{name:'Apple',exact:true})).toHaveCount(0)
  expect(await other.evaluate((node,initial)=>node===initial,original)).toBe(true)
  await expect(parent).toBeFocused()
 }finally{await original.dispose()}
})

for (const mode of ['open','closed']) {
 test('tabs, pagination and tree preserve focus in '+mode+' nested shadow roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountTabs,mountPagination,mountTreeView}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.prepend(outer);
   const inner=document.createElement('div');outer.attachShadow({mode:'closed'}).append(inner);
   const root=inner.attachShadow({mode});
   const tabsRoot=document.createElement('div'),tablist=document.createElement('div');
   const a=document.createElement('button'),b=document.createElement('button'),pa=document.createElement('div'),pb=document.createElement('div'),input=document.createElement('input');
   a.id='shadow-a';b.id='shadow-b';pa.id='shadow-pa';pb.id='shadow-pb';a.textContent='A';b.textContent='B';
   tablist.append(a,b);pa.append(input);tabsRoot.append(tablist,pa,pb);
   const pageRoot=document.createElement('nav'),treeRoot=document.createElement('div');root.append(tabsRoot,pageRoot,treeRoot);
   const tabs=mountTabs(tabsRoot,tablist,[{value:'a',tab:a,panel:pa},{value:'b',tab:b,panel:pb}],{value:'a',animateContent:false});
   const pagination=mountPagination(pageRoot,{total:12,page:4,animated:false});
   const tree=mountTreeView(treeRoot,{nodes:[{id:'p',label:'Parent',children:[{id:'c',label:'Child'}]}],expanded:['p']});
   try{
    input.focus();tabs.setValue('b');const tabFocus=root.activeElement===b;
    pageRoot.querySelector('[aria-label="Page 4"]').focus();pagination.setPage(12);
    const pageFocus=root.activeElement?.getAttribute('aria-current')==='page';
    const rows=[...treeRoot.querySelectorAll('[role=treeitem]')];rows[1].focus();tree.setExpanded([]);
    const treeFocus=root.activeElement?.getAttribute('role')==='treeitem'&&root.activeElement?.textContent.includes('Parent');
    return {tabFocus,pageFocus,treeFocus};
   }finally{tabs.destroy();pagination.destroy();tree.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({tabFocus:true,pageFocus:true,treeFocus:true});
 });
}

test('native large tree bounds rendering and navigates to empty, distant and filtered keys',async({page})=>{
 const result=await page.evaluate(async()=>{
  const {mountTreeView}=await import('/dist/index.js');
  const root=document.createElement('div');root.style.cssText='position:fixed;left:20px;top:20px;width:280px';document.body.append(root);
  const nodes=Array.from({length:10000},(_,i)=>({id:i?'r-'+i:'',label:'Scale '+i,disabled:i===9998,description:i%8===0?'Wrapped description for variable height measurements':undefined}));
  const started=performance.now(),tree=mountTreeView(root,{nodes,label:'Scale tree',virtual:{height:240}}),mountMs=performance.now()-started;
  const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const count=()=>root.querySelectorAll('[role=treeitem]').length;
  const key=name=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true}));
  try{
   await frames();const initial=count(),first=root.querySelector('[data-tree-key=""]');
   first.focus();key('End');await frames();const end=document.activeElement.dataset.treeKey,atEnd=count(),scroll=root.scrollTop;
   key('ArrowUp');await frames();const previous=document.activeElement.dataset.treeKey;
   root.scrollTop=0;await frames();const retained=document.activeElement.dataset.treeKey==='r-9997',pinned=count();
   key('Home');await frames();const home=document.activeElement===first||document.activeElement.dataset.treeKey==='';
   tree.setQuery('Scale 9999');await frames();const filtered=document.activeElement.dataset.treeKey==='r-9999'&&count()===1&&tree.visibleCount===1;
   tree.destroy();return {mountMs,initial,atEnd,pinned,scroll,end,previous,retained,home,filtered,clean:root.childElementCount===0};
  }finally{tree.destroy();root.remove();}
 });
 console.log('TREE_SCALE '+JSON.stringify(result));
 expect(result).toMatchObject({end:'r-9999',previous:'r-9997',retained:true,home:true,filtered:true,clean:true});
 expect(result.scroll).toBeGreaterThan(100000);
 for(const key of ['initial','atEnd','pinned'])expect(result[key],key).toBeLessThan(60);
});

for (const mode of ['open','closed']) {
 test('detached responsive navigation can mount before insertion in '+mode+' roots',async({page})=>{
  const result=await page.evaluate(async mode=>{
   const {mountResponsiveNavMenu}=await import('/dist/index.js');
   const outer=document.createElement('div');document.body.prepend(outer);const tree=outer.attachShadow({mode});
   const root=document.createElement('nav'),desktopHost=document.createElement('div'),content=document.createElement('div'),toggle=document.createElement('button'),inlineHost=document.createElement('div');
   const trigger=document.createElement('button'),panel=document.createElement('div'),body=document.createElement('div'),action=document.createElement('button'),outside=document.createElement('button');
   root.style.width='280px';inlineHost.id='inline';trigger.id='nav-trigger';panel.id='nav-panel';toggle.textContent='Menu';trigger.textContent='Section';action.textContent='Action';outside.textContent='Other';
   body.append(action);panel.append(body);content.append(trigger,panel);desktopHost.append(content);root.append(desktopHost,toggle,inlineHost);
   const binding=mountResponsiveNavMenu({root,desktopHost,content,toggle,inlineHost},[{value:'section',trigger,panel,content:body}],{mobileMode:'inline',mobileBreakpoint:600});
   try{
    const detached=!root.isConnected;
    tree.append(root,outside);binding.refresh();toggle.click();trigger.click();
    const opened=binding.mobile&&binding.mobileOpen&&binding.open==='section';
    action.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
    const internal=binding.mobileOpen&&binding.open==='section';
    outside.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,composed:true}));
    const closed=!binding.mobileOpen&&binding.open===null;
    toggle.click();trigger.click();binding.destroy();
    return {detached,opened,internal,closed,restored:content.parentElement===desktopHost};
   }finally{binding.destroy();outer.remove();}
  },mode);
  expect(result).toEqual({detached:true,opened:true,internal:true,closed:true,restored:true});
 });
}

for(const mode of ['document','open','closed']){
 for(const action of ['filter','collapse','selection','normal','destroy']){
  test('native tree activation respects synchronous focus-driven '+action+' in '+mode,async({page})=>{
   const errors=[];page.on('pageerror',error=>errors.push(error.message))
   const result=await page.evaluate(async({mode,action})=>{
    const {mountTreeView}=await import('/dist/index.js')
    const outer=document.createElement('div');document.body.append(outer)
    const tree=mode==='document'?outer:outer.attachShadow({mode}),host=document.createElement('div');tree.append(host)
    const events=[]
    const binding=mountTreeView(host,{nodes:[{id:'p',label:'Parent',children:[{id:'c',label:'Child'}]},{id:'o',label:'Other'}],
     expanded:['p'],selectionMode:'single',onSelectedChange:keys=>events.push(['selection',keys]),onActivate:node=>events.push(['activate',node.id])})
    try{
     const child=host.querySelector('[data-tree-key="c"]')
     let entered=false
     child.addEventListener('focus',()=>{
      entered=true
      if(action==='filter')binding.setQuery('Other')
      if(action==='collapse')binding.setExpanded([])
      if(action==='selection')binding.setSelected(['o'])
      if(action==='destroy')binding.destroy()
     },{once:true})
     child.click()
     return {entered,selected:binding.selected,events,
      visible:[...host.querySelectorAll('[data-tree-key]')].map(element=>element.dataset.treeKey),
      active:host.getRootNode().activeElement?.getAttribute('data-tree-key')??null}
    }finally{binding.destroy();outer.remove()}
   },{mode,action})
   expect(result).toEqual({entered:true,
    selected:action==='normal'?['c']:action==='selection'?['o']:[],
    events:action==='normal'?[['selection',['c']],['activate','c']]:[],
    visible:action==='filter'?['o']:action==='collapse'?['p','o']:action==='destroy'?[]:['p','c','o'],
    active:action==='filter'?'o':action==='collapse'?'p':action==='destroy'?null:'c'})
   expect(errors).toEqual([])
  })
 }
}
