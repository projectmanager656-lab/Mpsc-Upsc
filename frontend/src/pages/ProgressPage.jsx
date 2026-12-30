import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { publicApi } from '../api/client.js';
import { getExamParticipantId } from '../data/examIdentity.js';
import { PageHeading, StatePanel } from '../components/PortalComponents.jsx';
import { ExamResult } from './MockExamPage.jsx';

const number = (value) => new Intl.NumberFormat().format(Number(value) || 0);
function duration(seconds, text) {
  const mins = Math.floor((Number(seconds) || 0) / 60);
  const hours = Math.floor(mins / 60);
  return hours ? `${hours}${text.progressHourShort} ${mins % 60}${text.progressMinuteShort}` : `${mins}${text.progressMinuteShort}`;
}
function labelForStatus(status, text) {
  return ({ strong: text.progressStatusStrong, average: text.progressStatusAverage, needs_improvement: text.progressStatusImprove, insufficient_data: text.progressStatusInsufficient })[status] || text.progressStatusInsufficient;
}
function TrendChart({ items, text }) {
  if (!items.length) return <p className="progress-empty-inline">{text.progressEmptyTrend}</p>;
  const width = 640; const height = 190; const pad = 24;
  const point = (index, value) => `${pad + (items.length === 1 ? (width - pad * 2) / 2 : index * (width - pad * 2) / (items.length - 1))},${height - pad - Math.max(0, Math.min(100, value)) * (height - pad * 2) / 100}`;
  const score = items.map((item, index) => point(index, item.scorePercent)).join(' ');
  const accuracy = items.map((item, index) => point(index, item.accuracy)).join(' ');
  return <div className="progress-chart-wrap"><svg className="progress-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={text.progressTrendChartLabel}>
    {[0, 25, 50, 75, 100].map((tick) => { const y = height - pad - tick * (height - pad * 2) / 100; return <g key={tick}><line x1={pad} x2={width - pad} y1={y} y2={y} className="progress-chart-grid"/><text x="2" y={y + 4} className="progress-chart-tick">{tick}</text></g>; })}
    <polyline points={score} className="progress-chart-score"/><polyline points={accuracy} className="progress-chart-accuracy"/>
    {items.map((item, index) => <g key={item.id}><circle cx={point(index, item.scorePercent).split(',')[0]} cy={point(index, item.scorePercent).split(',')[1]} r="3.5" className="progress-score-dot"><title>{item.setTitle}: {item.scorePercent}%</title></circle><circle cx={point(index, item.accuracy).split(',')[0]} cy={point(index, item.accuracy).split(',')[1]} r="3.5" className="progress-accuracy-dot"><title>{item.setTitle}: {item.accuracy}%</title></circle></g>)}
  </svg><div className="progress-chart-legend"><span><i className="progress-score-dot"/>{text.progressTrendScore}</span><span><i className="progress-accuracy-dot"/>{text.progressTrendAccuracy}</span></div><p className="progress-chart-summary">{text.progressChartSummary(items.length)}</p></div>;
}
function subjectLinks(subject, syllabus, resources) {
  const needle = subject.subject.toLocaleLowerCase();
  const syllabusItem = syllabus.find((item) => (item.subjects || []).some((entry) => String(entry.title || '').toLocaleLowerCase() === needle) && (item.documentUrl || item.officialPdfUrl));
  const resourceItem = resources.find((item) => `${item.title || ''} ${item.description || ''}`.toLocaleLowerCase().includes(needle) && (item.documentUrl || item.sourceUrl));
  return { syllabus: syllabusItem, resource: resourceItem };
}
function Recommendation({ item, text, syllabus, resources, topic }) {
  const links = subjectLinks(item, syllabus, resources);
  const reason = topic ? text.progressReasonTopic(item.topic, item.accuracy, item.questionsAttempted) : text.progressReasonSubject(item.subject, item.accuracy, item.examsAttempted);
  return <article className="progress-recommendation"><div><span className="content-badge">{item.subject}{topic ? ` · ${item.topic}` : ''}</span><p>{reason}</p><div className="progress-recommendation-links">{links.syllabus && <a href={links.syllabus.documentUrl || links.syllabus.officialPdfUrl} target="_blank" rel="noreferrer">{text.progressViewSyllabus}</a>}{links.resource && <a href={links.resource.documentUrl || links.resource.sourceUrl} target="_blank" rel="noreferrer">{text.progressViewResource}</a>}{!links.syllabus && !links.resource && <small>{text.progressNoMatch}</small>}</div></div><strong>{item.accuracy}%</strong></article>;
}

export default function ProgressPage({ text, language }) {
  const [data, setData] = useState(null); const [syllabus, setSyllabus] = useState([]); const [resources, setResources] = useState([]); const [state, setState] = useState('loading');
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const participantId = getExamParticipantId();
        const [progressResponse, optionalContent] = await Promise.all([publicApi.examProgress(participantId), Promise.allSettled([publicApi.syllabus({ limit: 100 }), publicApi.resources({ limit: 100 })])]);
        if (active) { setData(progressResponse.data); setSyllabus(optionalContent[0].status === 'fulfilled' ? optionalContent[0].value.data.items || [] : []); setResources(optionalContent[1].status === 'fulfilled' ? optionalContent[1].value.data.items || [] : []); setState('ready'); }
      } catch { if (active) setState('error'); }
    })();
    return () => { active = false; };
  }, []);
  const recommendationItems = useMemo(() => data ? [...data.subjects.filter((item) => item.performanceStatus === 'needs_improvement').map((item) => ({ ...item, kind: 'subject' })), ...data.topics.filter((item) => item.performanceStatus === 'needs_improvement').map((item) => ({ ...item, kind: 'topic' }))].slice(0, 8) : [], [data]);
  if (state === 'loading') return <main className="wrap content-flow"><StatePanel status="loading" text={text}/></main>;
  if (state === 'error' || !data) return <main className="wrap content-flow"><StatePanel status="error" text={text} body={text.examHistoryError} onRetry={() => window.location.reload()}/></main>;
  const summary = data.summary;
  const metrics = [[text.progressTotalExams, summary.totalExams], [text.progressAverageMarks, summary.averageMarks], [text.progressAverageAccuracy, `${summary.averageAccuracy}%`], [text.progressHighestScore, summary.highestScore], [text.progressQuestionsAttempted, summary.totalQuestionsAttempted], [text.progressTimeSpent, duration(summary.totalTimeSeconds, text)]];
  return <main className="wrap content-flow progress-page">
    <PageHeading eyebrow={text.progressEyebrow} title={text.progressTitle} description={text.progressDescription} action={<Link className="secondary-button" to="/practice/history">{text.examHistoryTitle}</Link>}/>
    <p className="progress-privacy-note">{text.progressPrivacy}</p>
    {!summary.totalExams ? <StatePanel text={text} title={text.progressNoData} body={text.progressNoDataBody}/> : <>
      <section className="progress-summary-grid" aria-label={text.progressTitle}>{metrics.map(([label, value]) => <article key={label}><span>{label}</span><strong>{number(value)}</strong></article>)}</section>
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressRecent}</span><h2>{text.progressTrend}</h2></div></div><TrendChart items={data.trend || []} text={text}/></section>
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressDistribution}</span><h2>{text.progressDistribution}</h2></div><span>{number(summary.totalCorrect + summary.totalIncorrect + summary.totalUnanswered)} {text.progressQuestions}</span></div><div className="progress-distribution" role="img" aria-label={text.progressDistributionChartLabel}>{[['correct', summary.totalCorrect, '#3d8a5c'], ['incorrect', summary.totalIncorrect, '#c45858'], ['unanswered', summary.totalUnanswered, '#aab4c2']].map(([key, value, color]) => <span key={key} style={{ width: `${(value / Math.max(1, summary.totalCorrect + summary.totalIncorrect + summary.totalUnanswered)) * 100}%`, background: color }} title={`${text[`progress${key[0].toUpperCase()}${key.slice(1)}`]}: ${value}`}/>)}</div><div className="progress-distribution-legend">{[['correct', summary.totalCorrect], ['incorrect', summary.totalIncorrect], ['unanswered', summary.totalUnanswered]].map(([key, value]) => <span key={key}>{text[`progress${key[0].toUpperCase()}${key.slice(1)}`]} <strong>{number(value)}</strong></span>)}</div></section>
      {data.bestSubject && <section className="progress-best"><span>{text.progressBestSubject}</span><strong>{data.bestSubject}</strong></section>}
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressSubjects}</span><h2>{text.progressSubjects}</h2></div></div><p className="progress-rule">{text.progressMinimumRule}</p><div className="progress-card-grid">{data.subjects.map((item) => <article className="progress-performance-card" key={item.subject}><div className="progress-card-title"><h3>{item.subject}</h3><span className={`progress-status status-${item.performanceStatus}`}>{labelForStatus(item.performanceStatus, text)}</span></div><p>{number(item.questionsAttempted)} {text.progressQuestionsAttempted.toLocaleLowerCase()} · {number(item.examsAttempted)} {text.progressSubjectExamCount.toLocaleLowerCase()}</p><div className="progress-meter"><span style={{ width: `${item.accuracy}%` }}/></div><div className="progress-card-numbers"><span>{text.progressCorrect} <b>{item.correct}</b></span><span>{text.progressIncorrect} <b>{item.incorrect}</b></span><span>{text.progressUnanswered} <b>{item.unanswered}</b></span></div><strong className="progress-accuracy">{item.accuracy}% <small>{text.examAccuracy}</small></strong></article>)}</div></section>
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressTopics}</span><h2>{text.progressTopics}</h2></div></div><div className="progress-topic-list">{data.topics.map((item) => <article key={`${item.subject}-${item.topic}`}><div><strong>{item.topic}</strong><span>{item.subject} · {item.questionsAttempted} {text.progressTopicAttempts.toLocaleLowerCase()}</span></div><span className={`progress-status status-${item.performanceStatus}`}>{labelForStatus(item.performanceStatus, text)}</span><strong>{item.accuracy}%</strong></article>)}</div></section>
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressRecommendations}</span><h2>{text.progressRecommendations}</h2></div></div>{recommendationItems.length ? <div className="progress-recommendations">{recommendationItems.map((item) => <Recommendation key={`${item.kind}-${item.subject}-${item.topic || ''}`} item={item} text={text} syllabus={syllabus} resources={resources} topic={item.kind === 'topic'}/>)}</div> : <p className="progress-empty-inline">{text.progressNoRecommendations}</p>}</section>
      <section className="progress-panel"><div className="progress-section-heading"><div><span className="section-kicker">{text.progressRecent}</span><h2>{text.examHistoryTitle}</h2></div><Link className="text-button" to="/practice/history">{text.examHistoryTitle}</Link></div><div className="progress-table-wrap"><table className="progress-table"><thead><tr><th>{text.progressHistoryName}</th><th>{text.progressDate}</th><th>{text.progressScore}</th><th>{text.progressTrendAccuracy}</th><th>{text.progressTime}</th><th>{text.progressReview}</th></tr></thead><tbody>{data.recentAttempts.map((item) => <tr key={item.id}><td><strong>{item.setTitle}</strong><small>{item.exam} · {item.stage}</small></td><td>{new Date(item.submittedAt).toLocaleDateString(language === 'mr' ? 'mr-IN' : 'en-IN')}</td><td>{item.marks} / {item.maxMarks}</td><td>{item.accuracy}%</td><td>{duration(item.timeTakenSeconds, text)}</td><td><Link to={`/practice/history/${item.id}`}>{text.progressReview}</Link></td></tr>)}</tbody></table></div></section>
    </>}
  </main>;
}

export function ExamHistoryDetailPage({ text }) {
  const { attemptId = '' } = useParams(); const [exam, setExam] = useState(null); const [error, setError] = useState(false);
  useEffect(() => { let active = true; try { publicApi.examResult(attemptId, getExamParticipantId()).then(({ data }) => { if (active) setExam(data.exam); }).catch(() => { if (active) setError(true); }); } catch { setError(true); } return () => { active = false; }; }, [attemptId]);
  if (error) return <main className="wrap content-flow"><StatePanel status="error" text={text} body={text.progressReviewError}/><Link className="secondary-button" to="/progress">{text.progressBack}</Link></main>;
  if (!exam) return <main className="wrap content-flow"><StatePanel status="loading" text={text}/></main>;
  return <><ExamResult exam={exam} text={text}/><div className="wrap"><Link className="secondary-button" to="/progress">{text.progressBack}</Link></div></>;
}
