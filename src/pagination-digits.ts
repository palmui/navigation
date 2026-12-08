export interface PaginationDigits {
  update(value: number, animated: boolean): void
  destroy(): void
}
interface Digit {
  readonly root: HTMLSpanElement
  current: HTMLSpanElement
  readonly animations: Set<Animation>
  outgoing?: HTMLSpanElement | undefined
}
/** Owns the visual counter subtree; the separate live region announces the full value. */
export function createPaginationDigits(root: HTMLElement): PaginationDigits {
  const doc=root.ownerDocument,view=doc.defaultView
  const preference=view?.matchMedia?.('(prefers-reduced-motion: reduce)')
  const digits:Digit[]=[]
  let previous:number|undefined,destroyed=false
  function stop(digit:Digit){
    for(const animation of digit.animations){animation.onfinish=null;animation.oncancel=null;animation.cancel()}
    digit.animations.clear();digit.outgoing?.remove();digit.outgoing=undefined
  }
  function stopAll(){for(const digit of digits)stop(digit)}
  function motionChanged(){if(preference?.matches)stopAll()}
  preference?.addEventListener('change',motionChanged)
  function span(text:string){
    const node=doc.createElement('span');node.dataset.paginationDigit='';node.textContent=text;return node
  }
  // Existing content is initial server-rendered counter markup, not an interactive child.
  root.replaceChildren()
  return {
    update(value,animated){
      if(destroyed)return
      const text=String(value),direction=previous===undefined||value>=previous?1:-1
      const changed=previous!==undefined&&value!==previous
      previous=value
      const css=view?.getComputedStyle(root)
      const time=css?.getPropertyValue('--palm-motion-duration-emphasis').trim()??''
      const duration=Number.parseFloat(time)*(time.endsWith('ms')?1:1000)
      const easing=css?.getPropertyValue('--palm-motion-easing-standard').trim()||'ease-out'
      const enabled=animated&&changed&&!preference?.matches&&Number.isFinite(duration)&&duration>0
      if(!animated||preference?.matches)stopAll()
      while(digits.length>text.length){const digit=digits.pop()!;stop(digit);digit.root.remove()}
      for(let index=0;index<text.length;index++){
        const character=text[text.length-1-index]!
        let digit=digits[index]
        if(!digit){
          const wrapper=doc.createElement('span');wrapper.className='palm-ui-pagination__digit'
          const current=span(character);wrapper.append(current);root.prepend(wrapper)
          digit={root:wrapper,current,animations:new Set()};digits.push(digit);continue
        }
        if(digit.current.textContent===character)continue
        stop(digit)
        const outgoing=digit.current,incoming=span(character)
        digit.current=incoming
        if(!enabled||typeof incoming.animate!=='function'){digit.root.replaceChildren(incoming);continue}
        digit.outgoing=outgoing;outgoing.removeAttribute('data-pagination-digit');digit.root.append(incoming)
        for(const [element,frames] of [[outgoing,[{transform:'translateY(0)'},{transform:`translateY(${-100*direction}%)`}]], [incoming,[{transform:`translateY(${100*direction}%)`},{transform:'translateY(0)'}]]] as const){
          let animation:Animation
          try{animation=element.animate([...frames],{duration,easing})}
          catch{stop(digit);digit.root.replaceChildren(incoming);break}
          animation.id='palm-ui-pagination-digit';digit.animations.add(animation)
          const complete=()=>{
            digit.animations.delete(animation)
            if(element===outgoing&&digit.outgoing===outgoing){outgoing.remove();digit.outgoing=undefined}
          }
          animation.onfinish=complete;animation.oncancel=complete
        }
      }
    },
    destroy(){if(destroyed)return;destroyed=true;preference?.removeEventListener('change',motionChanged);stopAll();digits.length=0},
  }
}
