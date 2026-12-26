import {test,expect} from './coverage-fixture.mjs'

async function install({mode,variant,direction,link}){
  const {mountPagination}=await import('/dist/pagination-binding.js')
  const shell=document.createElement('section')
  document.body.append(shell)
  let scope=shell
  if(mode!=='document'){
    const shadow=shell.attachShadow({mode}),inner=document.createElement('div')
    shadow.append(inner);scope=inner.attachShadow({mode})
    for(const style of document.head.querySelectorAll('style'))scope.append(style.cloneNode(true))
  }
  const root=document.createElement('nav')
  root.dir=direction;root.style.width='640px'
  scope.append(root)
  const changes=[],keys=[],clicks=[]
  function caller(name,matching){
    const button=document.createElement('button')
    button.type='button';button.textContent=name;button.id=name
    if(matching)button.dataset.page='7'
    button.addEventListener('click',()=>clicks.push(name))
    return button
  }
  const before=caller('before',true),plain=caller('plain',false)
  root.append(before,plain)
  const binding=mountPagination(root,{
    total:8,page:3,variant,animated:false,
    ...(link?{hrefForPage:page=>'#page-'+page}:{}),
    onChange:page=>changes.push(page)
  })
  const layout=root.lastElementChild
  // A class-name lookalike is not the binding's owned layout.
  const callerLayout=document.createElement('div'),after=caller('after',true)
  callerLayout.className='palm-ui-pagination__layout';callerLayout.append(after);root.append(callerLayout)
  const ownRoot=root.getRootNode()
  const current=()=>layout.querySelector('[aria-current=page]')
  const next=()=>layout.querySelector('[data-direction=next]')
  const previous=()=>layout.querySelector('[data-direction=previous]')
  function name(element){
    if(element===root)return 'root'
    if(element===before)return 'before'
    if(element===plain)return 'plain'
    if(element===after)return 'after'
    if(element===next())return 'next'
    if(element===previous())return 'previous'
    if(layout.contains(element)&&element?.matches('[data-page]'))return 'page:'+element.dataset.page
    return 'other'
  }
  root.addEventListener('keydown',event=>keys.push({key:event.key,prevented:event.defaultPrevented,trusted:event.isTrusted}))
  window.paginationOwnership={
    read:()=>({page:binding.page,total:binding.total,current:current()?Number(current().dataset.page):null,
      status:layout.querySelector('[role=status]').textContent,
      changes:[...changes],keys:[...keys],clicks:[...clicks],focus:name(ownRoot.activeElement)}),
    focus(kind){
      keys.length=0
      const target={before,plain,after,root,owned:current()??next(),next:next()}[kind]
      target.focus()
      if(ownRoot.activeElement!==target)throw Error('Initial focus was not established: '+kind)
    },
    reset(page){changes.length=0;keys.length=0;clicks.length=0;binding.setPage(page)},
    linkHref:()=>(current()??next()).getAttribute('href'),
    disabledKey(){
      const button=previous()
      if(!button.disabled)throw Error('Expected a disabled previous control')
      const event=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true})
      const allowed=button.dispatchEvent(event)
      return {allowed,prevented:event.defaultPrevented}
    },
    destroy:()=>{binding.destroy();shell.remove();delete window.paginationOwnership}
  }
}

async function setup(page,options){
  await page.goto('/tests/browser/pagination-keyboard-ownership.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
  await page.evaluate(install,options)
  return ()=>page.evaluate(()=>window.paginationOwnership.read())
}
const keyEvent=(key,prevented)=>({key,prevented,trusted:true})
const focus=(page,kind)=>page.evaluate(kind=>window.paginationOwnership.focus(kind),kind)
const reset=(page,value)=>page.evaluate(value=>window.paginationOwnership.reset(value),value)
function state(variant,page){return {page,total:8,current:variant==='compact'?null:page,status:'Page '+page+' of 8'}}

for(const mode of ['document','open','closed'])
for(const variant of ['numbered','compact'])
for(const direction of ['ltr','rtl']){
  test(`Pagination ignores caller-owned lookalike buttons in ${mode} ${variant} ${direction}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const read=await setup(page,{mode,variant,direction,link:false})
    try{
      for(const caller of ['before','after','plain']){
        await focus(page,caller)
        for(const key of ['ArrowRight','ArrowLeft','Home','End']){
          await page.keyboard.press(key)
          expect(await read()).toMatchObject({...state(variant,3),focus:caller,changes:[],clicks:[]})
          expect((await read()).keys.at(-1)).toEqual(keyEvent(key,false))
        }
      }
      await focus(page,'before')
      await page.keyboard.press('Enter')
      expect(await read()).toMatchObject({...state(variant,3),focus:'before',changes:[],clicks:['before'],keys:[keyEvent('Enter',false)]})
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.paginationOwnership.destroy())}
  })

  test(`Pagination retains root and generated keyboard controls in ${mode} ${variant} ${direction}`,async({page})=>{
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    const read=await setup(page,{mode,variant,direction,link:false})
    const arrow=direction==='ltr'?4:2
    try{
      for(const target of ['root','owned']){
        await reset(page,3)
        expect(await read()).toMatchObject({...state(variant,3),changes:[]})
        await focus(page,target)
        await page.keyboard.press('ArrowRight')
        expect(await read()).toMatchObject({...state(variant,arrow),changes:[arrow],keys:[keyEvent('ArrowRight',true)],focus:variant==='compact'?'previous':'page:'+arrow})
      }
      await reset(page,3)
      await focus(page,'owned')
      await page.keyboard.press('End')
      expect(await read()).toMatchObject({...state(variant,8),changes:[8],keys:[keyEvent('End',true)],focus:variant==='compact'?'previous':'page:8'})
      await reset(page,3)
      await focus(page,'next')
      await page.keyboard.press('Enter')
      expect(await read()).toMatchObject({...state(variant,4),changes:[4],keys:[keyEvent('Enter',false)]})
      expect(errors).toEqual([])
    }finally{await page.evaluate(()=>window.paginationOwnership.destroy())}
  })
}

for(const mode of ['document','open','closed'])
for(const variant of ['numbered','compact']){
  test(`Pagination leaves native links and root shortcuts alone in link mode: ${mode} ${variant}`,async({page})=>{
    const read=await setup(page,{mode,variant,direction:'ltr',link:true})
    const href=variant==='compact'?'#page-4':'#page-3'
    const target=variant==='compact'?'next':'page:3'
    try{
      for(const kind of ['root','before','owned']){
        await focus(page,kind)
        for(const key of ['ArrowRight','ArrowLeft','Home','End']){
          await page.keyboard.press(key)
          expect(await read()).toMatchObject({...state(variant,3),changes:[]})
          expect((await read()).keys.at(-1)).toEqual(keyEvent(key,false))
        }
      }
      expect(await page.evaluate(()=>window.paginationOwnership.linkHref())).toBe(href)
      expect((await read()).focus).toBe(target)
      await page.keyboard.press('Enter')
      await expect.poll(()=>new URL(page.url()).hash).toBe(href)
      expect(await read()).toMatchObject({...state(variant,3),changes:[],clicks:[]})
    }finally{await page.evaluate(()=>window.paginationOwnership.destroy())}
  })
}

for(const mode of ['document','open','closed']){
  test(`Pagination ignores keyboard events dispatched from a disabled generated arrow in ${mode}`,async({page})=>{
    const read=await setup(page,{mode,variant:'numbered',direction:'ltr',link:false})
    try{
      await reset(page,1)
      expect(await page.evaluate(()=>window.paginationOwnership.disabledKey())).toEqual({allowed:true,prevented:false})
      expect(await read()).toMatchObject({...state('numbered',1),changes:[]})
      await focus(page,'root')
      await page.keyboard.press('ArrowRight')
      expect(await read()).toMatchObject({...state('numbered',2),changes:[2],keys:[keyEvent('ArrowRight',true)],focus:'page:2'})
    }finally{await page.evaluate(()=>window.paginationOwnership.destroy())}
  })
}
