import { useEffect, useRef, useState } from 'react';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.js';
import ExternalLink from 'lucide-react/dist/esm/icons/external-link.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import LibraryBig from 'lucide-react/dist/esm/icons/library-big.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { officialSources, practiceQuestions, practiceSets, sectionPages } from '../data/portal.js';
import { FilterBar, OfficialSources, PageHeading, QuestionCard, SaveButton, SectionCard, StatePanel } from '../components/PortalComponents.jsx';
import { publicApi } from '../api/client.js';
import { getExamParticipantId } from '../data/examIdentity.js';

function useSaveProps(saved, text) {
  return { saved: saved.isSaved, onSave: saved.saveItem, onRemove: saved.removeItem, text };
}

function savePageItem(path, title, description) {
  return { id: `page:${path}`, type: 'page', path, title, description };
}

const homepageVideos = ['/videos/homepage.mp4', '/videos/homepage1.mp4'];

export function HomePage({ text, saved }) {
  const [reduceMotion, setReduceMotion] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [videoFailed, setVideoFailed] = useState(false);
  const [activeVideo, setActiveVideo] = useState(0);
  const videoRefs = [useRef(null), useRef(null)];
  const activeVideoRef = useRef(0);
  const transitionTimerRef = useRef(null);
  const sectionsRef = useRef(null);
  const saveProps = useSaveProps(saved, text);
  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => {
      setReduceMotion(motionPreference.matches);
      if (motionPreference.matches) {
        activeVideoRef.current = 0;
        setActiveVideo(0);
      }
    };
    motionPreference.addEventListener('change', updateMotionPreference);
    return () => motionPreference.removeEventListener('change', updateMotionPreference);
  }, []);
  useEffect(() => {
    if (reduceMotion || !sectionsRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    const revealItems = [...sectionsRef.current.querySelectorAll('.home-section')];
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -28px 0px' });
    revealItems.forEach((item) => {
      item.classList.add('home-reveal');
      observer.observe(item);
    });
    return () => {
      observer.disconnect();
      revealItems.forEach((item) => item.classList.remove('home-reveal', 'is-visible'));
    };
  }, [reduceMotion]);
  useEffect(() => {
    if (reduceMotion || videoFailed) return undefined;
    const videos = videoRefs.map((videoRef) => videoRef.current);
    if (videos.some((video) => !video)) return undefined;
    let effectActive = true;
    activeVideoRef.current = 0;
    setActiveVideo(0);

    const handleEnded = (event) => {
      const outgoing = event.currentTarget;
      const outgoingIndex = videos.indexOf(outgoing);
      if (outgoingIndex !== activeVideoRef.current) return;
      const incomingIndex = 1 - outgoingIndex;
      const incoming = videos[incomingIndex];
      try { incoming.currentTime = 0; } catch { /* The media may not have metadata yet. */ }
      Promise.resolve().then(() => incoming.play()).then(() => {
        if (!effectActive || activeVideoRef.current !== outgoingIndex) return;
        activeVideoRef.current = incomingIndex;
        setActiveVideo(incomingIndex);
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = window.setTimeout(() => outgoing.pause(), 1050);
      }).catch(() => { if (effectActive) setVideoFailed(true); });
    };

    videos.forEach((video) => video.addEventListener('ended', handleEnded));
    Promise.resolve().then(() => videos[0].play()).catch(() => { if (effectActive) setVideoFailed(true); });
    return () => {
      effectActive = false;
      videos.forEach((video) => {
        video.removeEventListener('ended', handleEnded);
        video.pause();
      });
      window.clearTimeout(transitionTimerRef.current);
    };
  }, [reduceMotion, videoFailed]);
  const examPathways = sectionPages.filter((page) => page.id === 'mpsc' || page.id === 'upsc');
  const studyPages = sectionPages.filter((page) => ['papers', 'syllabus', 'current-affairs', 'resources'].includes(page.id));
  const practicePage = { id: 'practice-sets', path: '/practice/sets', titleKey: 'practiceSets', descriptionKey: 'practiceNote' };

  return <div className="home-background-shell">
    <section className="hero wrap phase-hero phase-hero-cinematic">
      <div className="home-hero-media" aria-hidden="true">
        <div className="home-background-fallback" />
        {!reduceMotion && !videoFailed && homepageVideos.map((source, index) => <video key={source} ref={videoRefs[index]} className={`home-background-video home-background-video-${index}${activeVideo === index ? ' is-active' : ''}`} autoPlay={activeVideo === index} muted playsInline controls={false} preload="metadata" poster="/images/homepage/luxury-library.jpg" tabIndex={-1} disablePictureInPicture disableRemotePlayback onError={() => setVideoFailed(true)}>
          <source src={source} type="video/mp4" />
        </video>)}
        <div className="home-background-overlay" />
      </div>
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" />{text.homeEyebrow}</div>
        <h1>{text.homeTitle}</h1>
        <p className="hero-intro">{text.homeIntro}</p>
        <div className="hero-actions">
          <Link className="primary-button" to="/previous-papers">{text.exploreStudyMaterial}<ArrowRight size={16} /></Link>
          <Link className="secondary-button" to="/practice/sets">{text.startPractice}</Link>
        </div>
        <div className="hero-note"><GraduationCap size={17} />{text.independentPortal} · {text.disclaimer}</div>
      </div>
    </section>
    <main className="home-sections" ref={sectionsRef}>
      <section className="home-section home-pathways-section" aria-labelledby="home-pathways-title">
        <div className="wrap">
          <div className="home-section-heading">
            <span className="section-kicker">{text.independentPortal}</span>
            <h2 id="home-pathways-title">{text.homeExamHeading}</h2>
            <p>{text.homeExamCopy}</p>
          </div>
          <div className="home-pathway-grid">
            {examPathways.map((page) => {
              const isMpsc = page.id === 'mpsc';
              return <article className={`home-pathway-card home-pathway-${page.id}`} key={page.id}>
                <div className="home-pathway-image">
                  <img src={isMpsc ? '/images/sansad-bhavan-hero.jpg' : '/images/homepage/royal-study.jpg'} alt="" loading="lazy" decoding="async" />
                  <span>{text[isMpsc ? 'mpscTrack' : 'upscTrack']}</span>
                </div>
                <div className="home-pathway-copy">
                  <span className="home-pathway-index">{isMpsc ? '01' : '02'}</span>
                  <h3>{text[page.id]}</h3>
                  <p>{text[isMpsc ? 'homeMpscDescription' : 'homeUpscDescription']}</p>
                  <Link className="home-text-link" to={page.path}>{text.exploreExamination}<ArrowRight size={16} /></Link>
                </div>
              </article>;
            })}
          </div>
        </div>
      </section>

      <section className="home-section home-library-section" aria-labelledby="home-library-title">
        <div className="wrap">
          <div className="home-section-heading home-section-heading-row">
            <div>
              <span className="section-kicker">{text.independentPortal}</span>
              <h2 id="home-library-title">{text.homeLibraryTitle}</h2>
              <p>{text.homeLibraryCopy}</p>
            </div>
            <Link className="home-text-link" to="/previous-papers">{text.exploreStudyMaterial}<ArrowRight size={16} /></Link>
          </div>
          <div className="section-card-grid home-study-grid">
            {[studyPages[0], studyPages[1], practicePage, ...studyPages.slice(2)].map((page, index) => <SectionCard key={page.id} page={page} index={index} text={text} saveProps={saveProps} />)}
          </div>
        </div>
      </section>

      <section className="home-section home-progress-section" aria-labelledby="home-progress-title">
        <div className="wrap home-progress-grid">
          <div className="home-progress-intro">
            <span className="section-kicker">{text.continueLearning}</span>
            <h2 id="home-progress-title">{text.progressTitle}</h2>
            <p>{text.progressDescription}</p>
          </div>
          <Link className="home-tool-card" to="/progress">
            <span className="home-tool-number">01</span>
            <span className="home-tool-title">{text.progress}</span>
            <span className="home-tool-copy">{text.progressPrivacy}</span>
            <span className="home-tool-link">{text.continueLearning}<ArrowRight size={15} /></span>
          </Link>
          <Link className="home-tool-card" to="/saved">
            <span className="home-tool-number">02</span>
            <span className="home-tool-title">{text.savedItems}</span>
            <span className="home-tool-copy">{text.savedDescription}</span>
            <span className="home-tool-link">{text.openSection}<ArrowRight size={15} /></span>
          </Link>
        </div>
      </section>

      <section className="home-section home-about-section" aria-labelledby="home-about-title">
        <div className="wrap home-about-layout">
          <span className="home-about-mark" aria-hidden="true">A</span>
          <div>
            <span className="section-kicker">{text.independentPortal}</span>
            <h2 id="home-about-title">{text.aboutTitle}</h2>
            <p>{text.aboutDescription} {text.disclaimer}.</p>
            <Link className="home-text-link" to="/about">{text.about}<ArrowRight size={16} /></Link>
          </div>
        </div>
      </section>
    </main>
  </div>;
}

export function SectionPage({ page, text, saved }) {
  const [filters, setFilters] = useState(page.id === 'mpsc' ? { exam: 'mpsc' } : page.id === 'upsc' ? { exam: 'upsc' } : {});
  const [records, setRecords] = useState([]); const [loadState, setLoadState] = useState('loading'); const [reload, setReload] = useState(0);
  const saveProps = useSaveProps(saved, text);
  const isFiltered = Object.entries(filters).some(([key, value]) => value && !((page.id === 'mpsc' && key === 'exam' && value === 'mpsc') || (page.id === 'upsc' && key === 'exam' && value === 'upsc')));
  const sourceIds = page.id === 'resources' ? ['mpsc', 'upsc', 'constitution'] : page.sourceIds;
  const downloadUrl = (url) => url?.startsWith('/api/v1/public/documents/') ? `${url}?download=1` : url;
  const kind = ['mpsc', 'upsc'].includes(page.id) ? 'papers' : page.id === 'answer-keys' ? 'papers' : page.id;
  const fetchRecords = async () => {
    setLoadState('loading');
    try {
      const params = {};
      for (const [key, value] of Object.entries(filters)) if (value) {
        params[key] = key === 'exam' ? value.toUpperCase() : key === 'year' ? value : key === 'language' ? value[0].toUpperCase() + value.slice(1) : key === 'stage' ? value[0].toUpperCase() + value.slice(1) : value;
      }
      const { data } = kind === 'current-affairs' ? await publicApi.currentAffairs(params) : kind === 'resources' ? await publicApi.resources(params) : kind === 'syllabus' ? await publicApi.syllabus(params) : await publicApi.papers(params);
      let items = data.items || [];
      if (page.id === 'answer-keys') items = items.filter((item) => item.answerKey && item.answerKey.status !== 'UNAVAILABLE' && item.answerKey.url);
      setRecords(items); setLoadState(items.length ? 'ready' : 'empty');
    } catch { setRecords([]); setLoadState('error'); }
  };
  useEffect(() => { fetchRecords(); }, [kind, page.id, JSON.stringify(filters), reload]);
  const renderRecord = (item) => {
    const savedItem = { id: `${kind}:${item._id}`, type: kind, path: page.path, title: item.paper || item.title || `${item.exam} ${item.stage || ''}`, description: `${item.exam || ''} ${item.year || ''}`.trim(), recordId: item._id };
    if (kind === 'papers') return <article className="published-card" key={item._id}><div className="published-card-copy"><span className="content-badge">{item.exam} · {item.stage} · {item.year}</span><h2>{item.paper}{item.set ? ` · Set ${item.set}` : ''}</h2><p>{page.id === 'answer-keys' ? item.answerKey?.verifiedAt ? `Verified ${new Date(item.answerKey.verifiedAt).toLocaleDateString()}` : '' : item.language}{item.verifiedAt && page.id !== 'answer-keys' ? ` · ${text.verifiedOn}: ${new Date(item.verifiedAt).toLocaleDateString()}` : ''}</p><div className="published-card-actions">{page.id === 'answer-keys' ? <><a className="primary-button" href={item.answerKey.url} target="_blank" rel="noreferrer">Open answer key <ExternalLink size={14}/></a>{item.answerKey.url?.startsWith('/api/v1/public/documents/') && <a className="inline-link" href={downloadUrl(item.answerKey.url)}>Download answer key</a>}</> : <><a className="primary-button" href={item.documentUrl || item.paperUrl} target="_blank" rel="noreferrer">{text.papers} <ExternalLink size={14}/></a>{item.documentUrl && <a className="inline-link" href={downloadUrl(item.documentUrl)}>Download paper</a>}</>}{page.id !== 'answer-keys' && item.answerKey && <span className={`key-status key-${item.answerKey.status?.toLowerCase()}`}>{item.answerKey.status}{item.answerKey.url && <a href={item.answerKey.url} target="_blank" rel="noreferrer">Open answer key <ExternalLink size={13}/></a>}</span>}{page.id === 'answer-keys' && item.answerKey?.sourceUrl && <a className="inline-link" href={item.answerKey.sourceUrl} target="_blank" rel="noreferrer">Source <ExternalLink size={13}/></a>}</div></div><SaveButton {...saveProps} item={savedItem} compact /></article>;
    if (kind === 'syllabus') return <article className="published-card" key={item._id}><div className="published-card-copy"><span className="content-badge">{item.exam} · {item.stage} · {item.year}</span><h2>{item.exam} {item.stage} syllabus</h2><p>{item.verifiedAt ? `${text.verifiedOn}: ${new Date(item.verifiedAt).toLocaleDateString()}` : ''}</p>{(item.documentUrl || item.officialPdfUrl) && <><a className="inline-link" href={item.documentUrl || item.officialPdfUrl} target="_blank" rel="noreferrer">Open official PDF <ExternalLink size={14}/></a>{item.documentUrl && <a className="inline-link" href={downloadUrl(item.documentUrl)}>Download PDF</a>}</>}<div className="syllabus-subject-grid">{(item.subjects || []).map((subject) => <details key={subject._id || subject.title}><summary>{subject.title}</summary>{(subject.topics || []).map((topic) => <details className="syllabus-topic" key={topic._id || topic.title}><summary>{topic.title}</summary><ul>{(topic.children || []).map((child) => <li key={child}>{child}</li>)}</ul></details>)}</details>)}</div></div><SaveButton {...saveProps} item={savedItem} compact /></article>;
    if (kind === 'current-affairs') return <article className="published-card" key={item._id}><div className="published-card-copy"><span className="content-badge">{(item.exams || []).join(' · ')} · {item.language}</span><h2>{item.title}</h2><p>{item.text}</p><small>{item.publishedForDate ? new Date(item.publishedForDate).toLocaleDateString() : ''} {item.sourceUrl && <>· <a href={item.sourceUrl} target="_blank" rel="noreferrer">Source <ExternalLink size={12}/></a></>}</small></div><SaveButton {...saveProps} item={savedItem} compact /></article>;
    return <article className="published-card" key={item._id}><div className="published-card-copy"><span className="content-badge">{item.exam || ''} · {item.language}</span><h2>{item.title}</h2><p>{item.description}</p><a className="inline-link" href={item.documentUrl || item.sourceUrl} target="_blank" rel="noreferrer">Open resource <ExternalLink size={14}/></a>{item.documentUrl && <a className="inline-link" href={downloadUrl(item.documentUrl)}>Download PDF</a>}{item.verifiedAt && <small>{text.verifiedOn}: {new Date(item.verifiedAt).toLocaleDateString()}</small>}</div><SaveButton {...saveProps} item={savedItem} compact /></article>;
  };
  return <>
    <PageHeading eyebrow={text.independentPortal} title={text[page.titleKey]} description={text[page.descriptionKey]} action={<SaveButton {...saveProps} item={savePageItem(page.path, text[page.titleKey], text[page.descriptionKey])} />} />
    <div className="wrap content-flow">
      <FilterBar fields={page.filters} values={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} text={text} />
      {loadState === 'loading' ? <StatePanel status="loading" text={text}/> : loadState === 'error' ? <StatePanel status="error" text={text} onRetry={() => setReload((value) => value + 1)}/> : records.length ? records.map(renderRecord) : <StatePanel text={text} title={isFiltered ? text.filteredEmpty : text.emptyTitle} body={isFiltered ? text.filteredEmpty : `${text.emptyBody} ${text.apiNote}`} />}
      {sourceIds.length > 0 && <OfficialSources sourceIds={sourceIds} text={text} />}
    </div>
  </>;
}

export function SearchPage({ text, language, saved }) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const [searchValue, setSearchValue] = useState(query);
  useEffect(() => setSearchValue(query), [query]);
  const filters = Object.fromEntries(['type', 'exam', 'subject', 'year', 'category', 'language'].map((key) => [key, params.get(key) || '']));
  const paramsString = params.toString();
  const [remoteMatches, setRemoteMatches] = useState([]); const [facets, setFacets] = useState({ subjects: [], categories: [] });
  const [loading, setLoading] = useState(false); const [error, setError] = useState(false); const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [windowLimit, setWindowLimit] = useState(200); const [hasMore, setHasMore] = useState(false); const [retryKey, setRetryKey] = useState(0);
  const saveProps = useSaveProps(saved, text);
  const normalized = query.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(paramsString); const value = searchValue.trim();
      if (value) next.set('q', value); else next.delete('q');
      if (next.toString() !== paramsString) { next.delete('page'); setParams(next, { replace: true }); setPage(1); }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchValue, paramsString]);
  useEffect(() => {
    if (!normalized) { setRemoteMatches([]); setFacets({ subjects: [], categories: [] }); setTotal(0); setHasMore(false); setError(false); return undefined; }
    let active = true; setLoading(true); setError(false);
    publicApi.search({ q: normalized, page, limit: 20, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)) }).then(({ data }) => {
      if (!active) return;
      setRemoteMatches((previous) => page === 1 ? data.items || [] : [...previous, ...(data.items || [])]);
      setFacets(data.facets || { subjects: [], categories: [] }); setTotal(data.total || 0); setWindowLimit(data.windowLimit || 200); setHasMore(Boolean(data.hasMore));
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [normalized, page, paramsString, retryKey]);
  const setQuery = (value) => { setSearchValue(value); };
  const changeFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    next.delete('page'); setPage(1); setRemoteMatches([]); setParams(next);
  };
  const nextPage = () => { if (!loading && hasMore) setPage((current) => current + 1); };
  const contentTypeLabel = (type) => ({ papers: text.papers, 'answer-keys': text.answerKeys, syllabus: text.syllabus, 'practice-sets': text.practiceSets, 'current-affairs': text.currentAffairs, resources: text.resources })[type] || type;
  const routeFor = (type) => ({ papers: '/previous-papers', 'answer-keys': '/answer-keys', syllabus: '/syllabus', 'practice-sets': '/practice/sets', 'current-affairs': '/current-affairs', resources: '/resources' })[type] || '/search';
  const resultTitle = ({ type, item }) => type === 'papers' || type === 'answer-keys' ? `${item.paper}${item.set ? ` · Set ${item.set}` : ''}` : type === 'syllabus' ? `${item.exam} ${item.stage} ${text.syllabus}` : item.title;
  const availableSubjects = [...new Set([...facets.subjects, ...remoteMatches.map((entry) => entry.subject).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const availableCategories = [...new Map([...(facets.categories || []).map((entry) => [entry.id, entry.name]), ...remoteMatches.filter((entry) => entry.categoryId && entry.category).map((entry) => [entry.categoryId, entry.category])]).entries()];
  const availableYears = [...new Set([...(facets.years || []), ...remoteMatches.map(({ item }) => item.year).filter(Boolean)])].sort((a, b) => b - a);

  return <>
    <PageHeading eyebrow={text.search} title={text.searchTitle} description={text.searchDescription} />
    <div className="wrap content-flow">
      <form className="large-search-form" role="search" onSubmit={(event) => { event.preventDefault(); setQuery(event.currentTarget.elements.search.value); }}>
        <Search size={19} aria-hidden="true" /><label className="sr-only" htmlFor="search-results-input">{text.search}</label>
        <input id="search-results-input" name="search" value={searchValue} onChange={(event) => setQuery(event.target.value)} placeholder={text.searchPlaceholder} autoComplete="off" />
        {searchValue && <button type="button" className="text-button search-clear" onClick={() => setQuery('')}>{text.clearSearch}</button>}
        <button type="submit" className="primary-button">{text.searchFor}</button>
      </form>
      {normalized && <fieldset className="search-filter-grid"><legend className="sr-only">{text.searchFilters}</legend>
        <label><span>{text.searchContentType}</span><select value={filters.type} onChange={(event) => changeFilter('type', event.target.value)}><option value="">{text.searchAllTypes}</option>{[['papers', text.papers], ['answer-keys', text.answerKeys], ['syllabus', text.syllabus], ['practice-sets', text.practiceSets], ['current-affairs', text.currentAffairs], ['resources', text.resources]].map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label><span>{text.filterExam}</span><select value={filters.exam} onChange={(event) => changeFilter('exam', event.target.value)}><option value="">{text.allExams}</option><option value="MPSC">MPSC</option><option value="UPSC">UPSC</option></select></label>
        <label><span>{text.filterSubject}</span><select value={filters.subject} onChange={(event) => changeFilter('subject', event.target.value)}><option value="">{text.allSubjects}</option>{availableSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select></label>
        <label><span>{text.filterYear}</span><select value={filters.year} onChange={(event) => changeFilter('year', event.target.value)}><option value="">{text.allYears}</option>{availableYears.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
        <label><span>{text.searchCategory}</span><select value={filters.category} onChange={(event) => changeFilter('category', event.target.value)}><option value="">{text.searchAllCategories}</option>{availableCategories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span>{text.filterLanguage}</span><select value={filters.language} onChange={(event) => changeFilter('language', event.target.value)}><option value="">{text.allLanguages}</option><option value="English">{text.english}</option><option value="Marathi">{text.marathi}</option><option value="Bilingual">{text.bilingual}</option></select></label>
      </fieldset>}
      {!normalized ? <StatePanel text={text} title={text.noSearchQuery} body={text.searchDescription} /> : error ? <StatePanel status="error" text={text} title={text.searchErrorTitle} body={text.searchErrorBody} onRetry={() => setRetryKey((current) => current + 1)} /> : loading && page === 1 ? <StatePanel status="loading" text={text}/> : remoteMatches.length === 0 ? <StatePanel text={text} title={text.searchEmptyTitle} body={text.searchEmptyBody} /> : <>
        <div className="results-heading"><h2>{text.searchResults}</h2><span>{text.searchShowing} {remoteMatches.length} {text.searchOf} {total}</span></div>
        <div className="search-results-list" aria-live="polite">{remoteMatches.map((entry) => { const { type, item } = entry; const path = routeFor(type); const title = resultTitle(entry); const exam = item.exam || (item.exams || []).join(' · '); const descriptionSource = item.description || item.text || (type === 'papers' || type === 'answer-keys' ? `${item.stage} · ${item.year}` : `${item.stage || ''} ${item.year || ''}`); const description = String(descriptionSource || '').replace(/\s+/gu, ' ').slice(0, 240); return <article className="published-card search-result-card" key={`${type}:${item._id}`}><div className="published-card-copy"><span className="content-badge">{contentTypeLabel(type)}{exam ? ` · ${exam}` : ''}{item.language ? ` · ${item.language}` : ''}{type === 'answer-keys' && item.answerKey?.status ? ` · ${item.answerKey.status}` : ''}</span><h2>{title}</h2>{description && <p>{description}{descriptionSource.length > 240 ? '…' : ''}</p>}<div className="search-result-meta">{entry.subject && <span>{text.filterSubject}: {entry.subject}</span>}{entry.category && <span>{text.searchCategory}: {entry.category}</span>}{entry.publishedAt && <time dateTime={new Date(entry.publishedAt).toISOString()}>{text.searchPublished}: {new Date(entry.publishedAt).toLocaleDateString(language === 'mr' ? 'mr-IN' : 'en-IN')}</time>}</div><Link className="inline-link" to={path}>{text.openSection}<ArrowRight size={13}/></Link></div><SaveButton {...saveProps} item={{ id: `${type}:${item._id}`, type, title, path, recordId: item._id }} compact /></article>; })}</div>
        {hasMore && <div className="search-load-more"><button type="button" className="secondary-button" onClick={nextPage} disabled={loading}>{loading ? text.loading : text.searchLoadMore}</button></div>}{total > windowLimit && remoteMatches.length >= windowLimit && <p className="search-window-limit">{text.searchWindowLimit(windowLimit)}</p>}
      </>}
    </div>
  </>;
}

export function PracticeSetCard({ set, text, saveProps }) {
  const route = `/practice/mcqs?set=${encodeURIComponent(set.id)}`;
  return <article className="practice-set-card">
    <div className="practice-set-icon"><LibraryBig size={21} /></div>
    <div className="practice-set-copy"><span className="content-badge original-badge">{text.originalPractice}</span><h2>{text[set.titleKey]}</h2><p>{text[set.descriptionKey]}</p><span className="set-meta">{set.questionIds.length} {text.questions} · {text[set.subject]}</span></div>
    <div className="practice-set-actions"><SaveButton {...saveProps} item={{ id: `set:${set.id}`, type: 'set', path: route, title: text[set.titleKey], description: text[set.descriptionKey], setId: set.id }} compact /><Link className="primary-button" to={route}>{text.startSet}<ArrowRight size={15} /></Link></div>
  </article>;
}

export function PracticeSetsPage({ text, saved }) {
  const navigate = useNavigate();
  const saveProps = useSaveProps(saved, text);
  const [filters, setFilters] = useState({});
  const [publishedSets, setPublishedSets] = useState([]); const [setsState, setSetsState] = useState('loading');
  const [startingSet, setStartingSet] = useState(''); const [startError, setStartError] = useState('');
  useEffect(() => { publicApi.practiceSets().then(({ data }) => { setPublishedSets(data.items || []); setSetsState('ready'); }).catch(() => setSetsState('error')); }, []);
  const startExam = async (set) => { setStartingSet(set._id); setStartError(''); try { const { data } = await publicApi.startExam({ practiceSetId: set._id, participantId: getExamParticipantId() }); navigate(`/practice/exam/${encodeURIComponent(data.exam.attemptToken)}`); } catch (error) { setStartError(error.response?.data?.error?.message || error.message || 'Could not start this exam.'); } finally { setStartingSet(''); } };
  const filtered = practiceSets.filter((set) => (!filters.subject || set.subject === filters.subject) && (!filters.exam || filters.exam === 'mpsc' || filters.exam === 'upsc'));
  const remoteFiltered = publishedSets.filter((set) => (!filters.exam || set.exam?.toLowerCase() === filters.exam) && (!filters.stage || set.stage?.toLowerCase() === filters.stage) && (!filters.language || set.language?.toLowerCase() === filters.language));
  return <>
    <PageHeading eyebrow={text.originalPractice} title={text.practiceSets} description={text.practiceNote} action={<Link className="secondary-button" to="/practice/history">{text.examHistoryTitle}</Link>} />
    <div className="wrap content-flow"><FilterBar fields={['exam', 'stage', 'subject', 'language']} values={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} text={text} />
      {filtered.length ? filtered.map((set) => <PracticeSetCard key={set.id} set={set} text={text} saveProps={saveProps} />) : <StatePanel text={text} title={text.filteredEmpty} body={text.filteredEmpty} />}
      {startError && <StatePanel status="error" text={text} title="Exam could not start" body={startError}/>}
      {remoteFiltered.map((set) => <article className="practice-set-card" key={set._id}><div className="practice-set-icon"><LibraryBig size={21}/></div><div className="practice-set-copy"><span className="content-badge">{set.exam} · {set.stage} · {set.language}</span><h2>{set.title}</h2><p>{set.subject}{set.topic ? ` · ${set.topic}` : ''}</p><span className="set-meta">{set.questionCount || set.questions?.length || 0} {text.questions} · {set.durationMinutes} min · {set.marksPerQuestion} marks / question · −{set.negativeMarking} wrong</span></div><div className="practice-set-actions"><SaveButton {...saveProps} item={{ id: `set:${set._id}`, type: 'set', path: '/practice/sets', title: set.title, description: `${set.exam} ${set.stage}`, setId: set._id }} compact/><button type="button" className="primary-button" disabled={startingSet === set._id} onClick={() => startExam(set)}>{startingSet === set._id ? 'Starting…' : 'Start examination'}<ArrowRight size={15}/></button></div></article>)}
      {setsState === 'error' && <StatePanel status="error" text={text} />}
      <OfficialSources sourceIds={['constitution']} text={text} />
    </div>
  </>;
}

export function PracticeMcqsPage({ text, language, saved }) {
  const [params] = useSearchParams();
  const selectedSet = params.get('set');
  const [filters, setFilters] = useState({});
  const saveProps = useSaveProps(saved, text);
  const questions = practiceQuestions.filter((question) => (!selectedSet || question.setIds.includes(selectedSet)) && (!filters.exam || question.exam === 'both' || question.exam === filters.exam) && (!filters.subject || question.subject === filters.subject) && (!filters.language || question.language === 'bilingual' || question.language === filters.language) && (!filters.stage || question.stage === filters.stage) && (!filters.paper || question.paper === filters.paper));
  return <>
    <PageHeading eyebrow={text.originalPractice} title={text.mcqs} description={text.practiceNote} />
    <div className="wrap content-flow"><FilterBar fields={['exam', 'stage', 'subject', 'language', 'paper']} values={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} text={text} />
      <p className="content-disclaimer">{text.practiceNote}</p>
      {questions.length ? <QuizSession key={`${selectedSet || 'all'}-${questions.map((question) => question.id).join(',')}`} questions={questions} language={language} text={text} saveProps={saveProps} /> : <StatePanel text={text} title={text.filteredEmpty} body={text.filteredEmpty} />}
      <OfficialSources sourceIds={['constitution']} text={text} />
    </div>
  </>;
}

function QuizSession({ questions, language, text, saveProps }) {
  const [answers, setAnswers] = useState({}); const [current, setCurrent] = useState(0); const [submitted, setSubmitted] = useState(false);
  const question = questions[current];
  const score = questions.reduce((total, item) => total + (answers[item.id] === item.answer ? 1 : 0), 0);
  const item = { id: `question:${question.id}`, type: 'question', path: '/practice/mcqs', title: question.prompt[language], description: text.originalPractice, questionId: question.id };
  if (submitted) return <section className="quiz-result"><div className="quiz-score"><span>{text.quizResult}</span><strong>{score} / {questions.length}</strong><p>{text.quizReviewIntro}</p><button className="secondary-button" onClick={() => { setAnswers({}); setCurrent(0); setSubmitted(false); }}>{text.tryAgain}</button></div><div className="quiz-review-list">{questions.map((entry, index) => { const correct = answers[entry.id] === entry.answer; return <article className={`quiz-review-item ${correct ? 'review-correct' : 'review-wrong'}`} key={entry.id}><span>{text.question} {index + 1} · {correct ? text.correct : text.notQuite}</span><h3>{entry.prompt[language]}</h3><p><strong>{text.correctAnswer}:</strong> {entry.choices[entry.answer][language]}</p><p>{entry.explanation[language]}</p></article>; })}</div></section>;
  return <section className="quiz-session"><div className="quiz-session-head"><div><span className="section-kicker">{text.originalPractice}</span><h2>{text.question} {current + 1} <small>/ {questions.length}</small></h2></div><SaveButton {...saveProps} item={item} compact /></div><div className="quiz-progress" aria-label={`${current + 1} of ${questions.length}`}><span style={{ width: `${((current + 1) / questions.length) * 100}%` }}/></div><h3>{question.prompt[language]}</h3><fieldset className="question-options"><legend>{text.selectAnswer}</legend>{question.choices.map((choice, index) => <label className={`question-option${submitted && index === question.answer ? ' answer-correct' : ''}${submitted && answers[question.id] === index && index !== question.answer ? ' answer-wrong' : ''}`} key={`${question.id}-${index}`}><input type="radio" name={`quiz-${question.id}`} checked={answers[question.id] === index} onChange={() => setAnswers((old) => ({ ...old, [question.id]: index }))}/><span>{choice[language]}</span></label>)}</fieldset><div className="quiz-navigation">{questions.map((entry, index) => <button type="button" key={entry.id} className={`${index === current ? 'current' : ''}${answers[entry.id] !== undefined ? ' answered' : ''}`} onClick={() => setCurrent(index)} aria-label={`${text.question} ${index + 1}`}>{index + 1}</button>)}</div><div className="quiz-controls"><button className="secondary-button" disabled={current === 0} onClick={() => setCurrent((index) => index - 1)}>{text.previousQuestion}</button>{current < questions.length - 1 ? <button className="primary-button" onClick={() => setCurrent((index) => index + 1)}>{text.nextQuestion}</button> : <button className="primary-button" onClick={() => setSubmitted(true)}>{text.submitQuiz}</button>}</div><p className="quiz-answer-count">{Object.keys(answers).length} / {questions.length} {text.answeredQuestions}</p></section>;
}

export function SavedPage({ text, language, saved }) {
  const saveProps = useSaveProps(saved, text);
  const items = saved.items;
  return <>
    <PageHeading eyebrow={text.savedOnDevice} title={text.savedTitle} description={text.savedDescription} action={items.length > 0 && <div className="saved-page-actions"><button type="button" className="secondary-button" onClick={() => { const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'aasha-sm-saved-items.json'; link.click(); URL.revokeObjectURL(url); }}>Export saved items</button><button type="button" className="text-button danger-link" onClick={() => { if (window.confirm('Remove all saved items from this browser?')) saved.resetItems(); }}>Reset all</button></div>} />
    <div className="wrap content-flow">
      {!items.length ? <StatePanel text={text} title={text.noSavedTitle} body={text.noSavedBody} /> : <div className="saved-items-list">
        {items.map((item) => {
          if (item.type === 'question') {
            const question = practiceQuestions.find((entry) => entry.id === item.questionId);
            if (question) return <QuestionCard key={item.id} question={question} language={language} text={text} saveProps={saveProps} />;
          }
          if (item.type === 'set') {
            const set = practiceSets.find((entry) => entry.id === item.setId);
            if (set) return <PracticeSetCard key={item.id} set={set} text={text} saveProps={saveProps} />;
          }
          const page = sectionPages.find((entry) => entry.path === item.path);
          if (page) return <SectionCard key={item.id} page={page} text={text} saveProps={saveProps} />;
          return <article className="saved-fallback-card" key={item.id}><div><h2>{item.title}</h2><p>{item.description}</p>{item.path && <Link className="inline-link" to={item.path}>{text.openSection}<ArrowRight size={15} /></Link>}</div><button type="button" className="text-button danger-link" onClick={() => saved.removeItem(item.id)}>{text.removeSaved}</button></article>;
        })}
      </div>}
    </div>
  </>;
}

export function AboutPage({ text }) {
  return <>
    <PageHeading eyebrow={text.independentPortal} title={text.aboutTitle} description={text.aboutDescription} />
    <div className="wrap about-grid content-flow">
      <article className="about-card"><span className="section-kicker">{text.independentPortal}</span><h2>{text.aboutPromise}</h2><p>{text.noAffiliationBody}</p></article>
      <article className="about-card"><span className="section-kicker">{text.contentPolicyTitle}</span><h2>{text.contentPolicyTitle}</h2><p>{text.contentPolicyBody}</p></article>
      <article className="about-card"><span className="section-kicker">{text.officialSources}</span><h2>{text.officialDisclaimer}</h2><OfficialSources sourceIds={['mpsc', 'upsc']} text={text} /></article>
    </div>
  </>;
}

export function AdminPreviewPage({ text }) {
  const items = ['adminDashboard', 'adminExams', 'papers', 'syllabus', 'mcqs', 'currentAffairs', 'resources', 'adminCategories', 'adminSettings'];
  return <main className="admin-preview-wrap phase-admin-preview">
    <aside className="admin-sidebar"><Link className="admin-brand" to="/"><span className="brand-mark"><GraduationCap size={21} /></span><span><strong>AASHA-SM</strong><small>CONTENT DESK</small></span></Link><p className="sidebar-caption">{text.adminWorkspace}</p>
      <div className="sidebar-items" aria-label={text.adminWorkspace}>{items.map((label, index) => <div className={index === 0 ? 'sidebar-item active' : 'sidebar-item'} key={label}><span className="sidebar-icon">{index === 0 ? '◫' : '·'}</span>{text[label]}</div>)}</div>
      <div className="sidebar-bottom"><GraduationCap size={16} /><span>{text.independentPortal}</span></div>
    </aside>
    <section className="admin-main"><div className="admin-topbar"><span>{text.adminPreview}</span><span className="preview-badge">{text.adminFoundation}</span></div>
      <div className="admin-content"><Link className="back-link" to="/">← {text.adminBack}</Link><span className="section-kicker">AASHA-SM STUDY HUB</span><h1>{text.adminTitle}</h1><p>{text.adminDescription}</p><div className="admin-empty"><span className="admin-empty-icon"><LibraryBig size={24} /></span><strong>{text.adminNoRecords}</strong><span>{text.apiNote}</span></div></div>
    </section>
  </main>;
}

export function NotFoundPage({ text }) {
  return <div className="wrap content-flow"><StatePanel text={text} title={text.notFoundTitle} body={text.notFoundBody} /><Link to="/" className="primary-button">{text.backHome}<ArrowRight size={15} /></Link></div>;
}

