import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { publicApi } from '../api/client.js';
import { getExamParticipantId } from '../data/examIdentity.js';
import { PageHeading, StatePanel } from '../components/PortalComponents.jsx';

export default function ExamHistoryPage({ text }) {
  const [items, setItems] = useState([]); const [state, setState] = useState('loading');
  useEffect(() => { let active = true; try { publicApi.examHistory(getExamParticipantId()).then(({ data }) => { if (active) { setItems(data.items || []); setState('ready'); } }).catch(() => { if (active) setState('error'); }); } catch { setState('error'); } return () => { active = false; }; }, []);
  return <main className="wrap content-flow"><PageHeading eyebrow={text.examHistoryLocal} title={text.examHistoryTitle} description={text.examHistoryPrivacy}/>{state === 'loading' ? <StatePanel status="loading" text={text}/> : state === 'error' ? <StatePanel status="error" text={text} body={text.examHistoryError}/> : items.length ? <div className="exam-history-list">{items.map((item) => <article className="exam-history-card" key={item.id}><div><span className="content-badge">{item.exam} · {item.stage} · {item.status === 'expired' ? text.examExpired : text.examSubmitted}</span><h2>{item.setTitle}</h2><small>{new Date(item.submittedAt).toLocaleString()}</small></div><div className="exam-history-score"><strong>{item.result.marks} / {item.result.maxMarks}</strong><span>{item.result.accuracy}% {text.examAccuracy}</span></div><div className="exam-history-meta"><span>{item.result.correct} {text.examCorrect.toLowerCase()}</span><span>{item.result.incorrect} {text.examIncorrect.toLowerCase()}</span><span>{item.result.unanswered} {text.examUnansweredLabel.toLowerCase()}</span><Link className="text-button" to={`/practice/history/${item.id}`}>{text.examViewHistory}</Link></div></article>)}</div> : <StatePanel text={text} title={text.examHistoryEmpty} body={text.examHistoryEmptyBody}/>}<Link className="secondary-button" to="/practice/sets">{text.backToPracticeSets}</Link></main>;
}
