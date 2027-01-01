import axios from 'axios';
import { getStudentFirebaseAuth } from '../config/firebase.js';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  withCredentials: true,
  headers: { Accept: 'application/json' },
  timeout: 12000,
});

api.interceptors.request.use(async (config) => {
  const url = String(config.url || '');
  const needsStudentToken = url.startsWith('/student/') || url.startsWith('/public/exams');
  if (needsStudentToken && !config.headers?.Authorization) {
    try {
      const currentUser = getStudentFirebaseAuth()?.currentUser;
      if (currentUser) {
        const token = await currentUser.getIdToken();
        if (token) {
          config.headers = config.headers || {};
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    } catch {
      // Fallback gracefully when token fetch fails so public routes can still use participantId if appropriate.
    }
  }
  return config;
});

export default api;

let capabilitiesPromise = null;
export function getBackendCapabilities() {
  if (!capabilitiesPromise) {
    capabilitiesPromise = api
      .get('/capabilities')
      .then(({ data }) => ({ firebaseAdminConfigured: Boolean(data?.firebaseAdminConfigured) }))
      .catch(() => ({ firebaseAdminConfigured: false }));
  }
  return capabilitiesPromise;
}

let csrfToken = '';
export const authApi = {
  async csrf() {
    const { data } = await api.get('/auth/csrf');
    csrfToken = data.csrfToken;
    return data;
  },
  session: () => api.get('/auth/session'),
  login: (credentials) => api.post('/auth/login', credentials, { headers: { 'X-CSRF-Token': csrfToken } }),
  logout: () => api.post('/auth/logout', {}, { headers: { 'X-CSRF-Token': csrfToken } }),
  forgot: (email) => api.post('/auth/forgot', { email }, { headers: { 'X-CSRF-Token': csrfToken } }),
  reset: (token, password) => api.post('/auth/reset', { token, password }, { headers: { 'X-CSRF-Token': csrfToken } }),
};

export const publicApi = {
  papers: (params = {}) => api.get('/public/papers', { params }),
  paperDetail: (id) => api.get(`/public/papers/${encodeURIComponent(id)}`),
  search: (params = {}) => api.get('/public/search', { params }),
  syllabus: (params = {}) => api.get('/public/syllabus', { params }),
  mcqs: (params = {}) => api.get('/public/mcqs', { params }),
  checkMcq: (id, selectedIndex) => api.post(`/public/mcqs/${encodeURIComponent(id)}/check`, { selectedIndex }),
  practiceSets: (params = {}) => api.get('/public/practice-sets', { params }),
  currentAffairs: (params = {}) => api.get('/public/current-affairs', { params }),
  currentAffairDetail: (id) => api.get(`/public/current-affairs/${encodeURIComponent(id)}`),
  resources: (params = {}) => api.get('/public/resources', { params }),
  resourceDetail: (id) => api.get(`/public/resources/${encodeURIComponent(id)}`),
  categories: (params = {}) => api.get('/public/categories', { params }),
  examinations: (params = {}) => api.get('/public/examinations', { params }),
  startExam: (body) => api.post('/public/exams/start', body),
  getExam: (token) => api.get(`/public/exams/${encodeURIComponent(token)}`),
  saveExam: (token, body) => api.patch(`/public/exams/${encodeURIComponent(token)}/answers`, body),
  submitExam: (token, body) => api.post(`/public/exams/${encodeURIComponent(token)}/submit`, body),
  examHistory: (participantId) => api.get('/public/exams/history', { params: { participantId } }),
  examProgress: (participantId) => api.get('/public/exams/progress', { params: { participantId } }),
  examResult: (attemptId, participantId) => api.get(`/public/exams/history/${encodeURIComponent(attemptId)}`, { params: { participantId } }),
};

export const studentApi = {
  getProfile: (token) =>
    api.get('/student/profile', token ? { headers: { Authorization: `Bearer ${token}` } } : undefined),
  createProfile: (body, token) =>
    api.post('/student/profile', body, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined),
  updateProfile: (body, token) =>
    api.patch('/student/profile', body, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined),
  getDashboard: () => api.get('/student/dashboard'),
  getSavedItems: () => api.get('/student/saved-items'),
  saveItem: (item) => api.post('/student/saved-items', item),
  syncSavedItems: (items) => api.post('/student/saved-items', { items }),
  removeSavedItem: (itemId) => api.delete(`/student/saved-items/${encodeURIComponent(itemId)}`),
  clearSavedItems: () => api.delete('/student/saved-items'),
};

export const adminApi = {
  dashboard: () => api.get('/admin/dashboard', { headers: { 'X-CSRF-Token': csrfToken } }),
  list: (type, params = {}) => api.get(`/admin/${type}`, { params, headers: { 'X-CSRF-Token': csrfToken } }),
  create: (type, body) => api.post(`/admin/${type}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  update: (type, id, body) => api.patch(`/admin/${type}/${id}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  archive: (type, id) => api.delete(`/admin/${type}/${id}`, { headers: { 'X-CSRF-Token': csrfToken } }),
  transition: (type, id, action, body = {}) =>
    api.post(`/admin/${type}/${id}/${action}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  answerKeyTransition: (id, action, body = {}) =>
    api.post(`/admin/papers/${id}/answer-key/${action}`, body, { headers: { 'X-CSRF-Token': csrfToken } }),
  uploadDocument: (file) => {
    const body = new FormData();
    body.append('file', file);
    return api.post('/admin/documents', body, { headers: { 'X-CSRF-Token': csrfToken } });
  },
  listDocuments: (params = {}) => api.get('/admin/documents', { params, headers: { 'X-CSRF-Token': csrfToken } }),
  deleteDocument: (id) => api.delete(`/admin/documents/${encodeURIComponent(id)}`, { headers: { 'X-CSRF-Token': csrfToken } }),
  previewDocument: (id) => api.get(`/admin/documents/${encodeURIComponent(id)}/preview`, { responseType: 'blob', headers: { 'X-CSRF-Token': csrfToken } }),
  listStudents: (params = {}) => api.get('/admin/students', { params, headers: { 'X-CSRF-Token': csrfToken } }),
  updateStudentStatus: (uid, status) =>
    api.patch(`/admin/students/${encodeURIComponent(uid)}`, { status }, { headers: { 'X-CSRF-Token': csrfToken } }),
  listAuditLogs: (params = {}) => api.get('/admin/audit-logs', { params, headers: { 'X-CSRF-Token': csrfToken } }),
};
