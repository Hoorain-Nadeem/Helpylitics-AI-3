import axios from 'axios';

const api = axios.create({ baseURL: 'https://server-2-8hwn1orgr-hoorain-nadeem.vercel.app/api' });
api.interceptors.request.use((c) => {
  const t = localStorage.getItem('token');
  if (t) c.headers.Authorization = `Bearer ${t}`;
  return c;
});
export const errMsg = (e) => e?.response?.data?.message || 'Something went wrong. Try again.';
export default api;
