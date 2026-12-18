// Fetches the contribution calendar via GitHub GraphQL and renders assets/activity.svg
//   env: GH_TOKEN, GH_USER (default: jhrahman)
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(root, "assets/activity.svg");
const USER = process.env.GH_USER || "jhrahman";
const FONT = "'Fira Code',ui-monospace,SFMono-Regular,Menlo,monospace";
const fmt = (n) => n.toLocaleString("en-US");

const QUERY = `query($login:String!){user(login:$login){contributionsCollection{
  totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions
  contributionCalendar{totalContributions weeks{contributionDays{date contributionCount weekday}}}}}}`;

async function fetchCalendar() {
  const token = process.env.GH_TOKEN;
  if (!token) throw new Error("GH_TOKEN is not set");
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "activity-updater" },
    body: JSON.stringify({ query: QUERY, variables: { login: USER } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors || json)}`);
  return json.data.user.contributionsCollection;
}

function streaks(days) {
  let longest = 0, run = 0;
  for (const d of days) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let i = days.length - 1;
  if (days[i].contributionCount === 0) i--; // today may not have activity yet
  let current = 0;
  for (; i >= 0 && days[i].contributionCount > 0; i--) current++;
  return { current, longest };
}

const LEVELS = ["#161b22", "#0e3a4a", "#14627c", "#1D87A9", "#5CC0DE"];

function render(c) {
  const weeks = c.contributionCalendar.weeks;
  const days = weeks.flatMap((w) => w.contributionDays);
  const max = Math.max(...days.map((d) => d.contributionCount), 1);
  const level = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const { current, longest } = streaks(days);
  const last = [...days].reverse().find((d) => d.contributionCount > 0);

  const CELL = 11, GAP = 3, STEP = CELL + GAP;
  const PAD = 24, GX = PAD + 22, GY = 122;
  const width = GX + weeks.length * STEP + PAD - GAP;
  const height = GY + 7 * STEP + 44;

  const text = (x, y, size, fill, body, extra = "") =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${fill}" ${extra}>${body}</text>`;

  // stat tiles
  const stats = [
    ["CONTRIBUTIONS", fmt(c.contributionCalendar.totalContributions)],
    ["COMMITS", fmt(c.totalCommitContributions)],
    ["PULL REQUESTS", fmt(c.totalPullRequestContributions)],
    ["CURRENT STREAK", `${current}d`],
    ["LONGEST STREAK", `${longest}d`],
  ];
  const colW = (width - PAD * 2) / stats.length;
  const statSvg = stats
    .map(([label, val], i) => {
      const x = PAD + i * colW;
      return (
        (i ? `<line x1="${x - 10}" y1="52" x2="${x - 10}" y2="88" stroke="#1D87A9" stroke-opacity="0.3"/>` : "") +
        text(x, 62, 8.5, "#8b949e", label, 'letter-spacing="1.4"') +
        text(x, 86, 20, "#e6edf3", val, 'font-weight="700"')
      );
    })
    .join("\n");

  // month labels
  const months = [];
  let prev = -1;
  weeks.forEach((w, i) => {
    const m = new Date(w.contributionDays[0].date + "T00:00:00Z").getUTCMonth();
    if (m !== prev && i < weeks.length - 2 && !(prev === -1 && i === 0 && new Date(weeks[3].contributionDays[0].date + "T00:00:00Z").getUTCMonth() !== m)) {
      months.push(text(GX + i * STEP, GY - 10, 8.5, "#8b949e", new Date(Date.UTC(2000, m, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" })));
    }
    prev = m;
  });

  const dayLabels = [[1, "Mon"], [3, "Wed"], [5, "Fri"]]
    .map(([r, l]) => text(PAD, GY + r * STEP + 9, 8, "#8b949e", l))
    .join("\n");

  const cells = weeks
    .map((w, i) =>
      w.contributionDays
        .map((d) => {
          const x = GX + i * STEP, y = GY + d.weekday * STEP;
          return `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2.5" fill="${LEVELS[level(d.contributionCount)]}"><title>${d.date}: ${d.contributionCount} contribution${d.contributionCount === 1 ? "" : "s"}</title></rect>`;
        })
        .join("")
    )
    .join("\n");

  // red "bug" blip on the most recent active day
  let blip = "";
  if (last) {
    weeks.forEach((w, i) => w.contributionDays.forEach((d) => {
      if (d.date === last.date) {
        const cx = GX + i * STEP + CELL / 2, cy = GY + d.weekday * STEP + CELL / 2;
        blip = `<circle cx="${cx}" cy="${cy}" r="2.6" fill="#E24B4A"><animate attributeName="opacity" values="1;0.25;1" dur="2s" repeatCount="indefinite"/></circle>`;
      }
    }));
  }

  // legend
  const ly = GY + 7 * STEP + 16;
  const lx = width - PAD - (5 * STEP + 62);
  const legend =
    text(lx - 30, ly + 9, 8, "#8b949e", "Less") +
    LEVELS.map((c2, i) => `<rect x="${lx + i * STEP}" y="${ly}" width="${CELL}" height="${CELL}" rx="2.5" fill="${c2}"/>`).join("") +
    text(lx + 5 * STEP + 4, ly + 9, 8, "#8b949e", "More");

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="GitHub contribution activity for ${USER}">
<title>${USER}: ${fmt(c.contributionCalendar.totalContributions)} contributions in the last year</title>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="#0d1117" stroke="#1D87A9" stroke-opacity="0.5"/>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="#1D87A9" fill-opacity="0.05"/>
${text(PAD, 32, 10, "#5CC0DE", "&gt; CONTRIBUTION ACTIVITY", 'letter-spacing="2" font-weight="700"')}
${statSvg}
${months.join("\n")}
${dayLabels}
${cells}
${blip}
${legend}
</svg>
`;
}

const data = await fetchCalendar();
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, render(data));
console.log(`total=${data.contributionCalendar.totalContributions}`);
