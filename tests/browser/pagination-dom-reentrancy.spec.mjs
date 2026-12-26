import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

const windows={
  '12:20':[1,11,12,13,20],
  '2:3':[1,2,3],
  '3:8':[1,2,3,4,5,8],
  '2:20':[1,2,3,4,5,20],
  '3:20':[1,2,3,4,5,20],
  '20:20':[1,16,17,18,19,20],
}
for(const mode of ['document','open','closed'])
for(const action of ['setPage','setTotal','disable','destroy','remount','same','none',
  'nested-click','nested-click-replaced','nested-key','local-focus','outer-focus']){
  test('pagination DOM mutation respects nested '+action+' in '+mode,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const result=await page.evaluate(async({mode,action})=>{
      const {mountPagination}=await import('/dist/index.js')
      const {onElementRetirement}=await import('/tests/browser/element-retirement.mjs')
      const shell=document.createElement('section'),outside=document.createElement('button')
      document.body.append(shell,outside)
      let scope=shell
      if(mode!=='document'){
        const shadow=shell.attachShadow({mode}),inner=document.createElement('div')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('nav'),local=document.createElement('button')
      scope.append(root,local)
      let replacement
      const events=[]
      const binding=mountPagination(root,{
        total:20,page:10,animated:false,
        onChange(value){
          events.push({
            value,current:Number(root.querySelector('[aria-current=page]')?.textContent),
            status:root.querySelector('[role=status]')?.textContent
          })
        }
      })
      const old=root.querySelector('[aria-current=page]')
      old.focus()
      if(root.getRootNode().activeElement!==old)throw Error('Initial focus was not established')
      let calls=0
      const disarm=onElementRetirement(old,()=>{
        calls++
        if(action==='setPage')binding.setPage(12)
        if(action==='setTotal')binding.setTotal(3)
        if(action==='disable')binding.setDisabled(true)
        if(action==='same')binding.setPage(binding.page)
        if(action==='destroy'||action==='remount'){
          binding.destroy()
          if(action==='remount')replacement=mountPagination(root,{total:8,page:3,animated:false})
        }
        if(action==='nested-click'||action==='nested-click-replaced'){
          root.querySelector('[data-direction=next]').click()
          if(action==='nested-click-replaced')binding.setPage(12)
        }
        if(action==='nested-key')root.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}))
        if(action==='local-focus')local.focus()
        if(action==='outer-focus')outside.focus()
      })
      try{
        binding.setPage(2)
        const focus=root.getRootNode().activeElement
        return {
          page:(replacement||binding).page,total:(replacement||binding).total,
          current:[...root.querySelectorAll('[aria-current=page]')].map(n=>Number(n.textContent)),
          pages:[...root.querySelectorAll('.palm-ui-pagination__page')].map(n=>Number(n.textContent)),
          status:root.querySelector('[role=status]')?.textContent??null,
          arrows:[...root.querySelectorAll('[data-direction]')].map(n=>[Number(n.dataset.page),n.disabled]),
          layouts:root.querySelectorAll('.palm-ui-pagination__layout').length,removed:!old.isConnected,calls,events,
          focus:document.activeElement===outside?'outer':focus===local?'local':
            focus===root?'root':focus?.getAttribute('aria-current')==='page'?'page':'other'
        }
      }finally{disarm();replacement?.destroy();binding.destroy();shell.remove();outside.remove()}
    },{mode,action})
    const current={setPage:12,'nested-click-replaced':12,remount:3,'nested-click':3,'nested-key':20}[action]??2
    const total={setTotal:3,remount:8}[action]??20
    const retired=action==='destroy'
    const status='Page '+current+' of '+total
    expect(result).toMatchObject({
      page:current,total,current:retired?[]:[current],
      pages:retired?[]:windows[current+':'+total],status:retired?null:status,
      arrows:retired?[]:[[current-1,action==='disable'||current===1],[current+1,action==='disable'||current===total]],
      layouts:retired?0:1,removed:true,calls:1,
      events:['nested-click','nested-key'].includes(action)?[{value:current,current,status}]:[]
    })
    if(!['destroy','remount'].includes(action)){
      expect(result.focus).toBe({disable:'root','local-focus':'local','outer-focus':'outer'}[action]??'page')
    }
    expect(errors).toEqual([])
  })
}
