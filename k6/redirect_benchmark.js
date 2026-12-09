import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const successfulRedirects = new Counter('successful_redirects');
const failedRedirects = new Counter('failed_redirects');
const baseUrl = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const shortId = __ENV.SHORT_ID || '';
const vus = Number.parseInt(__ENV.VUS || '10', 10);
const duration = __ENV.DURATION || '30s';
const iterations = __ENV.ITERATIONS ? Number.parseInt(__ENV.ITERATIONS, 10) : null;

export const options = {
    ...(iterations === null ? { vus, duration } : { vus, iterations }),
    maxRedirects: 0,
    summaryTrendStats: ['avg', 'med', 'min', 'max', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: { checks: ['rate==1'] },
};

export function setup() {
    if (!shortId) throw new Error('Set SHORT_ID to an existing valid short URL in the isolated benchmark database.');
    if (!Number.isInteger(vus) || vus < 1) throw new Error('VUS must be a positive integer.');
    if (iterations !== null && (!Number.isInteger(iterations) || iterations < 1)) {
        throw new Error('ITERATIONS must be a positive integer when provided.');
    }
}

export default function () {
    const response = http.get(baseUrl + '/' + encodeURIComponent(shortId), {
        redirects: 0,
        tags: { name: 'short_redirect' },
    });
    const ok = check(response, { 'redirect returns HTTP 302': (res) => res.status === 302 });
    if (ok) successfulRedirects.add(1);
    else failedRedirects.add(1);
}

