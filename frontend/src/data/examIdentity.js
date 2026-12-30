const STORAGE_KEY = 'aasha-study-hub:exam-browser-id:v1';

export function getExamParticipantId() {
  try {
    const current = window.localStorage.getItem(STORAGE_KEY);
    if (current && /^[0-9a-f-]{36}$/i.test(current)) return current;
    let next;
    if (typeof crypto.randomUUID === 'function') next = crypto.randomUUID();
    else { const bytes = crypto.getRandomValues(new Uint8Array(16)); bytes[6] = (bytes[6] & 0x0f) | 0x40; bytes[8] = (bytes[8] & 0x3f) | 0x80; const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join(''); next = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`; }
    window.localStorage.setItem(STORAGE_KEY, next);
    return next;
  } catch { throw new Error('Browser storage is required to keep your private exam history on this device.'); }
}
