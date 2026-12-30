import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { PageLayout } from './components/SiteLayout.jsx';
import { sectionPages } from './data/portal.js';
import { translations } from './data/translations.js';
import { useSavedItems } from './hooks/useSavedItems.js';
import AdminPage from './pages/AdminPage.jsx';
import MockExamPage from './pages/MockExamPage.jsx';
import ExamHistoryPage from './pages/ExamHistoryPage.jsx';
import ProgressPage, { ExamHistoryDetailPage } from './pages/ProgressPage.jsx';
import {
  AboutPage, HomePage, NotFoundPage, PracticeMcqsPage,
  PracticeSetsPage, SavedPage, SectionPage, SearchPage,
} from './pages/StudentPages.jsx';

function readLanguage() {
  try {
    return window.localStorage.getItem('aasha-study-hub:language') === 'mr' ? 'mr' : 'en';
  } catch {
    return 'en';
  }
}

export default function App() {
  const [language, setLanguage] = useState(readLanguage);
  const saved = useSavedItems();
  const text = translations[language];
  const location = useLocation();

  useEffect(() => {
    try {
      window.localStorage.setItem('aasha-study-hub:language', language);
    } catch {
      // Language switching remains available when storage is disabled.
    }
  }, [language]);

  useEffect(() => {
    document.documentElement.lang = language === 'mr' ? 'mr' : 'en';
  }, [language]);

  const routes = <Routes>
      <Route path="/" element={<HomePage text={text} language={language} saved={saved} />} />
      {sectionPages.map((page) => <Route key={page.path} path={page.path} element={<SectionPage page={page} text={text} saved={saved} />} />)}
      <Route path="/practice/mcqs" element={<PracticeMcqsPage text={text} language={language} saved={saved} />} />
      <Route path="/practice/sets" element={<PracticeSetsPage text={text} saved={saved} />} />
      <Route path="/practice/exam/:token" element={<MockExamPage text={text} />} />
      <Route path="/practice/history" element={<ExamHistoryPage text={text} />} />
      <Route path="/practice/history/:attemptId" element={<ExamHistoryDetailPage text={text} />} />
      <Route path="/progress" element={<ProgressPage text={text} language={language} />} />
      <Route path="/search" element={<SearchPage text={text} language={language} saved={saved} />} />
      <Route path="/saved" element={<SavedPage text={text} language={language} saved={saved} />} />
      <Route path="/about" element={<AboutPage text={text} />} />
      <Route path="/admin" element={<AdminPage text={text} language={language} setLanguage={setLanguage} />} />
      <Route path="*" element={<NotFoundPage text={text} />} />
    </Routes>;
  return location.pathname === '/admin' ? routes : <PageLayout language={language} setLanguage={setLanguage} text={text} savedCount={saved.items.length}>{routes}</PageLayout>;
}

