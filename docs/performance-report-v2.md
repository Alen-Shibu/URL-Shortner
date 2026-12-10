# URL Redirection Platform Performance Benchmark V2

## Environment and isolation

| Item | Measured / verified |
|---|---|
| Host | Windows 10 x64; Intel Core i5-12450HX; 12 logical processors; Docker Desktop on WSL2 |
| Docker | 29.7.2; Linux engine available |
| Containers | MongoDB 8.0, Redis 7 Alpine, backend and frontend; all services healthy in Compose project `urlshortener-perf-v2` |
| k6 / Node.js | k6 2.2.0; Node.js 22.15.1 |
| MongoDB target | Compose host `mongo`, database `urlshortener_perf`; exactly one URL document |
| Redis target | Compose service `redis`; BullMQ stayed enabled in both cache modes |
| Benchmark URL | `re7md7n` → `https://example.com/urlshortener-benchmark-target` |

Git was clean before the benchmark. The original V1 script and all existing application changes were preserved. No hosted database or production service was used. The other running Docker projects and their volumes were left untouched.

## Method

Each steady sample ran the existing `k6/redirect_benchmark.js` for 30 seconds with one existing URL, automatic redirect following disabled, and an HTTP 302 check. Three samples were completed at 10 and 25 VUs in each cache mode. MongoDB, Redis, BullMQ, worker count, URL, host, and k6 version stayed the same. Cache-on was primed with one redirect before its steady runs. Metrics and MongoDB server operation-counter snapshots were taken outside the k6 interval; queue metrics were filtered to jobs enqueued since each sample began.

The cache-off run at 50 VUs showed the local backend and worker falling behind, so testing stopped before a third repeat or 100 VUs. A single cold-cache sample deleted only `url:v1:re7md7n` in the isolated Redis service, then ran one redirect iteration.

## Steady redirects

Values below are medians of three runs. Request counts are the median count across the 30-second k6 samples. Error rate was 0% in every steady run; every response passed the HTTP 302 check.

| Cache mode | VUs | Requests | Req/s | Avg ms | Median ms | p95 ms | p99 ms | Cache hit ratio |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Bypass | 10 | 14,094 | 469.63 | 21.09 | 19.67 | 32.60 | 47.71 | 0% |
| Enabled | 10 | 13,106 | 436.50 | 22.70 | 20.51 | 37.11 | 54.19 | 32.91% |
| Bypass | 25 | 13,873 | 461.59 | 53.81 | 48.51 | 86.88 | 150.15 | 0% |
| Enabled | 25 | 17,855 | 594.68 | 41.87 | 39.31 | 61.13 | 90.41 | 19.38% |

### BullMQ and MongoDB observations

| Cache mode / VUs | Enqueued | Processed | Failed | End waiting / active / delayed | Median enqueue-to-persistence avg / p95 / p99 ms |
|---|---:|---:|---:|---|---|
| Bypass / 10 | 41,524 | 41,524 | 0 | 0 / 0 / 0 | 22.30 / 38 / 49 |
| Enabled / 10 | 40,460 | 40,460 | 0 | 0 / 0 / 0 | 19.01 / 36 / 40 |
| Bypass / 25 | 41,446 | 41,446 | 0 | 0 / 0 / 0 | 52.59 / 99 / 140 |
| Enabled / 25 | 52,325 | 52,325 | 0 | 0 / 0 / 0 | 42.93 / 70 / 79 |

Enqueued and processed values sum the three per-run counter deltas; all stable samples drained to zero waiting, active, and delayed jobs. The timing sample is limited to up to 1,000 retained completed jobs per sample and measures enqueue-to-persistence completion, not worker execution alone.

MongoDB server-wide `opcounters` deltas were captured inside the isolated MongoDB container. Median query/update operation deltas per sample were 14,098/14,094 at cache-off 10 VUs and 13,110/17,434 at cache-on 10 VUs; at 25 VUs they were 13,877/13,873 and 17,859/21,448, respectively. These counters include health/readiness traffic and are not per-collection query counts.

## Cold-cache single sample

The one cold miss returned HTTP 302 in 62.23 ms. Application deltas were one successful redirect, one cache miss, zero cache hits, one analytics job enqueued and processed, with no queue backlog after the sample. The URL cache key existed again after the redirect. This single observation is not a latency distribution.

## Load limit observed at 50 VUs

Two exploratory cache-off samples at 50 VUs passed every HTTP 302 check, but the worker could not keep up:

| Sample | Requests | Req/s | Enqueued / processed | Waiting / active | Backend CPU after run |
|---|---:|---:|---:|---|---:|
| 1 | 16,526 | 549.47 | 16,526 / 8,905 | 7,611 / 10 | 104.60% |
| 2 | 19,681 | 654.66 | 19,681 / 11,416 | 10,086 / 10 | 108.28% |

The queue later drained fully, but the repeated backlog growth showed that this host could not sustain the 50-VU analytics workload during the run. No 100-VU, stress, endurance, or spike run was attempted.

## Findings and limitations

- Cache-on did not behave like a stable warm destination cache: measured hit ratios were only 17–33% despite priming. During cache-on runs, the isolated Redis URL-version key increased once per redirect, matching repeated invalidation by the redirect counter update path. The cache-on results therefore describe the current implementation under that behavior and should not be read as the benefit of a reliably warm cache.
- At 10 VUs, bypass was faster by the median throughput and latency measures. At 25 VUs, cache-on showed higher median throughput and lower median latency, while still recording low cache hit ratios. The mixed result and observed invalidation do not support a general cache performance conclusion.
- The app and BullMQ worker share one backend container, so redirect handling and analytics persistence compete for resources. The 50-VU backlog is a limit of this local setup and test workload, not a production capacity estimate.
- MongoDB operation counters are server-wide within the isolated container; health polling contributes a small number of operations. Queue timing uses retained completed jobs, capped at 1,000 per sample.

## Artifacts

- [Per-run metrics and environment](performance-v2-measurements.json)
- [Cold-cache result](performance-v2-cold-cache.json)
- [Cold-cache k6 summary](performance-v2-cold-cache-k6.json)

V1 historical measurements and the original V1 benchmark script were left unchanged.
