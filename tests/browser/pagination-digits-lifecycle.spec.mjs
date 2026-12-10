import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(async()=>{
    const {createPaginationDigits}=await import('/dist/index.js')
    const root=document.createElement('span'),external=document.createElement('span')
    root.style.setProperty('--palm-motion-duration-emphasis','10s')
    root.style.setProperty('--palm-motion-easing-standard','linear')
    root.textContent='Server-rendered counter'
    external.textContent='Independent animation'
    document.body.append(root,external)
    let motion=createPaginationDigits(root)
    const unrelated=external.animate([{opacity:1},{opacity:.5}],{duration:100000})
    const owned=()=>root.getAnimations({subtree:true}).filter(animation=>animation.id==='palm-ui-pagination-digit')
    const read=()=>({
      current:[...root.querySelectorAll('[data-pagination-digit]')].map(el=>el.textContent).join(''),
      text:root.textContent,wrappers:root.children.length,
      children:root.querySelectorAll('.palm-ui-pagination__digit>span').length,
      running:owned().filter(animation=>animation.pending||animation.playState==='running').length,
      independent:unrelated.pending||unrelated.playState==='running',
    })
    window.digitAudit={
      read,update:(value,animated=true)=>motion.update(value,animated),
      async finish(){
        for(const animation of owned())animation.finish()
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      },
      direction:()=>owned().filter(animation=>animation.effect.target.hasAttribute('data-pagination-digit'))
        .map(animation=>animation.effect.getKeyframes().map(frame=>frame.transform)),
      rapid(){
        for(let index=0;index<100;index++){
          const value=(index*7919)%100000
          motion.update(value,true)
          const state=read(),text=String(value)
          if(state.current!==text||state.wrappers!==text.length||state.children>2*text.length||state.running>2*text.length)
            throw Error('Unbounded or incorrect digit state at update '+index+': '+JSON.stringify(state))
        }
        return read()
      },
      duration:value=>root.style.setProperty('--palm-motion-duration-emphasis',value),
      easing:value=>root.style.setProperty('--palm-motion-easing-standard',value),
      retire:()=>motion.destroy(),
      remount:()=>{motion=createPaginationDigits(root)},
      destroy(){motion.destroy();unrelated.cancel();root.remove();external.remove();delete window.digitAudit}
    }
  })
})

test.afterEach(async({page})=>{await page.evaluate(()=>window.digitAudit?.destroy())})

const read=page=>page.evaluate(()=>window.digitAudit.read())
const update=(page,value,animated=true)=>page.evaluate(([value,animated])=>window.digitAudit.update(value,animated),[value,animated])
async function settled(page,value){
  const text=String(value)
  await expect.poll(()=>read(page)).toEqual({
    current:text,text,wrappers:text.length,children:text.length,running:0,independent:true
  })
}
async function bounded(page,value){
  const text=String(value),state=await read(page)
  expect(state.current).toBe(text)
  expect(state.wrappers).toBe(text.length)
  expect(state.children).toBeLessThanOrEqual(2*text.length)
  expect(state.running).toBeLessThanOrEqual(2*text.length)
  expect(state.independent).toBe(true)
}

test('counter settles and retains direction and bounded DOM during interrupted updates',async({page})=>{
  await update(page,9);await settled(page,9)
  await update(page,10);await bounded(page,10)
  expect((await read(page)).running).toBeGreaterThan(0)
  await page.evaluate(()=>window.digitAudit.finish());await settled(page,10)
  await update(page,99);await bounded(page,99)
  let frames=await page.evaluate(()=>window.digitAudit.direction())
  expect(frames.length).toBeGreaterThan(0)
  for(const frame of frames){expect(frame[0]).toContain('100%');expect(frame.at(-1)).toMatch(/translateY\(0/)}
  await update(page,12);await bounded(page,12)
  frames=await page.evaluate(()=>window.digitAudit.direction())
  expect(frames.length).toBeGreaterThan(0)
  for(const frame of frames)expect(frame[0]).toContain('-100%')
  await update(page,3);await bounded(page,3)
  await update(page,Number.MAX_SAFE_INTEGER);await bounded(page,Number.MAX_SAFE_INTEGER)
  await update(page,0);await bounded(page,0)
  const last=await page.evaluate(()=>window.digitAudit.rapid())
  expect(last.current).toBe(String((99*7919)%100000))
  await page.evaluate(()=>window.digitAudit.finish())
  await settled(page,(99*7919)%100000)
})

test('counter cancels outstanding motion when animation policy changes',async({page})=>{
  await update(page,777);await settled(page,777)
  await update(page,778);expect((await read(page)).running).toBeGreaterThan(0)
  await update(page,778,false);await settled(page,778)
  await update(page,779);expect((await read(page)).running).toBeGreaterThan(0)
  await page.emulateMedia({reducedMotion:'reduce'});await settled(page,779)
  await update(page,3);await settled(page,3)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await expect.poll(()=>page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false)
  await update(page,4);expect((await read(page)).running).toBeGreaterThan(0)
  await update(page,5,false);await settled(page,5)
  await page.evaluate(()=>window.digitAudit.duration('garbage'))
  await update(page,6);await settled(page,6)
  await page.evaluate(()=>{window.digitAudit.duration('10s');window.digitAudit.easing('invalid-easing')})
  await update(page,7);await settled(page,7)
})

test('counter destruction cancels only owned animations and supports clean remount',async({page})=>{
  await update(page,7);await settled(page,7)
  await update(page,8);expect((await read(page)).running).toBeGreaterThan(0)
  await page.evaluate(()=>window.digitAudit.retire());await settled(page,8)
  await update(page,9);await settled(page,8)
  await page.evaluate(()=>window.digitAudit.retire());await settled(page,8)
  await page.evaluate(()=>window.digitAudit.remount())
  await update(page,20);await settled(page,20)
})
