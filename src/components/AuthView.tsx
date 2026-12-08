import React, { useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  updatePassword,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  Cloud,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { LOGO, NAME } from '../constants';
import { auth } from '../firebase';
import { LocalUser } from '../types';
import { createLocalUser, getAll, getOne, hashPassword, putOne, rcGen } from '../utils/db';

interface AuthViewProps {
  onLocalLogin: (user: LocalUser, newRecoveryCode?: string) => void;
  onGoogleLogin: () => Promise<void>;
  onFirebaseAuthSuccess: (
    user: User,
    extras?: { title?: string; username?: string; phone?: string }
  ) => Promise<void>;
  notify: (msg: string) => void;
}

function normalizePhone(raw: string): string {
  const s = raw.trim().replace(/[\s-]/g, '');
  if (!s) return '';
  if (s.startsWith('+')) return s;
  if (s.startsWith('0') && s.length === 11) return '+88' + s;
  if (s.startsWith('880')) return '+' + s;
  return '+880' + s;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onLocalLogin,
  onGoogleLogin,
  onFirebaseAuthSuccess,
  notify,
}) => {
  const [users, setUsers] = useState<LocalUser[]>([]);
  const [mode, setMode] = useState<'login' | 'signup' | 'phone' | 'forgot'>('login');
  const [forgotMethod, setForgotMethod] = useState<'email' | 'phone' | 'local'>('email');

  const [name, setName] = useState('');
  const [title, setTitle] = useState('Inspector');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Forgot & Phone OTP state
  const [resetEmail, setResetEmail] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpConfirm, setOtpConfirm] = useState<ConfirmationResult | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    getAll<LocalUser>('users').then((list) => {
      setUsers(list);
      if (!list.length) setMode('login');
    });
    return () => {
      try {
        recaptchaRef.current?.clear();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const isFirst = users.length === 0;

  const getVerifier = () => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // ignore
      }
    }
    const v = new RecaptchaVerifier(auth, 'recaptcha-container', {
      size: 'invisible',
    });
    recaptchaRef.current = v;
    return v;
  };

  const handleSendPhoneOtp = async (phoneInput: string) => {
    const formatted = normalizePhone(phoneInput);
    if (formatted.length < 10) {
      notify('Enter a valid phone number (e.g. +8801XXXXXXXXX)');
      return;
    }
    setBusy(true);
    try {
      const verifier = getVerifier();
      const confirmation = await signInWithPhoneNumber(auth, formatted, verifier);
      setOtpConfirm(confirmation);
      notify('Verification OTP sent to ' + formatted);
    } catch (err: any) {
      notify(err?.message || 'Phone OTP failed. Ensure Phone Auth is enabled or use Google/Email.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (setNewPassAfter = false) => {
    if (!otpConfirm || otpCode.trim().length < 4) {
      notify('Enter the verification code sent to your phone');
      return;
    }
    setBusy(true);
    try {
      const cred = await otpConfirm.confirm(otpCode.trim());
      if (setNewPassAfter && newPassword.length >= 6) {
        try {
          await updatePassword(cred.user, newPassword);
        } catch {
          // ignore if phone-only user cannot set password directly
        }
      }
      await onFirebaseAuthSuccess(cred.user, {
        title: title || 'Inspector',
        username: username.trim().toLowerCase(),
        phone: normalizePhone(otpPhone),
      });
      notify('Phone verified & signed in!');
    } catch (err: any) {
      notify(err?.message || 'Invalid OTP verification code');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = username.trim().toLowerCase();
    const em = email.trim();

    if (mode === 'signup') {
      if (!name.trim() || !u || password.length < 4) {
        notify('Enter Full Name, Username and Password (4+ chars)');
        return;
      }
      if (password !== confirmPassword) {
        notify('Passwords do not match');
        return;
      }
      if (em && password.length < 6) {
        notify('Cloud Email account password needs at least 6 characters');
        return;
      }
      if (await getOne('users', u)) {
        notify('This username is already taken on this device');
        return;
      }

      setBusy(true);
      try {
        // Save local offline user record too
        const role: 'Admin' | 'Inspector' = isFirst ? 'Admin' : 'Inspector';
        const rc = rcGen();
        const rcs = Math.random().toString(36).slice(2);
        const salt = Math.random().toString(36).slice(2);
        const userObj: LocalUser = {
          username: u,
          name: name.trim(),
          title: title.trim() || 'Inspector',
          email: em,
          phone: normalizePhone(phone),
          role,
          salt,
          hash: await hashPassword(password, salt),
          rcs,
          rc: await hashPassword(rc.replace(/-/g, ''), rcs),
        };
        await putOne('users', userObj);

        if (em) {
          const cred = await createUserWithEmailAndPassword(auth, em, password);
          await updateProfile(cred.user, { displayName: name.trim() });
          await onFirebaseAuthSuccess(cred.user, {
            title: title.trim() || 'Inspector',
            username: u,
            phone: normalizePhone(phone),
          });
          notify('Cloud QC account created! Recovery Code: ' + rc);
          return;
        }

        onLocalLogin(userObj, rc);
      } catch (err: any) {
        notify(err?.message || 'Could not create cloud account');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'login') {
      const id = u;
      if (!id || !password) {
        notify('Enter email or username and password');
        return;
      }
      setBusy(true);
      try {
        if (id.includes('@')) {
          const cred = await signInWithEmailAndPassword(auth, id, password);
          await onFirebaseAuthSuccess(cred.user, { title: 'Inspector' });
          return;
        }
        const existing = await getOne<LocalUser>('users', id);
        if (existing?.email && navigator.onLine) {
          try {
            const cred = await signInWithEmailAndPassword(auth, existing.email, password);
            await onFirebaseAuthSuccess(cred.user, {
              title: existing.title,
              username: existing.username,
              phone: existing.phone,
            });
            return;
          } catch {
            // fall through to local hash verification
          }
        }
        if (!existing || (await hashPassword(password, existing.salt)) !== existing.hash) {
          notify('Wrong username/email or password');
          return;
        }
        onLocalLogin(existing);
      } catch (err: any) {
        notify(err?.message || 'Sign in failed');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'forgot') {
      if (forgotMethod === 'email') {
        if (!resetEmail.includes('@')) {
          notify('Enter your registered email address');
          return;
        }
        setBusy(true);
        try {
          await sendPasswordResetEmail(auth, resetEmail.trim());
          notify('Password reset link sent to ' + resetEmail.trim());
          setMode('login');
        } catch (err: any) {
          notify(err?.message || 'Could not send password reset email');
        } finally {
          setBusy(false);
        }
        return;
      }

      if (forgotMethod === 'local') {
        const existing = await getOne<LocalUser>('users', u);
        const cleanRc = recoveryCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!existing || (await hashPassword(cleanRc, existing.rcs)) !== existing.rc) {
          notify('Wrong username or recovery code');
          return;
        }
        if (newPassword.length < 4) {
          notify('New password needs 4+ characters');
          return;
        }
        const salt = Math.random().toString(36).slice(2);
        const updated = await createLocalUser(
          existing.name,
          existing.title,
          existing.username,
          newPassword,
          existing.role
        );
        updated.email = existing.email;
        updated.phone = existing.phone;
        updated.salt = salt;
        updated.hash = await hashPassword(newPassword, salt);
        await putOne('users', updated);
        notify('Local password updated! Please sign in.');
        setMode('login');
      }
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    try {
      await onGoogleLogin();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-emerald-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      <div id="recaptcha-container" />
      <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-7 tactile-card">
        <div className="flex items-center justify-center gap-3 mb-4">
          <img src={LOGO} alt="MM Knitwear" className="h-11 object-contain" />
          <img src={NAME} alt="M. M. Knitwear Ltd." className="h-7 object-contain dark:invert" />
        </div>

        <div className="text-center mb-4">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {mode === 'signup'
              ? 'Create QC Account'
              : mode === 'phone'
                ? 'Phone OTP Verification'
                : mode === 'forgot'
                  ? 'Account & Password Recovery'
                  : 'QC Team Sign In'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Sign in with Google, Email, Phone OTP, or Username for live QC team sync
          </p>
        </div>

        {/* Google + Phone Quick Sign-In */}
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-bold text-sm px-4 py-2.5 flex items-center justify-center gap-2.5 shadow-md shadow-indigo-600/20 transition active:scale-[0.99] disabled:opacity-60"
          >
            <Cloud className="w-5 h-5" />
            {busy ? 'Connecting...' : 'Continue with Google (Gmail Sync)'}
          </button>

          <button
            type="button"
            onClick={() => {
              setMode(mode === 'phone' ? 'login' : 'phone');
              setOtpConfirm(null);
            }}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4 text-emerald-600" />
            {mode === 'phone' ? 'Back to Email / Password Login' : 'Sign In with Phone Number (OTP)'}
          </button>
        </div>

        <div className="flex items-center gap-3 my-4">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {mode === 'phone' ? 'SMS Code Sign In' : mode === 'forgot' ? 'Reset Options' : 'Or Email / Username'}
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
        </div>

        {mode === 'phone' ? (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Mobile Phone Number
              </label>
              <input
                type="tel"
                value={otpPhone}
                onChange={(e) => setOtpPhone(e.target.value)}
                placeholder="+8801XXXXXXXXX"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
            {!otpConfirm ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSendPhoneOtp(otpPhone)}
                className="w-full min-h-[44px] rounded-xl bg-emerald-600 text-white font-bold text-sm"
              >
                Send Verification OTP
              </button>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Enter 6-Digit SMS OTP
                  </label>
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleVerifyOtp(false)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm"
                >
                  Verify &amp; Sign In
                </button>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2.5">
            {mode === 'forgot' && (
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {[
                  ['email', 'Email Link', Mail],
                  ['phone', 'Phone OTP', Phone],
                  ['local', 'Local Code', KeyRound],
                ].map(([k, l, Icon]: any) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setForgotMethod(k);
                      setOtpConfirm(null);
                    }}
                    className={`min-h-[38px] rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border ${
                      forgotMethod === k
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {l}
                  </button>
                ))}
              </div>
            )}

            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Full Name *
                    </label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Md. Karim"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Job Title
                    </label>
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Senior QC / Inspector"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Gmail / Email (Cloud)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="qc@gmail.com"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Mobile Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </>
            )}

            {(mode === 'login' || mode === 'signup' || (mode === 'forgot' && forgotMethod === 'local')) && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {mode === 'login' ? 'Email or Username' : 'Username *'}
                </label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoCapitalize="none"
                  autoComplete="username"
                  placeholder={mode === 'login' ? 'qc@gmail.com or username' : 'username'}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div className={`grid gap-2.5 ${mode === 'signup' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Password *
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={email ? '6+ characters' : '4+ characters'}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Confirm Password *
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                )}
              </div>
            )}

            {mode === 'forgot' && forgotMethod === 'email' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Registered Email Address
                </label>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="Enter your email for reset link"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>
            )}

            {mode === 'forgot' && forgotMethod === 'phone' && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Registered Phone Number
                  </label>
                  <input
                    type="tel"
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    placeholder="+8801XXXXXXXXX"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                {!otpConfirm ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSendPhoneOtp(otpPhone)}
                    className="w-full min-h-[42px] rounded-xl bg-emerald-600 text-white font-bold text-sm"
                  >
                    Send Verification OTP
                  </button>
                ) : (
                  <>
                    <input
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter 6-digit SMS code"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                    />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Optional new password (6+ chars)"
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleVerifyOtp(true)}
                      className="w-full min-h-[42px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm"
                    >
                      Verify OTP &amp; Access Account
                    </button>
                  </>
                )}
              </div>
            )}

            {mode === 'forgot' && forgotMethod === 'local' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Recovery Code
                  </label>
                  <input
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="XXXX-XXXX-XXXX"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="4+ characters"
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}

            {!(mode === 'forgot' && forgotMethod === 'phone') && (
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm flex items-center justify-center gap-2 mt-2 disabled:opacity-50"
              >
                {mode === 'signup' ? (
                  <>
                    <UserPlus className="w-4 h-4" /> Create Account
                  </>
                ) : mode === 'forgot' ? (
                  <>
                    <KeyRound className="w-4 h-4" />{' '}
                    {forgotMethod === 'email' ? 'Send Email Reset Link' : 'Reset Local Password'}
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Sign In
                  </>
                )}
              </button>
            )}
          </form>
        )}

        <div className="flex items-center justify-center gap-4 mt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
          {mode !== 'login' && (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="hover:text-slate-900 dark:hover:text-white"
            >
              Back to Sign In
            </button>
          )}
          {mode === 'login' && (
            <>
              <button
                type="button"
                onClick={() => setMode('forgot')}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                Forgot password?
              </button>
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                Create account
              </button>
            </>
          )}
        </div>

        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          Firebase Auth (Google, Email, OTP) + Offline Sync
        </div>
      </div>
    </div>
  );
};
