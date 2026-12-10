import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed'])
for(const source of ['pageLabel','status','href'])
for(const action of ['setPage','setTotal','disable','destroy','remount','same'])
for(const interaction of source==='href'?['setter']:['setter','click']){
  test('pagination '+source+' '+action+' owns latest '+interaction+' in '+mode,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const result=await page.evaluate(async({mode,source,action,interaction})=>{
      const {mountPagination}=await import('/dist/index.js')
      const outside=document.createElement('section')
      document.body.append(outside)
      let scope=outside
      if(mode!=='document'){
        const shadow=outside.attachShadow({mode}),inner=document.createElement('section')
        shadow.append(inner);scope=inner.attachShadow({mode})
      }
      const root=document.createElement('nav')
      scope.append(root)
      const trace=[],changes=[]
      let armed=false,retired=false,binding,replacement
      const labels={
        pageLabel(n){observe('pageLabel',n);return 'Page '+n},
        status(p,t){observe('status',p,t);return 'Page '+p+' of '+t}
      }
      function observe(kind,...args){
        trace.push([kind,...args])
        if(!armed||kind!==source)return
        armed=false
        if(action==='setPage')binding.setPage(12)
        if(action==='setTotal')binding.setTotal(6)
        if(action==='disable')binding.setDisabled(true)
        if(action==='destroy'||action==='remount'){
          binding.destroy();retired=true
          if(action==='remount')replacement=mountPagination(root,{total:8,page:3,animated:false})
        }
        if(action==='same')binding.setPage(binding.page)
        trace.push(['after',kind])
      }
      const options={
        total:20,page:interaction==='setter'?4:9,animated:false,labels,onChange:v=>changes.push(v),
        ...(source==='href'?{hrefForPage(n){observe('href',n);return '#page-'+n}}:{})
      }
      try{
        binding=mountPagination(root,options)
        const initial=root.querySelector('[aria-current="page"]')
        if(Number(initial?.textContent)!==options.page)throw Error('Initial page not established')
        trace.length=0;armed=true
        if(interaction==='setter')binding.setPage(10)
        else root.querySelector('[data-direction="next"]').click()
        const nodes=[...root.querySelectorAll('.palm-ui-pagination__page')]
        return {
          page:(replacement||binding).page,total:(replacement||binding).total,
          current:nodes.filter(n=>n.getAttribute('aria-current')==='page').map(n=>Number(n.textContent)),
          pages:nodes.map(n=>Number(n.textContent)),status:root.querySelector('[role=status]')?.textContent??null,
          arrows:[...root.querySelectorAll('[data-direction]')].map(n=>({target:Number(n.dataset.page),disabled:n.matches(':disabled'),href:n.getAttribute('href')})),
          hrefs:nodes.map(n=>n.getAttribute('href')),allDisabled:nodes.every(n=>n.matches(':disabled')),
          layouts:root.querySelectorAll('.palm-ui-pagination__layout').length,
          afterRetire:retired?trace.slice(trace.findIndex(x=>x[0]==='after')+1):[],changes,
          entered:!armed
        }
      }finally{replacement?.destroy();binding?.destroy();outside.remove()}
    },{mode,source,action,interaction})
    expect(result.entered).toBe(true)
    if(action==='destroy'){
      expect(result.layouts).toBe(0)
      expect(result.status).toBeNull()
      expect(result.afterRetire).toEqual([])
      expect(result.changes).toEqual([])
    }else{
      const [current,total]=action==='setPage'?[12,20]:action==='setTotal'?[6,6]:action==='remount'?[3,8]:[10,20]
      const pages=action==='setPage'?[1,11,12,13,20]:action==='setTotal'?[1,2,3,4,5,6]:action==='remount'?[1,2,3,4,5,8]:[1,9,10,11,20]
      expect(result).toMatchObject({
        page:current,total,current:[current],pages,status:'Page '+current+' of '+total,
        layouts:1,allDisabled:action==='disable',afterRetire:[],
        changes:interaction==='click'&&action==='same'?[10]:[]
      })
      expect(result.arrows.map(x=>x.target)).toEqual([current-1,current+1])
      expect(result.arrows.map(x=>x.disabled)).toEqual([action==='disable'||current===1,action==='disable'||current===total])
      if(source==='href'&&!['remount','disable'].includes(action)){
        expect(result.hrefs).toEqual(pages.map(n=>'#page-'+n))
        expect(result.arrows.map(x=>x.href)).toEqual(result.arrows.map(x=>x.disabled?null:'#page-'+x.target))
      }
    }
    expect(errors).toEqual([])
  })
}
