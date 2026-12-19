import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkImage, checkLocalImage, imageUrls } from "../scripts/check-images.mjs";

const reply = (status, type) => async () => new Response("x", { status, headers: { "content-type": type } });
const fast = { attempts: 2, delayMs: 0 };

test("finds HTML and Markdown images, skipping comments and duplicates", () => {
  const md = `<img width="1" src="https://a.test/1?x=1&amp;y=2" alt="" />
![B](https://a.test/2) ![B](https://a.test/2)
<!-- <img src="https://a.test/hidden" />
![H](https://a.test/hidden2) -->
[link](https://a.test/page)`;
  assert.deepEqual(imageUrls(md), ["https://a.test/1?x=1&y=2", "https://a.test/2"]);
});

test("accepts an image that loads", async () => {
  assert.equal(await checkImage("u", { ...fast, fetchImpl: reply(200, "image/svg+xml") }), null);
});

test("reports the failure that broke the old activity graph", async () => {
  assert.match(await checkImage("u", { ...fast, fetchImpl: reply(402, "text/plain") }), /HTTP 402/);
});

test("reports a page served in place of an image", async () => {
  assert.match(await checkImage("u", { ...fast, fetchImpl: reply(200, "text/html") }), /text\/html/);
});

test("retries after a temporary failure", async () => {
  let calls = 0;
  const fetchImpl = async () => {
    if (++calls === 1) throw new Error("timeout");
    return reply(200, "image/png")();
  };
  assert.equal(await checkImage("u", { ...fast, fetchImpl }), null);
  assert.equal(calls, 2);
});

test("README shows the current location and the self-hosted graph", async () => {
  const urls = imageUrls(await readFile(new URL("../README.md", import.meta.url), "utf8"));
  assert.ok(urls.some((u) => u.includes("Cincinnati")));
  assert.ok(urls.some((u) => u.endsWith("/output/activity-graph.svg")));
  assert.ok(!urls.some((u) => u.includes("github-readme-activity-graph")));
});

test("images stored in the repo exist, and their badges have a logo", async () => {
  const root = new URL("../", import.meta.url);
  const local = imageUrls(await readFile(new URL("README.md", root), "utf8")).filter((u) => !u.startsWith("https://"));
  assert.ok(local.length > 0);
  for (const path of local) {
    assert.equal(await checkLocalImage(new URL(path, root)), null, path);
    assert.match(await readFile(new URL(path, root), "utf8"), /<image /, `${path} has no logo`);
  }
  assert.match(await checkLocalImage(new URL("assets/missing.svg", root)), /ENOENT/);
});

test("README links to the portfolio, LinkedIn and email", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  for (const href of [
    "https://nandith-reddy.vercel.app",
    "https://www.linkedin.com/in/nandith-reddy-355708245",
    "mailto:NandithReddy.NR@gmail.com",
  ]) {
    assert.ok(readme.includes(`<a href="${href}">`), href);
  }
});
