import {test,expect} from './coverage-fixture.mjs'

test.beforeEach(async({page})=>{
  await page.goto('/tests/browser/nav-menu-focus.html')
  await expect(page.locator('body')).toHaveAttribute('data-ready','true')
})

for(const mode of ['document','open','closed']){
  for(const presentation of ['inline','popover']){
    for(const action of ['destroy-on-close','destroy-on-select','control']){
      test('native menu selection ownership in '+mode+' '+presentation+' ('+action+')',async({page})=>{
        const errors=[]
        page.on('pageerror',error=>errors.push(error.message))
        await page.evaluate(async({mode,presentation,action})=>{
          const {mountNavMenu}=await import('/dist/index.js')
          const outer=document.createElement('section')
          document.body.append(outer)
          let scope=outer
          if(mode!=='document'){
            const shadow=outer.attachShadow({mode}),inner=document.createElement('section')
            shadow.append(inner)
            scope=inner.attachShadow({mode})
          }
          const root=document.createElement('nav'),style=document.createElement('style')
          style.textContent='[popover]{position:fixed;inset:auto;margin:0;padding:0;border:0} [hidden]{display:none!important}'
          scope.append(root,style)
          const products=document.createElement('button'),docs=document.createElement('button')
          products.id='products';products.textContent='Products'
          docs.id='docs';docs.textContent='Docs'
          const panel=document.createElement('div'),content=document.createElement('div')
          panel.id='products-panel'
          const product=document.createElement('button')
          product.textContent='Product'
          product.dataset.navValue='product'
          content.append(product);panel.append(content);root.append(products,panel,docs)
          const events=[]
          let retired=false,menu
          function destroy(){
            retired=true
            menu.destroy()
          }
          menu=mountNavMenu(root,[
            {value:'products',trigger:products,panel,content},
            {value:'docs',trigger:docs},
          ],{
            mode:presentation,
            onOpenChange(value){
              events.push(['open',value,retired])
              if(value===null&&action==='destroy-on-close')destroy()
            },
            onSelect(value){
              events.push(['select',value,retired])
              if(action==='destroy-on-select')destroy()
            },
            onValueChange(value){events.push(['value',value,retired])},
          })
          menu.setOpen('products')
          docs.focus()
          if(root.getRootNode().activeElement!==docs)throw Error('Initial focus was not established')
          window.navOwnershipAudit={
            read:()=>({events:events.map(event=>[...event]),open:menu.open,value:menu.value,retired,
              hidden:panel.hidden,expanded:products.getAttribute('aria-expanded')}),
            focus:()=>{
              docs.focus()
              if(root.getRootNode().activeElement!==docs)throw Error('Subsequent focus was not established')
            },
            destroy:()=>{destroy();outer.remove();delete window.navOwnershipAudit},
          }
        },{mode,presentation,action})
        const read=()=>page.evaluate(()=>window.navOwnershipAudit.read())
        try{
          expect(await read()).toEqual({events:[],open:'products',value:null,retired:false,hidden:false,expanded:'true'})
          await page.keyboard.press('Enter')
          const expected={
            events:[['open',null,false],
              ...(action==='destroy-on-close'?[]:[['select','docs',false]]),
              ...(action==='control'?[['value','docs',false]]:[])],
            open:null,value:action==='control'?'docs':null,retired:action!=='control',hidden:true,expanded:'false',
          }
          expect(await read()).toEqual(expected)
          if(action!=='control'){
            await page.evaluate(()=>window.navOwnershipAudit.focus())
            await page.keyboard.press('Enter')
            expect(await read()).toEqual(expected)
          }
          expect(errors).toEqual([])
        }finally{await page.evaluate(()=>window.navOwnershipAudit?.destroy())}
      })
    }
  }
}
