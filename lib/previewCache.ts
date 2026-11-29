import { copyFileSync, existsSync, mkdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { v4 as uuidv4 } from "uuid";

/**
 * Finished preview clips, kept briefly so a download of the exact same clip
 * can reuse the file instead of downloading and processing it again.
 * Lives outside the job tmp directory, which is swept when the app is idle.
 */
const CACHE_DIR = join(tmpdir(), "yt-trimmer-preview-cache");
const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 2;

interface Entry {
  path: string;
  storedAt: number;
}

const entries = new Map<string, Entry>();

export interface ClipKey {
  canonicalUrl: string;
  localSourcePath: string | null;
  startTime: number;
  endTime: number;
  speed: number;
}

function keyOf(clip: ClipKey): string {
  return [clip.canonicalUrl, clip.localSourcePath ?? "", clip.startTime, clip.endTime, clip.speed].join("|");
}

function removeEntry(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  entries.delete(key);
  rmSync(entry.path, { force: true });
}

function pruneExpired(now = Date.now()) {
  for (const [key, entry] of entries) {
    if (now - entry.storedAt > TTL_MS || !existsSync(entry.path)) removeEntry(key);
  }
}

/** Copy a finished preview into the cache. Failures only cost the speed-up. */
export function storePreview(clip: ClipKey, outputPath: string) {
  try {
    pruneExpired();
    const key = keyOf(clip);
    removeEntry(key);
    while (entries.size >= MAX_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      removeEntry(oldest);
    }
    mkdirSync(CACHE_DIR, { recursive: true });
    const path = join(CACHE_DIR, `${uuidv4()}.mp4`);
    copyFileSync(outputPath, path);
    entries.set(key, { path, storedAt: Date.now() });
  } catch (error) {
    console.warn("Could not cache preview", error instanceof Error ? error.message : error);
  }
}

/** Copy a cached preview of the same clip to outputPath. Returns false on a miss. */
export function restorePreview(clip: ClipKey, outputPath: string): boolean {
  pruneExpired();
  const entry = entries.get(keyOf(clip));
  if (!entry) return false;
  try {
    copyFileSync(entry.path, outputPath);
    return true;
  } catch {
    rmSync(outputPath, { force: true });
    return false;
  }
}
