// A test-only native DOM reaction. Unlike blur, removal of a connected
// custom-element descendant has a deterministic disconnect notification.
export function onTreeRowRetirement(row, react) {
  const view=row.ownerDocument.defaultView
  const tag='palm-audit-tree-row-retirement'
  if(!view.customElements.get(tag)){
    view.customElements.define(tag,class extends view.HTMLElement{
      disconnectedCallback(){
        const run=this.onRetire
        this.onRetire=undefined
        run?.()
      }
    })
  }
  if(!row.isConnected)throw Error('Cannot observe retirement of a detached row')
  const marker=row.ownerDocument.createElement(tag)
  marker.hidden=true;marker.style.display='none';marker.setAttribute('aria-hidden','true')
  marker.onRetire=()=>{
    if(row.isConnected)throw Error('Retirement marker disconnected without its row')
    react()
  }
  row.append(marker)
  // Disarm before fixture teardown, including when a test fails early.
  return ()=>{marker.onRetire=undefined;marker.remove()}
}
