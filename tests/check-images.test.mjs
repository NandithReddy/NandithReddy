import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkImage, imageUrls } from "../scripts/check-images.mjs";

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
