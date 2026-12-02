import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';
import toast from 'react-hot-toast';
import { Mail, Lock, LogIn, UserPlus, User, Phone, KeyRound } from 'lucide-react';
import { GoogleLogin } from '@react-oauth/google';

const AdminLoginPage = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteKey, setInviteKey] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, register, googleLogin } = useAdminAuth();
  const navigate = useNavigate();
  const cursorRef = useRef(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    if (!cursor) return;

    const moveCursor = (e) => {
      cursor.style.left = `${e.clientX}px`;
      cursor.style.top = `${e.clientY}px`;
    };

    const handleHover = () => cursor.classList.add('hovering');
    const handleLeave = () => cursor.classList.remove('hovering');

    window.addEventListener('mousemove', moveCursor);
    const interactives = document.querySelectorAll('a, button, .interactive');
    interactives.forEach((el) => {
      el.addEventListener('mouseenter', handleHover);
      el.addEventListener('mouseleave', handleLeave);
    });

    return () => {
      window.removeEventListener('mousemove', moveCursor);
      interactives.forEach((el) => {
        el.removeEventListener('mouseenter', handleHover);
        el.removeEventListener('mouseleave', handleLeave);
      });
    };
  }, [isLogin]);

  const handleGoogleSuccess = async (credentialResponse) => {
    try {
      setLoading(true);
      await googleLogin(credentialResponse.credential);
      toast.success('System Access Granted');
      navigate('/admin/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Google Authentication Failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isLogin) {
        await login(email, password);
        toast.success('Access Granted');
        navigate('/admin/dashboard');
      } else {
        await register(name, email, password, contact, inviteKey);
        toast.success('Profile Archived');
        navigate('/admin/dashboard');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unauthorized Access');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen flex bg-canvas font-body overflow-hidden relative text-ink">
      <div className="bg-grain opacity-[0.03]" />
      <div ref={cursorRef} className="custom-cursor hidden md:block" />

      {/* Geometric Backdrop */}
      <div className="absolute inset-0 z-0 opacity-[0.03] pointer-events-none geometric-grid" />

      {/* Operational Core */}
      <div className="flex-1 flex flex-col justify-center px-6 relative z-10 items-center py-20 overflow-y-auto">
        <div className="w-full max-w-md bg-canvas border border-ink/20 p-12 lg:p-16 relative">
          {/* Protocol Header */}
          <div className="mb-16 text-center">
            <h2 className="logo-heritage text-6xl text-ink tracking-tighter mb-4">URBAN</h2>
            <div className="flex items-center justify-center gap-4">
              <div className="h-px w-8 bg-accent/30" />
              <p className="text-whisper text-[9px] text-accent tracking-[0.5em]">SYSTEM . ENTRY</p>
              <div className="h-px w-8 bg-accent/30" />
            </div>
          </div>

          {/* Mode Matrix */}
          <div className="flex border-b border-ink/10 mb-12">
            <button
              type="button"
              onClick={() => setIsLogin(true)}
              className={`flex-1 py-4 text-whisper text-[10px] tracking-widest transition-all duration-500 interactive ${
                isLogin ? 'text-ink border-b-2 border-accent' : 'text-ink/30 hover:text-ink'
              }`}
            >
              SIGN IN
            </button>
            <button
              type="button"
              onClick={() => setIsLogin(false)}
              className={`flex-1 py-4 text-whisper text-[10px] tracking-widest transition-all duration-500 interactive ${
                !isLogin ? 'text-ink border-b-2 border-accent' : 'text-ink/30 hover:text-ink'
              }`}
            >
              INVITE SIGN UP
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-10">
            {!isLogin && (
              <>
                <div className="space-y-3">
                  <label className="text-whisper text-[9px] text-accent opacity-60 px-1">Full Name</label>
                  <div className="relative group">
                    <User className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/30 group-focus-within:text-accent transition-colors" size={14} />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full bg-transparent border-b border-ink/20 focus:border-accent py-4 pl-12 text-sm font-medium focus:outline-none transition-all placeholder:text-ink/5 text-ink"
                      placeholder="ENTERING NAME..."
                      required={!isLogin}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-whisper text-[9px] text-accent opacity-60 px-1">Contact</label>
                  <div className="relative group">
                    <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/30 group-focus-within:text-accent transition-colors" size={14} />
                    <input
                      type="tel"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className="w-full bg-transparent border-b border-ink/20 focus:border-accent py-4 pl-12 text-sm font-medium focus:outline-none transition-all placeholder:text-ink/5 text-ink"
                      placeholder="ENTERING PHONE..."
                      required={!isLogin}
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-whisper text-[9px] text-accent opacity-60 px-1">Admin Invite Key</label>
                  <div className="relative group">
                    <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/30 group-focus-within:text-accent transition-colors" size={14} />
                    <input
                      type="password"
                      value={inviteKey}
                      onChange={(e) => setInviteKey(e.target.value)}
                      className="w-full bg-transparent border-b border-ink/20 focus:border-accent py-4 pl-12 text-sm font-medium focus:outline-none transition-all placeholder:text-ink/5 text-ink"
                      placeholder="INVITE SECRET..."
                      required={!isLogin}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="space-y-3">
              <label className="text-whisper text-[9px] text-accent opacity-60 px-1">Email Matrix</label>
              <div className="relative group">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/30 group-focus-within:text-accent transition-colors" size={14} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent border-b border-ink/20 focus:border-accent py-4 pl-12 text-sm font-medium focus:outline-none transition-all placeholder:text-ink/5 text-ink"
                  placeholder="ENTERING EMAIL..."
                  required
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-whisper text-[9px] text-accent opacity-60 px-1">Security Key</label>
              <div className="relative group">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-ink/30 group-focus-within:text-accent transition-colors" size={14} />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-transparent border-b border-ink/20 focus:border-accent py-4 pl-12 text-sm font-medium focus:outline-none transition-all placeholder:text-ink/5 text-ink"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-ink text-canvas font-bold text-[10px] tracking-[0.4em] py-6 transition-all interactive flex items-center justify-center gap-4 mt-12 hover:bg-accent uppercase"
            >
              {loading ? (
                <div className="w-4 h-4 border border-canvas/20 border-t-canvas rounded-full animate-spin" />
              ) : isLogin ? (
                <LogIn size={14} />
              ) : (
                <UserPlus size={14} />
              )}
              <span>{loading ? 'PROCESSING...' : isLogin ? 'INITIATE SESSION' : 'CREATE ACCOUNT'}</span>
            </button>
          </form>

          {/* Alternate Entry */}
          <div className="mt-16 pt-12 border-t border-ink/10 border-dashed flex justify-center">
            <GoogleLogin
              onSuccess={handleGoogleSuccess}
              onError={() => toast.error('Google Access Denied')}
              theme="outline"
              size="large"
              width="320"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminLoginPage;
