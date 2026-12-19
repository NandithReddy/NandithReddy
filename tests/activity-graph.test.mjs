import assert from "node:assert/strict";
import { test } from "node:test";
import { axisStep, fetchCalendar, renderSvg, weeklyTotals } from "../scripts/activity-graph.mjs";

const day = (date, contributionCount) => ({ date, contributionCount });
const weeks = (...counts) =>
  counts.map((count, i) => ({ date: new Date(Date.UTC(2026, 0, 4 + i * 7)).toISOString().slice(0, 10), count }));
const respond = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test("adds up contributions by week", () => {
  const calendar = {
    weeks: [
      { contributionDays: [day("2026-01-04", 2), day("2026-01-05", 3)] },
      { contributionDays: [] },
      { contributionDays: [day("2026-01-11", 1)] },
    ],
  };
  assert.deepEqual(weeklyTotals(calendar), [
    { date: "2026-01-04", count: 5 },
    { date: "2026-01-11", count: 1 },
  ]);
});

test("picks an axis that always fits the data", () => {
  for (const [max, step] of [[0, 1], [4, 1], [5, 2], [9, 5], [40, 10], [41, 20], [1000, 500]]) {
    assert.equal(axisStep(max), step, `max ${max}`);
  }
});

test("draws the total, month labels and one dot per active week", () => {
  const svg = renderSvg(weeks(0, 3, 0, 8, 1, 0), 12);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 1200 340"/);
  assert.match(svg, /12 contributions in the last 12 months/);
  assert.match(svg, />Feb</);
  assert.equal(svg.match(/<circle/g).length, 3);
});

test("stays valid and inside the plot area, even with no activity", () => {
  for (const data of [weeks(0, 0, 0), weeks(0, 500, 0, 7)]) {
    const svg = renderSvg(data, 0);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
    const curve = svg.match(/<path d="([^"]+)" fill="none"/)[1];
    const ys = [...curve.matchAll(/,([\d.-]+)/g)].map((m) => Number(m[1]));
    assert.ok(ys.every((y) => y >= 84 && y <= 284), `out of range: ${ys}`);
  }
});

test("refuses to draw without enough data", () => {
  assert.throws(() => renderSvg([], 0), /Not enough data/);
});

test("requests the right user and returns their calendar", async () => {
  const calendar = { totalContributions: 1, weeks: [] };
  let sent;
  const result = await fetchCalendar("someone", "token", async (url, init) => {
    sent = { url, ...init };
    return new Response(
      JSON.stringify({ data: { user: { contributionsCollection: { contributionCalendar: calendar } } } })
    );
  });
  assert.deepEqual(result, calendar);
  assert.equal(JSON.parse(sent.body).variables.login, "someone");
  assert.equal(sent.headers.Authorization, "bearer token");
});

test("fails clearly on API errors, so a bad graph is never published", async () => {
  await assert.rejects(fetchCalendar("x", "t", respond({}, 401)), /HTTP 401/);
  await assert.rejects(
    fetchCalendar("x", "t", respond({ data: { user: null }, errors: [{ message: "Not found" }] })),
    /Not found/
  );
});
