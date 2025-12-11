import { create } from 'zustand';
import { authAPI } from '../services/api';

export const useAuthStore = create((set) => ({
  user: null,
  token: localStorage.getItem('auth_token'),
  isAuthenticated: !!localStorage.getItem('auth_token'),
  isLoading: false,
  error: null,

  login: async (credentials) => {
    set({ isLoading: true, error: null });
    try {
      const response = await authAPI.login(credentials);
      const { token, user } = response.data;

      localStorage.setItem('auth_token', token);
      set({ token, user, isAuthenticated: true, isLoading: false });

      return true;
    } catch (error) {
      set({
        error: error.response?.data?.error || 'Login failed',
        isLoading: false
      });
      return false;
    }
  },

  register: async (userData) => {
    set({ isLoading: true, error: null });
    try {
      const response = await authAPI.register(userData);
      const { token, user } = response.data;

      localStorage.setItem('auth_token', token);
      set({ token, user, isAuthenticated: true, isLoading: false });

      return true;
    } catch (error) {
      set({
        error: error.response?.data?.error || 'Registration failed',
        isLoading: false
      });
      return false;
    }
  },

  logout: () => {
    localStorage.removeItem('auth_token');
    set({ user: null, token: null, isAuthenticated: false });
  },

  fetchUser: async () => {
    if (!localStorage.getItem('auth_token')) return;

    try {
      const response = await authAPI.getMe();
      set({ user: response.data.user });
    } catch (error) {
      console.error('Failed to fetch user:', error);
      set({ user: null, token: null, isAuthenticated: false });
      localStorage.removeItem('auth_token');
    }
  },
}));
