# Phase 7 Performance Benchmark Report (V2)

## Status

**No V2 benchmark results have been measured yet.** This report contains environment checks and the reproducible method only. Run the commands in the README against the isolated Docker stack, then add the actual k6 output and metrics to the result tables below. V1 results are preserved in the README and are not V2 measurements.

## Environment

| Item | Observed / required |
|---|---|
| OS and host hardware | Windows 10.0.26300 x64; Intel Core i5-12450HX; 12 logical processors; 11.7 GiB memory visible to Node.js. |
| Node.js / npm | Node v22.15.1; npm 10.9.2 |
| k6 | v2.2.0 (Windows amd64) |
| Docker | Client v29.7.2; engine unavailable because the Docker Desktop Linux engine pipe was not present. |
| MongoDB / Redis versions | Not running locally, therefore not measured. Compose specifies MongoDB 8.0 and Redis 7 Alpine; actual image versions must be recorded after starting the isolated stack. |
| Existing backend environment | Points at a hosted MongoDB cluster. It was not used for load tests. |
| Local service ports | MongoDB 27017, Redis 6379, and backend 5000 were closed during inspection. |

## Method

Use dedicated Compose project name urlshortener-perf-v2, which creates separate MongoDB and Redis volumes. Keep its MongoDB URI pointed at the Compose service mongo; never copy the ignored developer backend/.env into this environment. Seed exactly one valid URL in the isolated database and repeatedly redirect to its short ID.

For the Redis comparison, keep MongoDB, Redis, BullMQ, worker count, URL, k6 version, VU count, duration, and host unchanged. Restart the backend with REDIRECT_CACHE_ENABLED=false for the cache-bypass baseline and once with it set to true for cache-on. This flag only bypasses the URL destination cache; Redis remains on for BullMQ. Before cache-on runs, prime the URL once using curl.exe (which does not follow redirects by default). For a single cold-cache observation, delete only that test URL's url:v1:<shortId> key in the isolated Redis container immediately before a short one-iteration run; subsequent iterations become hits.

Each steady run uses one existing short URL, does not call URL creation per iteration, disables redirect following, and requires every redirect response to be HTTP 302. k6 reports request count, throughput, average/median/p90/p95/p99 response latency, and check/error rate. Capture /metrics separately immediately before and after each run with the same since timestamp to keep polling out of the k6 request count; calculate application counter deltas and inspect BullMQ waiting/active/delayed/failed/completed counts and enqueue-to-persistence timing for jobs created since that timestamp. MongoDB URL-counter query activity is one conditional atomic update per successful redirect in both modes; cache-on should avoid destination-document reads after warmup. To quantify this directly, capture MongoDB serverStatus/opcounters or profiler deltas for the test database before and after the run.

Calculate queue enqueue and worker-processing throughput by dividing the respective enqueued and processed counter deltas by the k6 timed duration. Record final backlog after allowing the worker to drain, and keep redirect-request duration separate from end-to-end queue persistence timing.

Queue timing uses completed BullMQ job finishedOn minus timestamp, which measures enqueue-to-persistence completion for retained completed jobs, not only worker execution time. Queue metrics sample up to the most recent 1,000 completed jobs and 1,000 failed jobs, filtered to jobs enqueued since the supplied timestamp. Application counters are cumulative, so calculate deltas from the before/after snapshots. The dedicated Compose project's queue/database should be freshly created for the comparison; do not run cleanup commands that remove existing Docker volumes.

Run concurrency levels as separate runs at 10, 25, 50, and 100 VUs using the same short ID. The stress script is intentionally a manual command and ramps to 500 VUs only when explicitly invoked. Reduce MAX_VUS / STAGE_DURATION if the local host cannot sustain it. The optional endurance and spike scripts are also manual; run them only after steady tests remain healthy.

## Results

### Steady redirects

| Cache mode | VUs | Duration | Requests | Req/s | Error rate | Avg ms | Median ms | p90 ms | p95 ms | p99 ms | Cache hit ratio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Cache bypass | — | — | **Not measured** | — | — | — | — | — | — | — | — |
| Redis warm cache | — | — | **Not measured** | — | — | — | — | — | — | — | — |

Run one row per VU level and repeat each mode at least three times before making comparative claims. Report individual runs and median-of-runs; do not fill this table with estimates.

### Cold cache single sample

**Not measured.** Record the HTTP response status and one-request latency from
the k6 one-iteration run. This is a single cold-miss observation, not a latency
distribution or sustained miss-throughput result.

### BullMQ and analytics persistence

| Cache mode / VUs | Enqueued delta | Processed delta | Failed delta | Retried jobs (sample) | End backlog (waiting/active/delayed) | Avg enqueue-to-persist ms | p95 ms | p99 ms | Analytics record count verified |
|---|---:|---:|---:|---:|---|---:|---:|---:|---|
| **Not measured** | — | — | — | — | — | — | — | — | — |

### Stress / endurance / spike observations

**Not run.** No controlled local stack was available during implementation. Record test command, host usage, error/latency behavior, queue backlog, and recovery observations when run.

## Findings and limitations

- No throughput or capacity conclusions can be drawn until the local Docker stack is available and runs complete.
- The developer backend environment connects to a hosted database; it was not used for benchmarking.
- MongoDB / Redis actual container versions and measured host resource usage remain pending because Docker Engine is unavailable.
- BullMQ runs within the backend process, so queue worker CPU competes with the HTTP server in the same container.
- The cache bypass is a benchmark-only environment switch. Leave it unset (enabled by default) for normal behavior.

## Optimization recommendations

No optimizations are recommended from this run because there are no measured V2 results yet. Review latency, MongoDB operation counts, queue backlog, and host utilization after completing the controlled runs before choosing an optimization.
