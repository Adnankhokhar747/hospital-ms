/**
 * Printing.
 *  - 'slip'  : 80mm thermal (token, medicine bill, lab receipt)  → elements with .print-slip
 *  - 'a4'    : one A4 document shown in a modal (lab report, payslip, voucher) → .print-area-a4
 *  - 'page'  : report sections of the current page on A4 → every .print-area, with a hospital header
 *
 * The chosen element(s) are cloned into a #print-root on <body> and everything else is display:none
 * while printing — so no blank pages, no clipping by scroll containers/modals, and dark mode never prints.
 */
export type PrintKind = 'slip' | 'a4' | 'page'
type Hospital = { name: string; address?: string | null; phone?: string | null } | null | undefined

const SELECTOR: Record<PrintKind, string> = { slip: '.print-slip', a4: '.print-area-a4', page: '.print-area' }

let hospital: Hospital = null
export function setPrintHospital(h: Hospital) { hospital = h }

let cleanup: (() => void) | null = null

export function printDoc(kind: PrintKind = 'page', opts: { title?: string; landscape?: boolean } = {}) {
  cleanup?.()
  const found = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR[kind]))
  // a modal document sits on top of the page → the last one in the DOM is the one being looked at
  const nodes = kind === 'page' ? found : found.slice(-1)
  if (!nodes.length) { window.print(); return }

  const root = document.createElement('div')
  root.id = 'print-root'
  root.className = `print-${kind}`

  if (kind === 'page') {
    const title = opts.title ?? document.querySelector('main h1')?.textContent ?? ''
    const head = document.createElement('div')
    head.className = 'print-head'
    const name = document.createElement('div'); name.className = 'print-head-name'; name.textContent = hospital?.name ?? ''
    const sub = document.createElement('div'); sub.className = 'print-head-sub'
    sub.textContent = [hospital?.address, hospital?.phone && `Ph: ${hospital.phone}`].filter(Boolean).join(' · ')
    const t = document.createElement('div'); t.className = 'print-head-title'; t.textContent = title
    const when = document.createElement('div'); when.className = 'print-head-when'
    when.textContent = `Printed ${new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`
    head.append(name, sub, t, when)
    root.appendChild(head)
  }
  nodes.forEach((n) => root.appendChild(n.cloneNode(true)))

  const page = document.createElement('style')
  page.textContent =
    kind === 'slip'
      ? '@page { margin: 0; }'
      : `@page { size: A4 ${opts.landscape ? 'landscape' : 'portrait'}; margin: ${kind === 'a4' ? '12mm' : '10mm'}; }`

  document.head.appendChild(page)
  document.body.appendChild(root)
  document.body.classList.add('printing')
  cleanup = () => {
    root.remove(); page.remove()
    document.body.classList.remove('printing')
    window.removeEventListener('afterprint', onAfter)
    cleanup = null
  }
  const onAfter = () => cleanup?.()
  window.addEventListener('afterprint', onAfter)
  window.print()
}
