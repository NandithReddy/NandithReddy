// Fails if any image visible in the README doesn't load.
// Usage: node scripts/check-images.mjs [README.md]
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

/** Image URLs in HTML and Markdown form, ignoring anything commented out. */
export function imageUrls(markdown) {
  const visible = markdown.replace(/<!--[\s\S]*?-->/g, "");
  const html = [...visible.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)];
  const md = [...visible.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)];
  return [...new Set([...html, ...md].map((m) => m[1].replaceAll("&amp;", "&")))];
}

/** Checks an SVG stored in this repo: it must exist and really be an SVG. */
export async function checkLocalImage(path) {
  try {
    return (await readFile(path, "utf8")).startsWith("<svg") ? null : "not an SVG file";
  } catch (error) {
    return error.message;
  }
}

/** Returns null when the image loads, or the reason it doesn't. */
export async function checkImage(url, { fetchImpl = fetch, attempts = 3, delayMs = 3000 } = {}) {
  let problem;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delayMs);
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
      const type = res.headers.get("content-type") ?? "no content type";
      await res.body?.cancel();
      if (res.ok && type.startsWith("image/")) return null;
      problem = `HTTP ${res.status}, ${type}`;
    } catch (error) {
      problem = error.message;
    }
  }
  return problem;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const readme = process.argv[2] ?? "README.md";
  const urls = imageUrls(await readFile(readme, "utf8"));
  const queue = [...urls];
  const broken = [];
  const worker = async () => {
    for (let url; (url = queue.shift()); ) {
      const problem = await (url.startsWith("https://")
        ? checkImage(url)
        : checkLocalImage(resolve(dirname(readme), url)));
      if (problem) broken.push(`${problem}: ${url}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`${urls.length - broken.length} of ${urls.length} images load`);
  for (const line of broken) console.error(`BROKEN  ${line}`);
  if (broken.length || !urls.length) process.exitCode = 1;
}
