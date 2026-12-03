import { availableParallelism } from 'node:os'

/**
 * Sizes the libuv thread pool before anything in the process touches it.
 *
 * Every sharp call is queued onto libuv's thread pool, and that pool belongs
 * to the process rather than to a thread: the image workers all share it with
 * the main thread's thumbnails, probes and asynchronous file writes. It holds
 * four threads unless told otherwise, so however many workers the pool started,
 * no more than four images were ever being decoded or encoded at once and the
 * rest of the workers sat waiting for a slot.
 *
 * Measured on a ten core machine with nine workers converting 4000 by 3000
 * JPEGs, lifting the limit took a batch from 4.65 to 2.98 seconds for WebP and
 * from 7.2 to 4.2 seconds for MozJPEG. The gain grows with the core count.
 *
 * libuv reads the variable once, when the pool is first used, so this module
 * has to be the first import of the main entry. An explicit value in the
 * environment is left alone so the pool can still be tuned from outside.
 */
if (!process.env.UV_THREADPOOL_SIZE) {
  // One thread per worker plus headroom for the inspection and file traffic
  // on the main thread. Idle pool threads cost a stack reservation and nothing
  // else, so erring high is cheap.
  const size = Math.min(64, Math.max(8, availableParallelism() + 4))
  process.env.UV_THREADPOOL_SIZE = String(size)
}
