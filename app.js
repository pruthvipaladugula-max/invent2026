if (localStorage.getItem('loggedIn') !== 'true') {
  window.location.href = 'index.html';
}

// =====================================================================
// Project registry
// =====================================================================

var PROJECTS = {
  project1: {
    name: 'Vendor Risk Monitor',
    icon: '🚩',
    shortDesc: 'Payment terms, auto-renewal & risk flags for a signed vendor contract.',
    dataFile: 'data/project1.json',
    render: renderProject1
  },
  project2: {
    name: 'New Engagement',
    icon: '👥',
    shortDesc: 'Resourcing needs and milestones for a new project SOW.',
    dataFile: 'data/project2.json',
    render: renderProject2
  },
  project3: {
    name: 'Pre-Signoff Review',
    icon: '🔍',
    shortDesc: 'What to check before signing a draft agreement.',
    dataFile: 'data/project3.json',
    render: renderProject3
  }
};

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
// Project 1 — Vendor Risk Monitor
// =====================================================================

var activeVersions = {};
var compareModeProjects = {};

function renderVersionSwitcher(projectKey, versions, activeVersion) {
  var html = '<div class="version-switcher">';
  versions.forEach(function (v) {
    var isActive = v.version === activeVersion;
    html += '<button class="version-tab' + (isActive ? ' active' : '') + '" data-action="switch-version" data-project-key="' + projectKey + '" data-version="' + v.version + '">'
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

function renderProject1(data) {
  var activeVersion = activeVersions.project1 || data.latestVersion;
  var version = data.versions.find(function (v) { return v.version === activeVersion; }) || data.versions[0];
  var viewData = Object.assign({ title: data.title, vendor: data.vendor }, version);
  var compareMode = !!compareModeProjects.project1;

  var html = '<div class="view-toggle-row">';
  html += compareMode
    ? '<div class="project-tag" style="margin:0;">Comparing ' + data.versions.length + ' versions</div>'
    : renderVersionSwitcher('project1', data.versions, version.version);
  html += '<button class="btn btn-outline compare-toggle-btn" data-action="toggle-compare" data-project-key="project1">'
    + (compareMode ? '📑 Back to Tab View' : '🔀 Compare Versions') + '</button>';
  html += '</div>';

  if (compareMode) {
    html += renderVersionComparison(data);
    return html;
  }

  if (version.statusLabel !== 'Current') {
    html += '<div class="status-banner">🗂️ You are viewing a superseded version (' + escapeHtml(version.version) + '). '
      + '<a href="#" data-action="switch-version" data-project-key="project1" data-version="' + data.latestVersion + '" style="color:inherit;text-decoration:underline;">Jump to current version</a></div>';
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

  html += '<div class="section-heading">🔔 Contract Calendar &amp; Reminders</div>';

  version.calendarEvents.forEach(function (ev) {
    var evDate = resolveOffsetDate(ev.offsetDays);
    var synced = isEventSynced(ev.id);
    var daysAway = daysUntil(evDate);
    var urgency = daysAway < 0 ? 'overdue' : (daysAway <= 14 ? 'urgent' : 'normal');
    var icon = urgency === 'overdue' ? '⛔' : (urgency === 'urgent' ? '⚠️' : '🔔');
    var chipText = daysAway < 0
      ? 'Missed by ' + Math.abs(daysAway) + ' day' + (Math.abs(daysAway) === 1 ? '' : 's')
      : (daysAway === 0 ? 'Today' : 'In ' + daysAway + ' day' + (daysAway === 1 ? '' : 's'));

    html += '<div class="alert-box ' + urgency + '">'
      + '<div class="alert-icon">' + icon + '</div>'
      + '<div class="alert-body">'
      + '<div class="alert-top">'
      + '<div class="alert-title">' + escapeHtml(ev.title) + '</div>'
      + '<div class="alert-date-chip">' + formatDate(evDate) + ' &middot; ' + chipText + '</div>'
      + '</div>'
      + '<div class="alert-desc">' + escapeHtml(ev.detail) + '</div>'
      + '<div class="timeline-card-actions">'
      + '<button class="btn btn-primary" data-action="sync-event" data-event-id="' + ev.id + '" data-event-title="' + escapeHtml(ev.title) + '" ' + (synced ? 'disabled' : '') + '>'
      + (synced ? '✓ Synced to Google Calendar' : '📆 Sync to Google Calendar') + '</button>'
      + '</div>'
      + '</div>'
      + '</div>';
  });

  html += '<div class="section-heading" style="margin-top:32px;">📧 Email Reminder Timeline</div>';
  html += '<div class="reminder-row">';
  version.reminders.forEach(function (rem) {
    var remDate = new Date(terminationDate);
    remDate.setDate(remDate.getDate() - rem.daysBefore);
    var sent = daysUntil(remDate) <= 0;
    html += '<div class="reminder-card ' + (sent ? 'sent' : 'upcoming') + '">'
      + '<div class="reminder-card-days">T&minus;' + rem.daysBefore + '</div>'
      + '<div class="reminder-card-sub">' + formatDate(remDate) + ' &middot; ' + escapeHtml(rem.recipient) + '</div>'
      + '<div class="reminder-card-status">' + (sent ? '✓ Sent' : 'Scheduled') + '</div>'
      + '</div>';
  });
  html += '</div>';

  return html;
}

// =====================================================================
// Project 2 — New Engagement Resourcing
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

function renderProject2(data) {
  return loadJSON('data/team.json').then(function (team) {
    var html = docHeaderHtml(data);

    html += '<div class="section-heading">📋 Extracted Contract Terms</div>';
    html += renderCoreMetadataCards(data);

    html += '<div class="section-heading">🧩 Resource Requirements</div>';
    html += '<table class="data-table"><thead><tr><th>Role</th><th>Headcount</th><th>Allocation</th><th>Skills Needed</th></tr></thead><tbody>';
    data.resourceRequirements.forEach(function (r) {
      html += '<tr><td>' + escapeHtml(r.role) + '</td><td>' + r.count + '</td><td>' + r.allocationPercent + '%</td><td>' + r.skillsNeeded.map(escapeHtml).join(', ') + '</td></tr>';
    });
    html += '</tbody></table>';

    html += '<div class="section-heading">💡 Team Suggestions <span class="badge badge-neutral" style="text-transform:none;">Matched against current bandwidth</span></div>';
    var suggestions = computeTeamSuggestions(data.resourceRequirements, team.teamMembers);
    suggestions.forEach(function (s) {
      if (s.candidates.length === 0) {
        html += '<div class="suggestion-card"><div><div class="suggestion-role">' + escapeHtml(s.requirement.role) + '</div><div class="suggestion-name">No internal match found</div></div><div class="suggestion-pill warn">Needs hiring / contractor</div></div>';
        return;
      }
      s.candidates.forEach(function (c) {
        var warn = c.availablePercent < 25;
        html += '<div class="suggestion-card">'
          + '<div><div class="suggestion-role">' + escapeHtml(s.requirement.role) + '</div>'
          + '<div class="suggestion-name">' + escapeHtml(c.member.name) + '</div>'
          + '<div class="suggestion-meta">' + escapeHtml(c.member.skills.join(', ')) + '</div></div>'
          + '<div class="suggestion-pill' + (warn ? ' warn' : '') + '">' + c.availablePercent + '% available (' + c.availableHours + 'h/wk free)</div>'
          + '</div>';
      });
    });

    html += '<div class="section-heading">👥 Team Bandwidth <span class="badge badge-neutral" style="text-transform:none;">' + escapeHtml(team.sourceLabel) + '</span></div>';
    html += '<table class="data-table"><thead><tr><th>Name</th><th>Role</th><th>Allocated</th><th>Available</th></tr></thead><tbody>';
    team.teamMembers.forEach(function (m) {
      var availableHours = m.weeklyCapacityHours - m.allocatedHours;
      var utilPercent = Math.round((m.allocatedHours / m.weeklyCapacityHours) * 100);
      var barClass = utilPercent >= 85 ? 'high' : (utilPercent >= 60 ? 'medium' : '');
      html += '<tr><td>' + escapeHtml(m.name) + '</td><td>' + escapeHtml(m.role) + '</td>'
        + '<td><span class="util-bar-wrap"><span class="util-bar-fill ' + barClass + '" style="width:' + utilPercent + '%"></span></span>' + m.allocatedHours + 'h / ' + m.weeklyCapacityHours + 'h</td>'
        + '<td>' + availableHours + 'h/wk</td></tr>';
    });
    html += '</tbody></table>';

    html += '<div class="section-heading">🗓️ Milestone Timeline</div>';
    html += '<div class="timeline">';
    data.timeline.milestones.forEach(function (m) {
      var mDate = resolveOffsetDate(m.offsetDays);
      var synced = isEventSynced('p2-' + m.id);
      var isPast = daysUntil(mDate) < 0;
      html += '<div class="timeline-item' + (isPast ? ' done' : '') + '">'
        + '<div class="timeline-dot"></div>'
        + '<div class="timeline-card">'
        + '<div class="timeline-card-top"><div class="timeline-card-title">' + escapeHtml(m.name) + '</div><div class="timeline-card-date">' + formatDate(mDate) + '</div></div>'
        + '<div class="timeline-card-desc">' + escapeHtml(m.description) + '</div>'
        + '<div class="timeline-card-actions">'
        + '<button class="btn btn-primary" data-action="sync-event" data-event-id="p2-' + m.id + '" data-event-title="' + escapeHtml(m.name) + '" ' + (synced ? 'disabled' : '') + '>'
        + (synced ? '✓ Synced to Google Calendar' : '📆 Sync to Google Calendar') + '</button>'
        + '</div>'
        + '</div>'
        + '</div>';
    });
    html += '</div>';

    return html;
  });
}

// =====================================================================
// Project 3 — Pre-Signoff Review
// =====================================================================

function renderProject3(data) {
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
// Dashboard / sidebar / navigation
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

var dashboardView = document.getElementById('dashboardView');
var projectView = document.getElementById('projectView');
var sidebarList = document.getElementById('sidebarList');
var projectContent = document.getElementById('projectContent');

function renderSidebar(activeKey) {
  sidebarList.innerHTML = '';
  Object.keys(PROJECTS).forEach(function (key) {
    var project = PROJECTS[key];
    var item = document.createElement('div');
    item.className = 'sidebar-item' + (key === activeKey ? ' active' : '');
    item.innerHTML = '<div class="card-icon">' + project.icon + '</div><span>' + project.name + '</span>';
    item.addEventListener('click', function () {
      openProject(key);
    });
    sidebarList.appendChild(item);
  });
}

var currentProjectKey = null;

function renderProjectContent(key) {
  var project = PROJECTS[key];
  return loadJSON(project.dataFile).then(function (data) {
    var result = project.render(data);
    if (result && typeof result.then === 'function') {
      return result.then(function (htmlStr) {
        projectContent.innerHTML = htmlStr;
      });
    }
    projectContent.innerHTML = result;
  });
}

function openProject(key) {
  dashboardView.style.display = 'none';
  projectView.style.display = 'block';
  renderSidebar(key);
  projectContent.innerHTML = '<p>Loading extracted contract data...</p>';
  currentProjectKey = key;
  delete activeVersions[key];
  delete compareModeProjects[key];
  renderProjectContent(key);
}

function showDashboard() {
  projectView.style.display = 'none';
  dashboardView.style.display = 'block';
}

function renderDashboardCards() {
  var cardsRow = document.getElementById('cardsRow');
  cardsRow.innerHTML = '';
  Object.keys(PROJECTS).forEach(function (key) {
    var project = PROJECTS[key];
    var card = document.createElement('div');
    card.className = 'card';
    card.dataset.key = key;
    card.innerHTML = '<div class="card-icon">' + project.icon + '</div>' + escapeHtml(project.name) + '<div class="card-desc">' + escapeHtml(project.shortDesc) + '</div>';
    card.addEventListener('click', function () {
      openProject(key);
    });
    cardsRow.appendChild(card);
  });
}

renderDashboardCards();

document.getElementById('backToDashboard').addEventListener('click', showDashboard);

// ---- Delegated clicks for in-project actions (calendar sync, version switch) ----
projectContent.addEventListener('click', function (e) {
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
  } else if (action === 'switch-version') {
    e.preventDefault();
    var projectKey = target.dataset.projectKey;
    activeVersions[projectKey] = target.dataset.version;
    renderProjectContent(projectKey);
  } else if (action === 'toggle-compare') {
    var comparePK = target.dataset.projectKey;
    compareModeProjects[comparePK] = !compareModeProjects[comparePK];
    renderProjectContent(comparePK);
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
var chatInput = document.getElementById('chatInput');
var chatHistory = [];

function appendMessage(role, text) {
  var el = document.createElement('div');
  el.className = 'msg ' + role;
  el.textContent = text;
  chatMessagesEl.appendChild(el);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  return el;
}

async function sendChatMessage() {
  var text = chatInput.value.trim();
  if (!text) return;
  chatInput.value = '';
  appendMessage('user', text);
  chatHistory.push({ role: 'user', content: text });
  var thinkingEl = appendMessage('bot', 'Thinking...');

  var token = getApiKey(false);
  if (!token) {
    thinkingEl.textContent = 'An API key is required to use the chatbot.';
    return;
  }

  try {
    var response = await fetch('https://llmfoundry.straive.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token + ':my-test-project'
      },
      credentials: 'include',
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: chatHistory
      })
    });

    var data = await response.json();

    if (!response.ok) {
      if (response.status === 401) {
        localStorage.removeItem(API_KEY_STORAGE);
      }
      throw new Error((data && data.error && data.error.message) || 'Request failed (' + response.status + ')');
    }

    var reply = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    thinkingEl.textContent = reply || 'No response received.';
    chatHistory.push({ role: 'assistant', content: reply || '' });
  } catch (err) {
    thinkingEl.textContent = 'Error: ' + err.message;
  }
}

document.getElementById('chatSendBtn').addEventListener('click', sendChatMessage);
chatInput.addEventListener('keydown', function (e) {
  if (e.key === 'Enter') {
    sendChatMessage();
  }
});

document.getElementById('chatKeyBtn').addEventListener('click', function () {
  getApiKey(true);
});

document.getElementById('chatCloseBtn').addEventListener('click', function () {
  chatPanel.classList.remove('open');
});

document.getElementById('chatbotCard').addEventListener('click', function () {
  chatPanel.classList.toggle('open');
  if (chatPanel.classList.contains('open')) {
    getApiKey(false);
    chatInput.focus();
  }
});
