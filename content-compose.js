// content-compose.js — runs on linkedin.com/messaging/*
// Injects the referral toggle into the compose footer and handles
// message body writing + PDF attachment.

(function () {
  'use strict';

  const TOGGLE_ATTR = 'data-rr-toggle';
  const DEBOUNCE_MS = 300;
  let debounceTimer = null;

  // -----------------------------------------------------------
  // Selector helpers
  // -----------------------------------------------------------
  function q(selectorList) {
    if (!selectorList) return null;
    for (const sel of selectorList) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function qAll(selectorList) {
    if (!selectorList) return [];
    for (const sel of selectorList) {
      const els = document.querySelectorAll(sel);
      if (els.length) return Array.from(els);
    }
    return [];
  }

  // -----------------------------------------------------------
  // Read the recipient's first name from the thread header
  // -----------------------------------------------------------
  function getRecipientFirstName() {
    const el = q(SELECTORS.recipientName);
    if (!el) return 'there';
    const full = el.textContent.trim();
    if (!full) return 'there';
    return full.split(/\s+/)[0];
  }

  // -----------------------------------------------------------
  // Template rendering
  // -----------------------------------------------------------
  const DEFAULT_TEMPLATE = [
    'Hi {{recipient}},',
    '',
    "I'm {{yourName}} — {{hook}}.",
    '',
    "I saw {{company}} is hiring a {{jobTitle}} (Job ID {{jobId}}) and I think it's a good fit. Would you be open to referring me? Resume attached.",
    '',
    '{{jobUrl}}',
    '',
    'Thanks either way,',
    '{{yourName}}',
  ].join('\n');

  function renderTemplate(template, vars) {
    let out = template;
    for (const [key, val] of Object.entries(vars)) {
      out = out.replaceAll(`{{${key}}}`, val);
    }
    // Collapse lines where every remaining token resolved empty
    out = out
      .split('\n')
      .filter((line) => !line.match(/\{\{\w+\}\}/))
      .join('\n');
    return out.trim();
  }

  // -----------------------------------------------------------
  // Skill matching
  // -----------------------------------------------------------
  function matchSkills(skills, description) {
    if (!skills.length || !description) return [];
    const lower = description.toLowerCase();
    const scored = skills
      .map((skill) => {
        const needle = skill.toLowerCase();
        let count = 0;
        let idx = lower.indexOf(needle);
        while (idx !== -1) {
          count++;
          idx = lower.indexOf(needle, idx + needle.length);
        }
        return { skill, count };
      })
      .filter((s) => s.count > 0);
    scored.sort((a, b) => b.count - a.count);
    return scored.slice(0, 3).map((s) => s.skill);
  }

  // -----------------------------------------------------------
  // Write message body into the compose box
  // -----------------------------------------------------------
  function writeBody(text) {
    const box = q(SELECTORS.composeBox);
    if (!box) {
      console.warn('[RR] compose box not found');
      return false;
    }
    box.focus();
    // Clear existing content
    box.innerHTML = '';
    // Set content as a paragraph so LinkedIn's React picks it up
    const p = document.createElement('p');
    p.textContent = text;
    box.appendChild(p);
    // Dispatch input event so React state syncs and Send enables
    box.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  // -----------------------------------------------------------
  // Attach the resume PDF
  // -----------------------------------------------------------
  async function attachResume(base64, fileName) {
    const input = q(SELECTORS.fileInput);
    if (!input) {
      console.warn('[RR] file input not found — cannot attach resume');
      return false;
    }

    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const file = new File([bytes], fileName || 'resume.pdf', {
      type: 'application/pdf',
    });
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // Wait up to 2s for the attachment chip to appear
    const ok = await waitForAttachment();
    if (!ok) {
      console.warn('[RR] attachment chip did not appear within 2s');
    }
    return ok;
  }

  function waitForAttachment() {
    return new Promise((resolve) => {
      let elapsed = 0;
      const interval = setInterval(() => {
        if (q(SELECTORS.attachmentChip)) {
          clearInterval(interval);
          resolve(true);
          return;
        }
        elapsed += 200;
        if (elapsed >= 2000) {
          clearInterval(interval);
          resolve(false);
        }
      }, 200);
    });
  }

  // -----------------------------------------------------------
  // Build and inject the toggle button
  // -----------------------------------------------------------
  function createToggle() {
    const btn = document.createElement('button');
    btn.setAttribute(TOGGLE_ATTR, 'true');
    btn.type = 'button';
    btn.title = 'Draft referral message';
    Object.assign(btn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '4px',
      padding: '4px 10px',
      border: '1px solid #0a66c2',
      borderRadius: '16px',
      background: 'transparent',
      color: '#0a66c2',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      lineHeight: '1.4',
      whiteSpace: 'nowrap',
      marginLeft: '8px',
    });
    btn.textContent = 'Referral';
    btn.addEventListener('click', onToggleClick);
    return btn;
  }

  async function onToggleClick() {
    const job = await new Promise((resolve) =>
      chrome.runtime.sendMessage({ type: 'getActiveJob' }, resolve),
    );

    if (!job) {
      showToast('No job captured yet — right-click a job listing first.');
      return;
    }

    const stored = await chrome.storage.local.get([
      'template',
      'skills',
      'yourName',
      'resumeBase64',
      'resumeFileName',
      'resumeLink',
      'groqApiKey',
    ]);

    const template = stored.template || DEFAULT_TEMPLATE;
    const skills = (stored.skills || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    let hook = '';

    // Try AI hook first if API key is configured
    if (stored.groqApiKey && job.description) {
      showToast('Generating AI hook...');
      const result = await new Promise((resolve) =>
        chrome.runtime.sendMessage(
          { type: 'generateAIHook', job, skills },
          resolve,
        ),
      );
      if (result?.hook) {
        hook = result.hook;
      } else {
        console.warn('[RR] AI hook failed, falling back to chips:', result?.error);
      }
    }

    // Fall back to chip-based hook
    if (!hook) {
      const topSkills = matchSkills(skills, job.description);
      if (topSkills.length) {
        hook = `I have experience with ${topSkills.join(', ')}`;
      }
    }

    const recipient = getRecipientFirstName();

    const body = renderTemplate(template, {
      recipient,
      firstName: recipient,
      company: job.company || '',
      jobTitle: job.title || '',
      jobId: job.jobId || '',
      jobUrl: job.url || '',
      hook,
      yourName: stored.yourName || '',
    });

    const written = writeBody(body);
    if (!written) {
      showToast('Could not find the compose box.');
      return;
    }

    // Attach resume
    if (stored.resumeBase64) {
      const attached = await attachResume(
        stored.resumeBase64,
        stored.resumeFileName,
      );
      if (!attached) {
        if (stored.resumeLink) {
          showToast(
            'Attachment failed — resume link included in message instead.',
          );
          writeBody(body + '\n\nResume: ' + stored.resumeLink);
        } else {
          showToast(
            'Could not attach resume. Add a resume link in extension options as fallback.',
          );
        }
      }
    } else if (stored.resumeLink) {
      writeBody(body + '\n\nResume: ' + stored.resumeLink);
    } else {
      showToast('No resume uploaded — go to extension options to add one.');
    }
  }

  // -----------------------------------------------------------
  // Simple toast notification
  // -----------------------------------------------------------
  function showToast(msg) {
    let toast = document.getElementById('rr-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'rr-toast';
      Object.assign(toast.style, {
        position: 'fixed',
        bottom: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        background: '#333',
        color: '#fff',
        padding: '10px 20px',
        borderRadius: '8px',
        fontSize: '13px',
        zIndex: '99999',
        transition: 'opacity 0.3s',
        opacity: '0',
        pointerEvents: 'none',
      });
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.opacity = '1';
    setTimeout(() => {
      toast.style.opacity = '0';
    }, 3000);
  }

  // -----------------------------------------------------------
  // MutationObserver — re-inject toggle on SPA navigation
  // -----------------------------------------------------------
  function injectToggle() {
    const footers = qAll(SELECTORS.composeFooter);
    for (const footer of footers) {
      if (footer.querySelector(`[${TOGGLE_ATTR}]`)) continue;
      footer.appendChild(createToggle());
    }
  }

  function onMutation() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(injectToggle, DEBOUNCE_MS);
  }

  // Start observing
  const root =
    q(SELECTORS.messagingContainer) || document.body;
  const observer = new MutationObserver(onMutation);
  observer.observe(root, { childList: true, subtree: true });

  // Initial injection
  injectToggle();
  console.log('[RR] content-compose loaded on', window.location.href);
})();
