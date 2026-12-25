const CONFIRMATION_ITEM_TITLE = 'Confirmation code';
const CONFIRMATION_TOKEN_PREFIX = 'revision-confirmation:';
const CONFIRMATION_TOKEN_PATTERN = /^[0-9a-f]{32}$/;
const CONFIRMATION_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;
const FORM_ID_PROPERTY = 'REVISION_FORM_ID';
const SUBMISSION_HANDLER = 'recordRevisionFormSubmission';
const VERIFICATION_CALLBACK = 'revisionCompanionVerificationCallback';

function setupRevisionFormVerification() {
  const form = FormApp.getActiveForm();
  if (!form) {
    throw new Error('Open this Apps Script project from the Google Form, then run setup again.');
  }

  const triggerExists = ScriptApp.getProjectTriggers().some(
    (trigger) => trigger.getHandlerFunction() === SUBMISSION_HANDLER
  );

  if (!triggerExists) {
    ScriptApp.newTrigger(SUBMISSION_HANDLER)
      .forForm(form)
      .onFormSubmit()
      .create();
  }
  PropertiesService.getScriptProperties().setProperty(FORM_ID_PROPERTY, form.getId());
}

function recordRevisionFormSubmission(event) {
  if (!event || !event.response) {
    throw new Error('This function must be called by the Google Form submit trigger.');
  }

  const properties = PropertiesService.getScriptProperties();
  const formId = properties.getProperty(FORM_ID_PROPERTY);
  if (formId && event.source.getId() !== formId) return;

  const confirmationResponse = event.response.getItemResponses().find(
    (itemResponse) => itemResponse.getItem().getTitle() === CONFIRMATION_ITEM_TITLE
  );
  if (!confirmationResponse) {
    throw new Error('The required Confirmation code question was not found in the response.');
  }

  const token = String(confirmationResponse.getResponse()).trim();
  if (!CONFIRMATION_TOKEN_PATTERN.test(token)) return;

  const now = Date.now();
  removeExpiredConfirmationTokens(properties, now);
  properties.setProperty(CONFIRMATION_TOKEN_PREFIX + token, String(now));
}

function doGet(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  const token = typeof parameters.token === 'string' ? parameters.token : '';
  const properties = PropertiesService.getScriptProperties();
  const configured = Boolean(properties.getProperty(FORM_ID_PROPERTY));
  const now = Date.now();
  removeExpiredConfirmationTokens(properties, now);

  let confirmed = false;
  if (configured && CONFIRMATION_TOKEN_PATTERN.test(token)) {
    const submittedAt = Number(properties.getProperty(CONFIRMATION_TOKEN_PREFIX + token) || 0);
    confirmed = submittedAt > 0 && now - submittedAt <= CONFIRMATION_TOKEN_TTL_MS;
  }

  const result = JSON.stringify({ configured, confirmed });
  if (parameters.callback === VERIFICATION_CALLBACK) {
    return ContentService
      .createTextOutput(VERIFICATION_CALLBACK + '(' + result + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return ContentService.createTextOutput(result).setMimeType(ContentService.MimeType.JSON);
}

function removeExpiredConfirmationTokens(properties, now) {
  const values = properties.getProperties();
  Object.keys(values).forEach((key) => {
    if (!key.startsWith(CONFIRMATION_TOKEN_PREFIX)) return;
    const submittedAt = Number(values[key]);
    if (!submittedAt || now - submittedAt > CONFIRMATION_TOKEN_TTL_MS) {
      properties.deleteProperty(key);
    }
  });
}
