import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Lock, User, Eye, EyeOff } from 'lucide-react';
import { storageService } from '../services/storageService';
import { UserProfile, Language } from '../types';
import { translations } from '../i18n';

interface AuthProps {
  lang: Language;
  onLogin: (user: UserProfile) => void;
}

export default function Auth({ lang, onLogin }: AuthProps) {
  const t = translations[lang];
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const user = await storageService.getUserByUsername(username);
      if (!user) {
        setError(t.userNotFound);
        setIsLoading(false);
        return;
      }

      // Simple password check against database
      const userPassword = user.password || user.initialPassword;
      if (password === userPassword) {
        onLogin(user);
      } else {
        setError(t.invalidCredentials);
      }
    } catch (err: any) {
      setError(t.invalidCredentials);
      console.error("Login Error:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const isRtl = lang === 'ar';
  const inputBase =
    'w-full py-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-50 placeholder:text-zinc-500 outline-none transition-colors focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/25';

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.15fr_1fr] bg-zinc-100 dark:bg-zinc-950 font-sans" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Brand photo: shown at full strength, no overlay */}
      <div className="relative h-48 sm:h-64 lg:h-auto overflow-hidden bg-emerald-900">
        <img
          src="/background.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?q=80&w=1920&auto=format&fit=crop';
          }}
        />
      </div>

      {/* Sign-in */}
      <div className="flex items-center justify-center p-5 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="w-full max-w-sm bg-white dark:bg-zinc-900 p-7 sm:p-8 rounded-3xl border border-zinc-200 dark:border-zinc-800 shadow-lg -mt-12 lg:mt-0 relative"
        >
          <div className="mb-7">
            <div className="inline-flex rounded-xl dark:bg-white dark:px-2 dark:py-1 select-none mb-5">
              <img
                src="/logo.png"
                alt="Rich Land"
                className="h-14 w-auto object-contain mix-blend-multiply"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = 'https://i.postimg.cc/1XRRDjGB/1643207840139.jpg';
                }}
              />
            </div>
            <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">{t.login}</h2>
            <p className="text-zinc-600 dark:text-zinc-600 text-sm mt-1">{t.welcomeBack}</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="relative">
              <label htmlFor="login-username" className="sr-only">{t.username}</label>
              <User className={`absolute ${isRtl ? 'right-4' : 'left-4'} top-1/2 -translate-y-1/2 text-zinc-500`} size={18} />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={`${inputBase} ${isRtl ? 'pr-11 pl-4' : 'pl-11 pr-4'}`}
                placeholder={t.username}
                required
              />
            </div>

            <div className="relative">
              <label htmlFor="login-password" className="sr-only">{t.password}</label>
              <Lock className={`absolute ${isRtl ? 'right-4' : 'left-4'} top-1/2 -translate-y-1/2 text-zinc-500`} size={18} />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputBase} ${isRtl ? 'pr-11 pl-11' : 'pl-11 pr-11'}`}
                placeholder={t.password}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? (isRtl ? 'إخفاء كلمة المرور' : 'Hide password') : (isRtl ? 'إظهار كلمة المرور' : 'Show password')}
                className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors`}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {error && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                role="alert"
                className="text-red-700 dark:text-red-300 text-sm text-center bg-red-50 dark:bg-red-500/10 py-2.5 rounded-xl border border-red-200 dark:border-red-500/30"
              >
                {error}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 mt-1 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white rounded-xl font-bold text-base transition-all disabled:opacity-70 flex justify-center items-center"
            >
              {isLoading ? (
                <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                t.login
              )}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
