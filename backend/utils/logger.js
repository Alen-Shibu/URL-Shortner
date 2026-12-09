const levels = { debug: 10, info: 20, warn: 30, error: 40 };
const configuredLevel = process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug');
const minimumLevel = levels[configuredLevel] ?? levels.info;

function write(level, message, fields = {}) {
    if (levels[level] < minimumLevel) return;

    const record = {
        timestamp: new Date().toISOString(),
        level,
        message,
        ...fields
    };
    const output = JSON.stringify(record);

    if (level === 'error') console.error(output);
    else if (level === 'warn') console.warn(output);
    else console.log(output);
}

export const logger = {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields)
};

export function safeErrorFields(error) {
    const fields = { errorName: error?.name || 'Error' };
    if (error?.name === 'ConfigurationError' && Array.isArray(error.configurationErrors)) {
        fields.configurationErrors = error.configurationErrors;
    }
    if (typeof error?.code === 'string' || typeof error?.code === 'number') {
        fields.errorCode = error.code;
    }
    return fields;
}
