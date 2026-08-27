const content = document.getElementById('content');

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

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

async function render() {
  const job = await new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: 'getActiveJob' }, resolve),
  );

  if (!job) {
    content.innerHTML =
      '<div class="empty">No job captured yet.<br/>Right-click a LinkedIn job listing → "Grab this job"</div>';
    return;
  }

  const stored = await chrome.storage.local.get(['skills', 'groqApiKey']);
  const skills = (stored.skills || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const topSkills = matchSkills(skills, job.description);
  const hasAI = Boolean(stored.groqApiKey);

  let html = '<div class="job-card">';
  html += `<div class="job-title">${escapeHtml(job.title || 'Untitled')}</div>`;
  html += `<div class="job-company">${escapeHtml(job.company || 'Unknown company')}</div>`;
  html += `<a class="job-link" href="${escapeHtml(job.url)}" target="_blank">${escapeHtml(job.url)}</a>`;

  if (!job.description) {
    html += '<div class="no-desc">Description not captured (list-view mismatch or missing).</div>';
  }

  if (topSkills.length) {
    html += '<div class="chips">';
    topSkills.forEach((s) => {
      html += `<span class="chip" data-skill="${escapeHtml(s)}">${escapeHtml(s)}</span>`;
    });
    html += '</div>';
  } else if (skills.length && job.description) {
    html += '<div class="no-desc">No skill matches found in this job description.</div>';
  }

  html += '</div>';

  // Hook editor
  const defaultHook = topSkills.length
    ? `I have experience with ${topSkills.join(', ')}`
    : '';
  html += '<div class="hook-section">';
  html += '<label>Hook line (editable)</label>';
  html += `<input class="hook-input" id="hookInput" value="${escapeHtml(defaultHook)}" placeholder="Your intro hook..." />`;
  if (hasAI && job.description) {
    html += '<div id="aiStatus" class="ai-status"></div>';
  }
  html += '</div>';

  html += '<div class="actions">';
  if (hasAI && job.description) {
    html += '<button class="btn-ai" id="aiBtn">AI Generate</button>';
  }
  html += '<button class="btn-secondary" id="clearBtn">Clear</button>';
  html += '</div>';

  content.innerHTML = html;

  // AI generate button
  const aiBtn = document.getElementById('aiBtn');
  if (aiBtn) {
    aiBtn.addEventListener('click', async () => {
      const status = document.getElementById('aiStatus');
      aiBtn.disabled = true;
      aiBtn.textContent = 'Generating...';
      if (status) status.textContent = 'Calling Groq API...';

      const result = await new Promise((resolve) =>
        chrome.runtime.sendMessage(
          { type: 'generateAIHook', job, skills },
          resolve,
        ),
      );

      aiBtn.disabled = false;
      aiBtn.textContent = 'AI Generate';

      const hookInput = document.getElementById('hookInput');
      if (result?.hook) {
        hookInput.value = result.hook;
        if (status) status.textContent = 'AI hook generated.';
      } else {
        if (status) status.textContent = result?.error || 'AI generation failed.';
      }
    });
  }

  // Chip click → insert into hook input
  content.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      chip.classList.toggle('selected');
      const selected = Array.from(content.querySelectorAll('.chip.selected')).map(
        (c) => c.dataset.skill,
      );
      const hookInput = document.getElementById('hookInput');
      if (selected.length) {
        hookInput.value = `I have experience with ${selected.join(', ')}`;
      } else {
        hookInput.value = '';
      }
    });
  });

  // Clear button
  document.getElementById('clearBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'clearActiveJob' }, () => {
      render();
    });
  });
}

render();
