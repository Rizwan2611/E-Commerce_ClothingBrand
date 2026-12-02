import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api } from '../lib/axios';
import { auth, googleProvider } from '../lib/firebase';
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [customer, setCustomer] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('customer')) || null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const logout = useCallback(async () => {
    await signOut(auth);
    localStorage.removeItem('customerToken');
    localStorage.removeItem('customer');
    localStorage.removeItem('cart');
    setCustomer(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const { data } = await api.get('/auth/me', {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          localStorage.setItem('customerToken', idToken);
          localStorage.setItem('customer', JSON.stringify(data.customer));
          setCustomer(data.customer);
        } catch (error) {
          console.error('Session restoration failed:', error);
          await logout();
        }
      } else {
        localStorage.removeItem('customerToken');
        localStorage.removeItem('customer');
        setCustomer(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, [logout]);

  const login = async (email, password) => {
    setLoading(true);
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await result.user.getIdToken();

      const { data } = await api.get('/auth/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      localStorage.setItem('customerToken', idToken);
      localStorage.setItem('customer', JSON.stringify(data.customer));
      setCustomer(data.customer);
      return data;
    } finally {
      setLoading(false);
    }
  };

  const register = async (name, email, password, phone) => {
    setLoading(true);
    try {
      let idToken;
      try {
        const result = await createUserWithEmailAndPassword(auth, email, password);
        idToken = await result.user.getIdToken();
      } catch (fbError) {
        if (fbError.code === 'auth/email-already-in-use') {
          const result = await signInWithEmailAndPassword(auth, email, password);
          idToken = await result.user.getIdToken();
        } else {
          throw fbError;
        }
      }

      const { data } = await api.post(
        '/auth/register',
        { name, phone },
        { headers: { Authorization: `Bearer ${idToken}` } }
      );

      localStorage.setItem('customerToken', idToken);
      localStorage.setItem('customer', JSON.stringify(data.customer));
      setCustomer(data.customer);
      return data;
    } catch (error) {
      console.error('Registration Failed:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async () => {
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const idToken = await result.user.getIdToken();

      const { data } = await api.get('/auth/me', {
        headers: { Authorization: `Bearer ${idToken}` },
      });

      localStorage.setItem('customerToken', idToken);
      localStorage.setItem('customer', JSON.stringify(data.customer));
      setCustomer(data.customer);
      return data;
    } catch (error) {
      console.error('❌ Backend Identity Sync Failed:', error.response?.data || error.message);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider value={{ customer, login, register, loginWithGoogle, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
