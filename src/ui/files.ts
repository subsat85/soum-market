/** Downloads a file. On iPad, Safari puts it in the Downloads folder of the Files app. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function canShareFile(file: File): boolean {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }) } catch { return false }
}

/** 'done' means the share sheet closed normally, not that anything was delivered. */
export async function shareFile(file: File, title: string): Promise<'done' | 'cancelled' | 'failed'> {
  try {
    await navigator.share({ files: [file], title })
    return 'done'
  } catch (e) {
    return (e as DOMException).name === 'AbortError' ? 'cancelled' : 'failed'
  }
}
