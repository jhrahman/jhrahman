# Profile view counter

Cloudflare Worker + KV that serves an SVG with the profile view count.

## Deploy
```sh
cd counter
npx wrangler login
npx wrangler kv namespace create VIEWS   # paste the printed id into wrangler.toml
npx wrangler deploy                      # prints the *.workers.dev URL
```

## Local test
```sh
npx wrangler dev
# http://localhost:8787/?preview=1  -> render without counting
# http://localhost:8787/            -> counts a view
```
