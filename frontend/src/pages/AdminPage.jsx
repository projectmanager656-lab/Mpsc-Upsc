import { useCallback, useEffect, useMemo, useState } from 'react';
import Check from 'lucide-react/dist/esm/icons/check.js';
import ChevronRight from 'lucide-react/dist/esm/icons/chevron-right.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import ExternalLink from 'lucide-react/dist/esm/icons/external-link.js';
import Eye from 'lucide-react/dist/esm/icons/eye.js';
import EyeOff from 'lucide-react/dist/esm/icons/eye-off.js';
import FilePlus2 from 'lucide-react/dist/esm/icons/file-plus-2.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import Languages from 'lucide-react/dist/esm/icons/languages.js';
import LayoutDashboard from 'lucide-react/dist/esm/icons/layout-dashboard.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import Menu from 'lucide-react/dist/esm/icons/menu.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Save from 'lucide-react/dist/esm/icons/save.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { Link } from 'react-router-dom';
import { adminApi, authApi } from '../api/client.js';
import AdminRecordForm from '../components/AdminRecordForm.jsx';

const modules = [
  ['students', 'Students'],
  ['examinations', 'Examinations'],
  ['papers', 'Previous papers'],
  ['answer-keys', 'Answer keys'],
  ['syllabus', 'Syllabus'],
  ['mcqs', 'Practice MCQs'],
  ['practice-sets', 'Practice sets'],
  ['current-affairs', 'Current affairs'],
  ['resources', 'Resources'],
  ['categories', 'Categories and subjects'],
  ['documents', 'PDF Documents'],
  ['languages', 'Languages'],
  ['settings', 'Website settings'],
  ['audit-logs', 'Audit Logs'],
];

const endpointFor = (key) => (key === 'answer-keys' ? 'papers' : key === 'languages' ? 'settings' : key);
const READONLY_MODULES = new Set(['students', 'documents', 'audit-logs']);

const schema = {
  examinations: ['exam', 'stages', 'years', 'paperNames', 'active'],
  papers: ['exam', 'stage', 'year', 'paper', 'language', 'set', 'paperUrl', 'documentId', 'sourceUrl', 'rights', 'answerKey'],
  'answer-keys': ['answerKey'],
  syllabus: ['exam', 'stage', 'year', 'subjects', 'officialPdfUrl', 'sourceUrl', 'documentId', 'previousVersion'],
  mcqs: ['question', 'options', 'correctAnswer', 'explanation', 'reference', 'subject', 'topic', 'exam', 'language'],
  'practice-sets': ['title', 'exam', 'stage', 'questions', 'language', 'subject', 'topic', 'questionCount', 'durationMinutes', 'marksPerQuestion', 'negativeMarking', 'randomizeQuestions', 'randomizeOptions'],
  'current-affairs': ['title', 'text', 'sourceUrl', 'language', 'exams', 'subjectTags', 'publishedForDate'],
  resources: ['title', 'description', 'sourceUrl', 'documentId', 'language', 'exam', 'category'],
  categories: ['name', 'type', 'parent', 'exam', 'order', 'active'],
  languages: ['key', 'supportedLanguages'],
  settings: ['key', 'websiteTitle', 'logoUrl', 'footerText', 'disclaimer', 'privacyText', 'contactEmail', 'supportedLanguages'],
};

function initialValue(key) {
  const base = Object.fromEntries(
    (schema[key] || []).map((field) => [
      field,
      ['options', 'subjects', 'questions', 'exams', 'subjectTags', 'stages', 'years', 'paperNames', 'supportedLanguages'].includes(field)
        ? []
        : ['active', 'randomizeQuestions'].includes(field)
          ? true
          : field === 'randomizeOptions'
            ? false
            : '',
    ]),
  );
  if (key === 'papers') return { ...base, year: new Date().getFullYear(), answerKey: { status: 'UNAVAILABLE', url: '', documentId: null, sourceUrl: '', issueDate: null, history: [] } };
  if (key === 'answer-keys') return { answerKey: { status: 'UNAVAILABLE', url: '', documentId: null, sourceUrl: '', issueDate: null, history: [] } };
  if (key === 'syllabus') return { ...base, year: new Date().getFullYear(), subjects: [] };
  if (key === 'mcqs') return { ...base, options: ['', '', '', ''], correctAnswer: 0 };
  if (key === 'practice-sets') return { ...base, questionCount: 0, durationMinutes: 60, marksPerQuestion: 1, negativeMarking: 0, randomizeQuestions: true, randomizeOptions: false };
  return base;
}

export default function AdminPage({ text, language, setLanguage }) {
  const [admin, setAdmin] = useState(null);
  const [booting, setBooting] = useState(true);
  const [login, setLogin] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [section, setSection] = useState('dashboard');
  const [stats, setStats] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [examFilter, setExamFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const [formData, setFormData] = useState({});
  const [notice, setNotice] = useState('');
  const [questionOptions, setQuestionOptions] = useState([]);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [docPreviewUrl, setDocPreviewUrl] = useState('');

  useEffect(() => () => { if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl); }, [docPreviewUrl]);

  const checkSession = useCallback(async () => {
    try {
      const { data } = await authApi.session();
      setAdmin(data.admin);
    } catch {
      setAdmin(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    authApi.csrf().catch(() => {}).finally(checkSession);
  }, [checkSession]);

  const pageSize = 25;

  const load = useCallback(async () => {
    if (!admin) return;
    setBusy(true);
    setError('');
    try {
      if (section === 'dashboard') {
        const { data } = await adminApi.dashboard();
        setStats(data.stats);
      } else if (section === 'students') {
        const { data } = await adminApi.listStudents({
          page,
          limit: pageSize,
          ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
        });
        setItems(data.items || []);
        setTotal(data.total || 0);
      } else if (section === 'documents') {
        const { data } = await adminApi.listDocuments({
          page,
          limit: pageSize,
          ...(statusFilter ? { status: statusFilter } : {}),
        });
        setItems(data.items || []);
        setTotal(data.total || 0);
      } else if (section === 'audit-logs') {
        const { data } = await adminApi.listAuditLogs({
          page,
          limit: pageSize,
          ...(statusFilter ? { outcome: statusFilter } : {}),
        });
        setItems(data.items || []);
        setTotal(data.total || 0);
      } else {
        const params = {
          page,
          limit: pageSize,
          ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(examFilter ? { exam: examFilter } : {}),
        };
        const list = await adminApi.list(endpointFor(section), params);
        setItems(list.data.items || []);
        setTotal(list.data.total || 0);
        if (section === 'practice-sets') {
          const questions = await adminApi.list('mcqs', { limit: 100 });
          setQuestionOptions((questions.data.items || []).filter((question) => question.status === 'published'));
        }
        if (section === 'resources') {
          const categories = await adminApi.list('categories', { limit: 100 });
          setCategoryOptions((categories.data.items || []).filter((category) => category.active));
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || text.adminSessionUnavailable);
    } finally {
      setBusy(false);
    }
  }, [admin, section, page, searchQuery, statusFilter, examFilter, text.adminSessionUnavailable]);

  useEffect(() => { load(); }, [load]);

  const startNew = () => { setEditing({ id: null }); setFormData(initialValue(section)); setNotice(''); };
  const startEdit = (item) => {
    let value;
    if (section === 'answer-keys') {
      value = {
        answerKey: {
          status: item.answerKey?.status || 'UNAVAILABLE',
          url: item.answerKey?.url || '',
          documentId: item.answerKey?.documentId || null,
          sourceUrl: item.answerKey?.sourceCheck?.sourceUrl || item.answerKey?.sourceUrl || '',
          issueDate: item.answerKey?.issueDate || null,
          history: item.answerKey?.history || [],
        },
      };
    } else {
      value = Object.fromEntries((schema[section] || []).filter((field) => Object.hasOwn(item, field)).map((field) => [field, item[field]]));
      if (section === 'papers' && item.answerKey) {
        value.answerKey = {
          status: item.answerKey.status || 'UNAVAILABLE',
          url: item.answerKey.url || '',
          documentId: item.answerKey.documentId || null,
          sourceUrl: item.answerKey.sourceCheck?.sourceUrl || item.answerKey.sourceUrl || '',
          issueDate: item.answerKey.issueDate || null,
          history: item.answerKey.history || [],
        };
      }
    }
    setEditing({ id: item._id });
    setFormData(value);
    setNotice('');
  };

  const save = async () => {
    setError('');
    setNotice('');
    const body = formData;
    if (section === 'answer-keys' && !editing.id) { setError(text.adminSelectAnswerKeyPaper); return; }
    if (section === 'papers' && !body.paperUrl && !body.documentId) { setError(text.adminPaperSourceRequired); return; }
    if (['papers', 'answer-keys'].includes(section) && body.answerKey?.status && body.answerKey.status !== 'UNAVAILABLE' && !body.answerKey.url && !body.answerKey.documentId) {
      setError(text.adminKeySourceRequired);
      return;
    }
    if (section === 'mcqs' && (body.options?.length !== 4 || body.options.some((option) => !String(option).trim()))) {
      setError(text.adminFourOptionsRequired);
      return;
    }
    setBusy(true);
    try {
      const endpoint = endpointFor(section);
      if (editing.id) await adminApi.update(endpoint, editing.id, body);
      else await adminApi.create(endpoint, body);
      setEditing(null);
      setNotice(text.adminDraftSaved);
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || text.adminSaveFailed);
    } finally {
      setBusy(false);
    }
  };

  const uploadDocument = async (file, target) => {
    setUploadBusy(true);
    try {
      const { data } = await adminApi.uploadDocument(file);
      const id = data.document.id;
      setFormData((current) =>
        target === 'answerKeyDocumentId'
          ? { ...current, answerKey: { ...(current.answerKey || {}), documentId: id, url: '' } }
          : { ...current, documentId: id },
      );
    } catch (err) {
      throw new Error(err.response?.data?.error?.message || text.adminPdfUploadFailed);
    } finally {
      setUploadBusy(false);
    }
  };

  const transition = async (item, action) => {
    setError('');
    setNotice('');
    let body = {};
    if (action === 'check-source') {
      const sourceUrl =
        section === 'answer-keys'
          ? item.answerKey?.sourceCheck?.sourceUrl || item.answerKey?.sourceUrl
          : item.sourceCheck?.sourceUrl || item.sourceUrl || item.paperUrl || item.officialPdfUrl;
      if (!sourceUrl) { setError(text.adminSourceRequired); return; }
      body = { sourceUrl, verified: window.confirm(`${text.adminSourceConfirm}\n${sourceUrl}`) };
    }
    setBusy(true);
    try {
      if (section === 'answer-keys') await adminApi.answerKeyTransition(item._id, action, body);
      else await adminApi.transition(endpointFor(section), item._id, action, body);
      setNotice(
        `${text.adminRecordMoved} ${
          action === 'check-source'
            ? text.adminSourceChecked
            : ({ preview: text.adminPreviewAction, publish: text.adminPublish, unpublish: text.adminUnpublish, archive: text.adminArchive })[action] || action
        }.`,
      );
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || text.adminWorkflowFailed);
    } finally {
      setBusy(false);
    }
  };

  const archiveRecord = async (item) => {
    if (!window.confirm('Archive this record?')) return;
    setError('');
    setBusy(true);
    try {
      await adminApi.archive(endpointFor(section), item._id);
      setNotice(text.adminArchive);
      await load();
    } catch (err) {
      setError(err.response?.data?.error?.message || text.adminWorkflowFailed);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try { await authApi.logout(); } finally { setAdmin(null); setStats(null); }
  };

  const statCards = useMemo(
    () =>
      stats
        ? [
            [text.adminStudentCount, stats.students ?? 0],
            [text.adminTotalPapers, stats.papers],
            [text.adminPapersWithKeys, stats.papersWithKeys],
            [text.adminDraftContent, stats.drafts],
            [text.adminPublishedMcqs, stats.publishedMcqs],
            [text.adminCurrentAffairsCount, stats.currentAffairs],
            [text.adminResourcesCount, stats.resources],
            [text.adminVerifiedPapers, stats.verifiedPapers],
            [text.adminDocumentCount, stats.documents ?? 0],
            [text.adminAttemptsCount, stats.examAttempts ?? 0],
            [text.adminBrokenLinks, stats.brokenLinks],
          ]
        : [],
    [stats, text],
  );

  const sectionLabel = (key, fallback) =>
    ({
      dashboard: text.adminDashboard,
      students: text.adminStudents,
      examinations: text.adminExams,
      papers: text.papers,
      'answer-keys': text.answerKeys,
      syllabus: text.syllabus,
      mcqs: text.mcqs,
      'practice-sets': text.practiceSets,
      'current-affairs': text.currentAffairs,
      resources: text.resources,
      categories: text.adminCategories,
      documents: text.adminDocuments,
      settings: text.adminSettings,
      languages: language === 'mr' ? 'भाषा' : 'Languages',
      'audit-logs': text.adminAuditLogs,
    })[key] || fallback;

  const statusLabel = (status) =>
    ({
      draft: text.adminStatusDraft,
      preview: text.adminStatusPreview,
      source_checked: text.adminStatusSourceChecked,
      published: text.adminStatusPublished,
      archived: text.adminStatusArchived,
      active: text.adminActive,
      suspended: text.statusSuspended,
      inactive: text.adminInactive,
    })[status] || status;

  const selectSection = (key) => {
    setSection(key);
    setPage(1);
    setSearchQuery('');
    setStatusFilter('');
    setExamFilter('');
    setEditing(null);
    setMobileNavOpen(false);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const languageButton = (
    <button type="button" className="language-toggle admin-language-toggle" onClick={() => setLanguage((current) => (current === 'en' ? 'mr' : 'en'))} aria-label={text.switchLanguage}>
      <Languages size={15} />
      {language === 'en' ? text.marathi : text.english}
    </button>
  );

  if (booting) return <main className={`admin-login language-${language}`}><p role="status">{text.adminSessionCheck}</p>{languageButton}</main>;

  if (!admin) {
    return (
      <main className={`admin-login language-${language}`}>
        <section className="admin-login-card">
          <div className="admin-login-head">
            <Link className="admin-brand" to="/">
              <span className="brand-mark"><GraduationCap size={21} /></span>
              <span><strong>AASHA-SM</strong><small>CONTENT DESK</small></span>
            </Link>
            {languageButton}
          </div>
          <span className="section-kicker">{text.adminWorkspaceLabel}</span>
          <h1>{text.adminSignIn}</h1>
          <p>{text.adminSignInHelp}</p>
          {error && <div className="admin-error" role="alert"><CircleAlert size={17} />{error}</div>}
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              setError('');
              setBusy(true);
              try {
                await authApi.csrf();
                const { data } = await authApi.login(login);
                setAdmin(data.admin);
              } catch (err) {
                setError(err.response?.data?.error?.message || text.adminSignInFailed);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>{text.adminEmail}<input type="email" autoComplete="username" required value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })} /></label>
            <label>
              {text.adminPassword}
              <span className="admin-password-control">
                <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })} />
                <button type="button" className="admin-password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? text.hidePassword : text.showPassword}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <button className="primary-button" disabled={busy}>{busy ? text.adminSigningIn : text.adminSignInAction}</button>
          </form>
          <Link className="back-link" to="/">← {text.adminReturnStudent}</Link>
        </section>
      </main>
    );
  }

  return (
    <main className={`admin-shell language-${language}`}>
      <aside className={`admin-sidebar${mobileNavOpen ? ' is-open' : ''}`}>
        <div className="admin-sidebar-head">
          <Link className="admin-brand" to="/"><span className="brand-mark"><GraduationCap size={21} /></span><span><strong>AASHA-SM</strong><small>CONTENT DESK</small></span></Link>
          <button className="admin-mobile-toggle" type="button" onClick={() => setMobileNavOpen((open) => !open)} aria-expanded={mobileNavOpen} aria-controls="admin-navigation" aria-label={mobileNavOpen ? text.closeMenu : text.openMenu}>
            {mobileNavOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
        <nav className="admin-sidebar-nav" id="admin-navigation" aria-label={text.adminWorkspaceLabel}>
          <p className="sidebar-caption">{text.adminWorkspaceLabel}</p>
          <button className={`sidebar-item ${section === 'dashboard' ? 'active' : ''}`} onClick={() => selectSection('dashboard')}>
            <LayoutDashboard size={16} />{sectionLabel('dashboard', text.adminDashboard)}
          </button>
          {modules.map(([key, label]) => (
            <button key={key} className={`sidebar-item ${section === key ? 'active' : ''}`} onClick={() => selectSection(key)}>
              <ChevronRight size={15} />{sectionLabel(key, label)}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom"><ShieldCheck size={16} /><span>{admin.name}</span></div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <span>{sectionLabel(section, text.adminDashboard)}</span>
          <div>
            <Link to="/" className="admin-top-link">{text.adminStudentSite} <ExternalLink size={14} /></Link>
            {languageButton}
            <button onClick={logout} className="admin-logout"><LogOut size={15} /> {text.adminSignOut}</button>
          </div>
        </header>

        <div className="admin-content">
          <span className="section-kicker">AASHA-SM STUDY HUB</span>
          <h1>{section === 'dashboard' ? text.adminOverview : sectionLabel(section, text.adminDashboard)}</h1>
          <p>{text.adminWorkflowIntro}</p>
          {error && <div className="admin-error" role="alert"><CircleAlert size={17} />{error}</div>}
          {notice && <div className="admin-notice" role="status"><Check size={17} />{notice}</div>}

          {section === 'dashboard' ? (
            <>
              <div className="admin-stat-grid">{statCards.map(([label, value]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
              <p className="admin-hint">{text.adminBrokenLinksHint}</p>
            </>
          ) : (
            <>
              {!editing && (
                <div className="admin-list-actions" style={{ flexWrap: 'wrap', gap: '10px' }}>
                  {!READONLY_MODULES.has(section) && section !== 'answer-keys' && (
                    <button className="primary-button" onClick={startNew}><FilePlus2 size={16} /> {text.adminNewRecord}</button>
                  )}
                  <button className="secondary-button" onClick={load}><RefreshCw size={15} /> {text.adminRefresh}</button>
                  {section !== 'documents' && section !== 'audit-logs' && (
                    <input
                      type="search"
                      className="admin-form-control"
                      style={{ maxWidth: '220px' }}
                      placeholder={text.adminSearchPlaceholder}
                      value={searchQuery}
                      onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                    />
                  )}
                  {section === 'students' ? (
                    <select className="admin-form-control" style={{ maxWidth: '160px' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                      <option value="">{text.adminAllStatuses}</option>
                      <option value="active">{text.statusActive}</option>
                      <option value="suspended">{text.statusSuspended}</option>
                    </select>
                  ) : section === 'audit-logs' ? (
                    <select className="admin-form-control" style={{ maxWidth: '160px' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                      <option value="">{text.adminAllStatuses}</option>
                      <option value="success">Success</option>
                      <option value="failure">Failure</option>
                    </select>
                  ) : !['examinations', 'settings', 'languages'].includes(section) && (
                    <select className="admin-form-control" style={{ maxWidth: '170px' }} value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                      <option value="">{text.adminAllStatuses}</option>
                      <option value="draft">{text.adminStatusDraft}</option>
                      <option value="preview">{text.adminStatusPreview}</option>
                      <option value="source_checked">{text.adminStatusSourceChecked}</option>
                      <option value="published">{text.adminStatusPublished}</option>
                    </select>
                  )}
                  {!READONLY_MODULES.has(section) && !['settings', 'languages', 'categories'].includes(section) && (
                    <select className="admin-form-control" style={{ maxWidth: '140px' }} value={examFilter} onChange={(e) => { setExamFilter(e.target.value); setPage(1); }}>
                      <option value="">{text.allExams}</option>
                      <option value="MPSC">MPSC</option>
                      <option value="UPSC">UPSC</option>
                    </select>
                  )}
                </div>
              )}

              {editing ? (
                <form className="admin-editor" onSubmit={(event) => { event.preventDefault(); save(); }}>
                  <div className="admin-editor-head">
                    <h2>{editing.id ? text.adminEditRecord : text.adminCreateRecord}</h2>
                    <button type="button" className="text-button" onClick={() => setEditing(null)}>{text.adminCancel}</button>
                  </div>
                  <p>{text.adminDraftHelp}</p>
                  <AdminRecordForm module={section} value={formData} onChange={setFormData} onUpload={uploadDocument} uploadBusy={uploadBusy} questionOptions={questionOptions} categoryOptions={categoryOptions} language={language} />
                  <div className="admin-list-actions"><button type="submit" className="primary-button" disabled={busy || uploadBusy}><Save size={15} />{text.adminSaveDraft}</button></div>
                </form>
              ) : (
                <>
                  <div className="admin-record-list">
                    {busy && <p>{text.adminLoading}</p>}
                    {!busy && !items.length && <div className="admin-empty">{text.adminEmptyRecords}</div>}

                    {section === 'students' && items.map((student) => (
                      <article className="admin-record" key={student.uid || student._id}>
                        <div className="admin-record-main">
                          <strong>{student.fullName || student.email}</strong>
                          <span>{student.email} · {student.mobileNumber || '—'} · {student.preparingFor || ''} · {student.preferredLanguage || ''}</span>
                          <code>{student.uid || student._id}</code>
                        </div>
                        <span className={`admin-status status-${student.status || 'active'}`}>{statusLabel(student.status || 'active')}</span>
                        <div className="admin-record-actions">
                          <button
                            onClick={async () => {
                              const nextStatus = student.status === 'suspended' ? 'active' : 'suspended';
                              setBusy(true);
                              try {
                                await adminApi.updateStudentStatus(student.uid || student._id, nextStatus);
                                await load();
                              } catch (err) {
                                setError(err.response?.data?.error?.message || text.adminWorkflowFailed);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {student.status === 'suspended' ? text.adminActivate : text.adminSuspend}
                          </button>
                        </div>
                      </article>
                    ))}

                    {section === 'documents' && items.map((doc) => (
                      <article className="admin-record" key={doc._id}>
                        <div className="admin-record-main">
                          <strong>{doc.originalName}</strong>
                          <span>{Math.round((doc.size || 0) / 1024)} KB · {doc.mimeType} · {statusLabel(doc.status)}</span>
                          <code>{doc._id}</code>
                        </div>
                        <span className={`admin-status status-${doc.status}`}>{statusLabel(doc.status)}</span>
                        <div className="admin-record-actions">
                          <button
                            onClick={async () => {
                              try {
                                const res = await adminApi.previewDocument(doc._id);
                                setDocPreviewUrl(URL.createObjectURL(res.data));
                              } catch {
                                setError('Preview could not be loaded.');
                              }
                            }}
                          >
                            {text.adminPreviewAction}
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm('Delete this PDF file and metadata permanently?')) return;
                              setBusy(true);
                              try {
                                await adminApi.deleteDocument(doc._id);
                                await load();
                              } catch (err) {
                                setError(err.response?.data?.error?.message || text.adminWorkflowFailed);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {text.adminDelete}
                          </button>
                        </div>
                      </article>
                    ))}

                    {section === 'audit-logs' && items.map((entry) => (
                      <article className="admin-record" key={entry._id}>
                        <div className="admin-record-main">
                          <strong>{entry.action}</strong>
                          <span>{entry.targetType || 'system'} {entry.targetId ? `· ${entry.targetId}` : ''} · {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}</span>
                          <code>{entry.requestId || entry._id}</code>
                        </div>
                        <span className={`admin-status status-${entry.outcome === 'failure' ? 'archived' : 'published'}`}>{entry.outcome}</span>
                      </article>
                    ))}

                    {!READONLY_MODULES.has(section) && items.map((item) => {
                      const status = section === 'answer-keys' ? item.answerKey?.workflowStatus || 'draft' : item.status;
                      const next = status === 'draft' ? 'preview' : status === 'preview' ? 'check-source' : status === 'source_checked' ? 'publish' : '';
                      return (
                        <article className="admin-record" key={item._id}>
                          <div className="admin-record-main">
                            <strong>{item.paper || item.title || item.question?.slice(0, 90) || item.name || item.exam || item.key || text.adminUntitled}</strong>
                            <span>{item.exam || item.type || ''} {item.year || ''} · {section === 'answer-keys' ? `${text.adminAnswerKeyStatus}: ${item.answerKey?.status || 'UNAVAILABLE'}` : statusLabel(status) || (item.active ? text.adminActive : text.adminInactive)}</span>
                            <code>{item._id}</code>
                          </div>
                          <span className={`admin-status status-${status || 'active'}`}>{statusLabel(status) || (item.active ? text.adminActive : text.adminInactive)}</span>
                          <div className="admin-record-actions">
                            <button onClick={() => startEdit(item)}>{text.adminEdit}</button>
                            {next && <button onClick={() => transition(item, next)}>{next === 'preview' ? text.adminPreviewAction : next === 'check-source' ? text.adminCheckSource : text.adminPublish}</button>}
                            {status === 'published' && <button onClick={() => transition(item, 'unpublish')}>{text.adminUnpublish}</button>}
                            {status !== 'archived' && section !== 'settings' && section !== 'languages' && section !== 'answer-keys' && (
                              <button onClick={() => archiveRecord(item)}>{text.adminArchive}</button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {total > pageSize && (
                    <div className="admin-list-actions" style={{ marginTop: '14px' }}>
                      <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
                      <span>Page {page} / {totalPages} ({total})</span>
                      <button type="button" className="secondary-button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
                    </div>
                  )}

                  {docPreviewUrl && (
                    <div className="admin-document-modal" role="dialog" aria-modal="true" aria-label="Document preview">
                      <section>
                        <div>
                          <strong>Document preview</strong>
                          <button type="button" className="text-button" onClick={() => { URL.revokeObjectURL(docPreviewUrl); setDocPreviewUrl(''); }}>Close</button>
                        </div>
                        <iframe title="Document preview" src={docPreviewUrl} />
                      </section>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
