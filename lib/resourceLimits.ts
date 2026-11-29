/**
 * Resource knobs for small hosts. The defaults suit a desktop machine. On a
 * 512 MB instance, set FFMPEG_THREADS=1, YT_DLP_CONCURRENT_FRAGMENTS=4 and
 * YT_PROCESS_MAX_CONCURRENT_JOBS=1 so a single job fits in memory.
 */
function positiveIntEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name]?.trim() ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** "0" lets x264 pick one thread per reported CPU, which is costly in memory. */
export const FFMPEG_THREADS = String(positiveIntEnv("FFMPEG_THREADS", 0));

export const YT_DLP_CONCURRENT_FRAGMENTS = positiveIntEnv("YT_DLP_CONCURRENT_FRAGMENTS", 24);
