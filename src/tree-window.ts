/** Prefix sums for variable-height rows. Heights are CSS pixels. */
export function treeOffsets(keys:readonly string[],measured:ReadonlyMap<string,number>,estimate:number):number[]{
  if(!Number.isFinite(estimate)||estimate<=0)throw new RangeError('Estimated row height must be positive')
  const offsets=[0]
  for(const key of keys){
    const height=measured.get(key)
    offsets.push(offsets[offsets.length-1]!+(height!==undefined&&Number.isFinite(height)&&height>0?height:estimate))
  }
  return offsets
}
/** Index of the row intersecting an offset (clamped to the available rows). */
export function treeIndexAt(offsets:readonly number[],offset:number):number{
  let low=0,high=Math.max(0,offsets.length-2)
  while(low<high){const middle=Math.ceil((low+high)/2);if(offsets[middle]!<=offset)low=middle;else high=middle-1}
  return low
}
/** A fitting row is fully visible; a taller row must be aligned with the viewport start. */
export function treeRowInViewport(top:number,bottom:number,viewportTop:number,viewportHeight:number):boolean{
  if(!(viewportHeight>0&&bottom>top))return false
  return bottom-top>viewportHeight?Math.abs(top-viewportTop)<1:top>=viewportTop-1&&bottom<=viewportTop+viewportHeight+1
}
/** Check the vertical viewport and enclosing clipping/scroll containers before a static tree update. */
export function treeElementInViewport(element:Element):boolean{
  const view=element.ownerDocument.defaultView
  if(!view||!element.isConnected)return false
  const rect=element.getBoundingClientRect(),visual=view.visualViewport
  let top=visual?.offsetTop??0,bottom=top+(visual?.height??view.innerHeight)
  let current:Element|null=element
  while(current){
    const root=current.getRootNode()
    const parent:Element|null=current.assignedSlot??current.parentElement??('host' in root?(root as ShadowRoot).host:null)
    if(!parent)break
    if(parent!==element.ownerDocument.body&&parent!==element.ownerDocument.documentElement&&/^(auto|scroll|hidden|clip|overlay)$/.test(view.getComputedStyle(parent).overflowY)){
      const bounds=parent.getBoundingClientRect()
      top=Math.max(top,bounds.top+parent.clientTop)
      bottom=Math.min(bottom,bounds.top+parent.clientTop+parent.clientHeight)
    }
    current=parent
  }
  return treeRowInViewport(rect.top,rect.bottom,top,bottom-top)
}
export function treeWindowIndices(offsets:readonly number[],scrollTop:number,viewportHeight:number,overscan=4,pinned:readonly number[]=[]):number[]{
  const count=offsets.length-1
  if(count<=0)return []
  const top=Number.isFinite(scrollTop)?Math.max(0,scrollTop):0
  const height=Number.isFinite(viewportHeight)?Math.max(0,viewportHeight):0
  const padding=Number.isFinite(overscan)?Math.min(count,Math.max(0,Math.floor(overscan))):4
  const first=Math.max(0,treeIndexAt(offsets,top)-padding),last=Math.min(count-1,treeIndexAt(offsets,top+height)+padding)
  const indices=new Set<number>()
  for(let i=first;i<=last;i++)indices.add(i)
  for(const index of pinned)if(Number.isInteger(index)&&index>=0&&index<count)indices.add(index)
  return [...indices].sort((a,b)=>a-b)
}
