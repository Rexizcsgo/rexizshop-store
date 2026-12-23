import { useEffect, useRef, useState } from 'react';
import { X, LogIn, UserPlus, Loader2, Lock, User, Mail, KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api, setUserToken } from '../api.js';

export default function AuthModal({ open, initialMode = 'login', turnstileSiteKey = '', onClose, onAuthed }) {
  const [mode, setMode] = useState(initialMode); // login | register | forgot
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef(null);
  const turnstileWidgetId = useRef(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setSuccessMsg('');
      setPassword('');
      setConfirmPw('');
      setOtpSent(false);
      setOtp('');
      setNewPassword('');
      setTurnstileToken('');
    }
  }, [open, initialMode]);

  const needsTurnstile = Boolean(turnstileSiteKey) && !(mode === 'forgot' && otpSent);

  useEffect(() => {
    if (!open || !needsTurnstile || !turnstileRef.current) return;

    const renderWidget = () => {
      if (!window.turnstile || !turnstileRef.current) return;
      if (turnstileWidgetId.current !== null) {
        try {
          window.turnstile.remove(turnstileWidgetId.current);
        } catch {
          // ignore
        }
      }
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'dark',
        size: window.innerWidth < 360 ? 'compact' : 'flexible',
        callback: (token) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return;
    }

    const existing = document.querySelector('script[data-turnstile="1"]');
    if (existing) {
      existing.addEventListener('load', renderWidget);
      return () => existing.removeEventListener('load', renderWidget);
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.dataset.turnstile = '1';
    script.onload = renderWidget;
    document.head.appendChild(script);
  }, [open, mode, otpSent, needsTurnstile, turnstileSiteKey]);

  if (!open) return null;

  const resetTurnstile = () => {
    if (window.turnstile && turnstileWidgetId.current !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId.current);
        setTurnstileToken('');
      } catch {
        // ignore
      }
    }
  };

  const switchMode = (next) => {
    setMode(next);
    setError('');
    setSuccessMsg('');
    setOtpSent(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const u = username.trim();
    const em = email.trim();

    if (mode === 'login') {
      if (!u) {
        setError('กรุณากรอกชื่อผู้ใช้หรืออีเมล');
        return;
      }
      if (!password) {
        setError('กรุณากรอกรหัสผ่าน');
        return;
      }
      if (needsTurnstile && !turnstileToken) {
        setError('กรุณายืนยันตัวตน Cloudflare Anti-Bot ด้านบนก่อน');
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.userLogin(u, password, turnstileToken);
        setUserToken(res.token);
        onAuthed(res.user);
        onClose();
      } catch (err) {
        setError(err.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        resetTurnstile();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      if (u.length < 3 || u.length > 24 || !/^[a-zA-Z0-9_]+$/.test(u)) {
        setError('ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _ ความยาว 3–24 ตัวอักษร');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
        setError('กรุณากรอกอีเมลให้ถูกต้อง (สำหรับรับรหัส OTP กู้คืนรหัสผ่าน)');
        return;
      }
      if (password.length < 6) {
        setError(`รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร (ตอนนี้กรอกไป ${password.length} ตัว)`);
        return;
      }
      if (password !== confirmPw) {
        setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน กรุณาตรวจสอบอีกครั้ง');
        return;
      }
      if (needsTurnstile && !turnstileToken) {
        setError('กรุณายืนยันตัวตน Cloudflare Anti-Bot ด้านบนก่อน');
        return;
      }

      setSubmitting(true);
      try {
        const res = await api.userRegister(u, em, password, turnstileToken);
        setUserToken(res.token);
        onAuthed(res.user);
        onClose();
      } catch (err) {
        setError(err.message || 'สมัครสมาชิกไม่สำเร็จ');
        resetTurnstile();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Forgot Password / Recovery via Email OTP
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setError('กรุณากรอกอีเมลที่ใช้สมัครสมาชิกให้ถูกต้อง');
      return;
    }

    if (!otpSent) {
      if (needsTurnstile && !turnstileToken) {
        setError('กรุณายืนยันตัวตน Cloudflare Anti-Bot ด้านบนก่อน');
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.userForgotPassword(em, turnstileToken);
        setOtpSent(true);
        setSuccessMsg(res.message || 'ส่งรหัส OTP 6 หลักไปที่อีเมลแล้ว');
      } catch (err) {
        setError(err.message || 'ขอรหัส OTP ไม่สำเร็จ');
        resetTurnstile();
      } finally {
        setSubmitting(false);
      }
    } else {
      if (!/^\d{6}$/.test(otp.trim())) {
        setError('กรุณากรอกรหัส OTP ตัวเลข 6 หลัก');
        return;
      }
      if (newPassword.length < 6) {
        setError(`รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร (ตอนนี้กรอกไป ${newPassword.length} ตัว)`);
        return;
      }
      setSubmitting(true);
      try {
        const res = await api.userResetPassword(em, otp.trim(), newPassword);
        setSuccessMsg(res.message || 'ตั้งรหัสผ่านใหม่สำเร็จ');
        if (res.username) setUsername(res.username);
        setPassword('');
        setMode('login');
        setOtpSent(false);
      } catch (err) {
        setError(err.message || 'ตั้งรหัสผ่านใหม่ไม่สำเร็จ');
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0d1424] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            {mode === 'register' ? (
              <UserPlus className="h-5 w-5 text-cyan-400" />
            ) : mode === 'forgot' ? (
              <KeyRound className="h-5 w-5 text-amber-400" />
            ) : (
              <LogIn className="h-5 w-5 text-cyan-400" />
            )}
            <h3 className="font-display text-base font-bold text-white">
              {mode === 'register'
                ? 'สมัครสมาชิก REXIZSHOP'
                : mode === 'forgot'
                  ? 'กู้คืนชื่อผู้ใช้ / รหัสผ่าน'
                  : 'เข้าสู่ระบบสมาชิก'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-800 bg-slate-950/50 p-1.5 gap-1">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === 'login'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            เข้าสู่ระบบ
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mode === 'register'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            สมัครสมาชิกใหม่
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-3.5 p-5">
          {mode !== 'forgot' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {mode === 'login' ? 'ชื่อผู้ใช้ หรือ อีเมล' : 'ชื่อผู้ใช้ (Username)'}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  autoFocus
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    mode === 'login' ? 'กรอกชื่อผู้ใช้หรืออีเมล' : 'อังกฤษ ตัวเลข หรือ _ (3-24 ตัว)'
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          {(mode === 'register' || mode === 'forgot') && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                อีเมล (สำหรับรับรหัส OTP กู้คืนบัญชี)
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="email"
                  value={email}
                  disabled={mode === 'forgot' && otpSent}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="example@gmail.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400 disabled:opacity-60"
                />
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">รหัสผ่าน</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                ยืนยันรหัสผ่านอีกครั้ง
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="password"
                  value={confirmPw}
                  onChange={(e) => {
                    setConfirmPw(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="กรอกรหัสผ่านเดิมอีกครั้ง"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          )}

          {mode === 'forgot' && otpSent && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  รหัส OTP 6 หลัก (จากอีเมล)
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => {
                    setOtp(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="กรอกตัวเลข 6 หลัก"
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-center font-mono text-base tracking-widest text-cyan-300 outline-none focus:border-cyan-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  ตั้งรหัสผ่านใหม่
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="อย่างน้อย 6 ตัวอักษร"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </>
          )}

          {needsTurnstile && (
            <div className="flex w-full justify-center pt-1">
              <div ref={turnstileRef} className="min-h-[65px] w-full flex justify-center" />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3 font-display text-sm font-bold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'register'
              ? 'สมัครสมาชิก'
              : mode === 'forgot'
                ? otpSent
                  ? 'ยืนยัน OTP และตั้งรหัสผ่านใหม่'
                  : 'ส่งรหัส OTP ไปที่อีเมล'
                : 'เข้าสู่ระบบ'}
          </button>

          {/* Clean Red Error Notification right below button */}
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-2.5 text-xs font-medium text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="text-center pt-1">
            {mode === 'login' ? (
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-xs text-slate-400 hover:text-amber-300 transition"
              >
                ลืมชื่อผู้ใช้ หรือ รหัสผ่าน? (กู้คืนผ่านอีเมล OTP)
              </button>
            ) : mode === 'forgot' ? (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs text-cyan-400 hover:underline"
              >
                ← กลับไปหน้าเข้าสู่ระบบ
              </button>
            ) : null}
          </div>
        </form>
      </div>
    </div>
  );
}
