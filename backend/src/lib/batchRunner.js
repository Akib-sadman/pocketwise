// Walks a large table in fixed-size pages (keyed on the last id seen, so each page is an index range scan and the
// whole table is never in memory), handling a few items at a time. `renew` is called between pages to keep the job's
// lease alive; if it reports the lease was lost, the run stops.
export async function processInBatches({ fetchPage, keyOf, handle, onError, renew, batchSize = 200, concurrency = 2 }) {
  let after = null
  let total = 0
  let succeeded = 0
  let failed = 0
  let aborted = false

  for (;;) {
    const page = await fetchPage(after, batchSize)
    if (page.length === 0) break
    after = keyOf(page[page.length - 1])
    total += page.length

    let next = 0
    const worker = async () => {
      while (next < page.length) {
        const item = page[next++]
        try {
          await handle(item)
          succeeded++
        } catch (err) {
          failed++
          onError?.(item, err)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, page.length) }, worker))

    if (page.length < batchSize) break
    if (renew && !(await renew())) {
      aborted = true
      break
    }
  }
  return { total, succeeded, failed, aborted }
}
