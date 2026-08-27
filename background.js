const MENU_ID = 'grab-this-job';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Grab this job',
    contexts: ['link', 'page'],
    documentUrlPatterns: ['https://www.linkedin.com/jobs/*'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: captureJobFromPage,
      args: [info],
    });

    const job = results?.[0]?.result;
    if (!job || !job.jobId) {
      notify('Capture failed', 'Could not find a job ID on this page.');
      return;
    }

    await chrome.storage.session.set({ activeJob: job });
    notify('Job captured', `${job.title || 'Untitled'} at ${job.company || 'Unknown'}`);
  } catch (err) {
    console.error('[RR] capture error', err);
    notify('Capture error', err.message);
  }
});

function captureJobFromPage(info) {
  /* globals SELECTORS */
  const S = typeof SELECTORS !== 'undefined' ? SELECTORS : {};

  function q(selectorList) {
    if (!selectorList) return null;
    for (const sel of selectorList) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return null;
  }

  function text(selectorList, label) {
    const el = q(selectorList);
    if (!el) {
      console.warn(`[RR] all selectors missed for ${label}`);
      return '';
    }
    return el.textContent.trim().replace(/\s+/g, ' ');
  }

  // --- Job ID ---
  let jobId = null;

  const params = new URLSearchParams(window.location.search);
  if (params.has('currentJobId')) {
    jobId = params.get('currentJobId');
  }

  if (!jobId) {
    const pathMatch = window.location.pathname.match(/\/jobs\/view\/(\d+)/);
    if (pathMatch) jobId = pathMatch[1];
  }

  if (!jobId && info?.linkUrl) {
    const linkMatch = info.linkUrl.match(/\/jobs\/view\/(\d+)/);
    if (linkMatch) jobId = linkMatch[1];
  }

  if (!jobId) {
    const target = document.elementFromPoint?.(0, 0);
    const idAttrs = S.jobCardId || ['data-job-id', 'data-occludable-job-id'];
    let el = target;
    while (el && el !== document.body) {
      for (const attr of idAttrs) {
        if (el.getAttribute(attr)) {
          jobId = el.getAttribute(attr);
          break;
        }
      }
      if (jobId) break;
      el = el.parentElement;
    }
  }

  if (!jobId) return null;

  const canonicalUrl = `https://www.linkedin.com/jobs/view/${jobId}/`;
  const title = text(S.jobTitle, 'title');
  const company = text(S.jobCompany, 'company');

  let description = '';
  const descEl = q(S.jobDescription);
  if (descEl) {
    description = descEl.textContent.trim().replace(/\s+/g, ' ');
    if (description.length > 8000) {
      description = description.slice(0, 8000);
    }
  } else {
    console.warn('[RR] all selectors missed for description');
  }

  // List-view mismatch guard: if we got the jobId from a query param
  // (list view) but the description pane shows a different job, mark
  // description unavailable.
  if (params.has('currentJobId')) {
    const panePathMatch = document.querySelector('a[href*="/jobs/view/"]');
    if (panePathMatch) {
      const paneId = panePathMatch.href.match(/\/jobs\/view\/(\d+)/)?.[1];
      if (paneId && paneId !== jobId) {
        console.warn(`[RR] list-view mismatch: clicked ${jobId}, pane shows ${paneId}`);
        description = '';
      }
    }
  }

  return { jobId, url: canonicalUrl, title, company, description, capturedAt: Date.now() };
}

function notify(title, message) {
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="%230a66c2" rx="8"/><text x="24" y="34" text-anchor="middle" fill="white" font-size="24" font-family="sans-serif">R</text></svg>'),
    title,
    message,
  });
}

async function generateAIHook(job, skills) {
  const { groqApiKey } = await chrome.storage.local.get('groqApiKey');
  if (!groqApiKey) return { error: 'No Groq API key — add one in extension options.' };

  const skillsList = skills.length ? `\nMy skills: ${skills.join(', ')}` : '';
  const descSnippet = job.description
    ? job.description.slice(0, 4000)
    : 'No description available.';

  const prompt = `You are writing a single introductory sentence for a LinkedIn referral request DM. The sender is reaching out to someone at the company asking for a referral.

Job title: ${job.title || 'Unknown'}
Company: ${job.company || 'Unknown'}
Job description (excerpt): ${descSnippet}${skillsList}

Write exactly ONE sentence (no quotes, no preamble) that introduces the sender by highlighting their most relevant experience for this specific role. Be specific and concise — this replaces a generic "I have experience with X, Y, Z" line. Keep it under 30 words.`;

  try {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${groqApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 100,
        temperature: 0.7,
      }),
    });

    if (!resp.ok) {
      const body = await resp.text();
      console.error('[RR] Groq API error', resp.status, body);
      return { error: `Groq API error (${resp.status}). Check your API key.` };
    }

    const data = await resp.json();
    const hook = data.choices?.[0]?.message?.content?.trim();
    if (!hook) return { error: 'Groq returned an empty response.' };
    return { hook };
  } catch (err) {
    console.error('[RR] Groq fetch error', err);
    return { error: `Network error: ${err.message}` };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'getActiveJob') {
    chrome.storage.session.get('activeJob', (data) => {
      sendResponse(data.activeJob || null);
    });
    return true;
  }

  if (msg.type === 'clearActiveJob') {
    chrome.storage.session.remove('activeJob', () => {
      sendResponse(true);
    });
    return true;
  }

  if (msg.type === 'generateAIHook') {
    generateAIHook(msg.job, msg.skills).then(sendResponse);
    return true;
  }
});
