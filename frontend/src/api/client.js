import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  headers: { Accept: 'application/json' },
  timeout: 10000,
});

export default api;

let csrfToken = '';
export const authApi = {
  async csrf() { const { data } = await api.get('/auth/csrf'); csrfToken = data.csrfToken; return data; },
  session: () => api.get('/auth/session'),
  login: (credentials) => api.post('/auth/login', credentials, { headers: { 'X-CSRF-Token': csrfToken } }),
  logout: () => api.post('/auth/logout', {}, { headers: { 'X-CSRF-Token': csrfToken } }),
  forgot: (email) => api.post('/auth/forgot', { email }, { headers: { 'X-CSRF-Token': csrfToken } }),
  reset: (token, password) => api.post('/auth/reset', { token, password }, { headers: { 'X-CSRF-Token': csrfToken } }),
};
export const publicApi = {
  papers: (params = {}) => api.get('/public/papers', { params }),
  search: (params = {}) => api.get('/public/search', { params }),
  syllabus: (params = {}) => api.get('/public/syllabus', { params }),
  practiceSets: (params = {}) => api.get('/public/practice-sets', { params }),
  currentAffairs: (params = {}) => api.get('/public/current-affairs', { params }),
  resources: (params = {}) => api.get('/public/resources', { params }),
  startExam: (body) => api.post('/public/exams/start', body),
  getExam: (token) => api.get(`/public/exams/${encodeURIComponent(token)}`),
  saveExam: (token, body) => api.patch(`/public/exams/${encodeURIComponent(token)}/answers`, body),
  submitExam: (token, body) => api.post(`/public/exams/${encodeURIComponent(token)}/submit`, body),
  examHistory: (participantId) => api.get('/public/exams/history', { params: { participantId } }),
  examProgress: (participantId) => api.get('/public/exams/progress', { params: { participantId } }),
  examResult: (attemptId, participantId) => api.get(`/public/exams/history/${encodeURIComponent(attemptId)}`, { params: { participantId } }),
};
export const adminApi = {
  dashboard: () => api.get('/admin/dashboard', { headers: { 'X-CSRF-Token': csrfToken } }),
  list: (type, params = {}) => api.get(`/admin/${type}`, { params, headers: { 'X-CSRF-Token': csrfToken } }),
  create: (type, body) => api.post(`/admin/${type}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  update: (type, id, body) => api.patch(`/admin/${type}/${id}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  archive: (type, id) => api.delete(`/admin/${type}/${id}`, { headers: { 'X-CSRF-Token': csrfToken } }),
  transition: (type, id, action, body = {}) => api.post(`/admin/${type}/${id}/${action}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  answerKeyTransition: (id, action, body = {}) => api.post(`/admin/papers/${id}/answer-key/${action}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  uploadDocument: (file) => { const body = new FormData(); body.append('file', file); return api.post('/admin/documents', body, { headers: { 'X-CSRF-Token': csrfToken } }); },
  previewDocument: (id) => api.get(`/admin/documents/${id}/preview`, { responseType: 'blob', headers: { 'X-CSRF-Token': csrfToken } }),
};

