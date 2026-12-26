import { test, expect } from './coverage-fixture.mjs'

async function install({mode,virtual,initial}){
  const {mountTreeView}=await import('/dist/tree-binding.js')
  const host=document.createElement('div')
  host.className='palm-ui-tree';host.style.width='400px'
  if(virtual)host.style.height='320px'
  document.body.append(host)
  const changes=[],activated=[]
  const binding=mountTreeView(host,{
    nodes:[
      {id:'a',label:'Alpha'},{id:'b',label:'Beta'},
      {id:'parent',label:'Parent',children:[{id:'hidden',label:'Hidden child'}]},
      {id:'disabled',label:'Disabled',disabled:true},
    ],
    ...(mode==='default'?{}:{selectionMode:mode}),
    ...(virtual?{virtual:{height:320,estimatedRowHeight:56}}:{}),
    selected:initial,onSelectedChange:keys=>changes.push([...keys]),onActivate:node=>activated.push(node.id),
  })
  window.cardinality={
    read:()=>({selected:[...binding.selected],changes:[...changes],activated:[...activated],
      multiple:host.getAttribute('aria-multiselectable'),
      rows:Object.fromEntries([...host.querySelectorAll('[role=treeitem]')].map(row=>[row.dataset.treeKey,row.getAttribute('aria-selected')]))}),
    select:keys=>binding.setSelected(keys),
    expand:()=>binding.setExpanded(['parent']),
    focus:key=>host.querySelector('[data-tree-key="'+key+'"]').focus(),
    destroy:()=>binding.destroy()
  }
}
async function setup(page,options){
  await page.goto('/tests/browser/tree-empty-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(install,options)
  return ()=>page.evaluate(()=>cardinality.read())
}
const onlyA={a:'true',b:'false',parent:'false',disabled:'false'}
const onlyB={a:'false',b:'true',parent:'false',disabled:'false'}
const both={a:'true',b:'true',parent:'false',disabled:'false'}
const empty={a:'false',b:'false',parent:'false',disabled:'false'}
for(const mode of ['default','single','multiple'])for(const virtual of [false,true]){
  const multi=mode==='multiple',multiple=multi?'true':null
  test(`TreeView programmatic selection cardinality: ${mode}, virtual=${virtual}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const read=await setup(page,{mode,virtual,initial:['unknown','b','b','a']})
    try{
      expect(await read()).toEqual({selected:multi?['b','a']:['b'],rows:multi?both:onlyB,multiple,changes:[],activated:[]})
      await page.evaluate(()=>cardinality.select(['a','b','unknown','a']))
      expect(await read()).toEqual({selected:multi?['a','b']:['a'],rows:multi?both:onlyA,multiple,changes:[],activated:[]})
      await page.evaluate(()=>cardinality.select(['unknown']))
      expect(await read()).toEqual({selected:[],rows:empty,multiple,changes:[],activated:[]})
      await page.evaluate(()=>cardinality.select(['b']))
      expect(await read()).toEqual({selected:['b'],rows:onlyB,multiple,changes:[],activated:[]})
      await page.evaluate(()=>cardinality.focus('a'))
      await page.keyboard.press('Enter')
      expect(await read()).toEqual({selected:multi?['b','a']:['a'],rows:multi?both:onlyA,multiple,changes:[multi?['b','a']:['a']],activated:['a']})
      await page.evaluate(()=>cardinality.select(['b','a','unknown']))
      expect(await read()).toEqual({selected:multi?['b','a']:['b'],rows:multi?both:onlyB,multiple,changes:[multi?['b','a']:['a']],activated:['a']})
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>cardinality.destroy())}
  })
  test(`TreeView resolves known collapsed and disabled IDs, not just visible enabled IDs: ${mode}, virtual=${virtual}`,async({page})=>{
    const read=await setup(page,{mode,virtual,initial:['unknown','hidden','a']})
    try{
      expect(await read()).toMatchObject({selected:multi?['hidden','a']:['hidden'],rows:multi?onlyA:empty,changes:[]})
      await page.evaluate(()=>cardinality.expand())
      expect(await read()).toMatchObject({selected:multi?['hidden','a']:['hidden'],rows:{...(multi?onlyA:empty),hidden:'true'},changes:[]})
      await page.evaluate(()=>cardinality.select(['unknown','disabled','b']))
      expect(await read()).toMatchObject({selected:multi?['disabled','b']:['disabled'],rows:{...(multi?onlyB:empty),disabled:'true',hidden:'false'},changes:[]})
      await page.evaluate(()=>cardinality.select([]))
      expect(await read()).toMatchObject({selected:[],rows:{...empty,hidden:'false'},changes:[]})
    }finally{await page.evaluate(()=>cardinality.destroy())}
  })
}
for(const mode of ['none','check']){
  test(`TreeView leaves the independent selected model unchanged in ${mode}`,async({page})=>{
    const read=await setup(page,{mode,virtual:false,initial:['b','a','unknown']})
    expect(await read()).toMatchObject({selected:['b','a'],rows:{a:null,b:null,parent:null,disabled:null},changes:[]})
    await page.evaluate(()=>cardinality.select(['a','b','unknown','a']))
    expect(await read()).toMatchObject({selected:['a','b'],rows:{a:null,b:null,parent:null,disabled:null},changes:[]})
  })
}
