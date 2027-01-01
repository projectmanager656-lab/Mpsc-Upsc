import { useEffect, useState } from 'react';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.js';
import BarChart3 from 'lucide-react/dist/esm/icons/bar-chart-3.js';
import Bookmark from 'lucide-react/dist/esm/icons/bookmark.js';
import CheckCircle2 from 'lucide-react/dist/esm/icons/check-circle-2.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import Eye from 'lucide-react/dist/esm/icons/eye.js';
import EyeOff from 'lucide-react/dist/esm/icons/eye-off.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import Lock from 'lucide-react/dist/esm/icons/lock.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import Mail from 'lucide-react/dist/esm/icons/mail.js';
import Phone from 'lucide-react/dist/esm/icons/phone.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import User from 'lucide-react/dist/esm/icons/user.js';
import { Link, useNavigate } from 'react-router-dom';
import { studentApi } from '../api/client.js';
import { useStudentAuth } from '../context/StudentAuthContext.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/;

export function StudentLoginPage({ text }) {
  const navigate = useNavigate();
  const { configured, isAuthenticated, loginStudent, resetStudentPassword } = useStudentAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [showForgot, setShowForgot] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  useEffect(() => {
    if (isAuthenticated) navigate('/profile', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setServerError('');
    setSuccessMsg('');
    const nextErrors = {};
    if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = text.errEmailInvalid;
    if (password.length < 8) nextErrors.password = text.errPasswordMin;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      await loginStudent({ email, password });
      setSuccessMsg(text.loginSuccessNotice);
      navigate('/profile');
    } catch (error) {
      setServerError(error.message || text.authErrGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (event) => {
    event.preventDefault();
    setResetMsg('');
    if (!EMAIL_PATTERN.test(resetEmail.trim())) {
      setResetError(text.errEmailInvalid);
      return;
    }
    setResetError('');
    setResetBusy(true);
    try {
      await resetStudentPassword(resetEmail);
      setResetMsg(text.resetEmailSent);
    } catch (error) {
      setResetError(error.message || text.authErrGeneric);
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <main className="student-auth-page">
      <div className="wrap student-auth-grid">
        <aside className="student-auth-aside">
          <span className="section-kicker">{text.independentPortal}</span>
          <h1>{text.loginHeading}</h1>
          <p>{text.loginSubheading}</p>
          <ul className="student-auth-points">
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.mpscLong} &amp; {text.upscLong}</span></li>
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.papersAndKeysTitle}</span></li>
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.progressTitle}</span></li>
          </ul>
          {!configured && (
            <div className="student-auth-config-note" role="note">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{text.profileConfigMissing}</span>
            </div>
          )}
        </aside>

        <section className="student-auth-card" aria-labelledby="student-login-title">
          <div className="student-auth-card-head">
            <span className="brand-mark" aria-hidden="true"><GraduationCap size={20} /></span>
            <div>
              <h2 id="student-login-title">{text.loginHeading}</h2>
              <p>{text.loginSubheading}</p>
            </div>
          </div>

          {serverError && (
            <div className="student-auth-alert is-error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}
          {successMsg && (
            <div className="student-auth-alert is-success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {!showForgot ? (
            <form className="student-auth-form" noValidate onSubmit={handleLogin}>
              <div className="student-form-field">
                <label htmlFor="student-login-email">{text.emailAddressLabel}</label>
                <div className="student-input-box">
                  <Mail size={16} aria-hidden="true" />
                  <input
                    id="student-login-email"
                    type="email"
                    autoComplete="email"
                    placeholder={text.emailPlaceholder}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid={Boolean(errors.email)}
                  />
                </div>
                {errors.email && <span className="student-field-error" role="alert">{errors.email}</span>}
              </div>

              <div className="student-form-field">
                <label htmlFor="student-login-password">{text.adminPassword}</label>
                <div className="student-input-box">
                  <Lock size={16} aria-hidden="true" />
                  <input
                    id="student-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={text.passwordPlaceholder}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    aria-invalid={Boolean(errors.password)}
                  />
                  <button
                    type="button"
                    className="student-password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? text.hidePassword : text.showPassword}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {errors.password && <span className="student-field-error" role="alert">{errors.password}</span>}
              </div>

              <div className="student-auth-links-row">
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setShowForgot(true);
                    setResetEmail(email);
                    setResetError('');
                    setResetMsg('');
                  }}
                >
                  {text.forgotPassword}
                </button>
              </div>

              <button type="submit" className="primary-button student-auth-submit" disabled={busy}>
                <span>{busy ? text.loggingIn : text.loginButton}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <form className="student-auth-form student-forgot-box" noValidate onSubmit={handleForgot}>
              <h3>{text.forgotPassword}</h3>
              <p>{text.forgotPasswordPrompt}</p>
              {resetMsg && (
                <div className="student-auth-alert is-success" role="status">
                  <CheckCircle2 size={16} aria-hidden="true" />
                  <span>{resetMsg}</span>
                </div>
              )}
              <div className="student-form-field">
                <label htmlFor="student-reset-email">{text.emailAddressLabel}</label>
                <div className="student-input-box">
                  <Mail size={16} aria-hidden="true" />
                  <input
                    id="student-reset-email"
                    type="email"
                    autoComplete="email"
                    placeholder={text.emailPlaceholder}
                    value={resetEmail}
                    onChange={(event) => setResetEmail(event.target.value)}
                    aria-invalid={Boolean(resetError)}
                  />
                </div>
                {resetError && <span className="student-field-error" role="alert">{resetError}</span>}
              </div>
              <div className="student-forgot-actions">
                <button type="button" className="secondary-button" onClick={() => setShowForgot(false)}>
                  {text.backToLogin}
                </button>
                <button type="submit" className="primary-button" disabled={resetBusy}>
                  {text.sendResetButton}
                </button>
              </div>
            </form>
          )}

          <div className="student-auth-switch">
            <span>{text.noAccountPrompt}</span>
            <Link to="/register">{text.createStudentAccountLink}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export function ForgotPasswordPage({ text }) {
  const { resetStudentPassword } = useStudentAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setSent('');
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError(text.errEmailInvalid);
      return;
    }
    setError('');
    setBusy(true);
    try {
      await resetStudentPassword(email);
      setSent(text.resetEmailSent);
    } catch (err) {
      setError(err.message || text.authErrGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="student-auth-page">
      <div className="wrap">
        <section className="student-auth-card" style={{ maxWidth: '520px', marginInline: 'auto' }}>
          <div className="student-auth-card-head">
            <span className="brand-mark" aria-hidden="true"><Lock size={20} /></span>
            <div>
              <h1>{text.forgotPassword}</h1>
              <p>{text.forgotPasswordPrompt}</p>
            </div>
          </div>
          {error && <div className="student-auth-alert is-error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}
          {sent && <div className="student-auth-alert is-success" role="status"><CheckCircle2 size={16} /><span>{sent}</span></div>}
          <form className="student-auth-form" noValidate onSubmit={submit}>
            <div className="student-form-field">
              <label htmlFor="forgot-only-email">{text.emailAddressLabel}</label>
              <div className="student-input-box">
                <Mail size={16} aria-hidden="true" />
                <input id="forgot-only-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={text.emailPlaceholder} />
              </div>
            </div>
            <button type="submit" className="primary-button student-auth-submit" disabled={busy}>{text.sendResetButton}</button>
          </form>
          <div className="student-auth-switch">
            <Link to="/login">{text.backToLogin}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export function EmailVerificationPage({ text }) {
  const { loading, isAuthenticated, user, emailVerified, resendVerificationEmail, reloadStudentUser } = useStudentAuth();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) {
    return <main className="wrap content-flow"><div className="state-panel loading-panel"><span className="loading-spinner" /><strong>{text.loading}</strong></div></main>;
  }

  return (
    <main className="student-auth-page">
      <div className="wrap">
        <section className="student-auth-card" style={{ maxWidth: '580px', marginInline: 'auto' }}>
          <div className="student-auth-card-head">
            <span className="brand-mark" aria-hidden="true"><Mail size={20} /></span>
            <div>
              <h1>{text.verifyEmailHeading}</h1>
              <p>{text.verifyEmailDescription}</p>
            </div>
          </div>
          {error && <div className="student-auth-alert is-error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}
          {notice && <div className="student-auth-alert is-success" role="status"><CheckCircle2 size={16} /><span>{notice}</span></div>}
          {!isAuthenticated ? (
            <div className="student-profile-guest-actions">
              <Link className="primary-button" to="/login">{text.studentLogin}</Link>
              <Link className="secondary-button" to="/register">{text.newStudentRegister}</Link>
            </div>
          ) : emailVerified ? (
            <div className="student-auth-form">
              <div className="student-auth-alert is-success" role="status">
                <CheckCircle2 size={16} />
                <span>{text.emailVerifiedBadge}: {user?.email}</span>
              </div>
              <Link className="primary-button student-auth-submit" to="/profile">{text.myProfile}</Link>
            </div>
          ) : (
            <div className="student-auth-form">
              <p>{user?.email}</p>
              <div className="student-forgot-actions">
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={async () => {
                    setError('');
                    setNotice('');
                    setBusy(true);
                    try {
                      await resendVerificationEmail();
                      setNotice(text.verificationSent);
                    } catch (err) {
                      setError(err.message || text.authErrGeneric);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {text.resendVerification}
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try { await reloadStudentUser(); } finally { setBusy(false); }
                  }}
                >
                  <RefreshCw size={15} /> {text.refreshVerification}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export function StudentRegisterPage({ text, language }) {
  const navigate = useNavigate();
  const { configured, isAuthenticated, registerStudent } = useStudentAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [preparingFor, setPreparingFor] = useState('Both MPSC & UPSC');
  const [preferredLanguage, setPreferredLanguage] = useState(language === 'mr' ? 'Marathi' : 'English');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isAuthenticated) navigate('/profile', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleRegister = async (event) => {
    event.preventDefault();
    setServerError('');
    setSuccessMsg('');
    const nextErrors = {};
    const cleanMobile = mobileNumber.replace(/\s+/g, '');

    if (fullName.trim().length < 2) nextErrors.fullName = text.errNameRequired;
    if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = text.errEmailInvalid;
    if (!INDIAN_MOBILE_PATTERN.test(cleanMobile)) nextErrors.mobileNumber = text.errMobileInvalid;
    if (password.length < 8) nextErrors.password = text.errPasswordMin;
    if (confirmPassword !== password || !confirmPassword) nextErrors.confirmPassword = text.errConfirmMismatch;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      await registerStudent({
        fullName,
        email,
        mobileNumber: cleanMobile,
        password,
        preparingFor,
        preferredLanguage,
      });
      setSuccessMsg(text.registerSuccessNotice);
      navigate('/profile');
    } catch (error) {
      setServerError(error.message || text.authErrGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="student-auth-page">
      <div className="wrap student-auth-grid">
        <aside className="student-auth-aside">
          <span className="section-kicker">{text.independentPortal}</span>
          <h1>{text.registerHeading}</h1>
          <p>{text.registerSubtitle}</p>
          <ul className="student-auth-points">
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.mpscLong} &amp; {text.upscLong}</span></li>
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.practiceSets} &amp; {text.progressTitle}</span></li>
            <li><CheckCircle2 size={16} aria-hidden="true" /><span>{text.english} / {text.marathi}</span></li>
          </ul>
          {!configured && (
            <div className="student-auth-config-note" role="note">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{text.profileConfigMissing}</span>
            </div>
          )}
        </aside>

        <section className="student-auth-card" aria-labelledby="student-register-title">
          <div className="student-auth-card-head">
            <span className="brand-mark" aria-hidden="true"><GraduationCap size={20} /></span>
            <div>
              <h2 id="student-register-title">{text.registerHeading}</h2>
              <p>{text.registerSubtitle}</p>
            </div>
          </div>

          {serverError && (
            <div className="student-auth-alert is-error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}
          {successMsg && (
            <div className="student-auth-alert is-success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <form className="student-auth-form" noValidate onSubmit={handleRegister}>
            <div className="student-form-field">
              <label htmlFor="reg-fullname">{text.fullNameLabel} *</label>
              <div className="student-input-box">
                <User size={16} aria-hidden="true" />
                <input
                  id="reg-fullname"
                  type="text"
                  autoComplete="name"
                  placeholder={text.fullNamePlaceholder}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  aria-invalid={Boolean(errors.fullName)}
                />
              </div>
              {errors.fullName && <span className="student-field-error" role="alert">{errors.fullName}</span>}
            </div>

            <div className="student-form-field">
              <label htmlFor="reg-email">{text.emailAddressLabel} *</label>
              <div className="student-input-box">
                <Mail size={16} aria-hidden="true" />
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder={text.emailPlaceholder}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={Boolean(errors.email)}
                />
              </div>
              {errors.email && <span className="student-field-error" role="alert">{errors.email}</span>}
            </div>

            <div className="student-form-field">
              <label htmlFor="reg-mobile">{text.mobileNumberLabel} *</label>
              <div className="student-input-box">
                <Phone size={16} aria-hidden="true" />
                <input
                  id="reg-mobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={12}
                  placeholder={text.mobilePlaceholder}
                  value={mobileNumber}
                  onChange={(event) => setMobileNumber(event.target.value)}
                  aria-invalid={Boolean(errors.mobileNumber)}
                />
              </div>
              {errors.mobileNumber && <span className="student-field-error" role="alert">{errors.mobileNumber}</span>}
            </div>

            <div className="student-form-two-col">
              <div className="student-form-field">
                <label htmlFor="reg-preparing">{text.preparingForLabel}</label>
                <select
                  id="reg-preparing"
                  className="student-select-box"
                  value={preparingFor}
                  onChange={(event) => setPreparingFor(event.target.value)}
                >
                  <option value="MPSC">{text.optMpsc}</option>
                  <option value="UPSC">{text.optUpsc}</option>
                  <option value="Both MPSC & UPSC">{text.optBoth}</option>
                </select>
              </div>

              <div className="student-form-field">
                <label htmlFor="reg-language">{text.preferredLanguageLabel}</label>
                <select
                  id="reg-language"
                  className="student-select-box"
                  value={preferredLanguage}
                  onChange={(event) => setPreferredLanguage(event.target.value)}
                >
                  <option value="English">{text.english}</option>
                  <option value="Marathi">{text.marathi}</option>
                </select>
              </div>
            </div>

            <div className="student-form-field">
              <label htmlFor="reg-password">{text.adminPassword} *</label>
              <div className="student-input-box">
                <Lock size={16} aria-hidden="true" />
                <input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={text.passwordPlaceholder}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-invalid={Boolean(errors.password)}
                />
                <button
                  type="button"
                  className="student-password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? text.hidePassword : text.showPassword}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <small className="student-field-hint">{text.passwordRuleHint}</small>
              {errors.password && <span className="student-field-error" role="alert">{errors.password}</span>}
            </div>

            <div className="student-form-field">
              <label htmlFor="reg-confirm">{text.confirmPasswordLabel} *</label>
              <div className="student-input-box">
                <Lock size={16} aria-hidden="true" />
                <input
                  id="reg-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={text.confirmPasswordPlaceholder}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  aria-invalid={Boolean(errors.confirmPassword)}
                />
                <button
                  type="button"
                  className="student-password-toggle"
                  onClick={() => setShowConfirm((visible) => !visible)}
                  aria-label={showConfirm ? text.hidePassword : text.showPassword}
                >
                  {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.confirmPassword && <span className="student-field-error" role="alert">{errors.confirmPassword}</span>}
            </div>

            <button type="submit" className="primary-button student-auth-submit" disabled={busy}>
              <span>{busy ? text.creatingAccount : text.createAccountButton}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </form>

          <div className="student-auth-switch">
            <span>{text.hasAccountPrompt}</span>
            <Link to="/login">{text.loginHereLink}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export function StudentProfilePage({ text }) {
  const navigate = useNavigate();
  const {
    backendConfigured,
    loading,
    isAuthenticated,
    user,
    profile,
    emailVerified,
    updateStudentProfile,
    resendVerificationEmail,
    reloadStudentUser,
    logoutStudent,
  } = useStudentAuth();
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [preparingFor, setPreparingFor] = useState('Both MPSC & UPSC');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [busy, setBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dashboard, setDashboard] = useState(null);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || '');
    setMobileNumber(profile.mobileNumber || '');
    setPreparingFor(profile.preparingFor || 'Both MPSC & UPSC');
    setPreferredLanguage(profile.preferredLanguage || 'English');
  }, [profile]);

  useEffect(() => {
    if (!isAuthenticated || !backendConfigured) {
      setDashboard(null);
      return undefined;
    }
    let active = true;
    studentApi
      .getDashboard()
      .then(({ data }) => {
        if (active) setDashboard(data);
      })
      .catch((err) => {
        if (active && err?.response?.data?.error?.code === 'FIREBASE_NOT_CONFIGURED') {
          setError(text.profileConfigMissing);
        }
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, backendConfigured, user?.uid, text.profileConfigMissing]);

  if (loading) {
    return (
      <main className="wrap content-flow">
        <div className="state-panel loading-panel">
          <span className="loading-spinner" />
          <strong>{text.loading}</strong>
        </div>
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="student-auth-page">
        <div className="wrap student-profile-guest">
          <span className="section-kicker">{text.independentPortal}</span>
          <h1>{text.profileHeading}</h1>
          <p>{text.profileSignInRequired}</p>
          <div className="student-profile-guest-actions">
            <Link className="primary-button" to="/login">{text.studentLogin}</Link>
            <Link className="secondary-button" to="/register">{text.newStudentRegister}</Link>
          </div>
        </div>
      </main>
    );
  }

  const handleSave = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (fullName.trim().length < 2) {
      setError(text.errNameRequired);
      return;
    }
    if (mobileNumber && !INDIAN_MOBILE_PATTERN.test(mobileNumber.replace(/\s+/g, ''))) {
      setError(text.errMobileInvalid);
      return;
    }
    setBusy(true);
    try {
      await updateStudentProfile({
        fullName: fullName.trim(),
        mobileNumber: mobileNumber.replace(/\s+/g, ''),
        preparingFor,
        preferredLanguage,
      });
      setNotice(text.profileSavedNotice);
    } catch (err) {
      setError(err.message || text.authErrGeneric);
    } finally {
      setBusy(false);
    }
  };

  const stats = dashboard?.stats || { totalExams: 0, averageMarks: 0, averageAccuracy: 0, savedCount: 0 };
  const recentActivity = dashboard?.recentActivity || [];
  const accountStatus = profile?.status === 'suspended' ? text.statusSuspended : text.statusActive;

  return (
    <main className="student-auth-page">
      <div className="wrap student-profile-layout">
        <aside className="student-profile-sidebar">
          <div className="student-profile-identity">
            <span className="student-profile-avatar" aria-hidden="true"><User size={24} /></span>
            <div>
              <strong>{profile?.fullName || user?.displayName || text.profileRoleStudent}</strong>
              <span>{profile?.email || user?.email}</span>
            </div>
          </div>
          <div className="student-profile-meta">
            <div><span>{text.profileRoleLabel}</span><strong><ShieldCheck size={14} aria-hidden="true" /> {text.profileRoleStudent}</strong></div>
            <div><span>{text.accountStatusLabel}</span><strong>{accountStatus}</strong></div>
            <div><span>{text.profileEmailLabel}</span><strong>{profile?.email || user?.email}</strong></div>
            <div>
              <span>Email</span>
              <strong>{emailVerified ? text.emailVerifiedBadge : text.emailUnverifiedBadge}</strong>
            </div>
          </div>
          <nav className="student-profile-links" aria-label={text.pageLinks}>
            <Link to="/progress"><BarChart3 size={16} aria-hidden="true" />{text.myProgress}</Link>
            <Link to="/saved"><Bookmark size={16} aria-hidden="true" />{text.savedItems} ({stats.savedCount})</Link>
            <button
              type="button"
              className="student-logout-btn"
              onClick={async () => {
                await logoutStudent();
                navigate('/');
              }}
            >
              <LogOut size={16} aria-hidden="true" />{text.studentLogout}
            </button>
          </nav>
        </aside>

        <div style={{ display: 'grid', gap: '20px' }}>
          <section className="student-auth-card" aria-labelledby="student-dashboard-stats">
            <div className="student-auth-card-head">
              <div>
                <span className="section-kicker">{text.dashboardStatsTitle}</span>
                <h2 id="student-dashboard-stats">{profile?.fullName || text.profileHeading}</h2>
              </div>
            </div>

            {!backendConfigured && (
              <div className="student-auth-config-note" role="note" style={{ marginBottom: '12px' }}>
                <CircleAlert size={15} aria-hidden="true" />
                <span>{text.profileConfigMissing}</span>
              </div>
            )}

            {!emailVerified && (
              <div className="student-auth-config-note" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <span><CircleAlert size={15} aria-hidden="true" /> {text.emailUnverifiedBadge}</span>
                <span style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={verifyBusy}
                    onClick={async () => {
                      setVerifyBusy(true);
                      setError('');
                      try {
                        await resendVerificationEmail();
                        setNotice(text.verificationSent);
                      } catch (err) {
                        setError(err.message || text.authErrGeneric);
                      } finally {
                        setVerifyBusy(false);
                      }
                    }}
                  >
                    {text.resendVerification}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={verifyBusy}
                    onClick={async () => {
                      setVerifyBusy(true);
                      try { await reloadStudentUser(); } finally { setVerifyBusy(false); }
                    }}
                  >
                    {text.refreshVerification}
                  </button>
                </span>
              </div>
            )}

            <div className="progress-summary-grid">
              <article><span>{text.progressTotalExams}</span><strong>{stats.totalExams}</strong></article>
              <article><span>{text.progressAverageMarks}</span><strong>{stats.averageMarks}</strong></article>
              <article><span>{text.progressAverageAccuracy}</span><strong>{stats.averageAccuracy}%</strong></article>
              <article><span>{text.savedItems}</span><strong>{stats.savedCount}</strong></article>
            </div>

            <div style={{ marginTop: '14px' }}>
              <h3 style={{ margin: '0 0 8px', fontSize: '14px' }}>{text.dashboardRecentActivity}</h3>
              {recentActivity.length ? (
                <div style={{ display: 'grid', gap: '8px' }}>
                  {recentActivity.map((entry) => (
                    <Link
                      key={`${entry.kind}-${entry.id}`}
                      to={entry.path}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        border: '1px solid var(--line)',
                        borderRadius: '6px',
                      }}
                    >
                      <span>
                        <strong style={{ display: 'block', fontSize: '13px' }}>{entry.title}</strong>
                        <small style={{ color: 'var(--muted-grey)' }}>{entry.meta}</small>
                      </span>
                      <ArrowRight size={14} />
                    </Link>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, color: 'var(--muted-grey)', fontSize: '13px' }}>{text.dashboardEmptyActivity}</p>
              )}
            </div>
          </section>

          <section className="student-auth-card" aria-labelledby="student-profile-title">
            <div className="student-auth-card-head">
              <div>
                <h1 id="student-profile-title">{text.profileHeading}</h1>
                <p>{text.profileSubheading}</p>
              </div>
            </div>

            {error && <div className="student-auth-alert is-error" role="alert"><CircleAlert size={16} /><span>{error}</span></div>}
            {notice && <div className="student-auth-alert is-success" role="status"><CheckCircle2 size={16} /><span>{notice}</span></div>}

            <form className="student-auth-form" noValidate onSubmit={handleSave}>
              <div className="student-form-field">
                <label htmlFor="prof-name">{text.fullNameLabel}</label>
                <div className="student-input-box">
                  <User size={16} aria-hidden="true" />
                  <input id="prof-name" type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                </div>
              </div>

              <div className="student-form-field">
                <label htmlFor="prof-mobile">{text.mobileNumberLabel}</label>
                <div className="student-input-box">
                  <Phone size={16} aria-hidden="true" />
                  <input id="prof-mobile" type="tel" inputMode="numeric" value={mobileNumber} onChange={(e) => setMobileNumber(e.target.value)} />
                </div>
              </div>

              <div className="student-form-two-col">
                <div className="student-form-field">
                  <label htmlFor="prof-prep">{text.preparingForLabel}</label>
                  <select id="prof-prep" className="student-select-box" value={preparingFor} onChange={(e) => setPreparingFor(e.target.value)}>
                    <option value="MPSC">{text.optMpsc}</option>
                    <option value="UPSC">{text.optUpsc}</option>
                    <option value="Both MPSC & UPSC">{text.optBoth}</option>
                  </select>
                </div>
                <div className="student-form-field">
                  <label htmlFor="prof-lang">{text.preferredLanguageLabel}</label>
                  <select id="prof-lang" className="student-select-box" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
                    <option value="English">{text.english}</option>
                    <option value="Marathi">{text.marathi}</option>
                  </select>
                </div>
              </div>

              <button type="submit" className="primary-button student-auth-submit" disabled={busy}>
                {busy ? text.profileSaving : text.profileSaveChanges}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
