if (localStorage.getItem('loggedIn') !== 'true') {
  window.location.href = 'index.html';
}

// =====================================================================
// Data loading
// =====================================================================

var dataCache = {};

function loadJSON(path) {
  if (dataCache[path]) return Promise.resolve(dataCache[path]);
  return fetch(path)
    .then(function (r) { return r.json(); })
    .then(function (json) {
      dataCache[path] = json;
      return json;
    });
}

// =====================================================================
// Date / formatting helpers
// =====================================================================

function resolveOffsetDate(offsetDays) {
  var d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function formatDate(date) {
  return date.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(date) {
  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var diffMs = date.getTime() - today.getTime();
  return Math.round(diffMs / 86400000);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function severityBadge(severity) {
  var label = severity.charAt(0).toUpperCase() + severity.slice(1);
  return '<span class="badge badge-' + severity + '">' + label + ' risk</span>';
}

// =====================================================================
// Synced-state persistence (mock Google Calendar sync)
// =====================================================================

var SYNC_KEY = 'contractiq_synced_events';

function getSyncedEventIds() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_KEY) || '{}');
  } catch (e) {
    return {};
  }
}

function markEventSynced(eventId) {
  var synced = getSyncedEventIds();
  synced[eventId] = true;
  localStorage.setItem(SYNC_KEY, JSON.stringify(synced));
}

function isEventSynced(eventId) {
  return !!getSyncedEventIds()[eventId];
}

// =====================================================================
// Toast
// =====================================================================

var toastEl = null;
var toastTimer = null;

function showToast(message) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    document.body.appendChild(toastEl);
  }
  toastEl.innerHTML = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toastEl.classList.remove('show');
  }, 2600);
}

// =====================================================================
// Shared metadata card renderers
// =====================================================================

function renderCoreMetadataCards(data) {
  var pt = data.paymentTerms;
  var tm = data.terminationMilestone;

  var html = '<div class="info-grid">';

  html += '<div class="info-card">'
    + '<div class="info-card-title">💳 Payment Terms</div>'
    + '<div class="info-card-value">' + escapeHtml(pt.cycle) + '</div>'
    + '<div class="info-card-detail">' + escapeHtml(pt.amount) + '</div>'
    + '<div class="info-card-detail">Late penalty: ' + escapeHtml(pt.lateFeePenalty) + '</div>'
    + (pt.notes ? '<div class="info-card-detail">' + escapeHtml(pt.notes) + '</div>' : '')
    + '</div>';

  var termValue = tm.terminationOffsetDays !== undefined
    ? formatDate(resolveOffsetDate(tm.terminationOffsetDays))
    : (tm.noticePeriodDays + '-day notice');
  html += '<div class="info-card">'
    + '<div class="info-card-title">📅 Termination &amp; Renewal</div>'
    + '<div class="info-card-value">' + escapeHtml(termValue) + '</div>'
    + '<div class="info-card-detail">Notice period: ' + tm.noticePeriodDays + ' days</div>'
    + (tm.autoRenewal
        ? '<div class="info-card-detail">Auto-renews for ' + tm.autoRenewalTermMonths + ' months' + (tm.autoRenewalUplift ? ' (' + escapeHtml(tm.autoRenewalUplift) + ')' : '') + '</div>'
        : '')
    + (tm.notes ? '<div class="info-card-detail">' + escapeHtml(tm.notes) + '</div>' : '')
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">⚠️ Penalty Clauses</div>'
    + data.penaltyClauses.map(function (p) {
        return '<div class="info-card-detail" style="margin-bottom:8px;"><strong style="color:var(--ink);">' + escapeHtml(p.label) + '</strong> ' + severityBadge(p.severity) + '<br>' + escapeHtml(p.detail) + '</div>';
      }).join('')
    + '</div>';

  html += '</div>';
  return html;
}

function docHeaderHtml(data, statusBannerHtml) {
  return '<div class="doc-header">'
    + '<div class="doc-header-main">'
    + '<span class="project-tag">' + escapeHtml(data.title) + '</span>'
    + '<h2>' + escapeHtml(data.vendor || data.clientOrProject || data.counterparty) + '</h2>'
    + '<div class="doc-sub">' + escapeHtml(data.contractType) + ' &middot; Ref ' + escapeHtml(data.reference) + ' &middot; ' + escapeHtml(data.documentName) + '</div>'
    + (statusBannerHtml || '')
    + '</div>'
    + '<div class="doc-actions">'
    + '<a class="btn btn-outline" href="' + data.pdfPath + '" target="_blank" rel="noopener">📄 View Original PDF</a>'
    + '</div>'
    + '</div>'
    + '<div class="extraction-note">🤖 ' + escapeHtml(data.extractionNote) + '</div>';
}

// =====================================================================
// Vendor contracts — version switcher + comparison
// =====================================================================

var activeVersions = {};
var compareModeContracts = {};

function renderVersionSwitcher(contractId, versions, activeVersion) {
  var html = '<div class="version-switcher">';
  versions.forEach(function (v) {
    var isActive = v.version === activeVersion;
    html += '<button class="version-tab' + (isActive ? ' active' : '') + '" data-action="switch-version" data-contract-id="' + contractId + '" data-version="' + v.version + '">'
      + '<span class="version-tab-name">' + escapeHtml(v.label) + '</span>'
      + '<span class="badge ' + (v.statusLabel === 'Current' ? 'badge-low' : 'badge-neutral') + '">' + escapeHtml(v.statusLabel) + '</span>'
      + '</button>';
  });
  html += '</div>';
  return html;
}

function findByLabel(arr, label) {
  return arr.filter(function (item) { return item.label === label; })[0];
}

function diffClass(a, b) {
  return a !== b ? ' diff-changed' : '';
}

function renderComparisonColumn(version, otherVersion) {
  var pt = version.paymentTerms, otherPt = otherVersion.paymentTerms;
  var tm = version.terminationMilestone, otherTm = otherVersion.terminationMilestone;

  var html = '<div class="compare-col">';
  html += '<div class="compare-col-header">'
    + '<span class="badge ' + (version.statusLabel === 'Current' ? 'badge-low' : 'badge-neutral') + '">' + escapeHtml(version.statusLabel) + '</span>'
    + '<h3>' + escapeHtml(version.label) + ' (' + escapeHtml(version.version) + ')</h3>'
    + '<div class="doc-sub">' + escapeHtml(version.documentName) + '</div>'
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">💳 Payment Terms</div>'
    + '<div class="info-card-value' + diffClass(pt.cycle, otherPt.cycle) + '">' + escapeHtml(pt.cycle) + '</div>'
    + '<div class="info-card-detail' + diffClass(pt.amount, otherPt.amount) + '">' + escapeHtml(pt.amount) + '</div>'
    + '<div class="info-card-detail' + diffClass(pt.lateFeePenalty, otherPt.lateFeePenalty) + '">Late penalty: ' + escapeHtml(pt.lateFeePenalty) + '</div>'
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">📅 Termination &amp; Renewal</div>'
    + '<div class="info-card-detail' + diffClass(tm.noticePeriodDays, otherTm.noticePeriodDays) + '">Notice period: ' + tm.noticePeriodDays + ' days</div>'
    + '<div class="info-card-detail' + diffClass(tm.autoRenewalUplift, otherTm.autoRenewalUplift) + '">Auto-renews for ' + tm.autoRenewalTermMonths + ' months' + (tm.autoRenewalUplift ? ' (' + escapeHtml(tm.autoRenewalUplift) + ')' : '') + '</div>'
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">⚠️ Penalty Clauses</div>'
    + version.penaltyClauses.map(function (p) {
        var otherP = findByLabel(otherVersion.penaltyClauses, p.label);
        var changed = otherP && diffClass(p.detail, otherP.detail);
        return '<div class="info-card-detail' + (changed || '') + '" style="margin-bottom:8px;"><strong style="color:var(--ink);">' + escapeHtml(p.label) + '</strong> ' + severityBadge(p.severity) + '<br>' + escapeHtml(p.detail) + '</div>';
      }).join('')
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">🚩 Risk Flags (' + version.riskFlags.length + ')</div>'
    + version.riskFlags.map(function (f) {
        return '<div class="info-card-detail" style="margin-bottom:6px;"><strong style="color:var(--ink);">' + escapeHtml(f.term) + '</strong> ' + severityBadge(f.severity) + '</div>';
      }).join('')
    + '</div>';

  html += '</div>';
  return html;
}

function renderVersionComparison(data) {
  var sorted = data.versions.slice().sort(function (a, b) { return a.version.localeCompare(b.version); });
  var html = '<div class="compare-grid">';
  sorted.forEach(function (v) {
    var other = sorted.filter(function (o) { return o !== v; })[0];
    html += renderComparisonColumn(v, other);
  });
  html += '</div>';
  return html;
}

function renderVendorContract(data) {
  var contractId = data.contractId;
  var activeVersion = activeVersions[contractId] || data.latestVersion;
  var version = data.versions.find(function (v) { return v.version === activeVersion; }) || data.versions[0];
  var viewData = Object.assign({ title: data.title, vendor: data.vendor }, version);
  var compareMode = !!compareModeContracts[contractId];
  var hasMultipleVersions = data.versions.length > 1;

  var html = '';

  if (hasMultipleVersions) {
    html += '<div class="view-toggle-row">';
    html += compareMode
      ? '<div class="project-tag" style="margin:0;">Comparing ' + data.versions.length + ' versions</div>'
      : renderVersionSwitcher(contractId, data.versions, version.version);
    html += '<button class="btn btn-outline compare-toggle-btn" data-action="toggle-compare" data-contract-id="' + contractId + '">'
      + (compareMode ? '📑 Back to Tab View' : '🔀 Compare Versions') + '</button>';
    html += '</div>';

    if (compareMode) {
      html += renderVersionComparison(data);
      return html;
    }
  }

  if (hasMultipleVersions && version.statusLabel !== 'Current') {
    html += '<div class="status-banner">🗂️ You are viewing a superseded version (' + escapeHtml(version.version) + '). '
      + '<a href="#" data-action="switch-version" data-contract-id="' + contractId + '" data-version="' + data.latestVersion + '" style="color:inherit;text-decoration:underline;">Jump to current version</a></div>';
  } else if (version.changeSummary && version.changeSummary.length) {
    html += '<div class="status-banner" style="background:var(--green-bg);color:var(--green);">✅ Amended from ' + escapeHtml(data.versions.find(function (v) { return v.version !== version.version; }).version) + ' — '
      + version.changeSummary.length + ' term' + (version.changeSummary.length === 1 ? '' : 's') + ' changed</div>';
  }

  html += docHeaderHtml(viewData);

  if (version.changeSummary && version.changeSummary.length) {
    html += '<div class="section-heading">🔁 What Changed in This Amendment</div>';
    html += '<div class="info-card" style="margin-bottom:8px;"><ul style="margin:0;padding-left:18px;color:var(--ink);font-size:13px;line-height:1.8;">'
      + version.changeSummary.map(function (c) { return '<li>' + escapeHtml(c) + '</li>'; }).join('')
      + '</ul></div>';
  }

  var terminationDate = resolveOffsetDate(version.terminationMilestone.terminationOffsetDays);
  var daysLeft = daysUntil(terminationDate);

  var countdownUrgency = daysLeft < 0 ? 'overdue' : (daysLeft <= 14 ? 'urgent' : 'normal');

  html += '<div class="section-heading">📋 Extracted Contract Terms</div>';
  html += '<div class="alert-box countdown-alert ' + countdownUrgency + '">'
    + '<div class="countdown-alert-num"><div class="countdown-num">' + (daysLeft >= 0 ? daysLeft : 0) + '</div><div class="countdown-label">days left</div></div>'
    + '<div class="alert-body">'
    + '<div class="alert-title">Current term ends ' + formatDate(terminationDate) + '</div>'
    + '<div class="alert-desc">Without a non-renewal notice, this contract will silently auto-renew for another ' + version.terminationMilestone.autoRenewalTermMonths + ' months' + (version.terminationMilestone.autoRenewalUplift ? ' at ' + escapeHtml(version.terminationMilestone.autoRenewalUplift) : '') + '.</div>'
    + '</div>'
    + '</div>';
  html += renderCoreMetadataCards(version);

  html += '<div class="section-heading">🚩 Risky Legal Terminology Flagged</div>';
  version.riskFlags.forEach(function (f) {
    html += '<div class="flag-card sev-' + f.severity + '">'
      + '<div class="flag-card-top"><div class="flag-card-title">' + escapeHtml(f.term) + '</div>' + severityBadge(f.severity) + '</div>'
      + '<div class="flag-card-excerpt">&ldquo;' + escapeHtml(f.excerpt) + '&rdquo;</div>'
      + '<div class="flag-card-explain">' + escapeHtml(f.explanation) + '</div>'
      + '</div>';
  });

  html += '<div class="file-section-hint">🔔 Contract calendar, reminders &amp; email timeline are in the <strong>Summary</strong> tab above.</div>';

  return html;
}

// =====================================================================
// Engagement contracts — resourcing
// =====================================================================

function computeTeamSuggestions(resourceRequirements, teamMembers) {
  return resourceRequirements.map(function (req) {
    var candidates = teamMembers
      .filter(function (m) { return m.role === req.role; })
      .map(function (m) {
        var availableHours = m.weeklyCapacityHours - m.allocatedHours;
        var availablePercent = Math.round((availableHours / m.weeklyCapacityHours) * 100);
        return { member: m, availableHours: availableHours, availablePercent: availablePercent };
      })
      .sort(function (a, b) { return b.availablePercent - a.availablePercent; });
    return { requirement: req, candidates: candidates };
  });
}

function renderEngagementContract(data) {
  var html = docHeaderHtml(data);

  html += '<div class="section-heading">📋 Extracted Contract Terms</div>';
  html += renderCoreMetadataCards(data);

  if (data.penaltyClauses && data.penaltyClauses.length) {
    html += '<div class="section-heading">⚠️ Penalty Clauses</div>';
    data.penaltyClauses.forEach(function (p) {
      html += '<div class="flag-card sev-' + p.severity + '">'
        + '<div class="flag-card-top"><div class="flag-card-title">' + escapeHtml(p.label) + '</div>' + severityBadge(p.severity) + '</div>'
        + '<div class="flag-card-explain">' + escapeHtml(p.detail) + '</div>'
        + '</div>';
    });
  }

  html += '<div class="file-section-hint">👥 Staffing &amp; milestone details are in the <strong>Staffing &amp; Timeline</strong> tab above.</div>';

  return html;
}

// =====================================================================
// Pre-signoff contracts — review
// =====================================================================

function renderPresignoffContract(data) {
  var statusBanner = '<div class="status-banner">⏳ ' + escapeHtml(data.status) + '</div>';
  var html = docHeaderHtml(data, '<div style="margin-top:8px;">' + statusBanner + '</div>');

  html += '<div class="section-heading">📋 Extracted Contract Terms</div>';
  html += renderCoreMetadataCards(data);

  html += '<div class="section-heading">🔎 Before You Sign — Flagged For Your Attention</div>';
  var sorted = data.reviewFlags.slice().sort(function (a, b) {
    var order = { high: 0, medium: 1, low: 2 };
    return order[a.severity] - order[b.severity];
  });
  sorted.forEach(function (f) {
    html += '<div class="flag-card sev-' + f.severity + '">'
      + '<div class="flag-card-category">' + escapeHtml(f.category) + '</div>'
      + '<div class="flag-card-top"><div class="flag-card-title">' + escapeHtml(f.title) + '</div>' + severityBadge(f.severity) + '</div>'
      + '<div class="flag-card-excerpt">&ldquo;' + escapeHtml(f.excerpt) + '&rdquo;</div>'
      + '<div class="flag-card-explain"><strong>Recommendation:</strong> ' + escapeHtml(f.recommendation) + '</div>'
      + '</div>';
  });

  return html;
}

// =====================================================================
// NDA contracts
// =====================================================================

function renderNdaContract(data) {
  var html = docHeaderHtml(data);

  var expiryDate = resolveOffsetDate(data.confidentiality.expiryOffsetDays);
  var daysLeft = daysUntil(expiryDate);
  var urgency = daysLeft < 0 ? 'overdue' : (daysLeft <= 30 ? 'urgent' : 'normal');

  html += '<div class="section-heading">📋 Extracted Terms</div>';
  html += '<div class="alert-box countdown-alert ' + urgency + '">'
    + '<div class="countdown-alert-num"><div class="countdown-num">' + (daysLeft >= 0 ? daysLeft : 0) + '</div><div class="countdown-label">days left</div></div>'
    + '<div class="alert-body">'
    + '<div class="alert-title">Confidentiality term ends ' + formatDate(expiryDate) + '</div>'
    + '<div class="alert-desc">' + escapeHtml(data.confidentiality.survivalNotes) + '</div>'
    + '</div>'
    + '</div>';

  html += '<div class="info-grid">';
  html += '<div class="info-card">'
    + '<div class="info-card-title">🔒 Confidentiality Term</div>'
    + '<div class="info-card-value">' + data.confidentiality.termYears + ' year' + (data.confidentiality.termYears === 1 ? '' : 's') + '</div>'
    + '<div class="info-card-detail">From date of each disclosure</div>'
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">📤 Permitted Exclusions</div>'
    + data.permittedExclusions.map(function (ex) {
        return '<div class="info-card-detail" style="margin-bottom:6px;">• ' + escapeHtml(ex) + '</div>';
      }).join('')
    + '</div>';

  html += '<div class="info-card">'
    + '<div class="info-card-title">⚖️ Remedies for Breach</div>'
    + data.remedies.map(function (r) {
        return '<div class="info-card-detail" style="margin-bottom:8px;"><strong style="color:var(--ink);">' + escapeHtml(r.label) + '</strong> ' + severityBadge(r.severity) + '<br>' + escapeHtml(r.detail) + '</div>';
      }).join('')
    + '</div>';
  html += '</div>';

  html += '<div class="section-heading">🚩 Risk Flags</div>';
  data.riskFlags.forEach(function (f) {
    html += '<div class="flag-card sev-' + f.severity + '">'
      + '<div class="flag-card-top"><div class="flag-card-title">' + escapeHtml(f.term) + '</div>' + severityBadge(f.severity) + '</div>'
      + '<div class="flag-card-excerpt">&ldquo;' + escapeHtml(f.excerpt) + '&rdquo;</div>'
      + '<div class="flag-card-explain">' + escapeHtml(f.explanation) + '</div>'
      + '</div>';
  });

  return html;
}

// =====================================================================
// Contract type registry
// =====================================================================

var CONTRACT_TYPE_META = {
  vendor: { icon: '🚩', render: renderVendorContract },
  engagement: { icon: '👥', render: renderEngagementContract },
  presignoff: { icon: '🔍', render: renderPresignoffContract },
  nda: { icon: '🤝', render: renderNdaContract }
};

// =====================================================================
// Client / Project / Contract navigation
// =====================================================================

var CLIENTS_DATA = null;
var nav = { clientId: null, projectId: null, contractId: null, section: 'files' };

function findClient(id) {
  return CLIENTS_DATA.clients.filter(function (c) { return c.id === id; })[0];
}
function findProject(client, id) {
  return client.projects.filter(function (p) { return p.id === id; })[0];
}
function findContract(project, id) {
  return project.contracts.filter(function (c) { return c.id === id; })[0];
}

var dashboardView = document.getElementById('dashboardView');
var projectView = document.getElementById('projectView');
var clientsRow = document.getElementById('clientsRow');
var sidebarClientNameEl = document.getElementById('sidebarClientName');
var sidebarList = document.getElementById('sidebarList');
var contractTabs = document.getElementById('contractTabs');
var contractDetail = document.getElementById('contractDetail');

function showView(name) {
  dashboardView.style.display = name === 'dashboard' ? '' : 'none';
  projectView.style.display = name === 'project' ? 'block' : 'none';
}

function renderClientsDashboard() {
  return loadJSON('data/clients.json').then(function (data) {
    CLIENTS_DATA = data;
    clientsRow.innerHTML = '';
    data.clients.forEach(function (client) {
      var totalProjects = client.projects.length;
      var card = document.createElement('div');
      card.className = 'card client-card';
      card.innerHTML = '<div class="client-avatar">' + escapeHtml(client.initials) + '</div>'
        + '<div class="card-title">' + escapeHtml(client.name) + '</div>'
        + '<div class="card-desc">' + escapeHtml(client.industry) + ' &middot; ' + totalProjects + ' project' + (totalProjects === 1 ? '' : 's') + '</div>';
      card.addEventListener('click', function () { openClient(client.id); });
      clientsRow.appendChild(card);
    });

    var addCard = document.createElement('div');
    addCard.className = 'card add-card';
    addCard.innerHTML = '<div class="add-icon">+</div><div>Add Client</div>';
    addCard.addEventListener('click', function () {
      showToast('➕ Adding new clients isn’t wired up in this demo yet');
    });
    clientsRow.appendChild(addCard);
  });
}

function openClient(clientId) {
  nav.clientId = clientId;
  var client = findClient(clientId);
  var firstProject = client.projects[0];
  nav.projectId = firstProject ? firstProject.id : null;
  nav.contractId = firstProject && firstProject.contracts.length ? firstProject.contracts[0].id : null;
  nav.section = 'files';

  showView('project');
  sidebarClientNameEl.innerHTML = '<div class="client-avatar" style="width:34px;height:34px;font-size:13px;border-radius:9px;">' + escapeHtml(client.initials) + '</div><span>' + escapeHtml(client.name) + '</span>';
  renderContractNav();
  renderProjectDetailPane();
}

function renderContractNav() {
  var client = findClient(nav.clientId);

  sidebarList.innerHTML = '';
  client.projects.forEach(function (project) {
    var isActiveProject = project.id === nav.projectId;
    var groupLabel = document.createElement('div');
    groupLabel.className = 'sidebar-group-label sidebar-project-label' + (isActiveProject ? ' active-project' : '');
    groupLabel.textContent = project.name;
    groupLabel.style.cursor = 'pointer';
    groupLabel.addEventListener('click', function () { selectProject(project.id); });
    sidebarList.appendChild(groupLabel);
  });

  var addProjectItem = document.createElement('div');
  addProjectItem.className = 'sidebar-item add-project-item';
  addProjectItem.innerHTML = '<div class="card-icon">+</div><span>Add Project</span>';
  addProjectItem.addEventListener('click', function () {
    showToast('➕ Adding new projects isn’t wired up in this demo yet');
  });
  sidebarList.appendChild(addProjectItem);

  var SECTIONS = [
    { id: 'files', label: '📁 Files' },
    { id: 'final', label: '📄 Summary' },
    { id: 'staffing', label: '👥 Staffing & Timeline' }
  ];
  contractTabs.innerHTML = '';
  SECTIONS.forEach(function (sec) {
    var tab = document.createElement('button');
    tab.className = 'contract-tab' + (nav.section === sec.id ? ' active' : '');
    tab.textContent = sec.label;
    tab.addEventListener('click', function () { selectSection(sec.id); });
    contractTabs.appendChild(tab);
  });
}

function selectProject(projectId) {
  nav.projectId = projectId;
  var client = findClient(nav.clientId);
  var project = findProject(client, projectId);
  nav.contractId = project && project.contracts.length ? project.contracts[0].id : null;
  nav.section = 'files';
  renderContractNav();
  renderProjectDetailPane();
}

function selectContract(contractId) {
  nav.contractId = contractId;
  nav.section = 'files';
  renderContractNav();
  renderProjectDetailPane();
}

function selectSection(sectionId) {
  nav.section = sectionId;
  renderContractNav();
  renderProjectDetailPane();
}

// =====================================================================
// Thinking / loading state helpers
// =====================================================================

function thinkingLoaderHtml(message, steps) {
  var stepsHtml = (steps || []).map(function (s, i) {
    return '<div class="thinking-step" style="animation-delay:' + (i * 0.9) + 's">' + s + '</div>';
  }).join('');
  return '<div class="thinking-loader">';
  + '<div class="thinking-spinner"></div>'
  + '<div class="thinking-text">' + message + '</div>'
  + (stepsHtml ? '<div class="thinking-steps">' + stepsHtml + '</div>' : '')
  + '</div>';
}

function delay(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

// =====================================================================
// Overall project summary renderer
// =====================================================================

function renderOverallSummary(summary) {
  var html = '<div class="overall-summary-panel">';

  html += '<div class="overall-header">';
  html += '<div class="overall-headline">' + escapeHtml(summary.headline) + '</div>';
  html += '<div class="overall-meta-row">';
  html += '<span class="overall-meta-chip">💰 ' + escapeHtml(summary.totalContractValue) + '</span>';
  html += '<span class="overall-meta-chip">📄 ' + summary.activeDocuments + ' document' + (summary.activeDocuments === 1 ? '' : 's') + '</span>';
  html += '</div>';
  html += '</div>';

  html += '<div class="section-heading">🚨 Key Risks Across All Documents</div>';
  summary.keyRisks.forEach(function (r) {
    html += '<div class="flag-card sev-' + r.severity + '">';
    html += '<div class="flag-card-top"><div class="flag-card-title">' + escapeHtml(r.label) + '</div>' + severityBadge(r.severity) + '</div>';
    html += '<div class="flag-card-explain">' + escapeHtml(r.detail) + '</div>';
    html += '</div>';
  });

  html += '<div class="section-heading">⏰ Upcoming Deadlines</div>';
  summary.upcomingDeadlines.forEach(function (d) {
    var icon = d.urgency === 'overdue' ? '⛔' : (d.urgency === 'urgent' ? '⚠️' : '🔔');
    html += '<div class="alert-box ' + (d.urgency || 'normal') + '">';
    html += '<div class="alert-icon">' + icon + '</div>';
    html += '<div class="alert-body">';
    html += '<div class="alert-title">' + escapeHtml(d.label) + '</div>';
    html += '<div class="alert-desc">' + escapeHtml(d.detail) + '</div>';
    html += '</div></div>';
  });

  html += '<div class="section-heading">💳 Payment Summary</div>';
  html += '<div class="info-card"><div class="info-card-detail" style="font-size:13.5px;line-height:1.7;">' + escapeHtml(summary.paymentSummary) + '</div></div>';

  html += '<div class="section-heading">✅ Recommended Actions</div>';
  html += '<div class="info-card"><ul style="margin:0;padding-left:18px;color:var(--ink);font-size:13px;line-height:2;">';
  summary.recommendedActions.forEach(function (a) {
    html += '<li>' + escapeHtml(a) + '</li>';
  });
  html += '</ul></div>';

  html += '</div>';
  return html;
}

// =====================================================================
// Calendar + reminders from all contracts in the project
// =====================================================================

function renderProjectCalendarSection(project) {
  return Promise.all(
    project.contracts.map(function (cm) { return loadJSON(cm.dataFile); })
  ).then(function (allData) {
    var html = '';
    var hasAnyCalendar = false;

    allData.forEach(function (data) {
      if (data.versions) {
        var activeVer = data.versions.find(function (v) { return v.version === (activeVersions[data.contractId] || data.latestVersion); }) || data.versions[0];
        data = Object.assign({}, data, activeVer);
      }

      if (data.calendarEvents && data.calendarEvents.length) {
        hasAnyCalendar = true;
        html += '<div class="section-subheading">' + escapeHtml(data.vendor || data.clientOrProject || data.counterparty || data.documentName) + '</div>';
        data.calendarEvents.forEach(function (ev) {
          var evDate = resolveOffsetDate(ev.offsetDays);
          var synced = isEventSynced(ev.id);
          var daysAway = daysUntil(evDate);
          var urgency = daysAway < 0 ? 'overdue' : (daysAway <= 14 ? 'urgent' : 'normal');
          var icon = urgency === 'overdue' ? '⛔' : (urgency === 'urgent' ? '⚠️' : '🔔');
          var chipText = daysAway < 0
            ? 'Missed by ' + Math.abs(daysAway) + ' day' + (Math.abs(daysAway) === 1 ? '' : 's')
            : (daysAway === 0 ? 'Today' : 'In ' + daysAway + ' day' + (daysAway === 1 ? '' : 's'));
          html += '<div class="alert-box ' + urgency + '">';
          html += '<div class="alert-icon">' + icon + '</div>';
          html += '<div class="alert-body">';
          html += '<div class="alert-top">';
          html += '<div class="alert-title">' + escapeHtml(ev.title) + '</div>';
          html += '<div class="alert-date-chip">' + formatDate(evDate) + ' &middot; ' + chipText + '</div>';
          html += '</div>';
          html += '<div class="alert-desc">' + escapeHtml(ev.detail) + '</div>';
          html += '<div class="timeline-card-actions">';
          html += '<button class="btn btn-primary" data-action="sync-event" data-event-id="' + ev.id + '" data-event-title="' + escapeHtml(ev.title) + '" ' + (synced ? 'disabled' : '') + '>';
          html += (synced ? '✓ Synced to Google Calendar' : '📆 Sync to Google Calendar') + '</button>';
          html += '</div>';
          html += '</div></div>';
        });
      }

      if (data.reminders && data.reminders.length && data.terminationMilestone && data.terminationMilestone.terminationOffsetDays !== undefined) {
        hasAnyCalendar = true;
        var terminationDate = resolveOffsetDate(data.terminationMilestone.terminationOffsetDays);
        html += '<div id="tour-reminder-anchor" class="section-heading" style="margin-top:24px;">📧 Email Reminder Timeline — ' + escapeHtml(data.vendor || data.clientOrProject || data.counterparty || data.documentName) + '</div>';
        html += '<div class="reminder-row">';
        data.reminders.forEach(function (rem) {
          var remDate = new Date(terminationDate);
          remDate.setDate(remDate.getDate() - rem.daysBefore);
          var sent = daysUntil(remDate) <= 0;
          html += '<div class="reminder-card ' + (sent ? 'sent' : 'upcoming') + '">';
          html += '<div class="reminder-card-days">T&minus;' + rem.daysBefore + '</div>';
          html += '<div class="reminder-card-sub">' + formatDate(remDate) + ' &middot; ' + escapeHtml(rem.recipient) + '</div>';
          html += '<div class="reminder-card-status">' + (sent ? '✓ Sent' : 'Scheduled') + '</div>';
          html += '</div>';
        });
        html += '</div>';
      }
    });

    if (!hasAnyCalendar) {
      html += '<p style="color:var(--muted);font-size:13px;">No calendar events or reminders defined for this project.</p>';
    }
    return html;
  });
}

// =====================================================================
// Staffing & Timeline section renderer
// =====================================================================

function renderStaffingSection(project) {
  return Promise.all([
    loadJSON('data/team.json'),
    Promise.all(project.contracts.map(function (cm) { return loadJSON(cm.dataFile); }))
  ]).then(function (results) {
    var team = results[0];
    var allData = results[1];
    var html = '';
    var hasStaffing = false;
    var hasTimeline = false;

    allData.forEach(function (data) {
      if (data.resourceRequirements) {
        hasStaffing = true;
        var docLabel = escapeHtml(data.clientOrProject || data.vendor || data.documentName);

        html += '<div class="section-subheading">' + docLabel + '</div>';

        html += '<div id="tour-staffing-resources" class="section-heading">🧩 Resource Requirements</div>';
        html += '<table class="data-table"><thead><tr><th>Role</th><th>Headcount</th><th>Allocation</th><th>Skills Needed</th></tr></thead><tbody>';
        data.resourceRequirements.forEach(function (r) {
          html += '<tr><td>' + escapeHtml(r.role) + '</td><td>' + r.count + '</td><td>' + r.allocationPercent + '%</td><td>' + r.skillsNeeded.map(escapeHtml).join(', ') + '</td></tr>';
        });
        html += '</tbody></table>';

        html += '<div id="tour-staffing-suggestions" class="section-heading">💡 Team Suggestions <span class="badge badge-neutral" style="text-transform:none;">Matched against current bandwidth</span></div>';
        var suggestions = computeTeamSuggestions(data.resourceRequirements, team.teamMembers);
        suggestions.forEach(function (s) {
          if (s.candidates.length === 0) {
            html += '<div class="suggestion-card"><div><div class="suggestion-role">' + escapeHtml(s.requirement.role) + '</div><div class="suggestion-name">No internal match found</div></div><div class="suggestion-pill warn">Needs hiring / contractor</div></div>';
            return;
          }
          s.candidates.forEach(function (c) {
            var warn = c.availablePercent < 25;
            html += '<div class="suggestion-card">';
            html += '<div><div class="suggestion-role">' + escapeHtml(s.requirement.role) + '</div>';
            html += '<div class="suggestion-name">' + escapeHtml(c.member.name) + '</div>';
            html += '<div class="suggestion-meta">' + escapeHtml(c.member.skills.join(', ')) + '</div></div>';
            html += '<div class="suggestion-pill' + (warn ? ' warn' : '') + '">' + c.availablePercent + '% available (' + c.availableHours + 'h/wk free)</div>';
            html += '</div>';
          });
        });
      }
    });

    if (hasStaffing) {
      html += '<div id="tour-staffing-bandwidth" class="section-heading">👥 Team Bandwidth <span class="badge badge-neutral" style="text-transform:none;">' + escapeHtml(team.sourceLabel) + '</span></div>';
      html += '<table class="data-table"><thead><tr><th>Name</th><th>Role</th><th>Allocated</th><th>Available</th></tr></thead><tbody>';
      team.teamMembers.forEach(function (m) {
        var availableHours = m.weeklyCapacityHours - m.allocatedHours;
        var utilPercent = Math.round((m.allocatedHours / m.weeklyCapacityHours) * 100);
        var barClass = utilPercent >= 85 ? 'high' : (utilPercent >= 60 ? 'medium' : '');
        html += '<tr><td>' + escapeHtml(m.name) + '</td><td>' + escapeHtml(m.role) + '</td>';
        html += '<td><span class="util-bar-wrap"><span class="util-bar-fill ' + barClass + '" style="width:' + utilPercent + '%"></span></span>' + m.allocatedHours + 'h / ' + m.weeklyCapacityHours + 'h</td>';
        html += '<td>' + availableHours + 'h/wk</td></tr>';
      });
      html += '</tbody></table>';
    }

    allData.forEach(function (data) {
      if (data.timeline && data.timeline.milestones && data.timeline.milestones.length) {
        hasTimeline = true;
        var docLabel = escapeHtml(data.clientOrProject || data.vendor || data.documentName);
        html += '<div id="tour-staffing-timeline" class="section-heading">🗓️ Milestone Timeline — ' + docLabel + '</div>';
        html += '<div class="timeline">';
        data.timeline.milestones.forEach(function (m) {
          var mDate = resolveOffsetDate(m.offsetDays);
          var eventId = data.contractId + '-' + m.id;
          var synced = isEventSynced(eventId);
          var isPast = daysUntil(mDate) < 0;
          html += '<div class="timeline-item' + (isPast ? ' done' : '') + '">';
          html += '<div class="timeline-dot"></div>';
          html += '<div class="timeline-card">';
          html += '<div class="timeline-card-top"><div class="timeline-card-title">' + escapeHtml(m.name) + '</div><div class="timeline-card-date">' + formatDate(mDate) + '</div></div>';
          html += '<div class="timeline-card-desc">' + escapeHtml(m.description) + '</div>';
          html += '<div class="timeline-card-actions">';
          html += '<button class="btn btn-primary" data-action="sync-event" data-event-id="' + eventId + '" data-event-title="' + escapeHtml(m.name) + '" ' + (synced ? 'disabled' : '') + '>';
          html += (synced ? '✓ Synced to Google Calendar' : '📆 Sync to Google Calendar') + '</button>';
          html += '</div></div></div>';
        });
        html += '</div>';
      }
    });

    if (!hasStaffing && !hasTimeline) {
      html += '<p style="color:var(--muted);font-size:13px;">No staffing or timeline data available for this project.</p>';
    }

    return html;
  });
}

// =====================================================================
// Files section renderer
// =====================================================================

function renderFilesSection(project) {
  var html = '<div class="files-section">';

  html += '<div class="files-toolbar">';
  html += '<div class="files-toolbar-left">';
  html += '<span class="files-count">' + project.contracts.length + ' document' + (project.contracts.length === 1 ? '' : 's') + ' in this project</span>';
  html += '</div>';
  html += '<button class="btn btn-generate" data-action="generate-overall">✨ Generate Overall Contract</button>';
  html += '</div>';

  html += '<div class="file-tabs">';
  project.contracts.forEach(function (cm) {
    var icon = (CONTRACT_TYPE_META[cm.type] || {}).icon || '📄';
    var isActive = cm.id === nav.contractId;
    html += '<button class="file-tab' + (isActive ? ' active' : '') + '" data-action="select-file" data-contract-id="' + cm.id + '">';
    html += '<span>' + icon + '</span><span>' + escapeHtml(cm.name) + '</span>';
    html += '</button>';
  });
  html += '</div>';

  html += '<div class="file-content" id="fileContent"><p>Loading...</p></div>';
  html += '</div>';
  return html;
}

function loadFileContent(project) {
  var contractMeta = findContract(project, nav.contractId);
  if (!contractMeta) return;
  var fileContentEl = document.getElementById('fileContent');
  if (!fileContentEl) return;
  fileContentEl.innerHTML = '<p>Loading extracted contract data...</p>';
  var renderer = (CONTRACT_TYPE_META[contractMeta.type] || {}).render;
  loadJSON(contractMeta.dataFile).then(function (data) {
    var result = renderer(data);
    if (result && typeof result.then === 'function') {
      return result.then(function (htmlStr) { fileContentEl.innerHTML = htmlStr; });
    }
    fileContentEl.innerHTML = result;
  });
}

// =====================================================================
// Main project detail pane renderer
// =====================================================================

function renderProjectDetailPane() {
  var client = findClient(nav.clientId);
  var project = findProject(client, nav.projectId);
  contractDetail.innerHTML = '<p>Loading...</p>';
  if (!project) return;

  if (nav.section === 'files') {
    contractDetail.innerHTML = renderFilesSection(project);
    loadFileContent(project);

  } else if (nav.section === 'final') {
    var summary = project.overallSummary;
    if (!summary) {
      contractDetail.innerHTML = '<p style="color:var(--muted);font-size:13px;">No overall summary available for this project.</p>';
      return;
    }
    contractDetail.innerHTML = '<div class="thinking-loader">'
      + '<div class="thinking-spinner"></div>'
      + '<div class="thinking-text">Generating overall contract summary…</div>'
      + '<div class="thinking-steps">'
      + '<div class="thinking-step" style="animation-delay:0s">📄 Reading all documents in project</div>'
      + '<div class="thinking-step" style="animation-delay:0.9s">🔍 Extracting payment &amp; penalty terms</div>'
      + '<div class="thinking-step" style="animation-delay:1.8s">🚨 Identifying cross-document risks</div>'
      + '<div class="thinking-step" style="animation-delay:2.7s">📅 Aggregating calendar &amp; reminders</div>'
      + '<div class="thinking-step" style="animation-delay:3.6s">✅ Finalising recommendations</div>'
      + '</div>'
      + '</div>';
    Promise.all([delay(5000), renderProjectCalendarSection(project)]).then(function (results) {
      var calHtml = results[1];
      var html = renderOverallSummary(summary);
      html += '<div id="tour-calendar-anchor" class="section-heading">🔔 Contract Calendar &amp; Reminders</div>' + calHtml;
      contractDetail.innerHTML = html;
    });

  } else if (nav.section === 'staffing') {
    contractDetail.innerHTML = '<div class="thinking-loader">'
      + '<div class="thinking-spinner"></div>'
      + '<div class="thinking-text">Analysing team bandwidth &amp; requirements…</div>'
      + '<div class="thinking-steps">'
      + '<div class="thinking-step" style="animation-delay:0s">🧩 Loading resource requirements</div>'
      + '<div class="thinking-step" style="animation-delay:0.5s">👥 Matching against team bandwidth</div>'
      + '<div class="thinking-step" style="animation-delay:1.0s">🗓️ Building milestone timeline</div>'
      + '</div>'
      + '</div>';
    Promise.all([delay(1500), renderStaffingSection(project)]).then(function (results) {
      contractDetail.innerHTML = results[1];
    });
  }
}

// =====================================================================
// Header / user menu
// =====================================================================

var userBox = document.getElementById('userBox');
var userMenu = document.getElementById('userMenu');
userBox.addEventListener('click', function () {
  userMenu.classList.toggle('open');
});

document.addEventListener('click', function (e) {
  if (!userBox.contains(e.target)) {
    userMenu.classList.remove('open');
  }
});

document.getElementById('logoutBtn').addEventListener('click', function (e) {
  e.stopPropagation();
  localStorage.removeItem('loggedIn');
  window.location.href = 'index.html';
});

document.getElementById('restartTourBtn').addEventListener('click', function () {
  if (typeof restartGuidedTour === 'function') restartGuidedTour();
});

document.getElementById('backToDashboard').addEventListener('click', function () {
  showView('dashboard');
});

renderClientsDashboard().then(function () {
  if (typeof initGuidedTour === 'function') initGuidedTour();
});

// ---- Delegated clicks for in-contract actions (calendar sync, version switch, compare, file select, generate) ----
contractDetail.addEventListener('click', function (e) {
  var target = e.target.closest('[data-action]');
  if (!target) return;

  var action = target.dataset.action;

  if (action === 'sync-event') {
    var eventId = target.dataset.eventId;
    var eventTitle = target.dataset.eventTitle;
    markEventSynced(eventId);
    target.disabled = true;
    target.innerHTML = '✓ Synced to Google Calendar';
    showToast('📆 &ldquo;' + eventTitle + '&rdquo; added to Google Calendar');

  } else if (action === 'select-file') {
    var fileContractId = target.dataset.contractId;
    nav.contractId = fileContractId;
    var client = findClient(nav.clientId);
    var project = findProject(client, nav.projectId);
    var fileContentEl = document.getElementById('fileContent');
    document.querySelectorAll('.file-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.contractId === fileContractId);
    });
    if (fileContentEl) {
      fileContentEl.innerHTML = '<p>Loading extracted contract data...</p>';
      var contractMeta = findContract(project, fileContractId);
      var renderer = (CONTRACT_TYPE_META[contractMeta.type] || {}).render;
      loadJSON(contractMeta.dataFile).then(function (data) {
        var result = renderer(data);
        if (result && typeof result.then === 'function') {
          return result.then(function (htmlStr) { fileContentEl.innerHTML = htmlStr; });
        }
        fileContentEl.innerHTML = result;
      });
    }

  } else if (action === 'generate-overall') {
    selectSection('final');

  } else if (action === 'switch-version') {
    e.preventDefault();
    var contractId = target.dataset.contractId;
    activeVersions[contractId] = target.dataset.version;
    renderProjectDetailPane();

  } else if (action === 'toggle-compare') {
    var compareContractId = target.dataset.contractId;
    compareModeContracts[compareContractId] = !compareModeContracts[compareContractId];
    renderProjectDetailPane();
  }
});

// =====================================================================
// Chatbot (LLM Foundry) — unchanged from original implementation
// =====================================================================

var API_KEY_STORAGE = 'llmfoundry_token';

function getApiKey(forcePrompt) {
  var key = forcePrompt ? null : localStorage.getItem(API_KEY_STORAGE);
  if (!key) {
    key = window.prompt('Enter your LLM Foundry API key:');
    if (key) {
      localStorage.setItem(API_KEY_STORAGE, key);
    }
  }
  return key;
}

var chatPanel = document.getElementById('chatPanel');
var chatMessagesEl = document.getElementById('chatMessages');

var PRESET_QA = [
  {
    question: '� The NimbusCloud Vendor Agreement auto-renews in 13 days — what should I do?',
    answer: 'The renewal window has already passed. If you want to exit, you must send a termination notice <b>immediately</b> — but be aware of the <b>40% early termination penalty</b> on remaining contract value, payable within 15 days. If you intend to renew, prioritise completing and signing the <b>Data Residency Addendum</b> (currently unsigned with 3 open flags: no named DR region, undefined "approved region"). I recommend an urgent call with legal today.'
  },
  {
    question: '📄 The Data Residency Addendum is still unsigned — is that blocking anything?',
    answer: 'Yes — the <b>Data Residency Addendum (Draft)</b> is under legal review with 3 unresolved flags: no named disaster-recovery region, undefined "approved region", and no SLA for data retrieval post-termination. If the NimbusCloud Vendor Agreement auto-renews in 13 days without this addendum signed, you\'ll be operating under the base contract without data residency protections. Push legal to resolve the 3 flags and get it signed before the renewal date.'
  },
  {
    question: '👥 Can Aditi Sharma take on the NimbusCloud Migration SOW alone?',
    answer: '<b>Aditi Sharma</b> (Backend Developer) has only <b>37% availability — 15h/wk free</b>. The Migration SOW requires a Backend Developer at 60% allocation (approximately 24h/wk). That\'s a <b>9h/wk shortfall</b>. With the Workload Assessment milestone due in ~26 days, this is a delivery risk. I recommend either reducing Aditi\'s allocation on another project or bringing in a contractor for the migration sprint.'
  },
  {
    question: '📅 The Migration SOW Workload Assessment is due in 26 days — are we on track?',
    answer: 'The Workload Assessment milestone is the first major deliverable on the <b>NimbusCloud Migration SOW (USD 96,000 fixed)</b>. Current resourcing shows a gap — the Backend Developer role is under-staffed and the Project Manager (<b>Karan Singh</b>) is at 75% allocation. With 26 days to go, I\'d recommend locking the team assignments this week, confirming the scope checklist with NimbusCloud, and scheduling a mid-point check-in at day 13.'
  },
  {
    question: '� If we terminate the NimbusCloud contract today, what\'s the financial impact?',
    answer: 'Terminating the <b>NimbusCloud Vendor Agreement</b> today would trigger a <b>40% early termination penalty</b> on the remaining contract value (Net 45 quarterly invoicing at USD 48K/quarter). Additionally, the <b>Migration SOW (USD 96K)</b> would need to be reviewed for milestone-based payments already incurred. Total exposure could be <b>USD 20K–40K+</b> depending on remaining term. I strongly recommend a legal and finance review before issuing any termination notice.'
  },
  {
    question: '� The Mutual NDA expires in ~22 days — do we need to renew it?',
    answer: 'The <b>Mutual NDA</b> with NimbusCloud expires in ~22 days. The confidentiality term will lapse, though trade secret provisions survive indefinitely — but without a clear definition of what qualifies as a trade secret. If active work on the Migration SOW and Data Residency Addendum continues past the NDA expiry, you\'ll be sharing sensitive infrastructure data without formal confidentiality cover. I recommend initiating NDA renewal this week alongside the vendor agreement review.'
  }
];

function appendMessage(role, html) {
  var el = document.createElement('div');
  el.className = 'msg ' + role;
  el.innerHTML = html;
  chatMessagesEl.appendChild(el);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  return el;
}

function showPresetChips() {
  if (chatMessagesEl.querySelector('.chat-presets')) return;
  var wrap = document.createElement('div');
  wrap.className = 'chat-presets';
  PRESET_QA.forEach(function (item, i) {
    var btn = document.createElement('button');
    btn.className = 'chat-preset-chip';
    btn.textContent = item.question;
    btn.addEventListener('click', function () {
      wrap.remove();
      appendMessage('user', item.question);
      var thinkingEl = appendMessage('bot', '<span class="chat-thinking">AI is thinking<span class="chat-dots"><span>.</span><span>.</span><span>.</span></span></span>');
      setTimeout(function () {
        thinkingEl.innerHTML = item.answer;
        chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
      }, 3000);
    });
    wrap.appendChild(btn);
  });
  chatMessagesEl.appendChild(wrap);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

document.getElementById('chatCloseBtn').addEventListener('click', function () {
  chatPanel.classList.remove('open');
});

document.getElementById('chatbotCard').addEventListener('click', function () {
  chatPanel.classList.toggle('open');
  if (chatPanel.classList.contains('open')) {
    showPresetChips();
  }
});
