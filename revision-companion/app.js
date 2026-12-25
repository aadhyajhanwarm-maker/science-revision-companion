(function () {
  'use strict';

  const TYPE_LABELS = {
    mcq: 'Multiple choice',
    trueFalse: 'True or False',
    oneWord: 'One-word answer',
    fillBlank: 'Fill in the blank',
    assertionReason: 'Assertion and Reason'
  };
  const ASSERTION_REASON_ANSWERS = [
    'Both A and R are true, and R correctly explains A.',
    'Both A and R are true, but R does not explain A.',
    'A is true, but R is false.',
    'A is false, but R is true.'
  ];
  const chapterSelect = document.getElementById('chapter-select');
  const chapterCardCount = document.getElementById('chapter-card-count');
  const totalCardCount = document.getElementById('total-card-count');
  const bankInfographic = document.getElementById('bank-infographic');
  const typeLegend = document.getElementById('type-legend');
  const chapterInfographic = document.getElementById('chapter-infographic');
  const printInfographicButton = document.getElementById('print-infographic-button');
  const introSection = document.querySelector('.intro');
  const registrationGate = document.getElementById('registration-gate');
  const registrationStatus = document.getElementById('registration-configuration-status');
  const registrationPrivacyNotice = document.getElementById('registration-privacy-notice');
  const registrationConsent = document.getElementById('registration-consent');
  const registrationConsentText = document.getElementById('registration-consent-text');
  const registrationFormFrame = document.getElementById('registration-form-frame');
  const registrationFormLink = document.getElementById('registration-form-link');
  const registrationCheckStatus = document.getElementById('registration-check-status');
  const registrationFormStage = document.getElementById('registration-form-stage');
  const registrationConfirmedStage = document.getElementById('registration-confirmed-stage');
  const checkSubmissionButton = document.getElementById('check-submission-button');
  const continueButton = document.getElementById('continue-button');
  const studySections = [
    document.getElementById('bank-overview'),
    document.getElementById('study-layout'),
    document.getElementById('infographic-section')
  ];
  const summaryList = document.getElementById('summary-list');
  const cardType = document.getElementById('card-type');
  const cardProgress = document.getElementById('card-progress');
  const cardPrompt = document.getElementById('card-prompt');
  const cardStatements = document.getElementById('card-statements');
  const cardAnswer = document.getElementById('card-answer');
  const answerText = document.getElementById('answer-text');
  const answerExplanation = document.getElementById('answer-explanation');
  const revealButton = document.getElementById('reveal-button');
  const previousButton = document.getElementById('previous-button');
  const nextButton = document.getElementById('next-button');
  const shuffleButton = document.getElementById('shuffle-button');
  const emptyState = document.getElementById('empty-state');
  const flashcard = document.querySelector('.flashcard');

  const chapters = Array.isArray(window.CHAPTERS) ? window.CHAPTERS : [];
  const extraBank = window.EXTRA_QUESTION_BANK || {};
  const allCards = buildCards();
  let cards = [];
  let currentIndex = 0;
  let isRevealed = false;
  let verificationEndpoint = null;
  let verificationToken = '';
  let verificationInProgress = false;
  let submissionConfirmed = false;

  function setStudyVisibility(isVisible) {
    introSection.hidden = !isVisible;
    studySections.forEach((section) => {
      section.hidden = !isVisible;
    });
  }

  function showRegistrationConfigurationStatus(message, isError, allowOffline) {
    registrationStatus.textContent = message;
    registrationStatus.classList.toggle('is-error', isError);
    registrationStatus.setAttribute('role', isError ? 'alert' : 'status');
    registrationStatus.hidden = false;
    registrationGate.hidden = true;
    setStudyVisibility(allowOffline);
  }

  function createVerificationToken() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
      throw new Error('Secure random values are unavailable.');
    }

    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function setupRegistration() {
    const config = window.REVISION_FORM_CONFIG || {};
    registrationPrivacyNotice.textContent = typeof config.privacyNotice === 'string'
      ? config.privacyNotice
      : 'Responses are submitted to the Google Form owner. The companion does not store your responses.';
    registrationConsentText.textContent = typeof config.consentText === 'string'
      ? config.consentText
      : 'I understand where my form responses are sent and choose to provide the requested details.';

    const rawEmbedUrl = typeof config.embedUrl === 'string' ? config.embedUrl.trim() : '';
    if (!rawEmbedUrl) {
      showRegistrationConfigurationStatus(
        'Registration is not configured. No details are collected here; the companion is ready to use offline.',
        false,
        true
      );
      return;
    }

    let embedUrl;
    try {
      embedUrl = new URL(rawEmbedUrl);
    } catch (error) {
      showRegistrationConfigurationStatus(
        'The registration form URL is invalid. Fix registration-config.js or clear embedUrl to use the companion offline.',
        true,
        false
      );
      return;
    }

    if (
      embedUrl.protocol !== 'https:'
      || embedUrl.hostname !== 'docs.google.com'
      || !/^\/forms\/d\/e\/[^/]+\/viewform\/?$/.test(embedUrl.pathname)
    ) {
      showRegistrationConfigurationStatus(
        'The registration form URL must be a Google Forms responder URL. Fix registration-config.js or clear embedUrl to use the companion offline.',
        true,
        false
      );
      return;
    }

    const rawVerificationUrl = typeof config.verificationUrl === 'string' ? config.verificationUrl.trim() : '';
    const verificationEntryParameter = typeof config.verificationEntryParameter === 'string'
      ? config.verificationEntryParameter.trim()
      : '';
    let parsedVerificationUrl;
    try {
      parsedVerificationUrl = new URL(rawVerificationUrl);
    } catch (error) {
      showRegistrationConfigurationStatus(
        'Submission verification is not configured. Add the deployed Apps Script URL and confirmation-code field parameter in registration-config.js.',
        true,
        false
      );
      return;
    }

    if (
      parsedVerificationUrl.protocol !== 'https:'
      || parsedVerificationUrl.hostname !== 'script.google.com'
      || !/^\/macros\/s\/[^/]+\/exec\/?$/.test(parsedVerificationUrl.pathname)
      || parsedVerificationUrl.search
      || parsedVerificationUrl.hash
      || !/^entry\.\d+$/.test(verificationEntryParameter)
    ) {
      showRegistrationConfigurationStatus(
        'Submission verification settings are invalid. Check the deployed Apps Script URL and entry parameter in registration-config.js.',
        true,
        false
      );
      return;
    }

    try {
      verificationToken = createVerificationToken();
    } catch (error) {
      showRegistrationConfigurationStatus(
        'This browser cannot create a secure verification code. Open the companion in a supported browser or configure it for offline use.',
        true,
        false
      );
      return;
    }

    verificationEndpoint = parsedVerificationUrl;
    embedUrl.searchParams.set(verificationEntryParameter, verificationToken);
    const responderUrl = new URL(embedUrl);
    embedUrl.searchParams.set('embedded', 'true');
    registrationFormFrame.src = embedUrl.toString();
    registrationFormFrame.hidden = false;
    registrationFormLink.href = responderUrl.toString();
    registrationFormLink.hidden = false;
    registrationFormStage.hidden = false;
    registrationConfirmedStage.hidden = true;
    registrationGate.hidden = false;
    registrationStatus.hidden = true;
    setStudyVisibility(false);
    updateRegistrationControls();
  }

  function updateRegistrationControls() {
    checkSubmissionButton.disabled = !registrationConsent.checked
      || verificationInProgress
      || submissionConfirmed;
    continueButton.disabled = !registrationConsent.checked || !submissionConfirmed;
  }

  function requestSubmissionVerification() {
    return new Promise((resolve, reject) => {
      const callbackName = 'revisionCompanionVerificationCallback';
      const script = document.createElement('script');
      const requestUrl = new URL(verificationEndpoint);
      let settled = false;

      function finish(callback, value) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        delete window[callbackName];
        script.remove();
        callback(value);
      }

      const timeoutId = window.setTimeout(() => {
        finish(reject, new Error('The verification service did not respond.'));
      }, 10000);

      window[callbackName] = (result) => {
        if (!result || typeof result.confirmed !== 'boolean') {
          finish(reject, new Error('The verification service returned an invalid response.'));
          return;
        }
        finish(resolve, result);
      };

      script.async = true;
      script.onerror = () => {
        finish(reject, new Error('The verification service could not be reached.'));
      };
      requestUrl.searchParams.set('token', verificationToken);
      requestUrl.searchParams.set('callback', callbackName);
      requestUrl.searchParams.set('request', String(Date.now()));
      script.src = requestUrl.toString();
      document.head.appendChild(script);
    });
  }

  function wait(milliseconds) {
    return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
  }

  async function checkSubmission() {
    if (verificationInProgress || submissionConfirmed || !registrationConsent.checked) return;

    verificationInProgress = true;
    updateRegistrationControls();
    registrationCheckStatus.textContent = 'Checking for your submitted response. This may take a little while.';
    const deadline = Date.now() + 120000;

    try {
      while (Date.now() < deadline) {
        const result = await requestSubmissionVerification();
        if (result.configured === false) {
          registrationCheckStatus.textContent = 'The verification service is not configured yet. Contact the class administrator.';
          return;
        }
        if (result.confirmed) {
          submissionConfirmed = true;
          registrationFormStage.hidden = true;
          registrationConfirmedStage.hidden = false;
          updateRegistrationControls();
          continueButton.focus();
          return;
        }

        const remainingTime = deadline - Date.now();
        if (remainingTime > 0) {
          registrationCheckStatus.textContent = 'No matching response yet. Checking again...';
          await wait(Math.min(4000, remainingTime));
        }
      }

      registrationCheckStatus.textContent = 'No confirmation was found. Make sure you submitted the form, then check again.';
    } catch (error) {
      registrationCheckStatus.textContent = 'Could not access the verification service. Check your internet connection and make sure the Apps Script web app is available to Anyone.';
    } finally {
      verificationInProgress = false;
      updateRegistrationControls();
    }
  }

  function buildCards() {
    const cardsByChapter = new Map(chapters.map((chapter) => [chapter.id, []]));

    chapters.forEach((chapter) => {
      (chapter.questions || []).forEach((question) => {
        cardsByChapter.get(chapter.id).push({
          id: question.id,
          chapterId: chapter.id,
          type: 'mcq',
          prompt: question.prompt,
          answer: question.options && question.options[question.correct],
          explanation: question.explanation || ''
        });
      });
    });

    (extraBank.trueFalse || []).forEach(([id, chapterId, prompt, answer, explanation]) => {
      addCard(cardsByChapter, chapterId, {
        id,
        chapterId,
        type: 'trueFalse',
        prompt,
        answer: answer ? 'True' : 'False',
        explanation
      });
    });

    ['oneWord', 'fillBlank'].forEach((type) => {
      (extraBank[type] || []).forEach(([id, chapterId, prompt, acceptedAnswers, explanation]) => {
        addCard(cardsByChapter, chapterId, {
          id,
          chapterId,
          type,
          prompt,
          answer: Array.isArray(acceptedAnswers) ? acceptedAnswers[0] : '',
          explanation
        });
      });
    });

    (extraBank.assertionReason || []).forEach(([id, chapterId, assertion, reason, correct, explanation]) => {
      addCard(cardsByChapter, chapterId, {
        id,
        chapterId,
        type: 'assertionReason',
        prompt: 'Choose the correct relationship between the Assertion and Reason.',
        assertion,
        reason,
        answer: ASSERTION_REASON_ANSWERS[correct] || '',
        explanation
      });
    });

    return cardsByChapter;
  }

  function addCard(cardsByChapter, chapterId, card) {
    const chapterCards = cardsByChapter.get(chapterId);
    if (chapterCards) chapterCards.push(card);
  }

  function addTextElement(parent, tagName, label, text) {
    const element = document.createElement(tagName);
    const labelElement = document.createElement('strong');
    labelElement.textContent = label;
    element.append(labelElement, document.createTextNode(text));
    parent.appendChild(element);
  }

  function renderChapterOptions() {
    chapterSelect.replaceChildren();
    chapters.forEach((chapter) => {
      const chapterCards = allCards.get(chapter.id) || [];
      const option = document.createElement('option');
      option.value = chapter.id;
      option.textContent = `${chapter.number} / ${chapter.title} (${chapterCards.length})`;
      chapterSelect.appendChild(option);
    });
    renderBankInfographic();
  }

  function renderBankInfographic() {
    const typeCounts = Object.fromEntries(Object.keys(TYPE_LABELS).map((type) => [type, 0]));
    const chapterData = chapters.map((chapter) => {
      const chapterCards = allCards.get(chapter.id) || [];
      const counts = { ...typeCounts };
      chapterCards.forEach((card) => {
        if (Object.prototype.hasOwnProperty.call(counts, card.type)) counts[card.type] += 1;
      });
      return { chapter, count: chapterCards.length, typeCounts: counts };
    });
    const totalCards = chapterData.reduce((total, entry) => total + entry.count, 0);
    const maxChapterCount = Math.max(0, ...chapterData.map((entry) => entry.count));
    const totalsByType = { ...typeCounts };

    chapterData.forEach((entry) => {
      Object.keys(totalsByType).forEach((type) => {
        totalsByType[type] += entry.typeCounts[type];
      });
    });
    totalCardCount.textContent = String(totalCards);
    bankInfographic.replaceChildren();
    typeLegend.replaceChildren();

    chapterData.forEach(({ chapter, count, typeCounts: counts }) => {
      const row = document.createElement('div');
      row.className = 'infographic-row';

      const label = document.createElement('div');
      label.className = 'infographic-label';
      const chapterNumber = document.createElement('span');
      chapterNumber.className = 'infographic-number';
      chapterNumber.textContent = chapter.number;
      const chapterTitle = document.createElement('span');
      chapterTitle.className = 'infographic-chapter';
      chapterTitle.textContent = chapter.shortTitle || chapter.title;
      const chapterTotal = document.createElement('strong');
      chapterTotal.className = 'infographic-total';
      chapterTotal.textContent = String(count);
      label.append(chapterNumber, chapterTitle, chapterTotal);

      const bar = document.createElement('div');
      bar.className = 'infographic-bar';
      const typeDescription = Object.keys(counts)
        .filter((type) => counts[type] > 0)
        .map((type) => `${counts[type]} ${TYPE_LABELS[type]}`)
        .join(', ');
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', `${chapter.title}: ${count} flashcards${typeDescription ? `; ${typeDescription}` : ''}`);

      Object.keys(counts).forEach((type) => {
        if (counts[type] === 0 || maxChapterCount === 0) return;
        const segment = document.createElement('span');
        segment.className = `infographic-segment type-${type}`;
        segment.style.width = `${(counts[type] / maxChapterCount) * 100}%`;
        segment.setAttribute('aria-hidden', 'true');
        bar.appendChild(segment);
      });

      row.append(label, bar);
      bankInfographic.appendChild(row);
    });

    Object.keys(totalsByType).forEach((type) => {
      if (totalsByType[type] === 0) return;
      const item = document.createElement('div');
      item.className = 'legend-item';
      const swatch = document.createElement('span');
      swatch.className = `legend-swatch type-${type}`;
      swatch.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = TYPE_LABELS[type];
      const count = document.createElement('strong');
      count.textContent = String(totalsByType[type]);
      item.append(swatch, label, count);
      typeLegend.appendChild(item);
    });
  }

  function renderSummary(chapterCards) {
    summaryList.replaceChildren();
    const seen = new Set();
    const points = [];
    chapterCards.forEach((card) => {
      const explanation = (card.explanation || '').trim();
      const key = explanation.toLowerCase().replace(/\s+/g, ' ');
      if (explanation && !seen.has(key) && points.length < 5) {
        seen.add(key);
        points.push(explanation);
      }
    });

    if (points.length === 0) {
      const item = document.createElement('li');
      item.textContent = 'The question bank does not include enough explanation text to make a summary for this chapter.';
      summaryList.appendChild(item);
      return;
    }

    points.forEach((point) => {
      const item = document.createElement('li');
      item.textContent = point;
      summaryList.appendChild(item);
    });
  }

  function createInfographicSection(title, className) {
    const section = document.createElement('section');
    section.className = `infographic-block ${className}`;
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.appendChild(heading);
    return section;
  }

  function getInfographicConcepts(chapterCards) {
    const seen = new Set();
    const concepts = [];
    chapterCards.forEach((card) => {
      const detail = (card.explanation || '').trim();
      const key = detail.toLowerCase().replace(/\s+/g, ' ') || `${card.prompt}|${card.answer}`.toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);

      let title = card.answer || card.prompt || 'Key idea';
      if (card.type === 'assertionReason' && card.assertion) title = card.assertion;
      if (card.type === 'trueFalse') title = card.prompt || title;
      if (title.length > 82) title = card.prompt || title;
      concepts.push({ card, title, detail: detail || card.prompt || '' });
    });
    return concepts;
  }

  function getInfographicFormulas(chapterCards) {
    const formulas = [];
    const seen = new Set();

    function addFormula(value) {
      const formula = value.replace(/\bdivided by\b/gi, '÷').replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim();
      const key = formula.toLowerCase();
      if (formula && !seen.has(key)) {
        seen.add(key);
        formulas.push(formula);
      }
    }

    chapterCards.forEach((card) => {
      const prompt = (card.prompt || '').trim();
      const answer = (card.answer || '').trim();
      const blankEquation = prompt.match(/^(.+?)\b(?:equals|=)\s*(.+?)(?:_{2,}|\.{3,})\.?$/i);
      if (blankEquation && answer) {
        addFormula(`${blankEquation[1].trim()} = ${blankEquation[2].trim()} ${answer}`);
        return;
      }

      if (!/\b(?:formula|expression)\b/i.test(prompt) || !/\bdivided by\b/i.test(answer)) return;
      const subject = prompt.match(/\b(?:defines?|for|gives)\s+(?:the\s+)?([a-z][a-z-]*)/i);
      if (subject) addFormula(`${subject[1]} = ${answer}`);
    });

    return formulas;
  }

  function appendInfographicBullet(list, text, title) {
    const item = document.createElement('li');
    if (title) {
      const heading = document.createElement('strong');
      heading.textContent = title;
      item.appendChild(heading);
    }
    if (text) {
      const detail = document.createElement('span');
      detail.textContent = text;
      item.appendChild(detail);
    }
    list.appendChild(item);
  }

  function renderInfographic(chapter, chapterCards) {
    chapterInfographic.replaceChildren();
    printInfographicButton.disabled = !chapter;
    if (!chapter) {
      const emptyMessage = document.createElement('p');
      emptyMessage.className = 'infographic-empty';
      emptyMessage.textContent = 'No chapter data is available to build an infographic.';
      chapterInfographic.appendChild(emptyMessage);
      return;
    }

    const concepts = getInfographicConcepts(chapterCards);
    const formulas = getInfographicFormulas(chapterCards);
    const representedTypes = Array.from(new Set(chapterCards.map((card) => card.type)));
    const masthead = document.createElement('div');
    masthead.className = 'infographic-masthead';
    const chapterNumber = document.createElement('span');
    chapterNumber.className = 'infographic-chapter-number';
    chapterNumber.textContent = `CHAPTER ${chapter.number}`;
    const subject = document.createElement('span');
    subject.className = 'infographic-subject';
    subject.textContent = 'SCIENCE / GRADE 08';
    masthead.append(chapterNumber, subject);
    chapterInfographic.appendChild(masthead);

    const title = document.createElement('h2');
    title.className = 'infographic-title';
    title.id = 'chapter-infographic-title';
    title.textContent = chapter.title;
    chapterInfographic.setAttribute('aria-labelledby', title.id);
    chapterInfographic.appendChild(title);

    const introduction = document.createElement('p');
    introduction.className = 'infographic-introduction';
    introduction.textContent = `Explore ${chapter.shortTitle || chapter.title} through ${chapterCards.length} question-bank flashcards. This guide gathers ${concepts.length} distinct explanations and covers only the supplied question bank.`;
    chapterInfographic.appendChild(introduction);

    const stats = document.createElement('div');
    stats.className = 'infographic-stats';
    [
      [String(chapterCards.length), 'question-bank cards'],
      [String(representedTypes.length), 'question types'],
      [String(concepts.length), 'distinct explanations']
    ].forEach(([value, label]) => {
      const stat = document.createElement('div');
      stat.className = 'infographic-stat';
      const amount = document.createElement('strong');
      amount.textContent = value;
      const caption = document.createElement('span');
      caption.textContent = label;
      stat.append(amount, caption);
      stats.appendChild(stat);
    });
    chapterInfographic.appendChild(stats);

    const firstConcept = concepts[0];
    if (firstConcept) {
      const flowSection = createInfographicSection('A question becomes an idea', 'infographic-flow-section');
      const flow = document.createElement('div');
      flow.className = 'concept-flow';
      flow.setAttribute('role', 'img');
      flow.setAttribute('aria-label', 'Question, correct answer, and explanation from the question bank');
      [
        ['QUESTION', firstConcept.card.prompt],
        ['KEY ANSWER', firstConcept.card.answer],
        ['WHY IT WORKS', firstConcept.card.explanation]
      ].forEach(([label, text], index) => {
        const node = document.createElement('div');
        node.className = 'flow-node';
        const nodeLabel = document.createElement('span');
        nodeLabel.textContent = label;
        const nodeText = document.createElement('p');
        nodeText.textContent = text || 'Not provided in the question bank.';
        node.append(nodeLabel, nodeText);
        flow.appendChild(node);
        if (index < 2) {
          const arrow = document.createElement('span');
          arrow.className = 'flow-arrow';
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '\u2192';
          flow.appendChild(arrow);
        }
      });
      flowSection.appendChild(flow);
      chapterInfographic.appendChild(flowSection);
    }

    const contentGrid = document.createElement('div');
    contentGrid.className = 'infographic-content-grid';
    const conceptSection = createInfographicSection('Core concepts & definitions', 'infographic-concepts');
    if (concepts.length === 0) {
      const emptyConcept = document.createElement('p');
      emptyConcept.textContent = 'The question bank does not contain enough explanation text to create a concept summary for this chapter.';
      conceptSection.appendChild(emptyConcept);
    } else {
      const conceptList = document.createElement('ol');
      conceptList.className = 'infographic-concept-list';
      concepts.forEach(({ detail }) => appendInfographicBullet(conceptList, detail));
      conceptSection.appendChild(conceptList);
    }
    contentGrid.appendChild(conceptSection);

    const sideSections = document.createElement('div');
    sideSections.className = 'infographic-side-sections';

    const formulaSection = createInfographicSection('Formulas & relationships', 'infographic-formulas');
    const formulaList = document.createElement('ul');
    formulaList.className = 'infographic-simple-list';
    if (formulas.length > 0) {
      formulas.forEach((formula) => appendInfographicBullet(formulaList, formula));
    } else {
      appendInfographicBullet(formulaList, 'No explicit formula is provided for this chapter in the question bank.');
    }
    formulaSection.appendChild(formulaList);
    sideSections.appendChild(formulaSection);

    const examples = chapterCards.filter((card) => (
      card.type === 'mcq'
      && card.prompt
      && card.prompt.length >= 60
      && /^(?:a|an|in|two|compared)\b/i.test(card.prompt)
    )).slice(0, 3);
    const exampleSection = createInfographicSection('Examples & applications', 'infographic-examples');
    const exampleList = document.createElement('ul');
    exampleList.className = 'infographic-simple-list';
    if (examples.length > 0) {
      examples.forEach((card) => appendInfographicBullet(exampleList, card.prompt, card.answer));
    } else {
      appendInfographicBullet(exampleList, 'No specific application example is provided in this chapter’s question bank.');
    }
    exampleSection.appendChild(exampleList);
    sideSections.appendChild(exampleSection);

    const peopleSection = createInfographicSection('Dates & people', 'infographic-context');
    const peopleNote = document.createElement('p');
    peopleNote.textContent = 'No named people or calendar dates are included in this chapter’s question-bank data.';
    peopleSection.appendChild(peopleNote);
    sideSections.appendChild(peopleSection);

    const memorySection = createInfographicSection('Memory cue', 'infographic-memory');
    const memoryNote = document.createElement('p');
    memoryNote.textContent = formulas.length > 0
      ? 'Say the relationship aloud, then name what each part represents using the concept cards.'
      : 'Cover the answers, recall the key idea, then explain why it is true.';
    memorySection.appendChild(memoryNote);
    sideSections.appendChild(memorySection);
    contentGrid.appendChild(sideSections);
    chapterInfographic.appendChild(contentGrid);

    const quickSection = createInfographicSection('Quick revision', 'infographic-quick-revision');
    const quickList = document.createElement('ul');
    quickList.className = 'quick-revision-list';
    concepts.slice(0, 4).forEach(({ title: conceptTitle }) => appendInfographicBullet(quickList, '', conceptTitle));
    if (concepts.length === 0) {
      appendInfographicBullet(quickList, 'Review the available flashcards; the question bank does not provide a supported chapter summary.');
    }
    quickSection.appendChild(quickList);
    chapterInfographic.appendChild(quickSection);
  }

  function renderCard() {
    const card = cards[currentIndex];
    const hasCards = Boolean(card);
    flashcard.hidden = !hasCards;
    emptyState.hidden = hasCards;
    previousButton.disabled = !hasCards || currentIndex === 0;
    nextButton.disabled = !hasCards || currentIndex === cards.length - 1;
    revealButton.disabled = !hasCards;
    shuffleButton.disabled = !hasCards;

    if (!hasCards) {
      cardProgress.textContent = '0 / 0';
      cardType.textContent = '';
      cardPrompt.textContent = '';
      cardStatements.replaceChildren();
      cardStatements.hidden = true;
      cardAnswer.hidden = true;
      revealButton.setAttribute('aria-expanded', 'false');
      revealButton.textContent = 'Reveal answer';
      return;
    }

    cardType.textContent = TYPE_LABELS[card.type] || 'Science question';
    cardProgress.textContent = `${String(currentIndex + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`;
    cardPrompt.textContent = card.prompt || 'Review this question.';
    cardStatements.replaceChildren();
    if (card.assertion || card.reason) {
      addTextElement(cardStatements, 'p', 'Assertion (A)', card.assertion || '');
      addTextElement(cardStatements, 'p', 'Reason (R)', card.reason || '');
      cardStatements.hidden = false;
    } else {
      cardStatements.hidden = true;
    }
    answerText.textContent = card.answer || 'No answer is provided for this question.';
    answerExplanation.textContent = card.explanation || '';
    answerExplanation.hidden = !card.explanation;
    cardAnswer.hidden = !isRevealed;
    revealButton.setAttribute('aria-expanded', String(isRevealed));
    revealButton.textContent = isRevealed ? 'Hide answer' : 'Reveal answer';
  }

  function selectChapter() {
    const chapter = chapters.find((entry) => entry.id === chapterSelect.value);
    cards = chapter ? (allCards.get(chapter.id) || []).slice() : [];
    currentIndex = 0;
    isRevealed = false;
    chapterCardCount.textContent = `${cards.length} flashcard${cards.length === 1 ? '' : 's'} in this chapter`;
    renderSummary(cards);
    renderInfographic(chapter, cards);
    renderCard();
  }

  function moveCard(direction) {
    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= cards.length) return;
    currentIndex = nextIndex;
    isRevealed = false;
    renderCard();
  }

  function shuffleCards() {
    for (let index = cards.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [cards[index], cards[swapIndex]] = [cards[swapIndex], cards[index]];
    }
    currentIndex = 0;
    isRevealed = false;
    renderCard();
  }

  chapterSelect.addEventListener('change', selectChapter);
  previousButton.addEventListener('click', () => moveCard(-1));
  nextButton.addEventListener('click', () => moveCard(1));
  revealButton.addEventListener('click', () => {
    isRevealed = !isRevealed;
    renderCard();
  });
  shuffleButton.addEventListener('click', shuffleCards);
  printInfographicButton.addEventListener('click', () => window.print());
  registrationConsent.addEventListener('change', () => {
    updateRegistrationControls();
  });
  checkSubmissionButton.addEventListener('click', checkSubmission);
  continueButton.addEventListener('click', () => {
    if (!registrationConsent.checked || !submissionConfirmed) return;
    registrationGate.hidden = true;
    setStudyVisibility(true);
    chapterSelect.focus();
  });

  setupRegistration();
  renderChapterOptions();
  if (chapters.length > 0) {
    chapterSelect.value = chapters[0].id;
    selectChapter();
  } else {
    chapterCardCount.textContent = 'No chapters are available.';
    renderSummary([]);
    renderInfographic(null, []);
    renderCard();
  }
})();
