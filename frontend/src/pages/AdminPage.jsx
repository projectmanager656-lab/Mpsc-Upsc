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
  ['examinations', 'Examinations'], ['papers', 'Previous papers'], ['answer-keys', 'Answer keys'], ['syllabus', 'Syllabus'],
  ['mcqs', 'Practice MCQs'], ['practice-sets', 'Practice sets'], ['current-affairs', 'Current affairs'], ['resources', 'Resources'],
  ['categories', 'Categories and subjects'], ['languages', 'Languages'], ['settings', 'Website settings'],
];
const endpointFor = (key) => key === 'answer-keys' ? 'papers' : key === 'languages' ? 'settings' : key;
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
  const base = Object.fromEntries((schema[key] || []).map((field) => [field, ['options', 'subjects', 'questions', 'exams', 'subjectTags', 'stages', 'years', 'paperNames', 'supportedLanguages'].includes(field) ? [] : ['active', 'randomizeQuestions'].includes(field) ? true : field === 'randomizeOptions' ? false : '']));
  if (key === 'papers') return { ...base, year: new Date().getFullYear(), answerKey: { status: 'UNAVAILABLE', url: '', documentId: null, sourceUrl: '', issueDate: null, history: [] } };
  if (key === 'answer-keys') return { answerKey: { status: 'UNAVAILABLE', url: '', documentId: null, sourceUrl: '', issueDate: null, history: [] } };
  if (key === 'syllabus') return { ...base, year: new Date().getFullYear(), subjects: [] };
  if (key === 'mcqs') return { ...base, options: ['', '', '', ''], correctAnswer: 0 };
  if (key === 'practice-sets') return { ...base, questionCount: 0, durationMinutes: 60, marksPerQuestion: 1, negativeMarking: 0, randomizeQuestions: true, randomizeOptions: false };
  return base;
}

export default function AdminPage({ text, language, setLanguage }) {
  const [admin, setAdmin] = useState(null); const [booting, setBooting] = useState(true); const [login, setLogin] = useState({ email: '', password: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [section, setSection] = useState('dashboard');
  const [stats, setStats] = useState(null); const [items, setItems] = useState([]); const [editing, setEditing] = useState(null); const [formData, setFormData] = useState({}); const [notice, setNotice] = useState(''); const [questionOptions, setQuestionOptions] = useState([]); const [categoryOptions, setCategoryOptions] = useState([]); const [uploadBusy, setUploadBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const checkSession = useCallback(async () => { try { const { data } = await authApi.session(); setAdmin(data.admin); } catch { setAdmin(null); } finally { setBooting(false); } }, []);
  useEffect(() => { authApi.csrf().catch(() => {}).finally(checkSession); }, [checkSession]);
  const load = useCallback(async () => {
    if (!admin) return;
    setBusy(true); setError('');
    try {
      if (section === 'dashboard') { const { data } = await adminApi.dashboard(); setStats(data.stats); }
      else { const [list] = await Promise.all([adminApi.list(endpointFor(section), { limit: 100 })]); setItems(list.data.items); if (section === 'practice-sets') { const questions = await adminApi.list('mcqs', { limit: 100 }); setQuestionOptions(questions.data.items.filter((question) => question.status === 'published')); } if (section === 'resources') { const categories = await adminApi.list('categories', { limit: 100 }); setCategoryOptions(categories.data.items.filter((category) => category.active)); } }
    } catch (err) { setError(err.response?.data?.error?.message || text.adminSessionUnavailable); }
    finally { setBusy(false); }
  }, [admin, section]);
  useEffect(() => { load(); }, [load]);
  const startNew = () => { setEditing({ id: null }); setFormData(initialValue(section)); setNotice(''); };
  const startEdit = (item) => {
    let value;
    if (section === 'answer-keys') value = { answerKey: { status: item.answerKey?.status || 'UNAVAILABLE', url: item.answerKey?.url || '', documentId: item.answerKey?.documentId || null, sourceUrl: item.answerKey?.sourceCheck?.sourceUrl || item.answerKey?.sourceUrl || '', issueDate: item.answerKey?.issueDate || null, history: item.answerKey?.history || [] } };
    else {
      value = Object.fromEntries((schema[section] || []).filter((field) => Object.hasOwn(item, field)).map((field) => [field, item[field]]));
      if (section === 'papers' && item.answerKey) value.answerKey = { status: item.answerKey.status || 'UNAVAILABLE', url: item.answerKey.url || '', documentId: item.answerKey.documentId || null, sourceUrl: item.answerKey.sourceCheck?.sourceUrl || item.answerKey.sourceUrl || '', issueDate: item.answerKey.issueDate || null, history: item.answerKey.history || [] };
    }
    setEditing({ id: item._id }); setFormData(value); setNotice('');
  };
  const save = async () => {
    setError(''); setNotice(''); const body = formData;
    if (section === 'answer-keys' && !editing.id) { setError(text.adminSelectAnswerKeyPaper); return; }
    if (section === 'papers' && !body.paperUrl && !body.documentId) { setError(text.adminPaperSourceRequired); return; }
    if (['papers', 'answer-keys'].includes(section) && body.answerKey?.status && body.answerKey.status !== 'UNAVAILABLE' && !body.answerKey.url && !body.answerKey.documentId) { setError(text.adminKeySourceRequired); return; }
    if (section === 'mcqs' && (body.options?.length !== 4 || body.options.some((option) => !String(option).trim()))) { setError(text.adminFourOptionsRequired); return; }
    setBusy(true);
    try { const endpoint = endpointFor(section); if (editing.id) await adminApi.update(endpoint, editing.id, body); else await adminApi.create(endpoint, body); setEditing(null); setNotice(text.adminDraftSaved); await load(); }
    catch (err) { setError(err.response?.data?.error?.message || text.adminSaveFailed); }
    finally { setBusy(false); }
  };
  const uploadDocument = async (file, target) => {
    setUploadBusy(true);
    try { const { data } = await adminApi.uploadDocument(file); const id = data.document.id; setFormData((current) => target === 'answerKeyDocumentId' ? { ...current, answerKey: { ...(current.answerKey || {}), documentId: id, url: '' } } : { ...current, documentId: id }); }
    catch (err) { throw new Error(err.response?.data?.error?.message || text.adminPdfUploadFailed); }
    finally { setUploadBusy(false); }
  };
  const transition = async (item, action) => {
    setError(''); setNotice(''); let body = {};
    if (action === 'check-source') { const sourceUrl = section === 'answer-keys' ? item.answerKey?.sourceCheck?.sourceUrl || item.answerKey?.sourceUrl : item.sourceCheck?.sourceUrl || item.sourceUrl || item.paperUrl || item.officialPdfUrl; if (!sourceUrl) { setError(text.adminSourceRequired); return; } body = { sourceUrl, verified: window.confirm(`${text.adminSourceConfirm}\n${sourceUrl}`) }; }
    setBusy(true); try { if (section === 'answer-keys') await adminApi.answerKeyTransition(item._id, action, body); else await adminApi.transition(endpointFor(section), item._id, action, body); setNotice(`${text.adminRecordMoved} ${action === 'check-source' ? text.adminSourceChecked : ({ preview: text.adminPreviewAction, publish: text.adminPublish, archive: text.adminArchive })[action] || action}.`); await load(); } catch (err) { setError(err.response?.data?.error?.message || text.adminWorkflowFailed); } finally { setBusy(false); }
  };
  const logout = async () => { try { await authApi.logout(); } finally { setAdmin(null); setStats(null); } };
  const statCards = useMemo(() => stats ? [[text.adminTotalPapers, stats.papers], [text.adminPapersWithKeys, stats.papersWithKeys], [text.adminDraftContent, stats.drafts], [text.adminPublishedMcqs, stats.publishedMcqs], [text.adminCurrentAffairsCount, stats.currentAffairs], [text.adminResourcesCount, stats.resources], [text.adminVerifiedPapers, stats.verifiedPapers], [text.adminBrokenLinks, stats.brokenLinks]] : [], [stats, text]);
  const sectionLabel = (key, fallback) => ({ dashboard: text.adminDashboard, examinations: text.adminExams, papers: text.papers, 'answer-keys': text.answerKeys, syllabus: text.syllabus, mcqs: text.mcqs, 'practice-sets': text.practiceSets, 'current-affairs': text.currentAffairs, resources: text.resources, categories: text.adminCategories, settings: text.adminSettings, languages: language === 'mr' ? 'भाषा' : 'Languages' })[key] || fallback;
  const statusLabel = (status) => ({ draft: text.adminStatusDraft, preview: text.adminStatusPreview, source_checked: text.adminStatusSourceChecked, published: text.adminStatusPublished, archived: text.adminStatusArchived, active: text.adminActive, inactive: text.adminInactive })[status] || status;
  const selectSection = (key) => { setSection(key); setEditing(null); setMobileNavOpen(false); };
  const languageButton = <button type="button" className="language-toggle admin-language-toggle" onClick={() => setLanguage((current) => current === 'en' ? 'mr' : 'en')} aria-label={text.switchLanguage}><Languages size={15}/>{language === 'en' ? text.marathi : text.english}</button>;
  if (booting) return <main className={`admin-login language-${language}`}><p role="status">{text.adminSessionCheck}</p>{languageButton}</main>;
  if (!admin) return <main className={`admin-login language-${language}`}><section className="admin-login-card"><div className="admin-login-head"><Link className="admin-brand" to="/"><span className="brand-mark"><GraduationCap size={21} /></span><span><strong>AASHA-SM</strong><small>CONTENT DESK</small></span></Link>{languageButton}</div><span className="section-kicker">{text.adminWorkspaceLabel}</span><h1>{text.adminSignIn}</h1><p>{text.adminSignInHelp}</p>{error && <div className="admin-error" role="alert"><CircleAlert size={17}/>{error}</div>}<form onSubmit={async (event) => { event.preventDefault(); setError(''); setBusy(true); try { await authApi.csrf(); const { data } = await authApi.login(login); setAdmin(data.admin); } catch (err) { setError(err.response?.data?.error?.message || text.adminSignInFailed); } finally { setBusy(false); } }}><label>{text.adminEmail}<input type="email" autoComplete="username" required value={login.email} onChange={(e) => setLogin({ ...login, email: e.target.value })}/></label><label>{text.adminPassword}<span className="admin-password-control"><input type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={login.password} onChange={(e) => setLogin({ ...login, password: e.target.value })}/><button type="button" className="admin-password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? text.hidePassword : text.showPassword}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></span></label><button className="primary-button" disabled={busy}>{busy ? text.adminSigningIn : text.adminSignInAction}</button></form><Link className="back-link" to="/">← {text.adminReturnStudent}</Link></section></main>;
  return <main className={`admin-shell language-${language}`}><aside className={`admin-sidebar${mobileNavOpen ? ' is-open' : ''}`}><div className="admin-sidebar-head"><Link className="admin-brand" to="/"><span className="brand-mark"><GraduationCap size={21}/></span><span><strong>AASHA-SM</strong><small>CONTENT DESK</small></span></Link><button className="admin-mobile-toggle" type="button" onClick={() => setMobileNavOpen((open) => !open)} aria-expanded={mobileNavOpen} aria-controls="admin-navigation" aria-label={mobileNavOpen ? text.closeMenu : text.openMenu}>{mobileNavOpen ? <X size={19}/> : <Menu size={19}/>}</button></div><nav className="admin-sidebar-nav" id="admin-navigation" aria-label={text.adminWorkspaceLabel}><p className="sidebar-caption">{text.adminWorkspaceLabel}</p><button className={`sidebar-item ${section === 'dashboard' ? 'active' : ''}`} onClick={() => selectSection('dashboard')}><LayoutDashboard size={16}/>{sectionLabel('dashboard', text.adminDashboard)}</button>{modules.map(([key, label]) => <button key={key} className={`sidebar-item ${section === key ? 'active' : ''}`} onClick={() => selectSection(key)}><ChevronRight size={15}/>{sectionLabel(key, label)}</button>)}</nav><div className="sidebar-bottom"><ShieldCheck size={16}/><span>{admin.name}</span></div></aside>
    <section className="admin-main"><header className="admin-topbar"><span>{sectionLabel(section, text.adminDashboard)}</span><div><Link to="/" className="admin-top-link">{text.adminStudentSite} <ExternalLink size={14}/></Link>{languageButton}<button onClick={logout} className="admin-logout"><LogOut size={15}/> {text.adminSignOut}</button></div></header><div className="admin-content"><span className="section-kicker">AASHA-SM STUDY HUB</span><h1>{section === 'dashboard' ? text.adminOverview : sectionLabel(section, text.adminDashboard)}</h1><p>{text.adminWorkflowIntro}</p>
      {error && <div className="admin-error" role="alert"><CircleAlert size={17}/>{error}</div>}{notice && <div className="admin-notice" role="status"><Check size={17}/>{notice}</div>}
      {section === 'dashboard' ? <><div className="admin-stat-grid">{statCards.map(([label, value]) => <article className="admin-stat" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div><p className="admin-hint">{text.adminBrokenLinksHint}</p></> : <>
        {!editing && <div className="admin-list-actions">{section !== 'answer-keys' && <button className="primary-button" onClick={startNew}><FilePlus2 size={16}/> {text.adminNewRecord}</button>}<button className="secondary-button" onClick={load}><RefreshCw size={15}/> {text.adminRefresh}</button></div>}
        {editing ? <form className="admin-editor" onSubmit={(event) => { event.preventDefault(); save(); }}><div className="admin-editor-head"><h2>{editing.id ? text.adminEditRecord : text.adminCreateRecord}</h2><button type="button" className="text-button" onClick={() => setEditing(null)}>{text.adminCancel}</button></div><p>{text.adminDraftHelp}</p><AdminRecordForm module={section} value={formData} onChange={setFormData} onUpload={uploadDocument} uploadBusy={uploadBusy} questionOptions={questionOptions} categoryOptions={categoryOptions} language={language}/><div className="admin-list-actions"><button type="submit" className="primary-button" disabled={busy || uploadBusy}><Save size={15}/>{text.adminSaveDraft}</button></div></form> : <div className="admin-record-list">{busy && <p>{text.adminLoading}</p>}{!busy && !items.length && <div className="admin-empty">{text.adminEmptyRecords}</div>}{items.map((item) => { const status = section === 'answer-keys' ? item.answerKey?.workflowStatus || 'draft' : item.status; const next = status === 'draft' ? 'preview' : status === 'preview' ? 'check-source' : status === 'source_checked' ? 'publish' : ''; return <article className="admin-record" key={item._id}><div className="admin-record-main"><strong>{item.paper || item.title || item.name || item.exam || item.key || text.adminUntitled}</strong><span>{item.exam || item.type || ''} {item.year || ''} · {section === 'answer-keys' ? `${text.adminAnswerKeyStatus}: ${item.answerKey?.status || 'UNAVAILABLE'}` : statusLabel(status) || (item.active ? text.adminActive : text.adminInactive)}</span><code>{item._id}</code></div><span className={`admin-status status-${status || 'active'}`}>{statusLabel(status) || (item.active ? text.adminActive : text.adminInactive)}</span><div className="admin-record-actions"><button onClick={() => startEdit(item)}>{text.adminEdit}</button>{next && <button onClick={() => transition(item, next)}>{next === 'preview' ? text.adminPreviewAction : next === 'check-source' ? text.adminCheckSource : text.adminPublish}</button>}{status === 'published' && <button onClick={() => transition(item, 'archive')}>{text.adminArchive}</button>}</div></article>; })}</div>}
      </>}
    </div></section></main>;
}
