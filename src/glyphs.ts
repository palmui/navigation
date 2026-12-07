// Outline path geometry from Tabler Icons v3.51.0 (MIT).
// See THIRD_PARTY_NOTICES.md. This keeps the native and Vue glyphs aligned
// without introducing a runtime icon library or parsing SVG markup.
const paths = {
  "folder": [
    "M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"
  ],
  "folder-open": [
    "M5 19l2.757 -7.351a1 1 0 0 1 .936 -.649h12.307a1 1 0 0 1 .986 1.164l-.996 5.211a2 2 0 0 1 -1.964 1.625h-14.026a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2h4l3 3h7a2 2 0 0 1 2 2v2"
  ],
  "file": [
    "M14 3v4a1 1 0 0 0 1 1h4",
    "M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2"
  ],
  "chevron-right": [
    "M9 6l6 6l-6 6"
  ],
  "chevron-left": [
    "M15 6l-6 6l6 6"
  ],
  "check": [
    "M5 12l5 5l10 -10"
  ],
  "minus": [
    "M5 12l14 0"
  ],
  "dots": [
    "M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
    "M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"
  ]
} as const
export type NavigationGlyph = keyof typeof paths
export function createNavigationGlyph(document: Document, name: NavigationGlyph, size: number): SVGSVGElement {
  const namespace='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(namespace,'svg')
  for(const [key,value] of Object.entries({width:String(size),height:String(size),viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value)
  for(const data of paths[name]){
    const path=document.createElementNS(namespace,'path')
    path.setAttribute('d',data);svg.append(path)
  }
  return svg
}
