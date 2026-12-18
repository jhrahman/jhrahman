// Fetches the contribution calendar via GitHub GraphQL and renders assets/activity.svg
// Compact (460px wide) layout so it stays readable when GitHub scales it down on phones.
//   env: GH_TOKEN, GH_USER (default: jhrahman)
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(root, "assets/activity.svg");
const USER = process.env.GH_USER || "jhrahman";
const FONT = "'Fira Code',ui-monospace,SFMono-Regular,Menlo,monospace";
const fmt = (n) => n.toLocaleString("en-US");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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
  const allWeeks = c.contributionCalendar.weeks;
  const days = allWeeks.flatMap((w) => w.contributionDays);
  const { current, longest } = streaks(days);
  const activeDays = days.filter((d) => d.contributionCount > 0).length;
  const last = [...days].reverse().find((d) => d.contributionCount > 0);

  const W = 460, PAD = 24;
  const text = (x, y, size, fill, body, extra = "") =>
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${fill}" ${extra}>${body}</text>`;
  const sep = (y) => `<line x1="${PAD}" y1="${y}" x2="${W - PAD}" y2="${y}" stroke="#1D87A9" stroke-opacity="0.25"/>`;

  // ---- stat tiles: 3 x 2
  const tiles = [
    ["CONTRIBUTIONS", fmt(c.contributionCalendar.totalContributions)],
    ["COMMITS", fmt(c.totalCommitContributions)],
    ["PULL REQUESTS", fmt(c.totalPullRequestContributions)],
    ["CURRENT STREAK", `${current}d`],
    ["LONGEST STREAK", `${longest}d`],
    ["ACTIVE DAYS", fmt(activeDays)],
  ];
  const tw = (W - PAD * 2) / 3;
  const tileSvg = tiles
    .map(([label, val], i) => {
      const col = i % 3, row = Math.floor(i / 3);
      const x = PAD + col * tw, y = 72 + row * 58;
      return (
        (col ? `<line x1="${x - 10}" y1="${y - 12}" x2="${x - 10}" y2="${y + 28}" stroke="#1D87A9" stroke-opacity="0.25"/>` : "") +
        text(x, y, 9.5, "#8b949e", label, 'letter-spacing="1.2"') +
        text(x, y + 26, 24, "#e6edf3", val, 'font-weight="700"')
      );
    })
    .join("\n");

  // ---- monthly bars (last 12 calendar months, ending this month)
  const byMonth = new Map();
  for (const d of days) {
    const k = d.date.slice(0, 7);
    byMonth.set(k, (byMonth.get(k) || 0) + d.contributionCount);
  }
  const keys = [...byMonth.keys()].sort().slice(-12);
  const vals = keys.map((k) => byMonth.get(k));
  const maxM = Math.max(...vals, 1);
  const slot = (W - PAD * 2) / keys.length;
  const BASE = 262, BH = 52;
  const bars = keys
    .map((k, i) => {
      const v = vals[i];
      const h = v === 0 ? 2 : Math.max(3, Math.round((v / maxM) * BH));
      const x = PAD + i * slot + (slot - 20) / 2;
      const isNow = i === keys.length - 1;
      const fill = v === 0 ? "#161b22" : isNow ? "#5CC0DE" : "#1D87A9";
      return (
        `<rect x="${x}" y="${BASE - h}" width="20" height="${h}" rx="3" fill="${fill}" fill-opacity="${isNow ? 1 : 0.85}"><title>${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}: ${v} contributions</title></rect>` +
        text(x + 10, BASE - h - 5, 9.5, isNow ? "#e6edf3" : "#8b949e", v, 'text-anchor="middle"') +
        text(x + 10, BASE + 16, 10, isNow ? "#e6edf3" : "#8b949e", MONTHS[+k.slice(5) - 1], 'text-anchor="middle"')
      );
    })
    .join("\n");

  // ---- heatmap (last 26 weeks)
  const weeks = allWeeks.slice(-26);
  const hdays = weeks.flatMap((w) => w.contributionDays);
  const maxD = Math.max(...hdays.map((d) => d.contributionCount), 1);
  const level = (n) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / maxD) * 4)));
  const CELL = 11, GAP = 3, STEP = CELL + GAP;
  const GX = PAD + 28, GY = 346;
  const cells = weeks
    .map((w, i) =>
      w.contributionDays
        .map((d) => {
          const x = GX + i * STEP, y = GY + d.weekday * STEP;
          return `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2.5" fill="${LEVELS[level(d.contributionCount)]}"><title>${d.date}: ${d.contributionCount}</title></rect>`;
        })
        .join("")
    )
    .join("\n");

  const mlabels = [];
  let prev = -1;
  weeks.forEach((w, i) => {
    const m = new Date(w.contributionDays[0].date + "T00:00:00Z").getUTCMonth();
    const nextM = new Date(weeks[Math.min(i + 4, weeks.length - 1)].contributionDays[0].date + "T00:00:00Z").getUTCMonth();
    const crowded = i === 0 && nextM !== m && new Date(weeks[3].contributionDays[0].date + "T00:00:00Z").getUTCMonth() !== m;
    if (m !== prev && i <= weeks.length - 3 && !crowded) mlabels.push(text(GX + i * STEP, GY - 9, 9.5, "#8b949e", MONTHS[m]));
    prev = m;
  });
  const dlabels = [[1, "Mon"], [3, "Wed"], [5, "Fri"]]
    .map(([r, l]) => text(PAD, GY + r * STEP + 9, 9, "#8b949e", l))
    .join("\n");

  let blip = "";
  if (last) {
    weeks.forEach((w, i) =>
      w.contributionDays.forEach((d) => {
        if (d.date === last.date) {
          blip = `<circle cx="${GX + i * STEP + CELL / 2}" cy="${GY + d.weekday * STEP + CELL / 2}" r="2.6" fill="#E24B4A"><animate attributeName="opacity" values="1;0.25;1" dur="2s" repeatCount="indefinite"/></circle>`;
        }
      })
    );
  }

  const ly = GY + 7 * STEP + 12;
  const lx = W - PAD - (5 * STEP + 26);
  const legend =
    text(lx - 30, ly + 9, 9, "#8b949e", "Less") +
    LEVELS.map((c2, i) => `<rect x="${lx + i * STEP}" y="${ly}" width="${CELL}" height="${CELL}" rx="2.5" fill="${c2}"/>`).join("") +
    text(lx + 5 * STEP + 4, ly + 9, 9, "#8b949e", "More");

  const H = ly + CELL + 22;

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="GitHub contribution activity for ${USER}">
<title>${USER}: ${fmt(c.contributionCalendar.totalContributions)} contributions in the last year</title>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="#0d1117" stroke="#1D87A9" stroke-opacity="0.5"/>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="#1D87A9" fill-opacity="0.05"/>
${text(PAD, 34, 11, "#5CC0DE", "&gt; CONTRIBUTION ACTIVITY", 'letter-spacing="2" font-weight="700"')}
${text(W - PAD, 34, 9.5, "#8b949e", "LAST 12 MONTHS", 'letter-spacing="1.2" text-anchor="end"')}
${tileSvg}
${sep(166)}
${text(PAD, 190, 9.5, "#8b949e", "MONTHLY", 'letter-spacing="1.4"')}
${bars}
${sep(298)}
${text(PAD, 322, 9.5, "#8b949e", "LAST 26 WEEKS", 'letter-spacing="1.4"')}
${mlabels.join("\n")}
${dlabels}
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
