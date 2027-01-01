import { useEffect, useRef, useState } from 'react';
import BarChart3 from 'lucide-react/dist/esm/icons/bar-chart-3.js';
import Bookmark from 'lucide-react/dist/esm/icons/bookmark.js';
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down.js';
import ExternalLink from 'lucide-react/dist/esm/icons/external-link.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import Languages from 'lucide-react/dist/esm/icons/languages.js';
import LogIn from 'lucide-react/dist/esm/icons/log-in.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import Menu from 'lucide-react/dist/esm/icons/menu.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import User from 'lucide-react/dist/esm/icons/user.js';
import UserPlus from 'lucide-react/dist/esm/icons/user-plus.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useStudentAuth } from '../context/StudentAuthContext.jsx';
import { officialSources } from '../data/portal.js';
import { advanceAdminAccessSequence } from './adminAccessSequence.js';

export function SiteHeader({ language, text, savedCount, setLanguage }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [examsOpen, setExamsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [logoClickCount, setLogoClickCount] = useState(0);
  const logoClickSequence = useRef({ count: 0, firstClickAt: 0, lastClickAt: 0 });
  const logoClickResetTimer = useRef(null);
  const adminNavigationTimer = useRef(null);
  const [adminNavigationPending, setAdminNavigationPending] = useState(false);

  const profileMenuRef = useRef(null);
  const examsMenuRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated, user, profile, logoutStudent } = useStudentAuth();

  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
    setExamsOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    logoClickSequence.current = { count: 0, firstClickAt: 0, lastClickAt: 0 };
    setLogoClickCount(0);
    setAdminNavigationPending(false);
    if (logoClickResetTimer.current) window.clearTimeout(logoClickResetTimer.current);
    return () => {
      if (logoClickResetTimer.current) window.clearTimeout(logoClickResetTimer.current);
      if (adminNavigationTimer.current) window.clearTimeout(adminNavigationTimer.current);
    };
  }, [location.pathname]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setProfileOpen(false);
        setExamsOpen(false);
      }
    };
    const closeOnOutsideClick = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (examsMenuRef.current && !examsMenuRef.current.contains(event.target)) {
        setExamsOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('click', closeOnOutsideClick);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('click', closeOnOutsideClick);
    };
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    const value = query.trim();
    navigate(value ? `/search?q=${encodeURIComponent(value)}` : '/search');
  };

  const handleBrandClick = (event) => {
    if (location.pathname !== '/' || adminNavigationPending) return;
    event.preventDefault();
    const next = advanceAdminAccessSequence(logoClickSequence.current, Date.now());
    logoClickSequence.current = next;
    setLogoClickCount(next.triggered ? 5 : next.count);
    if (logoClickResetTimer.current) window.clearTimeout(logoClickResetTimer.current);

    if (next.triggered) {
      setAdminNavigationPending(true);
      adminNavigationTimer.current = window.setTimeout(() => navigate('/admin'), 220);
      return;
    }

    logoClickResetTimer.current = window.setTimeout(() => {
      logoClickSequence.current = { count: 0, firstClickAt: 0, lastClickAt: 0 };
      setLogoClickCount(0);
    }, 3000);
  };

  const handleStudentLogout = async () => {
    await logoutStudent();
    setProfileOpen(false);
    if (location.pathname === '/profile') navigate('/');
  };

  const path = location.pathname;
  const examsActive = path.startsWith('/exams/');
  const papersActive = path === '/previous-papers' || path === '/answer-keys';
  const practiceActive = path.startsWith('/practice/');
  const profileActive = ['/login', '/register', '/profile'].includes(path);
  const displayName = profile?.fullName || user?.displayName || user?.email || '';

  return (
    <header className="site-header phase-header two-row-header">
      {/* Row 1: Main Header */}
      <div className="header-inner phase-header-inner">
        <Link
          className={`brand${adminNavigationPending ? ' brand-admin-transition' : ''}`}
          to="/"
          onClick={handleBrandClick}
          aria-label="AASHA-SM Study Hub home"
        >
          <span className="brand-mark"><GraduationCap size={22} strokeWidth={2.2} /></span>
          <span>
            <strong>AASHA-SM Study Hub</strong>
            <small>STUDY HUB</small>
          </span>
          {path === '/' && logoClickCount > 0 && (
            <span className="brand-click-counter" aria-live="polite" aria-atomic="true">{logoClickCount}/5</span>
          )}
        </Link>

        <div className="header-actions">
          <form className="header-search" role="search" onSubmit={submitSearch}>
            <label className="sr-only" htmlFor="site-search">{text.search}</label>
            <Search size={16} aria-hidden="true" />
            <input
              id="site-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text.searchPlaceholder}
            />
            <button type="submit">{text.search}</button>
          </form>

          <Link
            className="header-action-link saved-header-link"
            to="/saved"
            aria-label={`${text.savedItems}${savedCount ? ` (${savedCount})` : ''}`}
            title={text.savedItems}
          >
            <Bookmark size={16} aria-hidden="true" />
            <span>{text.savedItems}</span>
            {savedCount > 0 && <b>{savedCount}</b>}
          </Link>

          <button
            type="button"
            className="language-toggle"
            onClick={() => setLanguage((current) => (current === 'en' ? 'mr' : 'en'))}
            aria-label={text.switchLanguage}
          >
            <Languages size={16} aria-hidden="true" />
            <span>{language === 'en' ? text.marathi : text.english}</span>
          </button>

          {/* Student Circular Profile Icon & Dropdown */}
          <div className="student-profile-menu-wrap" ref={profileMenuRef}>
            <button
              type="button"
              className={`student-profile-btn${profileOpen || profileActive ? ' is-active' : ''}${isAuthenticated ? ' is-authenticated' : ''}`}
              onClick={() => {
                setExamsOpen(false);
                setProfileOpen((open) => !open);
              }}
              aria-label={text.studentProfileMenu}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-controls="student-profile-dropdown"
            >
              <User size={19} strokeWidth={2} aria-hidden="true" />
            </button>

            {profileOpen && (
              <div
                id="student-profile-dropdown"
                className="student-profile-dropdown"
                role="menu"
                aria-label={text.studentProfileMenu}
              >
                {isAuthenticated ? (
                  <>
                    <div className="student-profile-dropdown-head">
                      <strong>{displayName}</strong>
                      {user?.email && <span>{user.email}</span>}
                    </div>
                    <Link role="menuitem" to="/profile" onClick={() => setProfileOpen(false)}>
                      <User size={15} aria-hidden="true" />
                      <span>{text.myProfile}</span>
                    </Link>
                    <Link role="menuitem" to="/progress" onClick={() => setProfileOpen(false)}>
                      <BarChart3 size={15} aria-hidden="true" />
                      <span>{text.myProgress}</span>
                    </Link>
                    <Link role="menuitem" to="/saved" onClick={() => setProfileOpen(false)}>
                      <Bookmark size={15} aria-hidden="true" />
                      <span>{text.savedItems}</span>
                    </Link>
                    <button type="button" role="menuitem" className="student-logout-item" onClick={handleStudentLogout}>
                      <LogOut size={15} aria-hidden="true" />
                      <span>{text.studentLogout}</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Link role="menuitem" to="/login" onClick={() => setProfileOpen(false)}>
                      <LogIn size={15} aria-hidden="true" />
                      <span>{text.studentLogin}</span>
                    </Link>
                    <Link role="menuitem" to="/register" onClick={() => setProfileOpen(false)}>
                      <UserPlus size={15} aria-hidden="true" />
                      <span>{text.newStudentRegister}</span>
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mobile-menu-toggle phase-menu-toggle"
            onClick={() => {
              setProfileOpen(false);
              setMenuOpen((open) => !open);
            }}
            aria-label={menuOpen ? text.closeMenu : text.openMenu}
            aria-expanded={menuOpen}
            aria-controls="student-navigation"
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>

      {/* Row 2: Compact Navigation */}
      <nav id="student-navigation" className={`phase-nav${menuOpen ? ' is-open' : ''}`} aria-label={text.pageLinks}>
        <div className="phase-nav-inner">
          <Link to="/" className={path === '/' ? 'active' : ''} aria-current={path === '/' ? 'page' : undefined}>
            {text.home}
          </Link>

          <div className={`nav-exam-dropdown${examsOpen ? ' is-open' : ''}`} ref={examsMenuRef}>
            <button
              type="button"
              className={`nav-exam-trigger${examsActive ? ' active' : ''}`}
              aria-expanded={examsOpen}
              aria-haspopup="menu"
              onClick={() => {
                setProfileOpen(false);
                setExamsOpen((open) => !open);
              }}
            >
              <span>{text.mpscUpscMenu}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            <div className="nav-exam-menu" role="menu">
              <Link role="menuitem" to="/exams/mpsc?stage=prelims">{text.mpscPrelims}</Link>
              <Link role="menuitem" to="/exams/mpsc?stage=mains">{text.mpscMains}</Link>
              <Link role="menuitem" to="/exams/upsc?stage=prelims">{text.upscPrelims}</Link>
              <Link role="menuitem" to="/exams/upsc?stage=mains">{text.upscMains}</Link>
            </div>
          </div>

          <Link
            to="/previous-papers"
            className={papersActive ? 'active' : ''}
            aria-current={papersActive ? 'page' : undefined}
          >
            {text.papers}
          </Link>

          <Link
            to="/syllabus"
            className={path === '/syllabus' ? 'active' : ''}
            aria-current={path === '/syllabus' ? 'page' : undefined}
          >
            {text.syllabus}
          </Link>

          <Link
            to="/practice/sets"
            className={practiceActive ? 'active' : ''}
            aria-current={practiceActive ? 'page' : undefined}
          >
            {text.practiceNav}
          </Link>

          <Link
            to="/current-affairs"
            className={path === '/current-affairs' ? 'active' : ''}
            aria-current={path === '/current-affairs' ? 'page' : undefined}
          >
            {text.currentAffairs}
          </Link>

          <Link
            to="/resources"
            className={path === '/resources' ? 'active' : ''}
            aria-current={path === '/resources' ? 'page' : undefined}
          >
            {text.resources}
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter({ text }) {
  const links = [
    ['home', '/'],
    ['mpsc', '/exams/mpsc'],
    ['upsc', '/exams/upsc'],
    ['papers', '/previous-papers'],
    ['syllabus', '/syllabus'],
    ['progress', '/progress'],
    ['about', '/about'],
  ];

  return (
    <footer className="site-footer phase-footer">
      <div className="wrap phase-footer-top">
        <div>
          <strong>AASHA-SM Study Hub</strong>
          <p>{text.independentPortal}</p>
        </div>
        <nav aria-label={text.pageLinks}>
          {links.map(([key, path]) => (
            <Link key={path} to={path}>{text[key]}</Link>
          ))}
        </nav>
        <div className="footer-official-links">
          {[officialSources.mpsc, officialSources.upsc].map((source) => (
            <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
              {source.shortName}
              <ExternalLink size={13} />
            </a>
          ))}
        </div>
      </div>
      <div className="wrap footer-inner phase-footer-bottom">
        <span>© AASHA-SM Technologies Private Limited</span>
        <span>{text.independentPortal} · {text.disclaimer}</span>
        <span>{text.officialDisclaimer}</span>
      </div>
    </footer>
  );
}

export function PageLayout({ children, text, language, setLanguage, savedCount }) {
  const location = useLocation();
  return (
    <div className="app-shell">
      <SiteHeader language={language} text={text} setLanguage={setLanguage} savedCount={savedCount} />
      <div className={`page-content${location.pathname === '/' ? ' page-content-home' : ''}`}>{children}</div>
      <SiteFooter text={text} />
    </div>
  );
}
