import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed'])
for(const virtual of [false,true])
for(const action of ['ordinary','collapse','query','uncheck','destroy','remount','focus']){
  test('tree loaded cascade respects '+action+' during DOM replacement in '+mode+' virtual='+virtual,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.evaluate(()=>{
      window.treeWindowErrors=[]
      window.addEventListener('error',event=>window.treeWindowErrors.push(event.message))
    })
    const result=await page.evaluate(async({mode,virtual,action})=>{
      const {mountTreeView}=await import('/dist/index.js')
      const {onTreeRowRetirement}=await import('/tests/browser/tree-row-retirement.mjs')
      const shell=document.createElement('section'),outside=document.createElement('button')
      outside.textContent='External action';document.body.append(shell,outside)
      let scope=shell
      if(mode!=='document'){
        const shadow=shell.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('div'),style=document.createElement('style')
      root.style.width='400px'
      style.textContent='[role=treeitem]{display:block;height:56px;box-sizing:border-box}[data-virtual]{overflow:auto;display:block}[data-virtual] .palm-ui-tree__window{position:relative;display:block}[data-virtual] .palm-ui-tree__item{position:absolute;inset-inline:0;min-height:56px}'
      scope.append(style,root)
      const requests=[],changes=[],loadErrors=[]
      let replacement,disarm,calls=0
      const binding=mountTreeView(root,{
        nodes:[{id:'a',label:'Branch A',hasChildren:true},{id:'b',label:'Branch B',hasChildren:true}],
        selectionMode:'check',expanded:['a','b'],checked:['a','b'],
        ...(virtual?{virtual:{height:240}}:{}),
        loadChildren:(node,{signal})=>new Promise((resolve,reject)=>requests.push({id:node.id,signal,resolve,reject})),
        onCheckedChange:keys=>changes.push([...keys].sort()),
        onLoadError:(node,error)=>loadErrors.push([node.id,String(error)])
      })
      const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const read=()=>({
        checked:[...(replacement||binding).checked].sort(),
        expanded:[...(replacement||binding).expanded].sort(),
        visible:(replacement||binding).visibleCount,
        rows:[...root.querySelectorAll('[role=treeitem]')].map(e=>[e.dataset.treeKey,e.getAttribute('aria-checked'),e.getAttribute('aria-expanded'),e.getAttribute('aria-busy')]),
        calls,changes:changes.map(keys=>[...keys]),loadErrors:[...loadErrors],
        focus:document.activeElement===outside?'outside':root.getRootNode().activeElement?.dataset.treeKey||null
      })
      try{
        await settle()
        if(requests.length!==2)throw Error('Both initial requests must be pending')
        const initial=root.querySelector('[data-tree-key="a"]')
        initial.focus()
        if(root.getRootNode().activeElement!==initial)throw Error('Initial focus was not established')
        const before=read()
        if(action!=='ordinary')disarm=onTreeRowRetirement(initial,()=>{
          calls++
          if(action==='collapse')binding.setExpanded(['b'])
          if(action==='query')binding.setQuery('branch b')
          if(action==='uncheck')binding.setChecked(['b'])
          if(action==='destroy')binding.destroy()
          if(action==='focus')outside.focus()
          if(action==='remount'){
            binding.destroy()
            replacement=mountTreeView(root,{nodes:[{id:'new',label:'New'}],selectionMode:'check',checked:['new']})
          }
        })
        requests.find(r=>r.id==='a').resolve([{id:'child',label:'Child'}])
        await settle()
        const first=read(),signals=requests.map(r=>[r.id,r.signal.aborted])
        if(['destroy','remount'].includes(action)){
          // A provider ignoring abort must not touch the retired presentation.
          requests.find(r=>r.id==='b').resolve([{id:'late',label:'Late'}])
          await settle()
          return {before,first,signals,late:read(),requests:requests.map(r=>r.id)}
        }
        requests.find(r=>r.id==='b').resolve([{id:'b-child',label:'B child'}])
        await settle()
        const second=read()
        binding.setQuery('');binding.setExpanded(['a','b'])
        await settle()
        return {before,first,second,revealed:read(),signals,requests:requests.map(r=>r.id)}
      }finally{disarm?.();replacement?.destroy();binding.destroy();shell.remove();outside.remove()}
    },{mode,virtual,action})
    const branch=(id,checked='true',expanded='true',busy=null)=>[id,checked,expanded,busy]
    const leaf=(id,checked='true')=>[id,checked,null,null]
    expect(result.before).toEqual({checked:['a','b'],expanded:['a','b'],visible:2,
      rows:[branch('a','true','true','true'),branch('b','true','true','true')],
      calls:0,changes:[],loadErrors:[],focus:'a'})
    const retired=['destroy','remount'].includes(action)
    const unchecked=action==='uncheck',checked=unchecked?'false':'true'
    const firstChanges=unchecked||retired?[]:[['b','child']]
    const ordinary=[branch('a',checked),leaf('child',checked),branch('b','true','true','true')]
    const firstRows=action==='collapse'?[branch('a','true','false'),branch('b','true','true','true')]:
      action==='query'?[branch('b','true','false','true')]:action==='destroy'?[]:action==='remount'?[leaf('new')]:ordinary
    expect(result.first).toEqual({
      checked:action==='remount'?['new']:unchecked?['b']:['b','child'],
      expanded:action==='remount'?[]:action==='collapse'?['b']:['a','b'],
      visible:firstRows.length,rows:firstRows,calls:action==='ordinary'?0:1,changes:firstChanges,loadErrors:[],
      focus:retired?null:action==='focus'?'outside':action==='query'?'b':'a'
    })
    expect(result.signals).toEqual([['a',false],['b',retired]])
    expect(result.requests).toEqual(['a','b'])
    if(retired)expect(result.late).toEqual(result.first)
    else{
      const keys=unchecked?['b-child']:['b-child','child'],changes=[...firstChanges,keys]
      expect(result.second).toMatchObject({checked:keys,changes,loadErrors:[]})
      expect(result.revealed).toMatchObject({checked:keys,expanded:['a','b'],visible:4,
        rows:[branch('a',checked),leaf('child',checked),branch('b'),leaf('b-child')],changes,loadErrors:[]})
      if(action==='focus')expect(result.revealed.focus).toBe('outside')
    }
    expect(errors).toEqual([])
    expect(await page.evaluate(()=>window.treeWindowErrors)).toEqual([])
  })
}
