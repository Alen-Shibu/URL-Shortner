## Performance Testing

### V1 — Baseline

#### Load Test — 10 VUs

| Metric | Result |
|---|---:|
| Requests | 519 |
| Throughput | 51.3 req/s |
| Error rate | 0% |
| Average latency | 194 ms |
| p95 latency | 657 ms |

The service successfully handled the test with no failed requests.

---

#### Load Test — 100 VUs

| Metric | Result |
|---|---:|
| Requests | 563 |
| Throughput | 48.7 req/s |
| Error rate | 0% |
| Average latency | 1.92 s |
| p95 latency | 2.96 s |

Increasing concurrency did not increase throughput and significantly
increased latency, indicating that the system had reached a bottleneck.

---

#### Stress Test — 1,000 VUs

| Metric | Result |
|---|---:|
| Maximum VUs | 1,000 |
| Requests | 53,430 |
| Throughput | ~2,000 req/s |
| Error rate | 99.02% |
| Failed requests | 52,911 |
| Successful requests | 519 |
| Maximum latency | 22.09 s |

The system was unable to sustain 1,000 concurrent VUs. Although k6
generated approximately 2,000 requests/sec, 99.02% of requests failed,
so this should not be interpreted as the application's throughput.

The successful requests experienced very high latency, with the
`expected_response:true` subset averaging approximately 20.14 seconds.

This stress test establishes the failure boundary of the current
implementation and provides a baseline for subsequent optimizations.

## Redis Redirect Cache

Redis caches active short URL destinations so repeat redirects can avoid
reading the destination document from MongoDB. MongoDB remains the source of
truth and still atomically increments the click count; Phase 3 click-event
tracking and analytics continue to use MongoDB.

### Redirect flow

1. The backend looks up `url:v1:<shortId>` in Redis.
2. On a cache hit, it uses the cached destination and URL ID, and performs a
   MongoDB conditional click-counter update. It does not query MongoDB for the
   destination document.
3. On a miss, it atomically finds an active, non-expired URL in MongoDB while
   incrementing its clicks, then caches the destination metadata.
4. Click-event recording and the HTTP redirect response continue as before.

The cache TTL defaults to 300 seconds. For links with an expiration date, the
TTL is capped so the cached entry expires no later than the link. Nonexistent,
inactive, and expired links are not cached. Redirect metrics are available at
`GET /metrics/redirects`; hit ratio is based on cache lookups, and latency
averages count successful redirects only. Percentiles use a bounded rolling
sample of the most recent successful redirects.

### Invalidation and Redis outages

URL model save, update, and deletion operations invalidate the corresponding
cache entry. A generation check prevents an in-flight MongoDB cache miss from
writing an old destination after invalidation. When Redis reconnects, the URL
cache namespace is cleared before cache reads resume. Redirects bypass Redis
and use MongoDB while Redis is unavailable. If invalidation fails, the cache
is disabled and Redis is reconnected so its entries are cleared before it is
used again. The TTL is an additional bound on entry lifetime.

This repository currently has no public URL edit, delete, or deactivate API.
The model supports `isActive` state and its MongoDB mutation hooks invalidate
those changes; adding user-facing management routes is outside this phase.

### Configure and run Redis locally

The backend reads these variables (copy `backend/.env.example` to
`backend/.env` and adjust as needed):

| Variable | Description | Default |
|---|---|---|
| `REDIS_URL` | Redis connection URL, including credentials when required. If unset, caching is disabled. | Unset |
| `REDIS_CACHE_TTL_SECONDS` | Maximum cache lifetime in seconds. | `300` |

Install Redis using the instructions for your operating system, or run an
existing local Redis service. In a terminal where `redis-server` is on your
PATH, start it with:

```powershell
redis-server
```

In another terminal, check that it is ready:

```powershell
redis-cli ping
```

The reply should be `PONG`. The default connection URL expects Redis at
`localhost:6379`. Then start the backend as usual:

```powershell
cd backend
npm install
npm run dev
```

If Redis is not running or `REDIS_URL` is unset, the backend continues to
serve redirects through MongoDB.

## Asynchronous Click Analytics (Phase 5)

Redirects still increment the URL click counter in MongoDB. The click-event
payload (event ID, URL ID, click time, referrer, browser, device, and country
code) is submitted to the `click-analytics` BullMQ queue. A worker started by
the backend persists queued events into the existing `ClickEvent` collection,
so analytics endpoints continue to read the same event data.

Queue jobs use five attempts with exponential backoff. Completed jobs are
retained up to one day / 1,000 jobs; failed jobs up to seven days / 5,000 jobs.
MongoDB stores a unique sparse `eventId`, and the worker uses an upsert, so a
retry or late queue submission after a fallback write does not create another
analytics event.

The queue and worker use dedicated Redis connections and reuse `REDIS_URL`;
the redirect cache keeps using its existing connection. No additional Phase 5
environment variables are required. Start Redis and MongoDB, set the existing
backend environment variables, then run:

```powershell
cd backend
npm install
npm run dev
```

The worker starts with the backend and closes with it on `SIGINT` or `SIGTERM`.
If queue submission fails or takes more than two seconds, the backend falls
back to an idempotent MongoDB write and still returns the redirect response.
If both queue and fallback persistence fail, the redirect still succeeds and
the failure is logged; that event cannot be recovered automatically.

## Production Engineering (Phase 6)

### Architecture

Docker Compose runs the React/Vite build behind Nginx, the Express API, MongoDB,
and Redis. MongoDB and Redis use named persistent volumes. Nginx proxies API
calls to the Compose service name `backend` and sends one-segment short-link
paths to that same service, so browser code does not need to resolve internal
Compose hostnames. The BullMQ worker runs in the backend process, matching the
current application lifecycle; a separate worker container would require a
separate process mode and additional deployment configuration.

Redis is optional to API readiness because the backend has MongoDB fallback
paths for redirect caching and click-event submission. Readiness reports Redis
or worker outages as degraded while still requiring MongoDB. Metrics are
stored in Redis when it is available, so counters survive API restarts.
Increments collected during a temporary Redis outage are buffered in memory
and flushed when Redis returns. If the process restarts while Redis is
unavailable, those not-yet-flushed increments are lost.

### Prerequisites

- Docker Engine with the Docker Compose plugin for the full container stack.
- Node.js 22 and npm for running services locally.
- A MongoDB and Redis service for local development. No frontend or backend
  test requires a live Redis server; the container smoke test does use Redis.

### Environment variables

Copy the appropriate example file before starting. Never commit `.env` files.
The root `.env.example` is for Compose; `backend/.env.example` and
`frontend/.env.example` are for local development.

| Variable | Used by | Purpose |
|---|---|---|
| `NODE_ENV` | Backend | `development`, `test`, or `production`; production enables stricter URL validation and production defaults. |
| `MONGO_URI` | Backend | Required MongoDB connection URL. For Compose, use host `mongo` and URL-encode special characters in credentials. |
| `BASE_URL` | Backend | Public base URL used when returning new short links. |
| `FRONTEND_URL` | Backend | Comma-separated allowed frontend origins for CORS. |
| `REDIS_URL` | Backend | Redis connection URL. Compose uses host `redis`; it can include a password. |
| `REDIS_CACHE_TTL_SECONDS` | Backend | Maximum redirect-cache TTL; defaults to `300`. |
| `REDIRECT_CACHE_ENABLED` | Backend | Set to `false` to bypass only the redirect destination cache for controlled comparisons; defaults to `true`. |
| `ENABLE_BENCHMARK_QUEUE_METRICS` | Backend | Set to `true` to include BullMQ backlog and retained-job persistence timing in `/metrics`; defaults to `false`. |
| `LOG_LEVEL` | Backend | `debug`, `info`, `warn`, or `error`; defaults to `debug` locally and `info` in production. |
| `MONGO_ROOT_USERNAME`, `MONGO_ROOT_PASSWORD` | Compose | Local MongoDB container credentials. Change the example password. |
| `REDIS_PASSWORD` | Compose | Local Redis container password. Change the example password. |
| `FRONTEND_PORT`, `BACKEND_PORT` | Compose | Host ports; defaults are `8080` and `5000`. |
| `VITE_BACKEND_URL` | Frontend build | Public API base URL. Use `/api` in the container and `http://localhost:5000` for local Vite. Never put secrets in `VITE_` variables. |

The backend validates `MONGO_URI` and `BASE_URL` at startup, plus
`FRONTEND_URL` in production. Non-local production URLs must use HTTPS.
Redis remains optional so the established fallback behavior continues to work.

### Run locally

1. Copy `backend/.env.example` to `backend/.env` and adjust MongoDB/Redis URLs
   for your local services.
2. Copy `frontend/.env.example` to `frontend/.env`.
3. In separate terminals, run:

```powershell
cd backend
npm ci
npm run dev
```

```powershell
cd frontend
npm ci
npm run dev
```

### Run the full stack with Docker Compose

1. Copy `.env.example` to `.env` and replace both example passwords. Keep
   `MONGO_URI` pointed at `mongo` and `REDIS_URL` pointed at `redis`; URL-encode
   any special characters in the MongoDB credentials.
2. Build and start all services:

```powershell
docker compose up --build
```

3. Open `http://localhost:8080`. The API is also published on port `5000` by
   default. MongoDB and Redis are only reachable inside the Compose network.
4. Stop the services while keeping MongoDB/Redis data:

```powershell
docker compose down
```

### Health and metrics

- `GET /health/live` (also `GET /health`) checks that the API process responds.
- `GET /health/ready` requires MongoDB. It includes MongoDB, Redis, and worker
  statuses; Redis/worker outages return a degraded status while MongoDB is
  ready. Compose uses this endpoint for the backend health check.
- `GET /metrics` and the existing `GET /metrics/redirects` return redirect
  totals, cache hits/misses and ratio, analytics queue activity/failures, API
  errors, and HTTP/redirect latency summaries. Histograms and counters are kept
  in Redis when available; otherwise the response identifies `memory` as its
  source.

### CI

`.github/workflows/ci.yml` runs on pushes and pull requests targeting `main`.
It installs from both lockfiles, runs backend tests against a temporary MongoDB
service, runs frontend lint and build checks, validates Compose, and builds and
smoke-tests the containers including asynchronous click-event persistence. It
does not publish images or deploy the application.

### Troubleshooting

- Check service state and logs with `docker compose ps` and
  `docker compose logs backend mongo redis frontend`.
- If the backend does not become healthy, check `MONGO_URI` credentials and
  confirm it uses `mongo`, not `localhost`, inside Compose.
- If click-event jobs fall back to direct MongoDB writes, check `REDIS_URL`,
  `REDIS_PASSWORD`, and `docker compose logs backend redis`.
- If Vite cannot reach the API locally, check `VITE_BACKEND_URL` and the
  matching backend `FRONTEND_URL` origin.
- The backend test suite requires `MONGO_TEST_URI` to target the isolated
  `urlshortener_test` database. Never point it at production data.

### Run tests

The existing tests require `MONGO_TEST_URI` to point to the isolated
`urlshortener_test` database. Do not point it at production data. Redis
behavior in the route tests is mocked, so a live Redis server is not required.

```powershell
cd backend
npm test
```

## Performance Testing (Phase 7, V2)

The V1 measurements above remain historical results. V2 uses separate
redirect-only k6 scripts and an isolated Docker Compose project. No V2 results
have been recorded yet; see docs/performance-report-v2.md. Do not benchmark
against the hosted database in backend/.env or any public URL.

### Start the isolated benchmark stack

Requirements: Docker Desktop with its Linux container engine running, k6, and
Node.js 22. The project name below keeps its MongoDB and Redis volumes separate
from other Compose projects.

1. Copy .env.performance.example to .env.performance. Keep the MongoDB host as
   mongo and Redis host as redis. The sample passwords are for local testing.
2. Start the services:

```powershell
Copy-Item .env.performance.example .env.performance
docker compose --env-file .env.performance -p urlshortener-perf-v2 up --build -d
```

3. Once the readiness endpoint responds, create one URL in this isolated
   database and save its short ID:

```powershell
Invoke-RestMethod http://localhost:5000/health/ready
$created = Invoke-RestMethod -Method Post -Uri http://localhost:5000/shorten -ContentType 'application/json' -Body '{"originalUrl":"https://example.com/performance-test"}'
$env:SHORT_ID = $created.shortId
$env:BASE_URL = 'http://localhost:5000'
```

Create the URL only once. Every k6 iteration reuses it. The URL creation rate
limiter is not applied to GET /:shortId.

### Run steady redirect benchmarks

Prime the short URL before a cache-on run. curl.exe does not follow redirects:

```powershell
curl.exe --silent --output NUL --write-out "%{http_code}`n" "$env:BASE_URL/$env:SHORT_ID"
```

Run each VU level separately for 60 seconds. The script disables redirect
following and checks that every response is HTTP 302. k6 reports request count,
throughput, average, median, p90, p95, p99 latency and check/error rate. To
keep metrics polling out of the measured k6 request total, separately capture
GET /metrics immediately before and after the run and calculate counter deltas.
For example, save the first snapshot in PowerShell, run k6, then calculate the
run's deltas from the second snapshot:

```powershell
$benchmarkSince = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$metricsUrl = "$env:BASE_URL/metrics?since=$benchmarkSince"
$before = Invoke-RestMethod $metricsUrl
# Run one k6 command here.
$after = Invoke-RestMethod $metricsUrl
$runHits = $after.cacheHits - $before.cacheHits
$runMisses = $after.cacheMisses - $before.cacheMisses
[pscustomobject]@{
  Redirects = $after.successfulRedirects - $before.successfulRedirects
  FailedRedirects = $after.failedRedirects - $before.failedRedirects
  CacheHits = $after.cacheHits - $before.cacheHits
  CacheMisses = $after.cacheMisses - $before.cacheMisses
  CacheHitRatio = if (($runHits + $runMisses) -gt 0) { $runHits / ($runHits + $runMisses) } else { $null }
  QueueEnqueued = $after.analyticsEnqueued - $before.analyticsEnqueued
  QueueProcessed = $after.analyticsJobsProcessed - $before.analyticsJobsProcessed
  QueueFailures = $after.analyticsJobFailures - $before.analyticsJobFailures
  QueueBacklog = $after.clickAnalyticsQueue
}
```

```powershell
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=10 -e DURATION=60s k6/redirect_benchmark.js
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=25 -e DURATION=60s k6/redirect_benchmark.js
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=50 -e DURATION=60s k6/redirect_benchmark.js
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=100 -e DURATION=60s k6/redirect_benchmark.js
```

For one cache-miss sample, first delete only that test URL's cache key from the
isolated Redis container while cache is enabled, then run one iteration. The
password is read from the dedicated benchmark env file and passed only to the
isolated Redis CLI:

```powershell
$perfRedisPassword = (Select-String '^REDIS_PASSWORD=' .env.performance).Line.Split('=', 2)[1]
docker compose --env-file .env.performance -p urlshortener-perf-v2 exec -e REDISCLI_AUTH=$perfRedisPassword redis redis-cli DEL "url:v1:$env:SHORT_ID"
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=1 -e ITERATIONS=1 k6/redirect_benchmark.js
```

Repeat the same commands once with Redis destination caching bypassed and once
with it enabled. Edit REDIRECT_CACHE_ENABLED in .env.performance to false,
recreate only the benchmark backend, and run the commands. Set it back to true,
recreate the backend, prime the URL, and repeat. Redis stays on for BullMQ in
both modes:

```powershell
docker compose --env-file .env.performance -p urlshortener-perf-v2 up -d --force-recreate backend
```

For cache-bypass runs no warmup is needed; every redirect checks MongoDB for
the destination. With caching enabled, repeated redirects to one ID quickly
become cache hits, so a single first-request sample is not a sustained
cache-miss workload.

### BullMQ and analytics checks

`GET /metrics?since=UnixMilliseconds` reports application counters, plus
current BullMQ waiting, active, delayed, failed and completed counts. Capture it immediately before and after
the run and calculate counter deltas. It reports enqueue to event-persistence
time for completed jobs enqueued since that timestamp. Divide enqueued and
processed deltas by the timed duration for queue submission and processing
throughput. Timing is BullMQ timestamp
through worker completion, including queue wait and persistence, sampled from
up to the latest 1,000 completed jobs. Wait for backlog to return to zero before
comparing runs. Verify analytics in the isolated MongoDB database using the
existing analytics endpoints and record its event count with the k6 output.

To capture MongoDB operation-counter deltas, inspect serverStatus().opcounters
inside the isolated Mongo container before and after each run. Cache-on
redirects still perform one atomic URL click-counter update per success; after
warmup, caching should reduce destination document reads, not this required
counter update. The report explains how to distinguish measured results from
observations.

### Manual stress run

This command is intentionally not run automatically. It ramps through 10, 25,
50, 100, and 500 VUs (30 seconds at each stage, then ramps down). Monitor host
CPU/memory and queue backlog, and stop if error rate or latency rises sharply.
Configured VUs do not prove the application can sustain that load.

```powershell
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e MAX_VUS=500 -e STAGE_DURATION=30s k6/stress_test.js
```

For a cautious first run, use MAX_VUS=100 and STAGE_DURATION=10s. Endurance and
spike tests are also available as separate manual scripts:

```powershell
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e VUS=50 -e DURATION=10m k6/endurance_test.js
k6 run -e BASE_URL=$env:BASE_URL -e SHORT_ID=$env:SHORT_ID -e LOW_VUS=10 -e PEAK_VUS=100 -e RAMP_DURATION=10s -e HOLD_DURATION=30s k6/spike_test.js
```

Record OS/build, CPU, RAM, Docker Engine, actual MongoDB/Redis versions,
commands and output in docs/performance-report-v2.md.
Run each cache-on/cache-bypass steady pair at least three times under the same
conditions. Never fill report tables with estimates or fabricated results.
