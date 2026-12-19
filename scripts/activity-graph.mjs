// Draws the "Contribution Activity" chart in the profile README.
// Usage: GITHUB_TOKEN=... node scripts/activity-graph.mjs <username> <output.svg>
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

const WIDTH = 1200;
const HEIGHT = 340;
const PLOT = { left: 64, right: 1168, top: 84, bottom: 284 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const QUERY = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

export async function fetchCalendar(login, token, fetchImpl = fetch) {
  const res = await fetchImpl("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "User-Agent": "activity-graph" },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });
  if (!res.ok) throw new Error(`GitHub API returned HTTP ${res.status}`);
  const { data, errors } = await res.json();
  const calendar = data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar) throw new Error(`No contribution data: ${errors?.[0]?.message ?? "unknown error"}`);
  return calendar;
}

export function weeklyTotals(calendar) {
  return calendar.weeks
    .filter((week) => week.contributionDays.length > 0)
    .map(({ contributionDays: days }) => ({
      date: days[0].date,
      count: days.reduce((sum, day) => sum + day.contributionCount, 0),
    }));
}

/** Whole-number axis step that covers `max` in at most 4 steps. */
export function axisStep(max) {
  for (let scale = 1; ; scale *= 10) {
    for (const n of [1, 2, 5]) if (n * scale * 4 >= max) return n * scale;
  }
}

export function renderSvg(weeks, total) {
  if (weeks.length < 2) throw new Error("Not enough data to draw a graph");

  const step = axisStep(Math.max(...weeks.map((w) => w.count)));
  const top = step * 4;
  const x = (i) => +(PLOT.left + (i / (weeks.length - 1)) * (PLOT.right - PLOT.left)).toFixed(1);
  const y = (n) => +(PLOT.bottom - (n / top) * (PLOT.bottom - PLOT.top)).toFixed(1);

  // Horizontal control points keep the curve from dipping below zero.
  const line = weeks
    .map(({ count }, i) => {
      if (i === 0) return `M${x(0)},${y(count)}`;
      const mid = +((x(i - 1) + x(i)) / 2).toFixed(1);
      return `C${mid},${y(weeks[i - 1].count)} ${mid},${y(count)} ${x(i)},${y(count)}`;
    })
    .join(" ");

  const grid = [0, 1, 2, 3, 4].map((i) => {
    const at = y(i * step);
    return `<line x1="${PLOT.left}" x2="${PLOT.right}" y1="${at}" y2="${at}" stroke="#1B2A4A"/><text x="${PLOT.left - 12}" y="${at + 4}" text-anchor="end">${i * step}</text>`;
  });

  const month = (w) => Number(w.date.slice(5, 7)) - 1;
  const labels = weeks.flatMap((w, i) =>
    i > 0 && month(w) !== month(weeks[i - 1])
      ? [`<text x="${x(i)}" y="${PLOT.bottom + 26}" text-anchor="middle">${MONTHS[month(w)]}</text>`]
      : []
  );

  const points = weeks.flatMap((w, i) =>
    w.count > 0 ? [`<circle cx="${x(i)}" cy="${y(w.count)}" r="3.5"/>`] : []
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${total} contributions in the last 12 months, shown by week">
<defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E5FA8" stop-opacity=".75"/><stop offset="1" stop-color="#1E5FA8" stop-opacity=".1"/></linearGradient></defs>
<rect width="${WIDTH}" height="${HEIGHT}" rx="6" fill="#0B1E3F"/>
<g font-family="'Segoe UI', Ubuntu, Helvetica, Arial, sans-serif" font-size="14" fill="#8AA0BD">
<text x="${WIDTH / 2}" y="36" text-anchor="middle" font-size="20" font-weight="600" fill="#22D3EE">Contribution Activity</text>
<text x="${WIDTH / 2}" y="60" text-anchor="middle">${total} contributions in the last 12 months, by week</text>
${grid.join("\n")}
${labels.join("\n")}
</g>
<path d="${line} L${PLOT.right},${PLOT.bottom} L${PLOT.left},${PLOT.bottom} Z" fill="url(#area)"/>
<path d="${line}" fill="none" stroke="#3B82F6" stroke-width="2.5"/>
<g fill="#22D3EE">${points.join("")}</g>
</svg>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [login, output] = process.argv.slice(2);
  const token = process.env.GITHUB_TOKEN;
  if (!login || !output || !token) {
    console.error("Usage: GITHUB_TOKEN=... node scripts/activity-graph.mjs <username> <output.svg>");
    process.exit(1);
  }
  const calendar = await fetchCalendar(login, token);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, renderSvg(weeklyTotals(calendar), calendar.totalContributions));
  console.log(`Wrote ${output} (${calendar.totalContributions} contributions)`);
}
