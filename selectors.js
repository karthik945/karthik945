const SELECTORS = {
  // --- Job detail page ---
  jobTitle: [
    '.job-details-jobs-unified-top-card__job-title',
    '.jobs-unified-top-card__job-title',
    '.t-24.job-details-jobs-unified-top-card__job-title',
    'h1.topcard__title',
    'h1[class*="job-title"]',
    'h2[class*="job-title"]',
  ],
  jobCompany: [
    '.job-details-jobs-unified-top-card__company-name',
    '.jobs-unified-top-card__company-name',
    '.topcard__org-name-link',
    'a[class*="company-name"]',
    'span[class*="company-name"]',
  ],
  jobDescription: [
    '#job-details',
    '.jobs-description__content',
    '.jobs-box__html-content',
    '.jobs-description-content__text',
    'article[class*="jobs-description"]',
  ],

  // --- Job list / collections view ---
  jobCard: [
    '.job-card-container',
    '.jobs-search-results__list-item',
    '.scaffold-layout__list-item',
  ],
  jobCardId: ['data-job-id', 'data-occludable-job-id'],

  // --- Messaging / compose ---
  composeFooter: [
    '.msg-form__footer',
    '.msg-form__left-actions',
  ],
  composeBox: [
    '.msg-form__contenteditable',
    'div[contenteditable="true"][role="textbox"]',
  ],
  fileInput: [
    '.msg-form__footer input[type="file"]',
    '.msg-form input[type="file"]',
    'input[type="file"][accept*="pdf"]',
    'input[type="file"]',
  ],
  attachmentChip: [
    '.msg-form__attachment',
    '.msg-media-attachment-card',
    '[class*="attachment"]',
  ],
  messagingContainer: [
    '.msg-overlay-list-bubble',
    '.msg-convo-wrapper',
    '.messaging-container',
    '#messaging',
    '.msg-s-message-list-container',
  ],
  recipientName: [
    '.msg-entity-lockup__entity-title',
    '.msg-overlay-bubble-header__title',
    '.msg-thread__link-to-thread',
    '.msg-conversation-card__participant-names',
  ],
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = SELECTORS;
}
