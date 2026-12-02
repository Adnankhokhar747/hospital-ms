import { api, errorMessage } from './api'

/** Downloads a server-generated PDF (authenticated request, so it cannot be a plain link). */
export async function downloadPdf(path: string, params: Record<string, string | number | undefined>, filename: string) {
  try {
    const res = await api.get<Blob>(path, { params, responseType: 'blob' })
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  } catch (e) {
    window.alert(`PDF failed: ${errorMessage(e)}`)
  }
}
