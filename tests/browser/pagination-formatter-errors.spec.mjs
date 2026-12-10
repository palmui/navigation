import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

// Expected pages and labels for these fixed cases are independent of
// the production range and presentation helpers.
const windows={
  '4:20':[1,2,3,4,5,20],
  '3:3':[1,2,3],
  '5:20':[1,4,5,6,20],
  '10:20':[1,9,10,11,20],
  '12:20':[1,11,12,13,20],
}
function expected(page,total,link,disabled=false,events=[]){
  const values=windows[page+':'+total]
  return {
    page,total,status:'Page '+page+' of '+total,counter:String(page),
    pages:values.map(value=>({
      value,label:'Page '+value,current:value===page,disabled,
      href:link&&!disabled?'#page-'+value:null,
    })),
    arrows:[page-1,page+1].map(value=>({
      value,disabled:disabled||value<1||value>total,
      href:link&&!disabled&&value>=1&&value<=total?'#page-'+value:null,
    })),
    events,layouts:1,
  }
}

for(const mode of ['document','open','closed'])
for(const source of ['pageLabel','legacy','status','href'])
for(const action of ['page','total','disable','click','nested-success','nested-caught','nested-propagated','mount']){
  if(source==='href'&&['disable','click'].includes(action))continue
  test('pagination rolls back failed '+source+' preparation ('+action+', '+mode+')',async({page})=>{
    const result=await page.evaluate(async({mode,source,action})=>{
      const {mountPagination}=await import('/dist/index.js')
      const shell=document.createElement('section')
      document.body.append(shell)
      let scope=shell
      if(mode!=='document'){
        const shadow=shell.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('nav')
      scope.append(root)
      const error=new Error('Consumer formatter failure'),events=[]
      let binding,armed=false,entered=0,stage=0,caught,oldStatus,initial
      const formatter=(kind,formatted)=>{
        if(!armed||kind!==source)return formatted
        entered++
        if(action==='nested-success'&&stage===0){
          stage=1;armed=false;binding.setPage(12);throw error
        }
        if(action==='nested-caught'&&stage===0){
          stage=1
          try{binding.setPage(12)}catch(failure){caught=failure}
          armed=false
          return formatted
        }
        if(action==='nested-propagated'&&stage===0){
          stage=1;binding.setPage(12);return formatted
        }
        armed=false;throw error
      }
      const labels={
        status:(p,t)=>formatter('status','Page '+p+' of '+t),
        ...(source==='legacy'?{page:n=>formatter('legacy','Page '+n)}:{pageLabel:n=>formatter('pageLabel','Page '+n)})
      }
      const options={total:20,page:4,animated:false,labels,onChange:v=>events.push(v),
        ...(source==='href'?{hrefForPage:n=>formatter('href','#page-'+n)}:{})}
      const state=()=>({page:binding.page,total:binding.total,
        status:root.querySelector('[role=status]')?.textContent,
        counter:root.querySelector('.palm-ui-pagination__digits')?.textContent,
        pages:[...root.querySelectorAll('.palm-ui-pagination__page')].map(n=>({
          value:Number(n.textContent),label:n.getAttribute('aria-label'),current:n.getAttribute('aria-current')==='page',disabled:n.matches(':disabled'),href:n.getAttribute('href')})),
        arrows:[...root.querySelectorAll('[data-direction]')].map(n=>({value:Number(n.dataset.page),disabled:n.matches(':disabled'),href:n.getAttribute('href')})),
        events:[...events],layouts:root.querySelectorAll('.palm-ui-pagination__layout').length})
      const domError=event=>{caught=event.error;event.preventDefault()}
      window.addEventListener('error',domError)
      try{
        if(action==='mount'){
          armed=true
          try{binding=mountPagination(root,options)}catch(failure){caught=failure}
          const cleared=root.querySelectorAll('.palm-ui-pagination__layout').length===0
          const same=caught===error
          armed=false;binding=mountPagination(root,options)
          return {same,cleared,recovered:state(),entered}
        }
        binding=mountPagination(root,options)
        oldStatus=root.querySelector('[role=status]')
        initial=state();armed=true
        const operation=()=>{
          if(action==='total')binding.setTotal(3)
          else if(action==='disable')binding.setDisabled(true)
          else if(action==='click')root.querySelector('[data-direction="next"]').click()
          else binding.setPage(10)
        }
        try{operation()}catch(failure){caught=failure}
        const failed=state(),same=caught===error,retainedStatus=root.querySelector('[role=status]')===oldStatus
        // Repeating exactly the failed operation must work without toggling any other state.
        armed=false
        operation()
        return {initial,failed,recovered:state(),same,entered,retainedStatus}
      }finally{window.removeEventListener('error',domError);binding?.destroy();shell.remove()}
    },{mode,source,action})
    const link=source==='href'
    expect(result.same).toBe(true)
    expect(result.entered).toBe(['nested-caught','nested-propagated'].includes(action)?2:1)
    if(action==='mount'){
      expect(result.cleared).toBe(true)
      expect(result.recovered).toEqual(expected(4,20,link))
      return
    }
    expect(result.initial).toEqual(expected(4,20,link))
    expect(result.failed).toEqual(expected(action==='nested-success'?12:4,20,link))
    expect(result.retainedStatus).toBe(true)
    const [current,total]=action==='total'?[3,3]:action==='disable'?[4,20]:action==='click'?[5,20]:[10,20]
    expect(result.recovered).toEqual(expected(current,total,link,action==='disable',action==='click'?[5]:[]))
  })
}
