// Ask the site to rebuild the pages a translation touched, so the English page
// and the original's language toggle appear without waiting for ISR.
export async function revalidatePaths(
  paths: string[],
  opts: { site: string; secret: string; fetchImpl?: typeof fetch; log?: (msg: string) => void }
): Promise<void> {
  const fetchImpl = opts.fetchImpl ?? fetch
  const log = opts.log ?? console.warn
  for (const path of paths) {
    const url = `${opts.site}/api/revalidate?secret=${encodeURIComponent(opts.secret)}&path=${encodeURIComponent(path)}`
    try {
      const res = await fetchImpl(url)
      if (!res.ok) log(`revalidate ${path} → ${res.status}`)
    } catch (err) {
      log(`revalidate ${path} failed: ${(err as Error).message}`)
    }
  }
}
