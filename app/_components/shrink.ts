// Photos are shrunk on the phone first (max 1800px JPEG)
// so uploads are quick and stay under the size limit. PDFs go as they are.
export async function shrink(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url })
    const scale = Math.min(1, 1800 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale)
    c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok) => c.toBlob(b => ok(b ?? file), 'image/jpeg', 0.85))
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}
