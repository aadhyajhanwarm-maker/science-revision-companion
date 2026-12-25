(function () {
  'use strict';

  const QUESTIONS_PER_TYPE = 10;
  const QUESTION_TYPES = [
    { id: 'mcq', label: 'Multiple choice' },
    { id: 'trueFalse', label: 'True or False' },
    { id: 'oneWord', label: 'One-word answer' },
    { id: 'fillBlank', label: 'Fill in the blank' },
    { id: 'assertionReason', label: 'Assertion and Reason' }
  ];
  const PAPER_SIZE = QUESTIONS_PER_TYPE * QUESTION_TYPES.length;
  const DURATION_SECONDS = 30 * 60;
  const SESSION_KEY = 'fieldnotes.practice.session.v2';
  const USED_KEY = 'fieldnotes.practice.used.v2';
  const RESULTS_KEY = 'fieldnotes.practice.results.v1';
  const LETTERS = ['A', 'B', 'C', 'D'];
  const ASSERTION_REASON_OPTIONS = [
    'Both A and R are true, and R correctly explains A.',
    'Both A and R are true, but R does not explain A.',
    'A is true, but R is false.',
    'A is false, but R is true.'
  ];
  const studentView = document.getElementById('student-view');
  const studentForm = document.getElementById('student-form');
  const studentNameInput = document.getElementById('student-name');
  const studentClassInput = document.getElementById('student-class');
  const timerWrap = document.getElementById('timer-wrap');
  const timerDisplay = document.getElementById('exam-timer');
  const quizView = document.getElementById('quiz-view');
  const resultsView = document.getElementById('results-view');
  const exportResultsButton = document.getElementById('export-results-button');
  const questionContent = document.getElementById('question-content');
  const questionGrid = document.getElementById('question-grid');
  const chapterList = document.getElementById('chapter-list');
  const typeList = document.getElementById('type-list');
  const nextButton = document.getElementById('next-button');
  const skipButton = document.getElementById('skip-button');
  const finishButton = document.getElementById('finish-button');
  let timerInterval = null;
  let session = loadSession();

  function readJson(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function createSessionId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function loadSession() {
    const saved = readJson(SESSION_KEY, null);
    if (saved && Array.isArray(saved.questions) && saved.questions.length === PAPER_SIZE && Array.isArray(saved.answers) && Array.isArray(saved.skipped)) {
      if (!saved.id) saved.id = createSessionId();
      saved.studentName = typeof saved.studentName === 'string' ? saved.studentName : '';
      saved.className = typeof saved.className === 'string' ? saved.className : '';
      saved.reviewMode = saved.reviewMode === true;
      if (saved.status === 'active' && !saved.reviewMode && saved.studentName && saved.className && !Number.isFinite(saved.startedAt)) {
        saved.startedAt = Date.now();
      }
      return saved;
    }
    return makeSession(readJson(USED_KEY, {}), []);
  }

  function readResults() {
    const results = readJson(RESULTS_KEY, []);
    return Array.isArray(results) ? results : [];
  }

  function shuffled(items) {
    const copy = items.slice();
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  function makeSession(usedByChapter, previousQuestions) {
    const used = JSON.parse(JSON.stringify(usedByChapter || {}));
    const chosen = [];
    const bank = buildQuestionBank();

    QUESTION_TYPES.forEach((type) => {
      const previousIds = previousQuestions.filter((question) => question.type === type.id).map((question) => question.id);
      let alreadyUsed = Array.isArray(used[type.id]) ? used[type.id] : [];
      let available = bank[type.id].filter((question) => !alreadyUsed.includes(question.id) && !previousIds.includes(question.id));

      if (available.length < QUESTIONS_PER_TYPE) {
        alreadyUsed = previousIds.slice();
        available = bank[type.id].filter((question) => !previousIds.includes(question.id));
      }

      const selection = shuffled(available).slice(0, QUESTIONS_PER_TYPE).map((question) => {
        const prepared = { ...question };
        if (prepared.options) {
          const options = shuffled(prepared.options.map((text, index) => ({ text, correct: index === prepared.correct })));
          prepared.options = options.map((option) => option.text);
          prepared.correct = options.findIndex((option) => option.correct);
        }
        return prepared;
      });
      used[type.id] = Array.from(new Set(alreadyUsed.concat(selection.map((question) => question.id))));
      chosen.push(...selection);
    });

    return {
      id: createSessionId(),
      questions: shuffled(chosen),
      answers: Array(PAPER_SIZE).fill(null),
      skipped: Array(PAPER_SIZE).fill(false),
      currentIndex: 0,
      status: 'active',
      studentName: '',
      className: '',
      startedAt: null,
      reviewMode: false
    };
  }

  function buildQuestionBank() {
    const chapters = new Map(window.CHAPTERS.map((chapter) => [chapter.id, chapter]));
    const bank = { mcq: [], trueFalse: [], oneWord: [], fillBlank: [], assertionReason: [] };

    window.CHAPTERS.forEach((chapter) => {
      chapter.questions.forEach((question) => bank.mcq.push({
        ...question,
        type: 'mcq',
        typeLabel: 'Multiple choice',
        chapterId: chapter.id,
        chapterTitle: chapter.title,
        chapterNumber: chapter.number
      }));
    });

    window.EXTRA_QUESTION_BANK.trueFalse.forEach(([id, chapterId, prompt, answer, explanation]) => {
      const chapter = chapters.get(chapterId);
      bank.trueFalse.push({ id, type: 'trueFalse', typeLabel: 'True or False', chapterId, chapterTitle: chapter.title, chapterNumber: chapter.number, prompt, options: ['True', 'False'], correct: answer ? 0 : 1, explanation });
    });
    window.EXTRA_QUESTION_BANK.oneWord.forEach(([id, chapterId, prompt, acceptedAnswers, explanation]) => {
      const chapter = chapters.get(chapterId);
      bank.oneWord.push({ id, type: 'oneWord', typeLabel: 'One-word answer', chapterId, chapterTitle: chapter.title, chapterNumber: chapter.number, prompt, acceptedAnswers, correctAnswer: acceptedAnswers[0], explanation });
    });
    window.EXTRA_QUESTION_BANK.fillBlank.forEach(([id, chapterId, prompt, acceptedAnswers, explanation]) => {
      const chapter = chapters.get(chapterId);
      bank.fillBlank.push({ id, type: 'fillBlank', typeLabel: 'Fill in the blank', chapterId, chapterTitle: chapter.title, chapterNumber: chapter.number, prompt, acceptedAnswers, correctAnswer: acceptedAnswers[0], explanation });
    });
    window.EXTRA_QUESTION_BANK.assertionReason.forEach(([id, chapterId, assertion, reason, correct, explanation]) => {
      const chapter = chapters.get(chapterId);
      bank.assertionReason.push({ id, type: 'assertionReason', typeLabel: 'Assertion and Reason', chapterId, chapterTitle: chapter.title, chapterNumber: chapter.number, prompt: 'Choose the correct relationship between the Assertion (A) and Reason (R).', assertion, reason, options: ASSERTION_REASON_OPTIONS, correct, explanation });
    });

    return bank;
  }

  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (error) {
      document.querySelector('.save-note').textContent = 'Progress will last only while this page stays open.';
    }
  }

  function answeredCount() {
    return session.answers.filter((answer) => answer !== null).length;
  }

  function isCorrectAnswer(question, answer) {
    if (answer === null || answer === undefined) return false;
    if (question.type === 'oneWord' || question.type === 'fillBlank') {
      const normalize = (value) => String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      return question.acceptedAnswers.some((accepted) => normalize(accepted) === normalize(answer));
    }
    return Number(answer) === question.correct;
  }

  function correctAnswerText(question) {
    if (question.type === 'oneWord' || question.type === 'fillBlank') return question.correctAnswer;
    return question.options[question.correct];
  }

  function skippedCount() {
    return session.skipped.filter((wasSkipped, index) => wasSkipped && session.answers[index] === null).length;
  }

  function isReadyToFinish() {
    return session.answers.every((answer, index) => answer !== null || session.skipped[index]);
  }

  function nextUnanswered(fromIndex, includeSkipped) {
    for (let offset = 1; offset <= PAPER_SIZE; offset += 1) {
      const index = (fromIndex + offset) % PAPER_SIZE;
      if (session.answers[index] !== null) continue;
      if (includeSkipped || !session.skipped[index]) return index;
    }
    return -1;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  }

  function renderProgress() {
    const count = answeredCount();
    const fill = document.getElementById('progress-fill');
    const track = document.getElementById('progress-track');
    fill.style.width = `${(count / PAPER_SIZE) * 100}%`;
    track.setAttribute('aria-valuenow', String(count));
    document.getElementById('progress-label').textContent = `${count} of ${PAPER_SIZE} answered`;
    document.getElementById('skipped-label').textContent = `${skippedCount()} skipped`;
    document.getElementById('navigator-count').textContent = `${String(session.currentIndex + 1).padStart(2, '0')} / ${PAPER_SIZE}`;
  }

  function renderQuestion() {
    const question = session.questions[session.currentIndex];
    const selected = session.answers[session.currentIndex];
    const isChoiceQuestion = Array.isArray(question.options);
    let responseMarkup = '';
    if (isChoiceQuestion) {
      const options = question.options.map((option, index) => {
        const correct = selected !== null && index === question.correct;
        const wrong = selected !== null && Number(selected) === index && index !== question.correct;
        const mark = correct ? '&#10003;' : wrong ? '&#10007;' : '';
        const classes = ['answer-option', correct ? 'is-correct' : '', wrong ? 'is-wrong' : ''].filter(Boolean).join(' ');
        const letter = question.type === 'trueFalse' ? '' : `<span class="answer-letter">${LETTERS[index] || String(index + 1)}</span>`;
        return `<button class="${classes}" type="button" data-answer="${index}" ${selected !== null ? 'disabled' : ''} aria-pressed="${Number(selected) === index}">
          ${letter}<span class="answer-text">${escapeHtml(option)}</span><span class="answer-mark" aria-hidden="true">${mark}</span>
        </button>`;
      }).join('');
      responseMarkup = `<div class="answer-list" role="group" aria-label="${escapeHtml(question.typeLabel)}">${options}</div>`;
    } else {
      responseMarkup = `<div class="short-answer-row"><input id="short-answer-input" type="text" maxlength="100" autocomplete="off" placeholder="${question.type === 'fillBlank' ? 'Type the missing word' : 'Type your answer'}" value="${selected === null ? '' : escapeHtml(selected)}" ${selected !== null ? 'disabled' : ''} aria-label="${escapeHtml(question.typeLabel)}"><button class="primary-button check-answer-button" type="button" ${selected !== null ? 'disabled' : ''}>Check answer</button></div>`;
    }

    const correct = selected === null ? false : isCorrectAnswer(question, selected);
    const correction = isChoiceQuestion ? correctAnswerText(question) : question.correctAnswer;
    const feedback = selected === null ? '' : `<div class="feedback ${correct ? '' : 'is-wrong'}"><strong>${correct ? 'That is right.' : `Correct answer: ${escapeHtml(correction)}.`}</strong>${escapeHtml(question.explanation)}</div>`;
    const statements = question.type === 'assertionReason'
      ? `<div class="assertion-reason"><p><strong>Assertion (A)</strong>${escapeHtml(question.assertion)}</p><p><strong>Reason (R)</strong>${escapeHtml(question.reason)}</p></div>`
      : '';

    questionContent.innerHTML = `<div class="question-topline"><span class="chapter-kicker">CHAPTER ${question.chapterNumber} / ${escapeHtml(question.chapterTitle)}</span><span class="question-index">${escapeHtml(question.typeLabel.toUpperCase())} / ${String(session.currentIndex + 1).padStart(2, '0')} OF ${PAPER_SIZE}</span></div>
      <h2 class="question-title">${escapeHtml(question.prompt)}</h2>${statements}${responseMarkup}${feedback}`;

    skipButton.disabled = selected !== null;
    nextButton.disabled = selected === null;
    nextButton.textContent = selected === null ? 'Select an answer' : answeredCount() === PAPER_SIZE ? 'See results' : 'Next question';
    nextButton.insertAdjacentHTML('beforeend', ' <span aria-hidden="true">&#8594;</span>');
    finishButton.disabled = !isReadyToFinish();
    document.getElementById('finish-hint').textContent = isReadyToFinish()
      ? `${skippedCount()} skipped question${skippedCount() === 1 ? '' : 's'} can still be reviewed from the paper map.`
      : 'Answer or skip every question to finish the paper.';
  }

  function renderQuestionGrid() {
    questionGrid.innerHTML = session.questions.map((question, index) => {
      const current = index === session.currentIndex;
      const answered = session.answers[index] !== null;
      const skipped = session.skipped[index] && !answered;
      const classes = ['question-chip', current ? 'is-current' : '', answered ? 'is-answered' : '', skipped ? 'is-skipped' : ''].filter(Boolean).join(' ');
      return `<button class="${classes}" type="button" data-question="${index}" aria-label="Question ${index + 1}, ${escapeHtml(question.typeLabel)}${answered ? ', answered' : skipped ? ', skipped' : ''}" aria-current="${current ? 'step' : 'false'}">${String(index + 1).padStart(2, '0')}</button>`;
    }).join('');
  }

  function renderChapterList() {
    chapterList.innerHTML = window.CHAPTERS.map((chapter) => {
      const count = session.questions.filter((question) => question.chapterId === chapter.id).length;
      return `<li><span class="chapter-number">${chapter.number}</span><span>${escapeHtml(chapter.shortTitle)}</span><span class="chapter-amount">${count} Q</span></li>`;
    }).join('');
  }

  function renderTypeList() {
    typeList.innerHTML = QUESTION_TYPES.map((type) => {
      const count = session.questions.filter((question) => question.type === type.id).length;
      return `<li><span class="chapter-number">${String(count).padStart(2, '0')}</span><span>${escapeHtml(type.label)}</span><span class="chapter-amount">${count} Q</span></li>`;
    }).join('');
  }

  function renderActive() {
    studentView.hidden = true;
    quizView.hidden = false;
    resultsView.hidden = true;
    renderProgress();
    renderQuestion();
    renderQuestionGrid();
    renderChapterList();
    renderTypeList();
    startTimer();
  }

  function renderStudentForm() {
    stopTimer();
    studentView.hidden = false;
    quizView.hidden = true;
    resultsView.hidden = true;
    studentNameInput.value = session.studentName;
    studentClassInput.value = session.className;
  }

  function stopTimer() {
    if (timerInterval !== null) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
    timerWrap.hidden = true;
    timerDisplay.classList.remove('is-low');
  }

  function updateTimer() {
    if (session.status !== 'active' || session.reviewMode || !Number.isFinite(session.startedAt)) {
      stopTimer();
      return;
    }
    const elapsedSeconds = Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000));
    const remainingSeconds = Math.max(0, DURATION_SECONDS - elapsedSeconds);
    const minutes = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
    const seconds = String(remainingSeconds % 60).padStart(2, '0');
    timerDisplay.textContent = `${minutes}:${seconds}`;
    timerDisplay.setAttribute('aria-label', `Time remaining ${minutes} minutes ${seconds} seconds`);
    timerDisplay.classList.toggle('is-low', remainingSeconds <= 5 * 60);
    timerWrap.hidden = false;
    if (remainingSeconds === 0) {
      stopTimer();
      finishPaper();
    }
  }

  function startTimer() {
    if (session.status !== 'active' || session.reviewMode || !Number.isFinite(session.startedAt)) {
      stopTimer();
      return;
    }
    updateTimer();
    if (session.status === 'active' && timerInterval === null) {
      timerInterval = window.setInterval(updateTimer, 1000);
    }
  }

  function scoreSession() {
    const correct = session.questions.reduce((total, question, index) => total + (isCorrectAnswer(question, session.answers[index]) ? 1 : 0), 0);
    const incorrect = session.questions.reduce((total, question, index) => (
      total + (session.answers[index] !== null && !isCorrectAnswer(question, session.answers[index]) ? 1 : 0)
    ), 0);
    const unanswered = session.answers.filter((answer) => answer === null).length;
    return {
      score: correct,
      correct,
      incorrect,
      unanswered,
      total: PAPER_SIZE,
      percentage: Math.round((correct / PAPER_SIZE) * 100)
    };
  }

  function saveCompletedResult() {
    const results = readResults();
    const result = {
      id: session.id,
      studentName: session.studentName,
      className: session.className,
      completedAt: new Date().toISOString(),
      ...scoreSession()
    };
    const existingIndex = results.findIndex((savedResult) => savedResult && savedResult.id === session.id);
    if (existingIndex >= 0) results[existingIndex] = result;
    else results.push(result);
    try {
      localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
    } catch (error) {
      throw new Error(`Could not save this result in the browser: ${error.message}`);
    }
  }

  function updateExportButton() {
    const count = readResults().length;
    exportResultsButton.hidden = count === 0;
    document.getElementById('results-count').textContent = String(count);
  }

  function finishPaper() {
    if (session.status !== 'complete') {
      try {
        saveCompletedResult();
      } catch (error) {
        window.alert(error.message);
        return;
      }
      session.status = 'complete';
      session.reviewMode = false;
      saveSession();
    }
    stopTimer();
    updateExportButton();
    renderResults();
  }

  async function exportResults() {
    const results = readResults();
    if (results.length === 0) {
      window.alert('There are no completed results to export yet.');
      return;
    }
    if (!window.ExcelJS) {
      window.alert('The Excel export library is missing. Keep the node_modules folder with this offline paper.');
      return;
    }

    const workbook = new window.ExcelJS.Workbook();
    workbook.creator = 'Science Practice Paper';
    const summary = workbook.addWorksheet('Results');
    summary.columns = [
      { header: 'Student', key: 'studentName', width: 26 },
      { header: 'Class', key: 'className', width: 18 },
      { header: 'Completed at', key: 'completedAt', width: 22, style: { numFmt: 'yyyy-mm-dd hh:mm' } },
      { header: 'Score', key: 'score', width: 10 },
      { header: 'Correct', key: 'correct', width: 10 },
      { header: 'Incorrect', key: 'incorrect', width: 10 },
      { header: 'Unanswered', key: 'unanswered', width: 13 },
      { header: 'Total', key: 'total', width: 10 },
      { header: 'Percentage', key: 'percentage', width: 14, style: { numFmt: '0%' } }
    ];
    results.forEach((result) => summary.addRow({
      ...result,
      completedAt: new Date(result.completedAt),
      percentage: result.percentage / 100
    }));
    summary.getRow(1).font = { bold: true };
    summary.views = [{ state: 'frozen', ySplit: 1 }];
    summary.autoFilter = 'A1:I1';

    const buffer = await workbook.xlsx.writeBuffer();
    const file = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'science-practice-results.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function startStudentPaper(event) {
    event.preventDefault();
    const studentName = studentNameInput.value.trim();
    const className = studentClassInput.value.trim();
    if (!studentName || !className) {
      window.alert('Enter both the student name and class.');
      return;
    }
    session.studentName = studentName;
    session.className = className;
    session.startedAt = Date.now();
    session.reviewMode = false;
    saveSession();
    renderActive();
  }

  function renderResults() {
    studentView.hidden = true;
    quizView.hidden = true;
    resultsView.hidden = false;
    const { correct: correctCount, percentage: percent } = scoreSession();
    const savedResults = readResults();
    const resultIsSaved = savedResults.some((result) => result && result.id === session.id);
    const studentSummary = session.studentName && session.className
      ? `${escapeHtml(session.studentName)} · ${escapeHtml(session.className)}. `
      : '';
    const resultStatus = resultIsSaved
      ? 'This result is saved in the combined results on this device.'
      : 'This earlier result is not included in the combined workbook.';
    const chapters = window.CHAPTERS.map((chapter) => {
      const chapterQuestions = session.questions.map((question, index) => ({ question, answer: session.answers[index] })).filter((item) => item.question.chapterId === chapter.id);
      const correct = chapterQuestions.filter((item) => isCorrectAnswer(item.question, item.answer)).length;
      return { chapter, correct, total: chapterQuestions.length };
    });
    const chapterRows = chapters.map(({ chapter, correct, total }) => `<div class="chapter-result"><span>${escapeHtml(chapter.shortTitle)}</span><div class="chapter-result-track" aria-hidden="true"><div class="chapter-result-fill" style="width:${total ? (correct / total) * 100 : 0}%"></div></div><span class="chapter-result-score">${correct} / ${total}</span></div>`).join('');
    const skipped = skippedCount();

    resultsView.innerHTML = `<div class="results-heading"><p class="eyebrow">PAPER COMPLETE <span class="eyebrow-line"></span></p><h2>${correctCount >= 40 ? 'A strong round.' : correctCount >= 25 ? 'Good work. Keep going.' : 'Good start. Try another round.'}</h2><p>${studentSummary}You answered ${answeredCount()} of ${PAPER_SIZE} questions. ${resultStatus}</p></div>
      <div class="score-layout"><div class="score-block"><div class="score-number">${percent}<span style="font-size:25px">%</span></div><div class="score-caption">OVERALL SCORE</div><div class="score-detail"><strong>${correctCount} / ${PAPER_SIZE}</strong><br>correct answers${skipped ? `<br><br><strong>${skipped}</strong><br>left for later` : ''}</div></div>
        <div class="chapter-results"><h3>Chapter by chapter</h3>${chapterRows}</div></div>
      <div class="results-actions"><button class="primary-button" id="new-set-button" type="button">New practice set <span aria-hidden="true">&#8634;</span></button>${skipped ? '<button class="secondary-button" id="review-skipped-button" type="button">Review skipped questions</button>' : ''}<button class="secondary-button" id="reset-results-button" type="button">Reset this paper</button></div>
      <p class="results-note">${savedResults.length} completed result${savedResults.length === 1 ? '' : 's'} saved on this device. Use Export Excel to download them together. The next set uses new questions from every chapter.</p>`;

    document.getElementById('new-set-button').addEventListener('click', startNewSet);
    const reviewButton = document.getElementById('review-skipped-button');
    if (reviewButton) reviewButton.addEventListener('click', reviewSkipped);
    document.getElementById('reset-results-button').addEventListener('click', resetPaper);
  }

  function startNewSet() {
    const history = readJson(USED_KEY, {});
    const previousQuestions = session.questions;
    const nextSession = makeSession(history, previousQuestions);
    session = nextSession;
    localStorage.setItem(USED_KEY, JSON.stringify(readUsedAfterSet(history, session.questions)));
    saveSession();
    renderStudentForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function readUsedAfterSet(history, questions) {
    const nextHistory = JSON.parse(JSON.stringify(history || {}));
    QUESTION_TYPES.forEach((type) => {
      const selectedIds = questions.filter((question) => question.type === type.id).map((question) => question.id);
      const current = Array.isArray(nextHistory[type.id]) ? nextHistory[type.id] : [];
      nextHistory[type.id] = Array.from(new Set(current.concat(selectedIds)));
    });
    return nextHistory;
  }

  function reviewSkipped() {
    const firstSkipped = session.skipped.findIndex((wasSkipped, index) => wasSkipped && session.answers[index] === null);
    if (firstSkipped < 0) return;
    session.status = 'active';
    session.reviewMode = true;
    session.currentIndex = firstSkipped;
    saveSession();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderActive();
  }

  function resetPaper() {
    if (!window.confirm('Restart this paper? Your answers and skipped questions will be cleared.')) return;
    if (session.status === 'complete' || readResults().some((result) => result && result.id === session.id)) {
      session.id = createSessionId();
    }
    session.answers = Array(PAPER_SIZE).fill(null);
    session.skipped = Array(PAPER_SIZE).fill(false);
    session.currentIndex = 0;
    session.status = 'active';
    session.startedAt = Date.now();
    session.reviewMode = false;
    saveSession();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderActive();
  }

  questionContent.addEventListener('click', (event) => {
    const checkButton = event.target.closest('.check-answer-button');
    if (checkButton) {
      const input = document.getElementById('short-answer-input');
      if (!input.value.trim()) {
        input.focus();
        return;
      }
      session.answers[session.currentIndex] = input.value.trim();
      session.skipped[session.currentIndex] = false;
      saveSession();
      renderActive();
      return;
    }
    const answerButton = event.target.closest('[data-answer]');
    if (!answerButton || answerButton.disabled) return;
    const selected = Number(answerButton.dataset.answer);
    session.answers[session.currentIndex] = selected;
    session.skipped[session.currentIndex] = false;
    saveSession();
    renderActive();
  });

  questionContent.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.id === 'short-answer-input') {
      event.preventDefault();
      questionContent.querySelector('.check-answer-button').click();
    }
  });

  questionGrid.addEventListener('click', (event) => {
    const button = event.target.closest('[data-question]');
    if (!button) return;
    session.currentIndex = Number(button.dataset.question);
    saveSession();
    renderActive();
  });

  skipButton.addEventListener('click', () => {
    if (session.answers[session.currentIndex] !== null) return;
    session.skipped[session.currentIndex] = true;
    const next = nextUnanswered(session.currentIndex, false);
    session.currentIndex = next >= 0 ? next : (nextUnanswered(session.currentIndex, true) >= 0 ? nextUnanswered(session.currentIndex, true) : session.currentIndex);
    saveSession();
    renderActive();
  });

  nextButton.addEventListener('click', () => {
    if (answeredCount() === PAPER_SIZE) {
      finishPaper();
      return;
    }
    const next = nextUnanswered(session.currentIndex, false);
    const review = next >= 0 ? next : nextUnanswered(session.currentIndex, true);
    if (review >= 0) {
      session.currentIndex = review;
      saveSession();
      renderActive();
    }
  });

  finishButton.addEventListener('click', finishPaper);
  document.getElementById('reset-button').addEventListener('click', resetPaper);
  studentForm.addEventListener('submit', startStudentPaper);
  exportResultsButton.addEventListener('click', () => {
    exportResults().catch((error) => window.alert(`Could not create the Excel file: ${error.message}`));
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateTimer();
  });

  renderChapterList();
  updateExportButton();
  if (session.status === 'complete') renderResults();
  else if (session.studentName && session.className) renderActive();
  else renderStudentForm();
  saveSession();
})();