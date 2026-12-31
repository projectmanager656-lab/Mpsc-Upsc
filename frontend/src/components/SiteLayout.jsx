import { useEffect, useRef, useState } from 'react';
import Bookmark from 'lucide-react/dist/esm/icons/bookmark.js';
import ExternalLink from 'lucide-react/dist/esm/icons/external-link.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import Languages from 'lucide-react/dist/esm/icons/languages.js';
import Menu from 'lucide-react/dist/esm/icons/menu.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { officialSources } from '../data/portal.js';
import { advanceAdminAccessSequence } from './adminAccessSequence.js';

const navigation = [
  ['home', '/'], ['papers', '/previous-papers'], ['syllabus', '/syllabus'],
  ['practiceSets', '/practice/sets'], ['currentAffairs', '/current-affairs'], ['resources', '/resources'], ['progress', '/progress'],
];
const additionalNavigation = [
  ['mpsc', '/exams/mpsc'], ['upsc', '/exams/upsc'], ['answerKeys', '/answer-keys'], ['mcqs', '/practice/mcqs'], ['about', '/about'],
];

export function SiteHeader({ language, text, savedCount, setLanguage }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [logoClickCount, setLogoClickCount] = useState(0);
  const logoClickSequence = useRef({ count: 0, firstClickAt: 0, lastClickAt: 0 });
  const logoClickResetTimer = useRef(null);
  const adminNavigationTimer = useRef(null);
  const [adminNavigationPending, setAdminNavigationPending] = useState(false);
  const moreMenu = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setMenuOpen(false); if (moreMenu.current) moreMenu.current.open = false; }, [location.pathname, location.hash]);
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
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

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

  return (
    <header className="site-header phase-header">
      <div className="announcement-bar"><span className="announcement-spark" aria-hidden="true">✦</span>{text.independentPortal}<span className="announcement-divider" aria-hidden="true">·</span>{text.officialDisclaimer}</div>
      <div className="header-inner phase-header-inner">
        <Link className={`brand${adminNavigationPending ? ' brand-admin-transition' : ''}`} to="/" onClick={handleBrandClick} aria-label="AASHA-SM Study Hub home">
          <span className="brand-mark"><GraduationCap size={22} strokeWidth={2.2} /></span>
          <span><strong>AASHA-SM</strong><small>STUDY HUB</small></span>
          {location.pathname === '/' && logoClickCount > 0 && <span className="brand-click-counter" aria-live="polite" aria-atomic="true">{logoClickCount}/5</span>}
        </Link>
        <div className="header-actions">
          <form className="header-search" role="search" onSubmit={submitSearch}>
            <label className="sr-only" htmlFor="site-search">{text.search}</label>
            <Search size={16} aria-hidden="true" />
            <input id="site-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text.searchPlaceholder} />
            <button type="submit">{text.search}</button>
          </form>
          <Link className="header-action-link saved-header-link" to="/saved" aria-label={`${text.savedItems}${savedCount ? ` (${savedCount})` : ''}`}>
            <Bookmark size={16} aria-hidden="true"/><span>{text.savedItems}</span>{savedCount > 0 && <b>{savedCount}</b>}
          </Link>
          <button className="language-toggle" onClick={() => setLanguage((current) => current === 'en' ? 'mr' : 'en')} aria-label={text.switchLanguage}>
            <Languages size={16} />{language === 'en' ? text.marathi : text.english}
          </button>
          <button type="button" className="mobile-menu-toggle phase-menu-toggle" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? text.closeMenu : text.openMenu} aria-expanded={menuOpen} aria-controls="student-navigation">
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
      <nav id="student-navigation" className={`phase-nav${menuOpen ? ' is-open' : ''}`} aria-label={text.pageLinks}>
        <div className="phase-nav-inner">
          {navigation.map(([key, path]) => { const active = path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`); return <Link key={path} to={path} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>{text[key]}</Link>; })}
          <details className="nav-more" ref={moreMenu}>
            <summary>{text.more}<span aria-hidden="true">⌄</span></summary>
            <div className="nav-more-menu">{additionalNavigation.map(([key, path]) => { const active = location.pathname === path || location.pathname.startsWith(`${path}/`); return <Link key={path} to={path} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>{text[key]}</Link>; })}</div>
          </details>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter({ text }) {
  const links = [['home', '/'], ['mpsc', '/exams/mpsc'], ['upsc', '/exams/upsc'], ['papers', '/previous-papers'], ['syllabus', '/syllabus'], ['about', '/about']];
  return (
    <footer className="site-footer phase-footer">
      <div className="wrap phase-footer-top">
        <div><strong>AASHA-SM Study Hub</strong><p>{text.independentPortal}</p></div>
        <nav aria-label={text.pageLinks}>{links.map(([key, path]) => <Link key={path} to={path}>{text[key]}</Link>)}</nav>
        <div className="footer-official-links">
          {[officialSources.mpsc, officialSources.upsc].map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.shortName}<ExternalLink size={13} /></a>)}
        </div>
      </div>
      <div className="wrap footer-inner phase-footer-bottom"><span>© AASHA-SM Technologies Private Limited</span><span>{text.independentPortal} · {text.disclaimer}</span><span>{text.officialDisclaimer}</span></div>
    </footer>
  );
}

export function PageLayout({ children, text, language, setLanguage, savedCount }) {
  const location = useLocation();
  return <div className="app-shell"><SiteHeader language={language} text={text} setLanguage={setLanguage} savedCount={savedCount} /><div className={`page-content${location.pathname === '/' ? ' page-content-home' : ''}`}>{children}</div><SiteFooter text={text} /></div>;
}

