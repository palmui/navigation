export interface ContentMotionOptions {
  readonly tokenPrefix?: string
  readonly onAnimating?: (animating: boolean) => void
}
export interface ContentMotion {
  update(target: HTMLElement | null, value: string | null, index: number, enabled: boolean): void
  destroy(): void
}
/** Reads CSS tokens in the owning document and owns only its own animation. */
export function createContentMotion(host: HTMLElement, options: ContentMotionOptions = {}): ContentMotion {
  const view=host.ownerDocument.defaultView
  const preference=view?.matchMedia?.('(prefers-reduced-motion: reduce)')
  const prefix=options.tokenPrefix??'tabs'
  let previous:{target:HTMLElement|null;value:string|null;index:number;enabled:boolean}|undefined
  let running:Animation|undefined,destroyed=false,revision=0
  function cancel(){
    if(!running)return
    const animation=running;running=undefined
    animation.onfinish=null;animation.oncancel=null;animation.cancel()
    options.onAnimating?.(false)
  }
  function preferenceChanged(){if(preference?.matches)cancel()}
  preference?.addEventListener('change',preferenceChanged)
  return {
    update(target,value,index,enabled){
      if(destroyed)return
      const old=previous
      if(old&&old.target===target&&old.value===value&&old.index===index&&old.enabled===enabled)return
      const ticket=++revision
      previous={target,value,index,enabled}
      cancel()
      if(destroyed||ticket!==revision)return
      if(!target||!enabled||!view||preference?.matches||!old||old.value===value||value===null||index<0||typeof target.animate!=='function')return
      const css=view.getComputedStyle(target)
      const time=css.getPropertyValue(`--palm-${prefix}-motion-duration`).trim()
      const duration=Number.parseFloat(time)*(time.endsWith('ms')?1:1000)
      if(!Number.isFinite(duration)||duration<=0)return
      const distance=css.getPropertyValue(`--palm-${prefix}-content-distance`).trim()||'0px'
      const direction=old.index<0||old.index===index?0:(index>old.index?1:-1)*(css.direction==='rtl'?-1:1)
      let animation:Animation
      try{animation=target.animate([{opacity:0,transform:`translateX(calc(${distance} * ${direction}))`},{opacity:1,transform:'translateX(0px)'}],{duration,easing:css.getPropertyValue(`--palm-${prefix}-motion-easing`).trim()||'ease-out'})}
      catch{return} // Invalid custom tokens must not prevent selection or focus.
      animation.id='palm-ui-'+prefix+'-content'
      running=animation
      const finish=()=>{if(running!==animation)return;running=undefined;options.onAnimating?.(false)}
      animation.onfinish=finish;animation.oncancel=finish
      options.onAnimating?.(true)
    },
    destroy(){if(destroyed)return;destroyed=true;preference?.removeEventListener('change',preferenceChanged);cancel();previous=undefined},
  }
}
