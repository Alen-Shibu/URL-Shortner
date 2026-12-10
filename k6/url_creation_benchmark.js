import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const totalRequests = new Counter('total_requests');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');
const errorRate = new Rate('url_creation_error_rate');

const baseUrl = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const vus = Number.parseInt(__ENV.VUS || '10', 10);
const duration = __ENV.DURATION || '10s';

export const options = {
    vus,
    duration,
    summaryTrendStats: ['avg', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
    thresholds: {
        checks: ['rate==1'],
    },
};

export function setup() {
    let target;

    try {
        target = new URL(baseUrl);
    } catch {
        throw new Error('BASE_URL must be a local loopback URL such as http://localhost:5000.');
    }

    const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
    if (
        target.protocol !== 'http:' ||
        !localHosts.has(target.hostname) ||
        target.username ||
        target.password ||
        target.pathname !== '/' ||
        target.search ||
        target.hash
    ) {
        throw new Error('Refusing benchmark target: BASE_URL must be an HTTP loopback origin (localhost, 127.0.0.1, or ::1).');
    }

    if (!Number.isInteger(vus) || vus < 1) {
        throw new Error('VUS must be a positive integer.');
    }

    if (!duration.trim()) {
        throw new Error('DURATION must be a non-empty k6 duration.');
    }
}

export default function () {
    totalRequests.add(1);

    const response = http.post(
        baseUrl + '/shorten',
        JSON.stringify({ originalUrl: 'https://www.google.com' }),
        {
            headers: { 'Content-Type': 'application/json' },
            redirects: 0,
            tags: { name: 'url_creation' },
        },
    );

    const succeeded = check(response, {
        'URL creation returns HTTP 200': (res) => res.status === 200,
    });

    errorRate.add(!succeeded);
    if (succeeded) successfulRequests.add(1);
    else failedRequests.add(1);
}