// A test-only native DOM reaction. Unlike blur, removal of a connected
// custom-element descendant has a deterministic disconnect notification.
export function onElementRetirement(element, react) {
  const view=element.ownerDocument.defaultView
  const tag='palm-audit-element-retirement'
  if(!view.customElements.get(tag)){
    view.customElements.define(tag,class extends view.HTMLElement{
      disconnectedCallback(){
        const run=this.onRetire
        this.onRetire=undefined
        run?.()
      }
    })
  }
  if(!element.isConnected)throw Error('Cannot observe retirement of a detached element')
  const marker=element.ownerDocument.createElement(tag)
  marker.hidden=true;marker.style.display='none';marker.setAttribute('aria-hidden','true')
  marker.onRetire=()=>{
    if(element.isConnected)throw Error('Retirement marker disconnected without its element')
    react()
  }
  element.append(marker)
  // Disarm before fixture teardown, including when a test fails early.
  return ()=>{marker.onRetire=undefined;marker.remove()}
}
