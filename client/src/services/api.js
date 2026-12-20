import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});
export const errorMessage = (error) =>
  error.response?.data?.error?.message ||
  'Unable to reach CodeSync. Check your connection and try again.';
export const getData = async (url, config) => (await api.get(url, config)).data.data;
