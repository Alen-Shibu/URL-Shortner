import http from 'k6/http';
import { check } from 'k6';

export const options = {
    vus: 50,
    duration: '10s',
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5000';
const SHORT_ID = __ENV.SHORT_ID;

export default function () {
    const response = http.get(
        `${BASE_URL}/${SHORT_ID}`,
        {
            redirects: 0,
        }
    );

    check(response, {
        'redirect returns HTTP 302': (r) => r.status === 302,
    });
}
