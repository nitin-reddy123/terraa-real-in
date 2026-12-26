import { createContext, useContext, useState } from 'react';
import { api, authStore } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => authStore.getUser());

  async function login(email, password) {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    authStore.save(data.token, data.user);
    setUser(data.user);
    return data.user;
  }

  async function register(name, email, password, phone = '') {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, phone }),
    });
    authStore.save(data.token, data.user);
    setUser(data.user);
    return data.user;
  }

  function updateUser(nextUser) {
    authStore.saveUser(nextUser);
    setUser(nextUser);
  }

  function logout() {
    authStore.clear();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, login, register, updateUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
