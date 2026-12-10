# URL Redirection Platform

A full-stack application for creating short links and tracking their usage. It supports custom aliases, link expiration, Redis caching and asynchronous click analytics.

## Features

- Create short links with optional custom aliases and expiration dates.
- Redirect visitors to the original URLs using HTTP 302.
- Track total clicks, browsers, devices, referrers and daily activity.
- Cache redirect destinations using Redis.
- Process click analytics asynchronously with BullMQ.
- Retry failed analytics jobs and fall back to direct MongoDB persistence when queue submission fails.
- Expose health checks and application metrics.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Node.js, Express
- **Database:** MongoDB, Mongoose
- **Caching and Queue:** Redis, BullMQ, ioredis
- **Infrastructure:** Docker Compose, Nginx
- **Testing:** Vitest, Supertest, k6

## Local Setup

Make sure MongoDB and Redis are running. Redis is optional when running the backend directly; without it, redirects use MongoDB and analytics use the direct-write fallback.

Create the frontend and backend environment files:

```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Update `MONGO_URI` in `backend/.env` to match your MongoDB instance.

Install dependencies and start the backend:

```powershell
cd backend
npm ci
npm run dev
```

In another terminal, start the frontend:

```powershell
cd frontend
npm ci
npm run dev
```

The application uses:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:5000`

The analytics worker starts automatically with the backend.

## Docker Compose

Copy the root environment example:

```powershell
Copy-Item .env.example .env
```

Set the MongoDB and Redis credentials in `.env`. Keep the internal service hostnames as `mongo` and `redis`.

Build and start the services:

```powershell
docker compose up --build -d
```

Open `http://localhost:8080`.

Nginx serves the frontend and forwards API and short-link requests to the backend. MongoDB and Redis run on the internal Compose network.

Stop the services without deleting persistent data:

```powershell
docker compose down
```

Do not commit environment files or put secrets in variables prefixed with `VITE_`. These variables are exposed in the frontend build.

## Environment Variables

| Variable | Purpose |
|---|---|
| `MONGO_URI` | MongoDB connection URL |
| `BASE_URL` | Public base URL used when generating short links |
| `FRONTEND_URL` | Allowed frontend origin or comma-separated origins |
| `REDIS_URL` | Redis connection URL |
| `REDIS_CACHE_TTL_SECONDS` | Maximum redirect cache lifetime; defaults to `300` |
| `REDIRECT_CACHE_ENABLED` | Enables or bypasses the redirect cache; defaults to `true` |
| `ENABLE_BENCHMARK_QUEUE_METRICS` | Includes BullMQ queue details in metrics when enabled |
| `NODE_ENV` | Application environment |
| `PORT` | Backend port; defaults to `5000` |
| `LOG_LEVEL` | Logging level: `debug`, `info`, `warn` or `error` |
| `MONGO_ROOT_USERNAME` | MongoDB root username for Compose |
| `MONGO_ROOT_PASSWORD` | MongoDB root password for Compose |
| `REDIS_PASSWORD` | Redis password for Compose |
| `BACKEND_PORT` | Host port mapped to the backend |
| `FRONTEND_PORT` | Host port mapped to the frontend |
| `VITE_BACKEND_URL` | Frontend API URL |

`REDIS_URL` is optional for direct local backend development but required by the provided Compose configuration. Production `BASE_URL` and `FRONTEND_URL` must use HTTPS outside localhost.

## API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/shorten` | Create a short link |
| GET | `/:shortId` | Redirect to the original URL |
| GET | `/:shortId/analytics` | Retrieve total clicks |
| GET | `/:shortId/analytics/daily` | Retrieve daily click counts |
| GET | `/:shortId/analytics/browsers` | Retrieve browser statistics |
| GET | `/:shortId/analytics/devices` | Retrieve device statistics |
| GET | `/:shortId/analytics/referrers` | Retrieve referrer statistics |
| GET | `/health/live` | Check whether the backend is responding |
| GET | `/health/ready` | Check database readiness and dependency status |
| GET | `/metrics` | Retrieve application metrics |

Example request:

```json
{
  "originalUrl": "https://example.com/some/long/path",
  "customAlias": "my-link",
  "expiresAt": "2027-01-01T00:00:00.000Z"
}
```

`customAlias` and `expiresAt` are optional.

URL creation is rate-limited to 10 requests per minute per client. Redirects are not subject to this limiter.

Click counters are updated during redirects. Detailed click events are processed asynchronously, so event-based analytics can briefly lag behind the total click count.

## Tests

Backend tests use a separate MongoDB database named `urlshortener_test`. Set `MONGO_TEST_URI` to point to that database before running them.

The URL route tests delete test records before each run. Never point `MONGO_TEST_URI` at production data.

Run backend tests:

```powershell
cd backend
npm ci
npm test
```

Run frontend linting and build checks:

```powershell
cd frontend
npm ci
npm run lint
npm run build
```

GitHub Actions runs backend tests, frontend checks and the configured Compose validation and smoke tests. It does not deploy the application.

## Performance Testing

The `k6/` directory contains scripts for redirect benchmarking, load testing, stress testing, endurance testing, spike testing and click-counter testing.

Example redirect benchmark:

```powershell
k6 run -e BASE_URL=http://localhost:5000 -e SHORT_ID=<short-id> -e VUS=10 -e DURATION=60s k6/redirect_benchmark.js
```

Historical V1 URL-creation results (original script; unchecked responses):

| Virtual Users | Throughput | Error Rate | Average Latency | p95 Latency |
|---|---:|---:|---:|---:|
| 10 | 51.3 req/s | 0% | 194 ms | 657 ms |
| 100 | 48.7 req/s | 0% | 1.92 s | 2.96 s |

These V1 values came from the original unchecked POST /shorten script. It did not validate HTTP 200 responses or report an error rate, so the historical 0% error figures are retained as reported, not independently verified by that script.

### Reproducible local URL-creation benchmark

This benchmark sends URL creation requests only to the isolated local Compose stack. It refuses non-loopback BASE_URL values. Benchmark mode also requires NODE_ENV=development, the Compose Mongo service mongo, database urlshortener_perf, and Compose Redis service redis. Production always retains the 10 requests/minute creation limit.

Copy the isolated example env file and start a separately named Compose project:

```powershell
Copy-Item .env.performance.example .env.performance
docker compose --env-file .env.performance -p urlshortener-create-perf up --build -d
```

Run each VU level separately. Each successful iteration creates a new URL in the isolated performance database:

```powershell
k6 run -e BASE_URL=http://localhost:5000 -e VUS=10 -e DURATION=10s k6/url_creation_benchmark.js
k6 run -e BASE_URL=http://localhost:5000 -e VUS=100 -e DURATION=10s k6/url_creation_benchmark.js
```

The summary reports total, successful and failed requests, error rate, request rate, average latency, p50, p90, p95 and p99. The current URL model also invalidates the new short ID in Redis after each insert, so this measures the full current URL-creation path, not only MongoDB insert speed. Benchmark records accumulate; no automatic cleanup is performed. Use only this dedicated local database and project.

The earlier 1,000-VU stress test had a 99.02% error rate. Its request rate should not be interpreted as successful application throughput.

V2 redirect measurements use the isolated Compose project `urlshortener-perf-v2` and database `urlshortener_perf`. MongoDB and BullMQ stay active in cache-bypass and cache-enabled runs. See [Performance Report V2](docs/performance-report-v2.md) for the measured results, host load limit, and cache behavior observed during the runs.

## Project Structure

The backend separates routes, services, models, Redis configuration, queues and workers. The frontend contains the application and its UI components.

See [Code Tour](docs/code-tour.md) for an overview of URL creation, redirects, caching and analytics.
