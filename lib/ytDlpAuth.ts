import { existsSync, mkdirSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

export type YtDlpAuthMode = "cookies_file" | "browser" | "none";

const B64_COOKIES_PATH = join(tmpdir(), "yt-dlp-cookies", "cookies.txt");
let b64CookiesResolved = false;
let b64CookiesPath: string | null = null;

/**
 * Hosted deploys pass cookies as YT_DLP_COOKIES_B64 (base64 of a Netscape
 * cookies.txt, or the raw file pasted by mistake). Write it to disk once so
 * yt-dlp can read it with --cookies.
 */
function getB64CookiesPath(): string | null {
  if (b64CookiesResolved) return b64CookiesPath;
  b64CookiesResolved = true;

  const raw = process.env.YT_DLP_COOKIES_B64?.trim();
  if (!raw) return null;

  try {
    const decoded =
      raw.includes("youtube.com") && raw.includes("\t")
        ? raw
        : Buffer.from(raw.replace(/\s+/g, ""), "base64").toString("utf8");
    if (!decoded.includes("youtube.com")) {
      console.error("YT_DLP_COOKIES_B64 decoded, but the result is not a YouTube cookie file");
      return null;
    }
    mkdirSync(join(tmpdir(), "yt-dlp-cookies"), { recursive: true });
    writeFileSync(B64_COOKIES_PATH, decoded.endsWith("\n") ? decoded : `${decoded}\n`, {
      mode: 0o600,
    });
    b64CookiesPath = B64_COOKIES_PATH;
  } catch (error) {
    console.error("Failed to decode YT_DLP_COOKIES_B64:", error);
  }
  return b64CookiesPath;
}

function getCookiesFilePath(): string | null {
  const cookiesFile = process.env.YT_DLP_COOKIES_FILE?.trim();
  if (cookiesFile && existsSync(cookiesFile)) return cookiesFile;
  return getB64CookiesPath();
}

export function getYtDlpProxy(): string | null {
  return process.env.YT_DLP_PROXY?.trim() || null;
}

export function getYtDlpAuthMode(): YtDlpAuthMode {
  if (getCookiesFilePath()) {
    return "cookies_file";
  }
  const cookiesFile = process.env.YT_DLP_COOKIES_FILE?.trim();
  if (cookiesFile && existsSync(cookiesFile)) {
    return "cookies_file";
  }

  const cookiesBrowser = process.env.YT_DLP_COOKIES_FROM_BROWSER?.trim();
  if (cookiesBrowser) {
    return "browser";
  }

  return "none";
}

/**
 * Route yt-dlp egress through a residential/rotating proxy. This is the actual
 * fix for the datacenter-IP "Sign in to confirm you're not a bot" error: it
 * changes the IP YouTube sees.
 */
export function getYtDlpProxyArgs(): string[] {
  const proxy = getYtDlpProxy();
  return proxy ? ["--proxy", proxy] : [];
}

/** Extra yt-dlp argv for YouTube sign-in / age-restricted videos. */
export function getYtDlpAuthArgs(): string[] {
  const proxyArgs = getYtDlpProxyArgs();

  const cookiesFile = getCookiesFilePath();
  if (cookiesFile) {
    return [...proxyArgs, "--cookies", cookiesFile];
  }

  const cookiesBrowser = process.env.YT_DLP_COOKIES_FROM_BROWSER?.trim();
  if (cookiesBrowser) {
    return [...proxyArgs, "--cookies-from-browser", cookiesBrowser];
  }

  return proxyArgs;
}

export function isAgeRestrictedYtDlpError(message: string): boolean {
  return (
    message.includes("Sign in to confirm your age") ||
    message.includes("confirm you're not a bot") ||
    message.includes("confirm you’re not a bot")
  );
}

/**
 * yt-dlp errors echo the whole command line, which includes the proxy URL and
 * its password. Strip credentials before a message is logged or shown.
 */
export function redactSecrets(message: string): string {
  return message
    .replace(/(--proxy\s+)\S+/g, "$1[redacted]")
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1[redacted]@");
}

export function formatYtDlpAuthHint(rawErrorMessage: string): string {
  const errorMessage = redactSecrets(rawErrorMessage);
  if (!isAgeRestrictedYtDlpError(errorMessage)) {
    return errorMessage;
  }

  const mode = getYtDlpAuthMode();
  if (mode === "none") {
    return (
      `${errorMessage}\n\n` +
      "This video requires a signed-in YouTube session. Set one of:\n" +
      "  YT_DLP_COOKIES_FROM_BROWSER=chrome   (browser where you're signed into YouTube)\n" +
      "  YT_DLP_COOKIES_FILE=/path/to/cookies.txt\n" +
      "Then restart the dev server. See .env.example in the project root."
    );
  }

  return (
    `${errorMessage}\n\n` +
    "YouTube cookies are configured but may be expired or from an account that has not confirmed age for this video. " +
    "Re-export cookies from a browser where you can play this video, or sign in and confirm your age on YouTube first."
  );
}

function summarizeYtDlpError(message: string): string {
  const line = message
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => entry && !entry.includes("googlevideo.com") && !entry.startsWith("http"));
  return (line ?? "yt-dlp failed").slice(0, 180);
}

export function logYtDlpFailure(
  location: string,
  error: unknown,
  context: Record<string, unknown> = {}
) {
  const message = redactSecrets(error instanceof Error ? error.message : String(error));
  // Retried attempts are logged too, so an abandoned attempt is visible.
  console.warn(context.willRetry === true ? "yt-dlp attempt failed, retrying" : "yt-dlp failed", {
    location,
    ...context,
    authMode: getYtDlpAuthMode(),
    ageRestricted: isAgeRestrictedYtDlpError(message),
    error: summarizeYtDlpError(message),
  });
}
