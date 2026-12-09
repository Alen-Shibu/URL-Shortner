import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const successfulRedirects = new Counter('successful_redirects');
const failedRedirects = new Counter('failed_redirects');
const baseUrl = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const shortId = __ENV.SHORT_ID || '';
const stageDuration = __ENV.STAGE_DURATION || '30s';
const maxVus = Number.parseInt(__ENV.MAX_VUS || '500', 10);

export const options = {
    stages: [
        { duration: stageDuration, target: 10 },
        { duration: stageDuration, target: 25 },
        { duration: stageDuration, target: 50 },
        { duration: stageDuration, target: 100 },
        { duration: stageDuration, target: maxVus },
        { duration: stageDuration, target: 0 },
    ],
    maxRedirects: 0,
    summaryTrendStats: ['avg', 'med', 'min', 'max', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: { checks: ['rate==1'] },
};

export function setup() {
    if (!shortId) throw new Error('Set SHORT_ID to an existing valid short URL in the isolated benchmark database.');
    if (!Number.isInteger(maxVus) || maxVus < 100) throw new Error('MAX_VUS must be an integer of at least 100.');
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
