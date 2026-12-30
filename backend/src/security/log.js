export function logEvent(level, event, fields = {}) {
  const record = { timestamp: new Date().toISOString(), level, event, ...fields };
  const write = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  write(JSON.stringify(record));
}
