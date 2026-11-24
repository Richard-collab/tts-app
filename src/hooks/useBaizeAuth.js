import { useState, useCallback, useEffect, useRef } from 'react';
import { login, setAuthExpiredHandler } from '../utils/baizeApi';
import { logAction, ActionTypes } from '../utils/logger';

/**
 * Custom hook to manage Baize authentication state and logic.
 * @param {Function} setMessage - Callback to display messages (toast/alert) in the UI.
 * @returns {Object} Auth state and handlers.
 */
export const useBaizeAuth = (setMessage) => {
  // Use lazy initialization for synchronous reading from localStorage
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('audioEditor_user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch (e) {
      console.error("Failed to parse saved user", e);
      return null;
    }
  });

  const [token, setToken] = useState(() => {
     return localStorage.getItem('audioEditor_token');
  });

  const [loginOpen, setLoginOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Debounce flag so a burst of 403s doesn't spam the message/toast
  const authExpiredNotifiedRef = useRef(false);

  const handleLoginOpen = useCallback(() => setLoginOpen(true), []);
  const handleLoginClose = useCallback(() => {
    setLoginOpen(false);
    authExpiredNotifiedRef.current = false;
  }, []);

  // Register a global handler: when any Baize API call returns 403
  // (token expired/invalid), clear the token and pop up the login dialog
  // so the user can re-login and obtain a fresh token.
  useEffect(() => {
    const handler = () => {
      if (authExpiredNotifiedRef.current) return;
      authExpiredNotifiedRef.current = true;

      setToken(null);
      localStorage.removeItem('audioEditor_token');

      logAction(ActionTypes.AUTH_LOGIN, { reason: 'token_expired_403' }, 'error');
      setMessage({ text: '登录已过期(403),请重新登录', type: 'error' });
      setLoginOpen(true);
    };
    setAuthExpiredHandler(handler);
    return () => setAuthExpiredHandler(null);
  }, [setMessage]);

  const handleLoginSubmit = useCallback(async () => {
    if (!username || !password) {
        setMessage({ text: '请输入用户名和密码', type: 'error' });
        return;
    }
    try {
        const result = await login(username, password);
        const newUser = { account: result.account || username };
        const newToken = result.token;

        setUser(newUser);
        setToken(newToken);

        localStorage.setItem('audioEditor_user', JSON.stringify(newUser));
        localStorage.setItem('audioEditor_token', newToken);

        logAction(ActionTypes.AUTH_LOGIN, { username: newUser.account }, 'success');
        setMessage({ text: `登录成功: ${newUser.account}`, type: 'success' });
        handleLoginClose();
    } catch (error) {
        logAction(ActionTypes.AUTH_LOGIN, { username: username, error: error.message }, 'error');
        setMessage({ text: `登录失败: ${error.message}`, type: 'error' });
    }
  }, [username, password, setMessage, handleLoginClose]);

  const handleLogout = useCallback(() => {
      const account = user ? user.account : 'Unknown';
      setUser(null);
      setToken(null);
      localStorage.removeItem('audioEditor_user');
      localStorage.removeItem('audioEditor_token');
      logAction(ActionTypes.AUTH_LOGOUT, { username: account }, 'success');
      setMessage({ text: '已退出登录', type: 'success' });
  }, [user, setMessage]);

  return {
    user,
    token,
    loginOpen,
    username,
    password,
    setUsername,
    setPassword,
    handleLoginOpen,
    handleLoginClose,
    handleLoginSubmit,
    handleLogout
  };
};
