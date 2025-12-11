import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 120000, // 2 minutes for long-running requests
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor for auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('auth_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Auth APIs
export const authAPI = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: (userData) => api.post('/auth/register', userData),
  getMe: () => api.get('/auth/me'),
};

// Chat APIs
export const chatAPI = {
  query: (data) => api.post('/chat/query', data),
  draft: (data) => api.post('/chat/draft', data),
  getConversations: (params) => api.get('/chat/conversations', { params }),
  getConversation: (id) => api.get(`/chat/conversations/${id}`),
  deleteConversation: (id) => api.delete(`/chat/conversations/${id}`),
};

// Document APIs
export const documentAPI = {
  upload: (formData) => api.post('/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  batchUpload: (formData) => api.post('/documents/batch-upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  list: (params) => api.get('/documents', { params }),
  get: (id) => api.get(`/documents/${id}`),
  delete: (id) => api.delete(`/documents/${id}`),
  getSummary: (id) => api.get(`/documents/${id}/summary`),
};

// Admin APIs
export const adminAPI = {
  uploadToKB: (formData) => api.post('/admin/kb/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  getKBDocuments: (params) => api.get('/admin/kb/documents', { params }),
  updateDocument: (id, data) => api.put(`/admin/kb/documents/${id}`, data),
  deleteDocument: (id) => api.delete(`/admin/kb/documents/${id}`),
  getAnalytics: (params) => api.get('/admin/analytics/overview', { params }),
  getCategories: () => api.get('/admin/analytics/categories'),
  getProcessingQueue: () => api.get('/admin/processing/queue'),
  getProcessingLogs: (params) => api.get('/admin/processing/logs', { params }),
  getUsers: (params) => api.get('/admin/users', { params }),
};

export default api;
