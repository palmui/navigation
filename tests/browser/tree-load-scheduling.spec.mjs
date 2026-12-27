import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed'])
for(const virtual of [false,true])
for(const origin of ['retirement','provider'])
for(const action of ['ordinary','collapse-b','collapse-all','query','switch','select','destroy','remount']){
  test('tree schedules current expanded branches after '+origin+' '+action+' in '+mode+' virtual='+virtual,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.evaluate(()=>{
      window.treeWindowErrors=[]
      window.addEventListener('error',event=>window.treeWindowErrors.push(event.message))
    })
    const result=await page.evaluate(async({mode,virtual,origin,action})=>{
      const {mountTreeView}=await import('/dist/index.js')
      const {onTreeRowRetirement}=await import('/tests/browser/tree-row-retirement.mjs')
      const shell=document.createElement('section')
      document.body.append(shell)
      let scope=shell
      if(mode!=='document'){
        const shadow=shell.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('div'),style=document.createElement('style')
      root.style.width='400px'
      style.textContent='[role=treeitem]{display:block;height:56px;box-sizing:border-box}[data-virtual]{overflow:auto;display:block}[data-virtual] .palm-ui-tree__window{position:relative;display:block}[data-virtual] .palm-ui-tree__item{position:absolute;inset-inline:0;min-height:56px}'
      scope.append(style,root)
      const nodes=['a','b','c'].map(id=>({id,label:'Branch '+id.toUpperCase(),hasChildren:true}))
      const requests=[],loadErrors=[],changes=[]
      let binding,replacement,disarm,calls=0
      function react(){
        calls++
        if(action==='collapse-b')binding.setExpanded(['a'])
        if(action==='collapse-all')binding.setExpanded([])
        if(action==='query')binding.setQuery('branch b')
        if(action==='switch')binding.setExpanded(['a','c'])
        if(action==='select')binding.setSelected(['c'])
        if(action==='destroy'||action==='remount'){
          binding.destroy()
          if(action==='remount')replacement=mountTreeView(root,{nodes:[{id:'new',label:'New'}]})
        }
      }
      binding=mountTreeView(root,{
        nodes,expanded:['a','b'],...(virtual?{virtual:{height:240}}:{}),
        loadChildren:(node,{signal})=>new Promise((resolve,reject)=>{
          requests.push({id:node.id,signal,resolve,reject})
          if(origin==='provider'&&node.id==='a'&&!calls&&action!=='ordinary')react()
        }),
        onExpandedChange:keys=>changes.push([...keys]),
        onLoadError:(node,error)=>loadErrors.push([node.id,String(error)])
      })
      const settle=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      const read=()=>({
        requests:requests.map(r=>r.id),signals:requests.map(r=>r.signal.aborted),
        expanded:[...(replacement||binding).expanded].sort(),
        selected:[...(replacement||binding).selected],
        rows:[...root.querySelectorAll('[role=treeitem]')].map(e=>[
          e.dataset.treeKey,e.getAttribute('aria-expanded'),e.getAttribute('aria-busy')
        ]),
        calls,loadErrors:[...loadErrors],changes:[...changes]
      })
      try{
        const initial=root.querySelector('[data-tree-key="a"]')
        initial.focus()
        if(root.getRootNode().activeElement!==initial)throw Error('Initial focus was not established')
        if(origin==='retirement'&&action!=='ordinary')disarm=onTreeRowRetirement(initial,react)
        await settle()
        const first=read()
        if(['destroy','remount'].includes(action)){
          for(const request of requests)request.resolve([{id:request.id+'-late',label:'Late'}])
          await settle()
          return {first,final:read()}
        }
        binding.setQuery('');binding.setExpanded(['a','b','c'])
        await settle()
        const resumed=read()
        for(const request of requests)request.resolve([{id:request.id+'-child',label:'Child '+request.id.toUpperCase()}])
        await settle()
        return {first,resumed,final:read()}
      }finally{disarm?.();replacement?.destroy();binding.destroy();shell.remove()}
    },{mode,virtual,origin,action})
    const retired=['destroy','remount'].includes(action)
    const requests=['ordinary','select'].includes(action)?['a','b']:action==='switch'?['a','c']:
      retired&&origin==='retirement'?[]:['a']
    const expanded={'collapse-b':['a'],'collapse-all':[],switch:['a','c'],remount:[]}[action]??['a','b']
    expect(result.first).toMatchObject({
      requests,signals:requests.map(()=>retired),expanded,
      selected:action==='select'?['c']:[],calls:action==='ordinary'?0:1,loadErrors:[],changes:[]
    })
    if(retired){
      expect(result.first.rows).toEqual(action==='remount'?[['new',null,null]]:[])
      expect(result.final).toEqual(result.first)
    }else{
      const order=[...requests,...['a','b','c'].filter(id=>!requests.includes(id))]
      expect(result.resumed.requests).toEqual(order)
      expect(result.final).toMatchObject({
        requests:order,signals:[false,false,false],loadErrors:[],changes:[],
        rows:['a','b','c'].flatMap(id=>[[id,'true',null],[id+'-child',null,null]])
      })
    }
    expect(errors).toEqual([])
    expect(await page.evaluate(()=>window.treeWindowErrors)).toEqual([])
  })
}
