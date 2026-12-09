# Project Code Tour

This is a small MERN application: MongoDB stores links and click events, Express
provides the API, React renders the browser UI, and Node.js runs the backend.
Redis speeds up repeated redirects and BullMQ sends click analytics to a worker.

## Start with these files

1. `frontend/src/App.jsx` is the page coordinator. It holds the created link,
   selected theme, and whether analytics are open.
2. `frontend/src/components/CreateLinkForm.jsx` validates the form at a basic
   UI level, calls the API, and requests a QR image.
3. `backend/routes/url.js` defines URL creation and redirect HTTP routes.
4. `backend/services/urlCreation.js` validates and saves a new short link.
5. `backend/services/urlCache.js` reads and writes cached redirect destinations.
6. `backend/services/clickAnalytics.js` submits click events to BullMQ and
   provides an idempotent MongoDB fallback.
7. `backend/workers/clickAnalyticsWorker.js` starts the worker that persists
   analytics events.
8. `backend/models/Url.js` and `backend/models/clickEvent.js` define the MongoDB
   documents and indexes.

## Explain URL creation

The React form sends `POST /shorten`. The route calls `createShortUrl`, which
checks the destination, optional expiration and optional alias, then saves a
MongoDB `Url`. A custom alias is used as the short ID; otherwise Nano ID tries
up to five generated IDs. The response contains the new short URL.

## Explain a redirect

1. `GET /:shortId` first checks Redis for the destination and URL ID.
2. If found, it conditionally increments MongoDB's click counter. If not found,
   MongoDB finds an active, unexpired URL and increments the counter in one
   operation; the result is then cached.
3. The backend reads referrer and browser/device details from request headers.
4. It submits one event to BullMQ, then responds with HTTP 302. The worker
   writes the event to MongoDB after the request; if queue submission fails,
   the API attempts a direct, idempotent write.

The cache stores the destination, not the click count. MongoDB remains the
source of truth for click counts and analytics events. `REDIRECT_CACHE_ENABLED`
is a benchmark switch: setting it to `false` bypasses only the destination
cache, while Redis stays available to BullMQ.

## Explain analytics

`GET /:shortId/analytics` reads the URL's click counter. The daily, browser,
device and referrer routes aggregate click-event documents with MongoDB. Since
event persistence is asynchronous, event-based analytics may briefly lag behind
the redirect count.

## Explain reliability and operations

- BullMQ retries failed event writes with exponential backoff. `eventId` is
  unique, and the worker uses `$setOnInsert`, so repeated attempts do not add a
  second event.
- `backend/config/redis.js` owns the optional cache Redis client. BullMQ uses
  dedicated Redis connections because its blocking worker connection has
  different requirements.
- `backend/server.js` connects dependencies, starts the worker and closes
  resources during shutdown.
- `backend/app.js` configures middleware, health checks, and metrics.
- `docker-compose.yml` runs local MongoDB, Redis, backend, and frontend services.
- `k6/redirect_benchmark.js` measures repeated 302 responses. The stress,
  endurance, and spike scripts are separate manual workloads.

## Interview topics to practice

- Why the redirect cache does not replace MongoDB as the source of truth.
- Why the click counter is updated synchronously while detailed click events
  are processed asynchronously.
- How `eventId` and the unique index make worker retries idempotent.
- Why cache hits still write to MongoDB to keep click counts accurate.
- Why benchmark comparisons keep BullMQ enabled in both cache modes.
- How MongoDB conditional updates avoid redirecting expired or inactive links.
