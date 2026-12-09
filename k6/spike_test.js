import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const successfulRedirects = new Counter('successful_redirects');
const failedRedirects = new Counter('failed_redirects');
const baseUrl = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const shortId = __ENV.SHORT_ID || '';
const lowVus = Number.parseInt(__ENV.LOW_VUS || '10', 10);
const peakVus = Number.parseInt(__ENV.PEAK_VUS || '100', 10);
const rampDuration = __ENV.RAMP_DURATION || '10s';
const holdDuration = __ENV.HOLD_DURATION || '30s';

export const options = {
    stages: [
        { duration: rampDuration, target: lowVus },
        { duration: rampDuration, target: peakVus },
        { duration: holdDuration, target: peakVus },
        { duration: rampDuration, target: lowVus },
        { duration: rampDuration, target: 0 },
    ],
    maxRedirects: 0,
    summaryTrendStats: ['avg', 'med', 'min', 'max', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: { checks: ['rate==1'] },
};

export function setup() {
    if (!shortId) throw new Error('Set SHORT_ID to an existing valid short URL in the isolated benchmark database.');
    if (!Number.isInteger(lowVus) || lowVus < 1 || !Number.isInteger(peakVus) || peakVus < lowVus) {
        throw new Error('LOW_VUS and PEAK_VUS must be positive integers, with PEAK_VUS >= LOW_VUS.');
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
