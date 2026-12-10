# V1 vs V2 Performance Comparison

## Summary

Across the tested loads, all five repetitions per version and scenario were valid. The run-to-run ranges overlap for both throughput and p95 latency in every comparison. Percent changes below are descriptive differences between the medians; they are not formal significance tests.

## Environment and versions

| Item | Value |
|---|---|
| V1 baseline | 125c8756c96ce0b250bbf2733a51a711b687a9fd - parent of f7aed2f, which introduced the V2 performance report, cache toggle, and redirect benchmark |
| V2 | 574d4796318207d9ebd2ca38fba6645b33471e07 |
| Docker Engine | 29.7.2 (Docker Desktop, Linux engine via WSL2) |
| k6 | 2.2.0 (Windows amd64) |
| Node.js on host | v22.15.1 |
| Node.js in both backend images | v22.24.0 |
| CPU | Intel Core i5-12450HX, 12 logical processors |
| Docker memory | 6,059,339,776 bytes (5.643 GiB) |
| Compose project | urlshortener-perf-comparison; backend on local port 5100 |
| Database and Redis | Local Mongo service mongo, database urlshortener_perf; local Redis service redis; same named volumes across both versions |
| Redirect target | One shared pre-created URL, short ID perfredirect, destination https://example.com/v1-v2-redirect-target |

V1 committed source enforces 10 POST /shorten requests per minute. The detached V1 worktree used a benchmark-only change from limit 10 to limit 1,000,000, as explicitly permitted, so rate limiting would not cap the measured creation rate. V2 ran with PERFORMANCE_TEST_MODE=true and PERFORMANCE_TEST_RATE_LIMIT=1,000,000. The V1 override is in the separate, uncommitted worktree only; the main working tree application code was not changed.

## Method and validity rules

Each run alternated V1 then V2. Before each run, the same Compose project was brought down and back up from the selected worktree, without removing volumes. The stack reused the same local MongoDB and Redis data, including the same redirect URL. Before every run the BullMQ waiting, active, and delayed counts were zero. Redirect analytics jobs drained after every run; all per-run enqueue and processed deltas matched, and the final queue had zero waiting, active, delayed, and failed jobs.

Creation used 10 VUs and 100 VUs for 10 seconds. Redirects used 10 VUs and 25 VUs for 30 seconds, with redirect following disabled. The repository k6 scripts were copied to temporary files to add separate status counters for 200, 302, 429, 5xx, and other responses. The temporary creation copy used a strict check for the exact local origin http://localhost:5100 because the repository URL-based loopback guard rejected that origin under k6 2.2.0 before sending requests. Request bodies, load settings, HTTP checks, and thresholds were otherwise unchanged. A one-second harness preflight created 213 additional URL records before measured creation repetitions; it is excluded from the reported runs.

A run is invalid if non-expected statuses exceed 1%, any creation response is 429, or k6 exits nonzero. No runs were discarded: all 40 had only the expected status, zero 429/5xx/other responses, zero failed checks, and k6 exit code 0.

## Per-run raw results

Status columns are counts in the order shown. Queue columns are waiting/active/delayed/failed/completed before the run and after drain. Error rate is the fraction of responses that failed the expected-status check.

### URL creation: POST /shorten

| Version | VUs | Rep | Requests | Successful | 200 | 302 | 429 | 5xx | Other | Error % | Req/s | Avg ms | Median ms | p95 ms | p99 ms | k6 exit | Queue before W/A/D/F/C | After drain W/A/D/F/C | Jobs enqueued/processed | Valid |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---:|---|
| V1 | 10 | 1 | 8533 | 8533 | 8533 | 0 | 0 | 0 | 0 | 0.00 | 852.91 | 11.56 | 10.30 | 20.22 | 26.99 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 10 | 1 | 7925 | 7925 | 7925 | 0 | 0 | 0 | 0 | 0.00 | 791.99 | 12.46 | 11.67 | 19.77 | 25.67 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 10 | 2 | 7981 | 7981 | 7981 | 0 | 0 | 0 | 0 | 0.00 | 797.49 | 12.38 | 11.40 | 21.32 | 30.43 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 10 | 2 | 6905 | 6905 | 6905 | 0 | 0 | 0 | 0 | 0.00 | 690.00 | 14.28 | 12.90 | 25.37 | 34.14 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 10 | 3 | 7979 | 7979 | 7979 | 0 | 0 | 0 | 0 | 0.00 | 797.18 | 12.38 | 10.79 | 21.71 | 33.63 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 10 | 3 | 8830 | 8830 | 8830 | 0 | 0 | 0 | 0 | 0.00 | 882.35 | 11.16 | 9.98 | 19.17 | 28.31 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 10 | 4 | 9667 | 9667 | 9667 | 0 | 0 | 0 | 0 | 0.00 | 966.17 | 10.20 | 8.90 | 17.47 | 27.95 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 10 | 4 | 9554 | 9554 | 9554 | 0 | 0 | 0 | 0 | 0.00 | 954.61 | 10.31 | 9.23 | 18.15 | 25.80 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 10 | 5 | 10043 | 10043 | 10043 | 0 | 0 | 0 | 0 | 0.00 | 1003.76 | 9.80 | 8.70 | 17.12 | 23.56 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 10 | 5 | 9621 | 9621 | 9621 | 0 | 0 | 0 | 0 | 0.00 | 961.75 | 10.24 | 8.83 | 18.92 | 27.03 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 100 | 1 | 13749 | 13749 | 13749 | 0 | 0 | 0 | 0 | 0.00 | 1368.13 | 72.71 | 63.48 | 101.69 | 145.82 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 100 | 1 | 12969 | 12969 | 12969 | 0 | 0 | 0 | 0 | 0.00 | 1292.05 | 76.97 | 67.23 | 105.17 | 158.91 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 100 | 2 | 14539 | 14539 | 14539 | 0 | 0 | 0 | 0 | 0.00 | 1448.83 | 68.68 | 59.22 | 99.61 | 146.81 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 100 | 2 | 13017 | 13017 | 13017 | 0 | 0 | 0 | 0 | 0.00 | 1297.04 | 76.73 | 66.22 | 104.45 | 203.86 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 100 | 3 | 12867 | 12867 | 12867 | 0 | 0 | 0 | 0 | 0.00 | 1279.80 | 77.74 | 70.50 | 102.18 | 136.31 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 100 | 3 | 13012 | 13012 | 13012 | 0 | 0 | 0 | 0 | 0.00 | 1296.26 | 76.76 | 65.67 | 115.52 | 170.83 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 100 | 4 | 12631 | 12631 | 12631 | 0 | 0 | 0 | 0 | 0.00 | 1256.96 | 79.15 | 69.40 | 105.39 | 160.15 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 100 | 4 | 13359 | 13359 | 13359 | 0 | 0 | 0 | 0 | 0.00 | 1330.31 | 74.78 | 65.01 | 110.31 | 183.65 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V1 | 100 | 5 | 12148 | 12148 | 12148 | 0 | 0 | 0 | 0 | 0.00 | 1209.87 | 82.23 | 70.80 | 116.04 | 145.45 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |
| V2 | 100 | 5 | 11993 | 11993 | 11993 | 0 | 0 | 0 | 0 | 0.00 | 1194.32 | 83.31 | 71.28 | 125.35 | 161.44 | 0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0 | True |

### Redirects: GET /:shortId

| Version | VUs | Rep | Requests | Successful | 200 | 302 | 429 | 5xx | Other | Error % | Req/s | Avg ms | Median ms | p95 ms | p99 ms | k6 exit | Queue before W/A/D/F/C | After drain W/A/D/F/C | Jobs enqueued/processed | Valid |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---:|---|
| V1 | 10 | 1 | 13688 | 13688 | 0 | 13688 | 0 | 0 | 0 | 0.00 | 456.01 | 21.77 | 20.47 | 33.67 | 43.28 | 0 | 0/0/0/0/0 | 0/0/0/0/1000 | 13688/13688 | True |
| V2 | 10 | 1 | 13509 | 13509 | 0 | 13509 | 0 | 0 | 0 | 0.00 | 450.11 | 22.06 | 20.41 | 35.79 | 52.72 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 13509/13509 | True |
| V1 | 10 | 2 | 13634 | 13634 | 0 | 13634 | 0 | 0 | 0 | 0.00 | 454.22 | 21.85 | 20.37 | 34.79 | 47.55 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 13634/13634 | True |
| V2 | 10 | 2 | 13434 | 13434 | 0 | 13434 | 0 | 0 | 0 | 0.00 | 447.59 | 22.19 | 20.75 | 34.11 | 54.37 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 13434/13434 | True |
| V1 | 10 | 3 | 11961 | 11961 | 0 | 11961 | 0 | 0 | 0 | 0.00 | 398.34 | 24.92 | 21.41 | 46.78 | 81.73 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 11961/11961 | True |
| V2 | 10 | 3 | 14285 | 14285 | 0 | 14285 | 0 | 0 | 0 | 0.00 | 475.82 | 20.83 | 19.14 | 34.64 | 49.97 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 14285/14285 | True |
| V1 | 10 | 4 | 14708 | 14708 | 0 | 14708 | 0 | 0 | 0 | 0.00 | 490.10 | 20.21 | 18.89 | 32.06 | 42.86 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 14708/14708 | True |
| V2 | 10 | 4 | 14231 | 14231 | 0 | 14231 | 0 | 0 | 0 | 0.00 | 474.15 | 20.91 | 19.38 | 33.93 | 51.10 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 14231/14231 | True |
| V1 | 10 | 5 | 13977 | 13977 | 0 | 13977 | 0 | 0 | 0 | 0.00 | 465.67 | 21.32 | 19.68 | 35.40 | 52.27 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 13977/13977 | True |
| V2 | 10 | 5 | 15102 | 15102 | 0 | 15102 | 0 | 0 | 0 | 0.00 | 503.16 | 19.69 | 18.37 | 31.37 | 42.74 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 15102/15102 | True |
| V1 | 25 | 1 | 18461 | 18461 | 0 | 18461 | 0 | 0 | 0 | 0.00 | 614.89 | 40.46 | 37.93 | 61.57 | 87.84 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18461/18461 | True |
| V2 | 25 | 1 | 17520 | 17520 | 0 | 17520 | 0 | 0 | 0 | 0.00 | 583.78 | 42.63 | 39.23 | 68.43 | 97.44 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 17520/17520 | True |
| V1 | 25 | 2 | 17626 | 17626 | 0 | 17626 | 0 | 0 | 0 | 0.00 | 587.05 | 42.39 | 38.66 | 70.80 | 99.99 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 17626/17626 | True |
| V2 | 25 | 2 | 18465 | 18465 | 0 | 18465 | 0 | 0 | 0 | 0.00 | 615.15 | 40.44 | 38.21 | 60.28 | 83.10 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18465/18465 | True |
| V1 | 25 | 3 | 18615 | 18615 | 0 | 18615 | 0 | 0 | 0 | 0.00 | 619.96 | 40.18 | 38.05 | 58.81 | 80.40 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18615/18615 | True |
| V2 | 25 | 3 | 18848 | 18848 | 0 | 18848 | 0 | 0 | 0 | 0.00 | 627.44 | 39.68 | 37.36 | 58.62 | 87.62 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18848/18848 | True |
| V1 | 25 | 4 | 18665 | 18665 | 0 | 18665 | 0 | 0 | 0 | 0.00 | 621.73 | 40.06 | 38.14 | 59.06 | 80.15 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18665/18665 | True |
| V2 | 25 | 4 | 18434 | 18434 | 0 | 18434 | 0 | 0 | 0 | 0.00 | 613.91 | 40.56 | 38.37 | 59.38 | 83.26 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18434/18434 | True |
| V1 | 25 | 5 | 18590 | 18590 | 0 | 18590 | 0 | 0 | 0 | 0.00 | 619.12 | 40.21 | 37.88 | 58.86 | 87.22 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 18590/18590 | True |
| V2 | 25 | 5 | 17362 | 17362 | 0 | 17362 | 0 | 0 | 0 | 0.00 | 578.16 | 43.08 | 40.47 | 63.97 | 87.89 | 0 | 0/0/0/0/1000 | 0/0/0/0/1000 | 17362/17362 | True |

## Median and run-to-run range

Each cell is median [minimum-maximum] across the five valid repetitions. All latency values are milliseconds.

| Operation | VUs | Version | N | Requests | Successful | Expected status | 429 | 5xx / other | Error % | Req/s | Avg ms | Median ms | p95 ms | p99 ms |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| creation | 10 | V1 | 5 | 8533 [7979-10043] | 8533 [7979-10043] | 8533 [7979-10043] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 852.91 [797.18-1003.76] | 11.56 [9.80-12.38] | 10.30 [8.70-11.40] | 20.22 [17.12-21.71] | 27.95 [23.56-33.63] |
| creation | 10 | V2 | 5 | 8830 [6905-9621] | 8830 [6905-9621] | 8830 [6905-9621] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 882.35 [690.00-961.75] | 11.16 [10.24-14.28] | 9.98 [8.83-12.90] | 19.17 [18.15-25.37] | 27.03 [25.67-34.14] |
| creation | 100 | V1 | 5 | 12867 [12148-14539] | 12867 [12148-14539] | 12867 [12148-14539] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 1279.80 [1209.87-1448.83] | 77.74 [68.68-82.23] | 69.40 [59.22-70.80] | 102.18 [99.61-116.04] | 145.82 [136.31-160.15] |
| creation | 100 | V2 | 5 | 13012 [11993-13359] | 13012 [11993-13359] | 13012 [11993-13359] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 1296.26 [1194.32-1330.31] | 76.76 [74.78-83.31] | 66.22 [65.01-71.28] | 110.31 [104.45-125.35] | 170.83 [158.91-203.86] |
| redirect | 10 | V1 | 5 | 13688 [11961-14708] | 13688 [11961-14708] | 13688 [11961-14708] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 456.01 [398.34-490.10] | 21.77 [20.21-24.92] | 20.37 [18.89-21.41] | 34.79 [32.06-46.78] | 47.55 [42.86-81.73] |
| redirect | 10 | V2 | 5 | 14231 [13434-15102] | 14231 [13434-15102] | 14231 [13434-15102] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 474.15 [447.59-503.16] | 20.91 [19.69-22.19] | 19.38 [18.37-20.75] | 34.11 [31.37-35.79] | 51.10 [42.74-54.37] |
| redirect | 25 | V1 | 5 | 18590 [17626-18665] | 18590 [17626-18665] | 18590 [17626-18665] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 619.12 [587.05-621.73] | 40.21 [40.06-42.39] | 38.05 [37.88-38.66] | 59.06 [58.81-70.80] | 87.22 [80.15-99.99] |
| redirect | 25 | V2 | 5 | 18434 [17362-18848] | 18434 [17362-18848] | 18434 [17362-18848] | 0 [0-0] | 0 [0-0] | 0.00 [0.00-0.00] | 613.91 [578.16-627.44] | 40.56 [39.68-43.08] | 38.37 [37.36-40.47] | 60.28 [58.62-68.43] | 87.62 [83.10-97.44] |

## V2 versus V1

Percent change is (V2 median - V1 median) / V1 median. Negative p95 change means lower latency in V2. Range overlap is descriptive, not a formal significance test.

| Operation | VUs | Metric | V1 median [range] | V2 median [range] | Change | Run-to-run comparison |
|---|---:|---|---:|---:|---:|---|
| creation | 10 | throughput | 852.91 [797.18-1003.76] | 882.35 [690.00-961.75] | 3.45% | no statistically meaningful difference observed with N=5. |
| creation | 10 | p95 latency | 20.22 [17.12-21.71] | 19.17 [18.15-25.37] | -5.19% | no statistically meaningful difference observed with N=5. |
| creation | 100 | throughput | 1279.80 [1209.87-1448.83] | 1296.26 [1194.32-1330.31] | 1.29% | no statistically meaningful difference observed with N=5. |
| creation | 100 | p95 latency | 102.18 [99.61-116.04] | 110.31 [104.45-125.35] | 7.96% | no statistically meaningful difference observed with N=5. |
| redirect | 10 | throughput | 456.01 [398.34-490.10] | 474.15 [447.59-503.16] | 3.98% | no statistically meaningful difference observed with N=5. |
| redirect | 10 | p95 latency | 34.79 [32.06-46.78] | 34.11 [31.37-35.79] | -1.96% | no statistically meaningful difference observed with N=5. |
| redirect | 25 | throughput | 619.12 [587.05-621.73] | 613.91 [578.16-627.44] | -0.84% | no statistically meaningful difference observed with N=5. |
| redirect | 25 | p95 latency | 59.06 [58.81-70.80] | 60.28 [58.62-68.43] | 2.06% | no statistically meaningful difference observed with N=5. |

## Resume-safe statements

- Measured median URL creation throughput of 852.91 req/s (range 797.18-1003.76) for V1 and 882.35 req/s (range 690.00-961.75) for V2 at 10 VUs, with 0% failed requests across five local Docker runs per version.
- Measured median URL creation throughput of 1279.80 req/s (range 1209.87-1448.83) for V1 and 1296.26 req/s (range 1194.32-1330.31) for V2 at 100 VUs, with 0% failed requests across five local Docker runs per version.
- Measured median redirect throughput of 456.01 req/s (range 398.34-490.10) for V1 and 474.15 req/s (range 447.59-503.16) for V2 at 10 VUs, with 0% failed requests across five local Docker runs per version.
- Measured median redirect throughput of 619.12 req/s (range 587.05-621.73) for V1 and 613.91 req/s (range 578.16-627.44) for V2 at 25 VUs, with 0% failed requests across five local Docker runs per version.
- no statistically meaningful difference observed with N=5 in throughput or p95 latency at any requested load under the observed run-to-run ranges.

## Known limitations

- One Windows host and local Docker Desktop/WSL2; results are not a production capacity estimate.
- Redirects repeatedly used one hot URL, and analytics jobs wrote into the same isolated database during the test.
- Creation records accumulated across repetitions. Because runs were deliberately ordered V1 then V2, V2 ran against a slightly larger URL collection within each pair; this can confound small version differences.
- Each measured run lasted 10 or 30 seconds. Five repetitions provide a limited view of host and scheduler variation; the comparison uses range overlap as a descriptive screen, not a formal statistical test.
- A one-second harness preflight added 213 URL records before measured runs and is excluded from results.
- The V1 creation limiter was changed only in its throwaway detached worktree to prevent the original 10/minute cap from invalidating throughput. This is a benchmark-configured V1 result, not the out-of-the-box limit.
- Temporary k6 copies added status counters and a strict local-origin guard; the application request path and app source were not modified for performance.

