import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { publicApi } from '../api/client.js';
import { getExamParticipantId } from '../data/examIdentity.js';
import { PageHeading, StatePanel } from '../components/PortalComponents.jsx';

function clock(seconds) { const safe = Math.max(0, seconds); return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`; }
function attemptDraftKey(token) { return `aasha-study-hub:exam-draft:${token}`; }
function readDraft(token, questions) {
  try {
    const draft = JSON.parse(window.localStorage.getItem(attemptDraftKey(token)) || '{}'); const allowed = new Set(questions.map((question) => question.id));
    const answers = Object.fromEntries(Object.entries(draft.answers || {}).filter(([id, index]) => allowed.has(id) && Number.isInteger(index) && index >= 0 && index < 4));
    const marked = (draft.markedForReview || []).filter((id) => allowed.has(id)); return { answers, marked };
  } catch { return { answers: {}, marked: [] }; }
}

export default function MockExamPage({ text }) {
  const { token = '' } = useParams();
  const [exam, setExam] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [answers, setAnswers] = useState({}); const [marked, setMarked] = useState([]); const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState(0); const [saving, setSaving] = useState(false); const [submitting, setSubmitting] = useState(false);
  const submissionLock = useRef(false); const saveQueue = useRef(Promise.resolve());

  const loadExam = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data } = await publicApi.getExam(token); const value = data.exam; setExam(value);
      if (value.status === 'in_progress') {
        const local = readDraft(token, value.questions || []);
        const serverAnswers = Object.fromEntries((value.answers || []).map((answer) => [answer.questionId, answer.selectedIndex]));
        setAnswers({ ...serverAnswers, ...local.answers }); setMarked([...new Set([...(value.markedForReview || []), ...local.marked])]);
        setRemaining(Math.max(0, Math.ceil((new Date(value.expiresAt).getTime() - Date.now()) / 1000)));
      }
    } catch (err) { setError(err.response?.data?.error?.message || 'The examination could not be loaded.'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { loadExam(); }, [loadExam]);

  useEffect(() => {
    if (!exam || exam.status !== 'in_progress') return undefined;
    const draft = { answers, markedForReview: marked, savedAt: Date.now() };
    try { window.localStorage.setItem(attemptDraftKey(token), JSON.stringify(draft)); } catch { /* Server autosave remains available. */ }
    const timer = window.setTimeout(() => {
      setSaving(true);
      const input = { answers: Object.entries(answers).map(([questionId, selectedIndex]) => ({ questionId, selectedIndex })), markedForReview: marked };
      saveQueue.current = saveQueue.current.catch(() => {}).then(() => publicApi.saveExam(token, input)).catch((err) => { if (err.response?.status !== 409) setError(err.response?.data?.error?.message || 'Your latest answers could not be saved.'); }).finally(() => setSaving(false));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [answers, marked, exam, token]);

  const submitExam = useCallback(async (automatic = false) => {
    if (!exam || exam.status !== 'in_progress' || submissionLock.current) return;
    if (!automatic && !window.confirm(text.examSubmitConfirm)) return;
    submissionLock.current = true; setSubmitting(true); setError('');
    const input = { answers: Object.entries(answers).map(([questionId, selectedIndex]) => ({ questionId, selectedIndex })), markedForReview: marked };
    try {
      const { data } = await publicApi.submitExam(token, input);
      setExam((value) => ({ ...value, status: data.status, result: data.result }));
      try { window.localStorage.removeItem(attemptDraftKey(token)); } catch { /* The server result is authoritative. */ }
    } catch (err) {
      if (err.response?.status === 409) { await loadExam(); }
      else setError(err.response?.data?.error?.message || 'The examination could not be submitted. Try again.');
      submissionLock.current = false;
    } finally { setSubmitting(false); }
  }, [answers, exam, loadExam, marked, text.examSubmitConfirm, token]);

  useEffect(() => {
    if (!exam || exam.status !== 'in_progress') return undefined;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((new Date(exam.expiresAt).getTime() - Date.now()) / 1000));
      setRemaining(seconds); if (seconds === 0) void submitExam(true);
    }, 500);
    return () => window.clearInterval(timer);
  }, [exam, submitExam]);

  if (loading) return <div className="wrap content-flow"><StatePanel status="loading" text={text}/></div>;
  if (error && !exam) return <div className="wrap content-flow"><StatePanel status="error" text={text} body={error} onRetry={loadExam}/><Link className="secondary-button" to="/practice/sets">Back to practice sets</Link></div>;
  if (!exam) return null;
  if (exam.result) return <ExamResult exam={exam} text={text}/>;
  if (exam.status !== 'in_progress') return <div className="wrap content-flow"><StatePanel status="error" text={text} body="This examination attempt is no longer available."/><Link className="secondary-button" to="/practice/history">View your history</Link></div>;
  const question = exam.questions[current];
  const isMarked = marked.includes(question.id);
  const answered = Object.hasOwn(answers, question.id);
  const answeredCount = Object.keys(answers).length;
  const toggleReview = () => setMarked((previous) => previous.includes(question.id) ? previous.filter((id) => id !== question.id) : [...previous, question.id]);
  return <main className="mock-exam-page wrap content-flow">
    <header className="mock-exam-header"><div><span className="section-kicker">{exam.exam} · {exam.stage}</span><h1>{exam.setTitle}</h1><p>{answeredCount} / {exam.questions.length} {text.examAnsweredLabel}</p></div><div className={`exam-timer${remaining < 60 ? ' timer-urgent' : ''}`} role="timer" aria-live="polite"><span>{text.examTimeLeft}</span><strong>{clock(remaining)}</strong></div></header>
    {error && <div className="exam-save-error" role="status">{error}</div>}
    <div className="exam-layout"><section className="exam-question-panel"><div className="exam-question-top"><span className="content-badge">{question.subject || text.examGeneralSubject}{question.topic ? ` · ${question.topic}` : ''}</span><span>{text.question} {current + 1} {text.examOfLabel} {exam.questions.length}</span></div><h2>{question.prompt}</h2><fieldset className="exam-options"><legend>{text.selectAnswer}</legend>{question.options.map((option, index) => <label className={`exam-option${answers[question.id] === index ? ' selected' : ''}`} key={`${question.id}-${index}`}><input type="radio" name={`exam-${question.id}`} checked={answers[question.id] === index} onChange={() => setAnswers((value) => ({ ...value, [question.id]: index }))}/><span className="exam-option-index">{String.fromCharCode(65 + index)}</span><span>{option}</span></label>)}</fieldset><div className="exam-question-actions"><button type="button" className={isMarked ? 'secondary-button active-review' : 'secondary-button'} onClick={toggleReview}>{isMarked ? text.examUnmarkReview : text.examMarkReview}</button><button type="button" className="text-button danger-link" disabled={!answered} onClick={() => setAnswers((value) => { const next = { ...value }; delete next[question.id]; return next; })}>{text.examClearResponse}</button></div><div className="exam-step-controls"><button type="button" className="secondary-button" disabled={current === 0} onClick={() => setCurrent((value) => value - 1)}>{text.previousQuestion}</button><span>{saving ? text.examSaving : text.examAutosaved}</span>{current < exam.questions.length - 1 ? <button type="button" className="primary-button" onClick={() => setCurrent((value) => value + 1)}>{text.nextQuestion}</button> : <button type="button" className="primary-button" onClick={() => void submitExam(false)} disabled={submitting}>{submitting ? text.examSubmitting : text.submitQuiz}</button>}</div></section>
      <aside className="exam-navigation-panel"><h2>{text.examQuestionPalette}</h2><div className="exam-question-palette">{exam.questions.map((entry, index) => <button type="button" key={entry.id} className={`${index === current ? 'palette-current ' : ''}${Object.hasOwn(answers, entry.id) ? 'palette-answered ' : 'palette-unanswered '}${marked.includes(entry.id) ? 'palette-review' : ''}`} onClick={() => setCurrent(index)} aria-label={`${text.question} ${index + 1}${Object.hasOwn(answers, entry.id) ? `, ${text.examAnsweredLabel}` : `, ${text.examUnansweredLabel}`}${marked.includes(entry.id) ? `, ${text.examMarkedLabel}` : ''}`}>{index + 1}</button>)}</div><div className="exam-palette-legend"><span><i className="palette-answered"/>{text.examAnsweredLabel}</span><span><i className="palette-unanswered"/>{text.examUnansweredLabel}</span><span><i className="palette-review"/>{text.examMarkedLabel}</span></div><button type="button" className="exam-submit-wide" onClick={() => void submitExam(false)} disabled={submitting}>{submitting ? text.examSubmitting : text.submitQuiz}</button><p>{exam.marksPerQuestion} {text.examMarksPerCorrect} · −{exam.negativeMarking} {text.examNegativeWrong}</p></aside></div>
  </main>;
}

export function ExamResult({ exam, text }) {
  const result = exam.result;
  return <main className="wrap content-flow exam-result-page"><PageHeading eyebrow={`${exam.exam} · ${exam.stage}`} title={text.examResultTitle} description={exam.setTitle}/><section className="exam-result-summary"><div className="exam-result-score"><span>{text.examTotalMarks}</span><strong>{result.marks} / {result.maxMarks}</strong><small>{result.accuracy}% {text.examAccuracy}</small></div><div className="exam-result-stats">{[[text.examTotalQuestions, result.totalQuestions], [text.examAttempted, result.attempted], [text.examCorrect, result.correct], [text.examIncorrect, result.incorrect], [text.examUnansweredLabel, result.unanswered], [text.examTimeTaken, clock(result.timeTakenSeconds)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section><section className="subject-analysis"><h2>{text.examSubjectAnalysis}</h2><div className="subject-analysis-grid">{result.subjectAnalysis.map((subject) => <article key={subject.subject}><h3>{subject.subject}</h3><p>{subject.correct} / {subject.attempted} {text.examCorrect.toLowerCase()} · {subject.accuracy}% {text.examAccuracy}</p><div><span style={{ width: `${subject.accuracy}%` }}/></div><small>{subject.marks} {text.examMarksLabel} · {subject.unanswered} {text.examUnansweredLabel.toLowerCase()}</small></article>)}</div></section><section className="exam-review"><h2>{text.examAnswerReview}</h2>{result.review.map((question, index) => <article className={`exam-review-question ${question.correct ? 'review-correct' : question.attempted ? 'review-incorrect' : 'review-blank'}`} key={question.questionId}><span className="content-badge">{question.subject}{question.topic ? ` · ${question.topic}` : ''} · {question.correct ? text.examCorrect : question.attempted ? text.examIncorrect : text.examUnansweredLabel}</span><h3>{text.question} {index + 1}. {question.prompt}</h3><p><strong>{text.correctAnswer}:</strong> {question.options[question.correctIndex]}</p>{question.attempted && !question.correct && <p><strong>{text.examYourAnswer}:</strong> {question.options[question.selectedIndex]}</p>}<p>{question.explanation}</p>{question.reference && <a href={question.reference} target="_blank" rel="noreferrer">{text.sourceReference}</a>}</article>)}</section><Link className="secondary-button" to="/practice/history">{text.examViewHistory}</Link><Link className="text-button" to="/practice/sets">{text.backToPracticeSets}</Link></main>;
}
