import {test,expect} from './coverage-fixture.mjs'

const scenarios=[]
for(const dir of ['ltr','rtl'])for(const width of [180,220,288])for(const depth of [2,5])for(const virtual of [false,true])scenarios.push({dir,width,font:32,depth,virtual,selectionMode:'check'})
// Positive controls: ordinary-size check rows and non-check rows.
for(const dir of ['ltr','rtl'])for(const virtual of [false,true]){
  scenarios.push({dir,width:220,font:16,depth:2,virtual,selectionMode:'check'})
  scenarios.push({dir,width:220,font:32,depth:2,virtual,selectionMode:'single'})
}
const state=page=>page.evaluate(()=>window.treeLabelAudit.read())

async function geometry(row){
  return row.evaluate(el=>{
    const rect=node=>{const r=node.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}}
    const tree=el.closest('[role=tree]'),text=el.querySelector('.palm-ui-tree__text'),label=text.firstElementChild,range=document.createRange()
    range.selectNodeContents(label)
    const glyphs=[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}))
    const controls=[...el.querySelectorAll('.palm-ui-tree__check,.palm-ui-tree__icon,.palm-ui-tree__expander,.palm-ui-tree__expander-placeholder')].map(rect)
    return {row:rect(el),tree:rect(tree),text:rect(text),glyphs,controls,focus:el===document.activeElement&&el.matches(':focus-visible'),scrollWidth:tree.scrollWidth,clientWidth:tree.clientWidth}
  })
}
function insideX(box,outer){return box.left>=outer.left-1&&box.right<=outer.right+1}
function verifyLabel(g,scenario){
  expect(g.focus).toBe(true)
  expect(g.text.width,'visible label allocation: '+JSON.stringify(g)).toBeGreaterThan(0)
  expect(g.glyphs.length).toBeGreaterThan(0)
  for(const glyph of g.glyphs){
    expect(glyph.width).toBeGreaterThan(0)
    expect(insideX(glyph,g.row)&&insideX(glyph,g.tree)&&insideX(glyph,g.text),'label glyph must remain inside row, tree and text: '+JSON.stringify(g)).toBe(true)
    if(scenario.virtual)expect(glyph.bottom>g.tree.top&&glyph.top<g.tree.bottom,'focused label glyph overlaps virtual viewport: '+JSON.stringify(g)).toBe(true)
  }
  expect(g.controls).toHaveLength(scenario.selectionMode==='check'?3:2)
  for(const control of g.controls){
    expect(control.width).toBeGreaterThan(0)
    expect(insideX(control,g.row)&&insideX(control,g.tree),'controls remain within row and tree: '+JSON.stringify(g)).toBe(true)
  }
  expect(g.scrollWidth).toBeLessThanOrEqual(g.clientWidth+1)
}

for(const scenario of scenarios)test('TreeView keeps focused nested label and controls visible '+JSON.stringify(scenario),async({page})=>{
  await page.setViewportSize({width:320,height:900})
  await page.goto('/tests/browser/tree-label-layout.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(scenario=>window.mountTreeLabelAudit(scenario),scenario)
  try{
    await page.keyboard.press('Tab');await expect(page.locator('#before')).toBeFocused()
    await page.keyboard.press('Tab');await expect(page.getByRole('treeitem',{name:'G1',exact:true})).toBeFocused()
    for(let i=0;i<scenario.depth;i++)await page.keyboard.press('ArrowDown')
    const alpha=page.getByRole('treeitem',{name:'Alpha',exact:true})
    await expect(alpha).toBeFocused()
    await expect(alpha).toHaveAttribute('aria-level',String(scenario.depth+1))
    await expect.poll(async()=>{const g=await geometry(alpha);return g.row.height>0&&g.focus}).toBe(true)
    // Settle the virtual row measurements before taking the geometry sample.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))))
    verifyLabel(await geometry(alpha),scenario)
    await page.keyboard.press('Space')
    await expect(alpha).toHaveAttribute(scenario.selectionMode==='check'?'aria-checked':'aria-selected','true')
    const expected=scenario.selectionMode==='check'?{checked:['alpha'],selected:[]}:{checked:[],selected:['alpha']}
    expect(await state(page)).toEqual({...expected,changes:[['alpha']]})
    await page.keyboard.press('ArrowDown')
    const beta=page.getByRole('treeitem',{name:'Beta',exact:true});await expect(beta).toBeFocused()
    await page.keyboard.press('Tab');await expect(page.locator('#after')).toBeFocused()
  }finally{await page.evaluate(()=>window.treeLabelAudit.destroy())}
})
