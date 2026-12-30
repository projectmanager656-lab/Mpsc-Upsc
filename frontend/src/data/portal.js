export const VERIFIED_ON = '2026-12-26';

export const officialSources = {
  mpsc: {
    name: 'Maharashtra Public Service Commission',
    shortName: 'MPSC official website',
    url: 'https://mpsc.gov.in/',
    verifiedOn: VERIFIED_ON,
  },
  upsc: {
    name: 'Union Public Service Commission',
    shortName: 'UPSC official website',
    url: 'https://www.upsc.gov.in/',
    verifiedOn: VERIFIED_ON,
  },
  constitution: {
    name: 'Constitution of India — Legislative Department, Government of India',
    shortName: 'Government of India Constitution text',
    url: 'https://www.legislative.gov.in/static/uploads/2025/08/b9a933fb88c0a5afba254256bc55a3f0.pdf',
    verifiedOn: VERIFIED_ON,
  },
};

export const sectionPages = [
  { id: 'mpsc', path: '/exams/mpsc', titleKey: 'mpscTitle', descriptionKey: 'mpscDescription', sourceIds: ['mpsc'], filters: ['exam', 'year', 'stage', 'subject', 'language', 'paper'] },
  { id: 'upsc', path: '/exams/upsc', titleKey: 'upscTitle', descriptionKey: 'upscDescription', sourceIds: ['upsc'], filters: ['exam', 'year', 'stage', 'subject', 'language', 'paper'] },
  { id: 'papers', path: '/previous-papers', titleKey: 'papersTitle', descriptionKey: 'papersDescription', sourceIds: ['mpsc', 'upsc'], filters: ['exam', 'year', 'stage', 'subject', 'language', 'paper'] },
  { id: 'answer-keys', path: '/answer-keys', titleKey: 'answerKeysTitle', descriptionKey: 'answerKeysDescription', sourceIds: ['mpsc', 'upsc'], filters: ['exam', 'year', 'stage', 'subject', 'language', 'paper'] },
  { id: 'syllabus', path: '/syllabus', titleKey: 'syllabusTitle', descriptionKey: 'syllabusDescription', sourceIds: ['mpsc', 'upsc'], filters: ['exam', 'subject', 'language'] },
  { id: 'current-affairs', path: '/current-affairs', titleKey: 'currentAffairsTitle', descriptionKey: 'currentAffairsDescription', sourceIds: [], filters: ['exam', 'year', 'subject', 'language'] },
  { id: 'resources', path: '/resources', titleKey: 'resourcesTitle', descriptionKey: 'resourcesDescription', sourceIds: ['mpsc', 'upsc'], filters: ['exam', 'subject', 'language'] },
];

export const practiceQuestions = [
  {
    id: 'constitution-part-three', exam: 'both', stage: 'practice', subject: 'polity', language: 'bilingual', paper: 'practice',
    setIds: ['constitution-basics', 'rights-and-remedies'],
    prompt: { en: 'Which Part of the Constitution of India contains the Fundamental Rights?', mr: 'भारताच्या संविधानातील कोणत्या भागात मूलभूत अधिकारांचा समावेश आहे?' },
    choices: [
      { en: 'Part II', mr: 'भाग II' }, { en: 'Part III', mr: 'भाग III' }, { en: 'Part IV', mr: 'भाग IV' }, { en: 'Part IVA', mr: 'भाग IVA' },
    ], answer: 1,
    explanation: { en: 'The Fundamental Rights are set out in Part III of the Constitution.', mr: 'संविधानातील भाग III मध्ये मूलभूत अधिकार दिले आहेत.' },
  },
  {
    id: 'article-32-remedies', exam: 'both', stage: 'practice', subject: 'polity', language: 'bilingual', paper: 'practice',
    setIds: ['constitution-basics', 'rights-and-remedies'],
    prompt: { en: 'Which article provides the right to move the Supreme Court for enforcement of Fundamental Rights?', mr: 'मूलभूत अधिकारांच्या अंमलबजावणीसाठी सर्वोच्च न्यायालयात जाण्याचा अधिकार कोणत्या अनुच्छेदात आहे?' },
    choices: [
      { en: 'Article 19', mr: 'अनुच्छेद 19' }, { en: 'Article 21', mr: 'अनुच्छेद 21' }, { en: 'Article 32', mr: 'अनुच्छेद 32' }, { en: 'Article 44', mr: 'अनुच्छेद 44' },
    ], answer: 2,
    explanation: { en: 'Article 32 provides remedies for enforcement of the rights conferred by Part III.', mr: 'अनुच्छेद 32 भाग III मधील अधिकारांच्या अंमलबजावणीसाठी उपाय देतो.' },
  },
  {
    id: 'parliament-article-79', exam: 'both', stage: 'practice', subject: 'polity', language: 'bilingual', paper: 'practice',
    setIds: ['constitution-basics', 'parliament-basics'],
    prompt: { en: 'Under Article 79, which bodies together constitute the Parliament of India?', mr: 'अनुच्छेद 79 नुसार भारताची संसद कोणत्या घटकांनी बनते?' },
    choices: [
      { en: 'The President, the Council of States and the House of the People', mr: 'राष्ट्रपती, राज्यसभा आणि लोकसभा' },
      { en: 'The Prime Minister and the two Houses', mr: 'पंतप्रधान आणि दोन्ही सभागृहे' },
      { en: 'The Supreme Court and the two Houses', mr: 'सर्वोच्च न्यायालय आणि दोन्ही सभागृहे' },
      { en: 'The President and the Supreme Court', mr: 'राष्ट्रपती आणि सर्वोच्च न्यायालय' },
    ], answer: 0,
    explanation: { en: 'Article 79 states that Parliament consists of the President and two Houses: the Council of States and the House of the People.', mr: 'अनुच्छेद 79 नुसार संसदेत राष्ट्रपती आणि दोन सभागृहे—राज्यसभा व लोकसभा—यांचा समावेश होतो.' },
  },
  {
    id: 'rajya-sabha-continuity', exam: 'both', stage: 'practice', subject: 'polity', language: 'bilingual', paper: 'practice',
    setIds: ['parliament-basics'],
    prompt: { en: 'Which statement about the Council of States (Rajya Sabha) is correct?', mr: 'राज्यसभेबाबत कोणते विधान योग्य आहे?' },
    choices: [
      { en: 'It is dissolved every five years.', mr: 'ती दर पाच वर्षांनी विसर्जित होते.' },
      { en: 'It is a permanent House and is not subject to dissolution.', mr: 'ती कायमस्वरूपी सभागृह आहे आणि विसर्जित होत नाही.' },
      { en: 'Its members are all elected directly by citizens.', mr: 'तिचे सर्व सदस्य नागरिकांकडून थेट निवडले जातात.' },
      { en: 'It can meet only when the House of the People is sitting.', mr: 'लोकसभेचे अधिवेशन सुरू असेल तेव्हाच ती बैठक घेऊ शकते.' },
    ], answer: 1,
    explanation: { en: 'The Constitution provides that the Council of States is not subject to dissolution; one-third of its members retire every second year.', mr: 'संविधानानुसार राज्यसभा विसर्जित होत नाही; तिचे एक-तृतीयांश सदस्य दर दुसऱ्या वर्षी निवृत्त होतात.' },
  },
];

export const practiceSets = [
  { id: 'constitution-basics', titleKey: 'setConstitution', descriptionKey: 'setConstitutionDescription', questionIds: ['constitution-part-three', 'article-32-remedies', 'parliament-article-79'], subject: 'polity' },
  { id: 'rights-and-remedies', titleKey: 'setRights', descriptionKey: 'setRightsDescription', questionIds: ['constitution-part-three', 'article-32-remedies'], subject: 'polity' },
  { id: 'parliament-basics', titleKey: 'setParliament', descriptionKey: 'setParliamentDescription', questionIds: ['parliament-article-79', 'rajya-sabha-continuity'], subject: 'polity' },
];

export const filterOptions = {
  exam: ['mpsc', 'upsc'],
  year: ['2026', '2025', '2024', '2023', '2022', '2021'],
  stage: ['prelims', 'mains', 'interview', 'practice'],
  subject: ['polity', 'history', 'geography', 'economy', 'environment', 'science', 'current-affairs'],
  language: ['english', 'marathi', 'bilingual'],
  paper: ['paper-i', 'paper-ii', 'gs-i', 'gs-ii', 'gs-iii', 'gs-iv', 'practice'],
};

