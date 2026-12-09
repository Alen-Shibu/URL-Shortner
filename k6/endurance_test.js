import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const successfulRedirects = new Counter('successful_redirects');
const failedRedirects = new Counter('failed_redirects');
const baseUrl = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const shortId = __ENV.SHORT_ID || '';

export const options = {
    vus: Number.parseInt(__ENV.VUS || '50', 10),
    duration: __ENV.DURATION || '10m',
    maxRedirects: 0,
    summaryTrendStats: ['avg', 'med', 'min', 'max', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: { checks: ['rate==1'] },
};

export function setup() {
    if (!shortId) throw new Error('Set SHORT_ID to an existing valid short URL in the isolated benchmark database.');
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
