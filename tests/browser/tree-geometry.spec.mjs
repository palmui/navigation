import {test,expect} from './coverage-fixture.mjs';

test.beforeEach(async({page})=>{
 await page.goto('/tests/browser/fixture.html');
 await expect(page.locator('body')).toHaveAttribute('data-ready','true');
});

async function measure(page,scenario,parameters={}){
 return page.evaluate(async({scenario,parameters})=>{
  const {mountTreeView}=await import('/dist/index.js');
  const outer=document.createElement('div'),root=document.createElement('div'),style=document.createElement('style');
  outer.id='tree-geometry-audit';outer.className='palm-ui-tree';
  outer.style.cssText='width:300px;transform-origin:top left';
  outer.style.transform='scale('+(parameters.scale??1)+')';
  outer.style.setProperty('--audit-height',(parameters.rowHeight??56)+'px');
  root.style.width='100%';
  style.textContent=`
   #tree-geometry-audit .palm-ui-tree__item{box-sizing:border-box;height:var(--audit-height);padding:0;gap:0}
   #tree-geometry-audit .palm-ui-tree__row,#tree-geometry-audit .palm-ui-tree__expander-placeholder{min-block-size:0}
  `;
  document.head.append(style);outer.append(root);document.body.append(outer);
  const binding=mountTreeView(root,{nodes:Array.from({length:300},(_,i)=>({id:String(i),label:'Row '+i})),virtual:{height:parameters.viewport??240},label:'Geometry tree'});
  const frames=async(count=8)=>{for(let i=0;i<count;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
  function sample(){
   const bounds=root.getBoundingClientRect();
   const rows=[...root.querySelectorAll('.palm-ui-tree__item')].map(element=>{
    const rect=element.getBoundingClientRect();
    return {id:Number(element.querySelector('[data-tree-key]').dataset.treeKey),top:rect.top-bounds.top,bottom:rect.bottom-bounds.top,height:rect.height};
   });
   const error=Math.max(0,...rows.slice(1).map((row,i)=>row.id===rows[i].id+1?Math.abs(row.top-rows[i].bottom):0));
   const visible=rows.filter(row=>row.bottom>0&&row.top<bounds.height);
   return {error,height:rows[0]?.height,rows:rows.length,first:visible[0]?.id,scroll:root.scrollTop,
     visible,viewport:bounds.height};
  }
  try{
   if(scenario==='padding'){
    style.textContent+='#tree-geometry-audit .palm-ui-tree__item{height:auto;min-height:0;padding:var(--audit-padding,0px) 0}#tree-geometry-audit .palm-ui-tree__row{height:56px}';
    await frames();outer.style.setProperty('--audit-padding','5.25px');await frames();return sample();
   }
   if(scenario==='width'){
    outer.style.containerType='inline-size';
    style.textContent+='@container (max-width:250px){#tree-geometry-audit .palm-ui-tree__item{height:96px}}';
    await frames();root.scrollTop=1800;await frames();root.scrollTop=0;await frames();
    outer.style.width='200px';await frames(12);root.scrollTop=1800;await frames(16);return sample();
   }
   await frames();
   if(scenario==='shrink'){
    root.scrollTop=110;await frames();const before=sample();
    outer.style.setProperty('--audit-height','40px');await frames(12);
    return {before,after:sample()};
   }
   return sample();
  }finally{binding.destroy();outer.remove();style.remove();}
 },{scenario,parameters});
}

function expectViewportCoverage(result){
 // A missing row must not be hidden by excluding nonconsecutive pairs
 // from the geometric gap measurement. The visible interval is contiguous.
 expect(result.visible.length).toBeGreaterThan(0);
 expect(result.visible[0].top).toBeLessThanOrEqual(.02);
 expect(result.visible.at(-1).bottom).toBeGreaterThanOrEqual(result.viewport-.02);
 for(const [index,row] of result.visible.entries()){
  expect(row.height).toBeGreaterThan(0);
  expect(Number.isFinite(row.height)).toBe(true);
  if(index){
   expect(row.id).toBe(result.visible[index-1].id+1);
   expect(Math.abs(row.top-result.visible[index-1].bottom)).toBeLessThanOrEqual(.02);
  }
 }
}

for(const scale of [.75,1,1.25,1.5,2])for(const rowHeight of [56,56.0625,80.375]){
 test(`virtual rows remain contiguous at scale ${scale} and CSS height ${rowHeight}`,async({page})=>{
  const result=await measure(page,'geometry',{scale,rowHeight,viewport:1120});
  expectViewportCoverage(result);
  expect(result.rows).toBeGreaterThan(10);
  expect(result.height).toBeCloseTo(scale*rowHeight,3);
  // One CSS layout quantization step, not a visual regression tolerance.
  expect(result.error).toBeLessThanOrEqual(.02);
 });
}
test('shrinking a measured row preserves its visible scroll anchor',async({page})=>{
 const result=await measure(page,'shrink',{rowHeight:120});
 expectViewportCoverage(result.before);expectViewportCoverage(result.after);
 expect(result.before).toMatchObject({first:0,scroll:110});
 expect(result.after).toMatchObject({first:0,height:40});
 expect(result.after.scroll).toBeLessThan(40);
 expect(result.after.error).toBeLessThanOrEqual(.02);
});
test('border-box changes are measured even when content size is unchanged',async({page})=>{
 const result=await measure(page,'padding');
 expectViewportCoverage(result);
 expect(result.height).toBe(66.5);
 expect(result.error).toBeLessThanOrEqual(.02);
});
test('returning to offscreen rows after a width change uses current geometry',async({page})=>{
 const result=await measure(page,'width');
 expectViewportCoverage(result);
 expect(result.height).toBe(96);
 expect(result.scroll).toBeGreaterThan(1000);
 expect(result.first).toBeGreaterThan(0);
 expect(result.error).toBeLessThanOrEqual(.02);
 expect(result.rows).toBeLessThan(30);
});
