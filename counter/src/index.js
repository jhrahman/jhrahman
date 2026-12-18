const KEY = "count";

function fmt(n) {
  return n.toLocaleString("en-US");
}

function svg(count) {
  const text = fmt(count);
  const width = Math.max(200, 118 + text.length * 11 + 22);
  return `<svg width="${width}" height="40" viewBox="0 0 ${width} 40" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Profile views: ${text}">
<title>Profile views: ${text}</title>
<rect x="0.5" y="0.5" width="${width - 1}" height="39" rx="8" fill="#0d1117" stroke="#1D87A9" stroke-opacity="0.5"/>
<rect x="0.5" y="0.5" width="${width - 1}" height="39" rx="8" fill="#1D87A9" fill-opacity="0.05"/>
<circle cx="22" cy="20" r="12" fill="none" stroke="#1D87A9" stroke-width="0.8" opacity="0.5"/>
<circle cx="22" cy="20" r="6" fill="none" stroke="#1D87A9" stroke-width="0.8" opacity="0.35"/>
<line x1="10" y1="20" x2="34" y2="20" stroke="#1D87A9" stroke-width="0.5" opacity="0.3"/>
<line x1="22" y1="8" x2="22" y2="32" stroke="#1D87A9" stroke-width="0.5" opacity="0.3"/>
<g><animateTransform attributeName="transform" type="rotate" from="0 22 20" to="-360 22 20" dur="3.2s" repeatCount="indefinite"/>
<line x1="22" y1="20" x2="34" y2="20" stroke="#5CC0DE" stroke-width="1.2" stroke-linecap="round"/>
<circle cx="30" cy="20" r="2.2" fill="#E24B4A"/></g>
<text x="46" y="16" font-family="'Fira Code',ui-monospace,SFMono-Regular,Menlo,monospace" font-size="8.5" letter-spacing="1.6" fill="#8b949e">PROFILE VIEWS</text>
<text x="46" y="31" font-family="'Fira Code',ui-monospace,SFMono-Regular,Menlo,monospace" font-size="14" font-weight="700" fill="#e6edf3">${text}<tspan fill="#5CC0DE">_</tspan></text>
</svg>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", { status: 405 });
    }
    if (url.pathname !== "/" && url.pathname !== "/views.svg") {
      return new Response("Not Found", { status: 404 });
    }

    let count = parseInt((await env.VIEWS.get(KEY)) || "0", 10) || 0;
    if (!url.searchParams.has("preview") && request.method === "GET") {
      count += 1;
      try {
        await env.VIEWS.put(KEY, String(count));
      } catch (_) {
        count -= 1; // write failed (e.g. daily limit): show last known count
      }
    }

    return new Response(svg(count), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
        Expires: "0",
      },
    });
  },
};
