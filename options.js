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

const $ = (id) => document.getElementById(id);

// Load saved values
chrome.storage.local.get(
  ['yourName', 'skills', 'template', 'resumeFileName', 'resumeLink', 'groqApiKey'],
  (data) => {
    $('yourName').value = data.yourName || '';
    $('skills').value = data.skills || '';
    $('template').value = data.template || DEFAULT_TEMPLATE;
    $('resumeLink').value = data.resumeLink || '';
    $('groqApiKey').value = data.groqApiKey || '';
    if (data.resumeFileName) {
      $('resumeName').textContent = data.resumeFileName;
    }
  },
);

// Resume file picker
$('resumeBtn').addEventListener('click', () => $('resumeInput').click());

$('resumeInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.type !== 'application/pdf') {
    showToast('Please select a PDF file.');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast('File too large (max 5 MB).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const base64 = reader.result.split(',')[1];
    chrome.storage.local.set(
      { resumeBase64: base64, resumeFileName: file.name },
      () => {
        $('resumeName').textContent = file.name;
        showToast('Resume uploaded.');
      },
    );
  };
  reader.readAsDataURL(file);
});

// Save
$('saveBtn').addEventListener('click', () => {
  chrome.storage.local.set(
    {
      yourName: $('yourName').value.trim(),
      skills: $('skills').value,
      template: $('template').value || DEFAULT_TEMPLATE,
      resumeLink: $('resumeLink').value.trim(),
      groqApiKey: $('groqApiKey').value.trim(),
    },
    () => showToast('Saved'),
  );
});

function showToast(msg) {
  const toast = $('toast');
  toast.textContent = msg;
  toast.style.opacity = '1';
  setTimeout(() => {
    toast.style.opacity = '0';
  }, 2000);
}
