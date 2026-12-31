import { useState } from 'react';
import Bookmark from 'lucide-react/dist/esm/icons/bookmark.js';
import BookmarkCheck from 'lucide-react/dist/esm/icons/bookmark-check.js';
import CheckCircle2 from 'lucide-react/dist/esm/icons/check-circle-2.js';
import CircleHelp from 'lucide-react/dist/esm/icons/circle-help.js';
import ExternalLink from 'lucide-react/dist/esm/icons/external-link.js';
import BookOpen from 'lucide-react/dist/esm/icons/book-open.js';
import FileText from 'lucide-react/dist/esm/icons/file-text.js';
import FolderOpen from 'lucide-react/dist/esm/icons/folder-open.js';
import GraduationCap from 'lucide-react/dist/esm/icons/graduation-cap.js';
import KeyRound from 'lucide-react/dist/esm/icons/key-round.js';
import Layers3 from 'lucide-react/dist/esm/icons/layers-3.js';
import ListChecks from 'lucide-react/dist/esm/icons/list-checks.js';
import LibraryBig from 'lucide-react/dist/esm/icons/library-big.js';
import Newspaper from 'lucide-react/dist/esm/icons/newspaper.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import SlidersHorizontal from 'lucide-react/dist/esm/icons/sliders-horizontal.js';
import { Link } from 'react-router-dom';
import { filterOptions, officialSources } from '../data/portal.js';

export function PageHeading({ eyebrow, title, description, action }) {
  return (
    <section className="page-heading wrap">
      <div>
        {eyebrow && <span className="section-kicker">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </section>
  );
}

export function SaveButton({ item, saved, onSave, onRemove, text, compact = false }) {
  const active = saved(item.id);
  return (
    <button
      type="button"
      className={`save-button${active ? ' is-saved' : ''}${compact ? ' compact' : ''}`}
      onClick={() => active ? onRemove(item.id) : onSave(item)}
      aria-pressed={active}
      aria-label={active ? text.removeSaved : text.save}
      title={active ? text.removeSaved : text.save}
    >
      {active ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
      {!compact && <span>{active ? text.saved : text.save}</span>}
    </button>
  );
}

const filterLabelKeys = { exam: 'filterExam', year: 'filterYear', stage: 'filterStage', subject: 'filterSubject', language: 'filterLanguage', paper: 'filterPaper' };
const anyLabelKeys = { exam: 'allExams', year: 'allYears', stage: 'allStages', subject: 'allSubjects', language: 'allLanguages', paper: 'allPapers' };
const optionLabelKeys = {
  exam: { mpsc: 'mpscLong', upsc: 'upscLong' },
  stage: { prelims: 'prelims', mains: 'mains', interview: 'interview', practice: 'practice' },
  subject: { polity: 'polity', history: 'history', geography: 'geography', economy: 'economy', environment: 'environment', science: 'science', 'current-affairs': 'currentAffairsSubject' },
  language: { english: 'englishLabel', marathi: 'marathiLabel', bilingual: 'bilingual' },
  paper: { 'paper-i': 'paperI', 'paper-ii': 'paperII', 'gs-i': 'gsI', 'gs-ii': 'gsII', 'gs-iii': 'gsIII', 'gs-iv': 'gsIV', practice: 'practicePaper' },
};

export function FilterBar({ fields, values, onChange, text }) {
  if (!fields?.length) return null;
  return (
    <section className="filter-panel" aria-label={text.filtersLabel}>
      <div className="filter-panel-title"><SlidersHorizontal size={16} /><strong>{text.filtersLabel}</strong></div>
      <div className="filter-grid">
        {fields.map((field) => <label className="filter-field" key={field}>
          <span>{text[filterLabelKeys[field]]}</span>
          <select value={values[field] || ''} onChange={(event) => onChange(field, event.target.value)}>
            <option value="">{text[anyLabelKeys[field]]}</option>
            {filterOptions[field].map((option) => <option value={option} key={option}>{text[optionLabelKeys[field]?.[option]] || option}</option>)}
          </select>
        </label>)}
      </div>
      {Object.values(values).some(Boolean) && <button className="text-button clear-filters" type="button" onClick={() => fields.forEach((field) => onChange(field, ''))}>{text.clearFilters}</button>}
    </section>
  );
}

export function StatePanel({ status = 'empty', text, title, body, onRetry }) {
  if (status === 'loading') return <div className="state-panel loading-panel" role="status"><span className="loading-spinner" /><strong>{text.loading}</strong></div>;
  if (status === 'error') return <div className="state-panel error-panel" role="alert"><CircleHelp size={23} /><strong>{title || text.errorTitle}</strong><p>{body || text.errorBody}</p>{onRetry && <button type="button" className="secondary-button" onClick={onRetry}>{text.retry}</button>}</div>;
  return <div className="state-panel empty-panel"><span className="empty-icon"><Search size={20} /></span><div><strong>{title || text.emptyTitle}</strong><p>{body || text.emptyBody}</p></div></div>;
}

export function OfficialSources({ sourceIds = [], text }) {
  const sources = sourceIds.map((id) => officialSources[id]).filter(Boolean);
  if (!sources.length) return null;
  return (
    <section className="official-sources" aria-labelledby="official-sources-title">
      <div className="subsection-heading"><div><span className="section-kicker">{text.officialSources}</span><h2 id="official-sources-title">{text.officialSources}</h2></div><p>{text.officialDisclaimer}</p></div>
      <div className="source-grid">{sources.map((source) => <article className="source-card" key={source.url}>
        <span className="source-mark"><ExternalLink size={18} /></span><div><strong>{source.name}</strong><p>{text.verifiedOn}: {source.verifiedOn}</p></div>
        <a href={source.url} target="_blank" rel="noreferrer" aria-label={`${text.openOfficial}: ${source.name}`}><ExternalLink size={16} /></a>
      </article>)}</div>
    </section>
  );
}

export function SectionCard({ page, index = 0, text, saveProps }) {
  const Icon = ({ mpsc: GraduationCap, upsc: GraduationCap, papers: FileText, 'answer-keys': KeyRound, syllabus: BookOpen, 'current-affairs': Newspaper, resources: FolderOpen, mcqs: ListChecks, 'practice-sets': Layers3 })[page.id] || LibraryBig;
  return (
    <article className={`section-card${index === 0 ? ' section-card-featured' : ''}`}>
      <div className="section-card-top"><span className="section-card-index">{String(index + 1).padStart(2, '0')}</span><span className="section-card-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.7} /></span></div>
      <div className="section-card-content"><h3><Link to={page.path}>{text[page.titleKey]}</Link></h3><p>{text[page.descriptionKey]}</p><Link className="inline-link" to={page.path}>{text.openSection}<span aria-hidden="true"> →</span></Link></div>
      <SaveButton {...saveProps} item={{ id: `page:${page.path}`, type: 'page', path: page.path, title: text[page.titleKey], description: text[page.descriptionKey] }} compact />
    </article>
  );
}

export function QuestionCard({ question, language, text, saveProps }) {
  const [selected, setSelected] = useState(null);
  const [checked, setChecked] = useState(false);
  const item = {
    id: `question:${question.id}`, type: 'question', path: '/practice/mcqs',
    title: question.prompt[language], description: text.originalPractice,
    questionId: question.id,
  };

  return (
    <article className="question-card">
      <div className="question-card-top"><span className="content-badge original-badge">{text.originalPractice}</span><SaveButton {...saveProps} item={item} compact /></div>
      <h2>{question.prompt[language]}</h2>
      <fieldset className="question-options"><legend>{text.question}</legend>{question.choices.map((choice, index) => {
        const isCorrect = checked && index === question.answer;
        const isWrong = checked && selected === index && index !== question.answer;
        return <label className={`question-option${isCorrect ? ' answer-correct' : ''}${isWrong ? ' answer-wrong' : ''}`} key={`${question.id}-${index}`}>
          <input type="radio" name={question.id} checked={selected === index} onChange={() => { setSelected(index); setChecked(false); }} />
          <span>{choice[language]}</span>
          {isCorrect && <CheckCircle2 size={17} aria-label={text.correct} />}
        </label>;
      })}</fieldset>
      <div className="question-footer"><button type="button" className="primary-button" disabled={selected === null} onClick={() => setChecked(true)}>{text.showAnswer}</button>
        {checked && <span className={selected === question.answer ? 'answer-result correct-result' : 'answer-result wrong-result'} role="status">{selected === question.answer ? text.correct : text.notQuite}</span>}
      </div>
      {checked && <div className="question-explanation"><strong>{text.explanation}</strong><p>{question.explanation[language]}</p><a href={officialSources.constitution.url} target="_blank" rel="noreferrer">{text.sourceReference}: {officialSources.constitution.shortName}<ExternalLink size={13} /></a><small>{text.verifiedOn}: {officialSources.constitution.verifiedOn}</small></div>}
    </article>
  );
}

