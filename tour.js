// =====================================================================
// ContractIQ — Guided Tour
// Uses localStorage key 'contractiq_tour_done' to track first-time users
// =====================================================================

(function () {
  var TOUR_KEY = 'contractiq_tour_done';

  // ---- Tour step definitions ----
  // Each step: { targetFn, title, body, position, onEnter, onExit, waitFor }
  // targetFn: function returning the DOM element to highlight (called fresh each step)
  // position: 'bottom' | 'top' | 'left' | 'right' | 'center'
  // onEnter: optional fn called when this step activates
  // waitFor: optional ms delay before allowing "Next" (for animations)

  var DASHBOARD_STEPS = [
    {
      targetFn: function () { return document.getElementById('clientsRow'); },
      title: '🏢 Client Projects',
      body: 'Each card here represents a client. Click any card to explore their contracts, risks, and timelines.',
      position: 'top',
    },
    {
      targetFn: function () { return document.getElementById('userBox'); },
      title: '👤 Your Profile',
      body: 'Access your profile and log out from here. Your session is stored locally.',
      position: 'bottom-left',
    },
    {
      targetFn: function () { return document.querySelector('.chatbot-wrap'); },
      title: '🤖 AI Assistant',
      body: 'Click the robot icon anytime to ask the AI about any contract — terms, risks, deadlines, and more.',
      position: 'top-left',
    },
  ];

  // Helper: click a section tab by its text label
  function clickSectionTab(label) {
    var tabs = document.querySelectorAll('#contractTabs .contract-tab');
    tabs.forEach(function (t) {
      if (t.textContent.indexOf(label) !== -1) t.click();
    });
  }

  var PROJECT_STEPS = [
    // ---- Files section ----
    {
      targetFn: function () { return document.getElementById('sidebarList'); },
      title: '📂 Project Navigator',
      body: 'All projects for this client are listed here. Click any project name to switch to it instantly.',
      position: 'right',
    },
    {
      targetFn: function () { return document.getElementById('contractTabs'); },
      title: '🗂️ Three Powerful Views',
      body: 'Every project has three sections: <b>Files</b> for individual documents, <b>Summary</b> for an AI-combined contract view with calendar and email reminders, and <b>Staffing &amp; Timeline</b> for team and milestone planning.',
      position: 'bottom',
      onEnter: function () { clickSectionTab('Files'); },
    },
    {
      targetFn: function () { return document.querySelector('.file-tabs'); },
      title: '📄 Individual Contract Files',
      body: 'Each pill here represents a document in this project — vendor agreements, SOWs, NDAs, and pre-signoff drafts. Click any to inspect its extracted terms.',
      position: 'bottom',
      onEnter: function () { clickSectionTab('Files'); },
    },
    {
      targetFn: function () { return document.querySelector('.files-toolbar'); },
      title: '✨ Generate Overall Summary',
      body: 'Hit <b>Generate Overall Contract</b> to let the AI combine all documents into one consolidated view — aggregating payment terms, risks, and recommended actions across the entire project.',
      position: 'bottom',
    },

    // ---- Summary (Final Contract) section ----
    {
      targetFn: function () {
        var tabs = document.querySelectorAll('#contractTabs .contract-tab');
        for (var i = 0; i < tabs.length; i++) {
          if (tabs[i].textContent.indexOf('Summary') !== -1) return tabs[i];
        }
        return document.getElementById('contractTabs');
      },
      title: '📄 Summary Tab',
      body: 'The <b>Summary</b> tab shows the AI-generated overall contract — a single consolidated view of all documents with cross-contract risk flags, key deadlines, and recommended actions. Please wait while the AI generates the summary…',
      position: 'bottom',
      onEnter: function () { clickSectionTab('Summary'); },
      waitForEl: 'tour-calendar-anchor',
    },
    {
      targetFn: function () { return document.getElementById('tour-calendar-anchor'); },
      title: '🔔 Contract Calendar & Reminders',
      body: 'All critical dates from every document are aggregated here. Each event can be <b>synced directly to Google Calendar</b> with one click — renewals, deadlines, and milestone dates.',
      position: 'bottom',
    },
    {
      targetFn: function () { return document.getElementById('tour-reminder-anchor'); },
      title: '📧 Email Reminder Timeline',
      body: 'Scheduled <b>automated email reminders</b> (T−90, T−30, T−7…) are sent before each key deadline. Green = already sent, blue = upcoming — so nothing slips through unnoticed.',
      position: 'bottom',
    },

    // ---- Staffing & Timeline section ----
    {
      targetFn: function () {
        var tabs = document.querySelectorAll('#contractTabs .contract-tab');
        for (var i = 0; i < tabs.length; i++) {
          if (tabs[i].textContent.indexOf('Staffing') !== -1) return tabs[i];
        }
        return document.getElementById('contractTabs');
      },
      title: '👥 Staffing & Timeline Tab',
      body: 'The <b>Staffing &amp; Timeline</b> tab pulls resource requirements from all engagement contracts and matches them against your <b>live team database</b> — showing who is available, their skills, and current bandwidth. Loading team data…',
      position: 'bottom',
      onEnter: function () { window.scrollTo({ top: 0, behavior: 'smooth' }); clickSectionTab('Staffing'); },
      scrollFirst: true,
      waitForEl: 'tour-staffing-suggestions',
    },
    {
      targetFn: function () { return document.getElementById('tour-staffing-suggestions') || document.getElementById('contractDetail'); },
      title: '🧩 AI Team Suggestions',
      body: 'ContractIQ queries the <b>team bandwidth database</b> to suggest the best-fit internal members for each required role. If no one is available, it flags the gap so you can plan contractor or hiring needs early.',
      position: 'bottom',
    },
    {
      targetFn: function () { return document.getElementById('tour-staffing-bandwidth') || document.getElementById('contractDetail'); },
      title: '👥 Team Bandwidth',
      body: 'Live capacity data from your team database — see who is over-allocated and who has headroom. Utilisation bars turn red at 85%+ so resource crunches are obvious at a glance.',
      position: 'bottom',
    },
    {
      targetFn: function () { return document.getElementById('tour-staffing-timeline') || document.getElementById('contractDetail'); },
      title: '🗓️ Milestone Timeline',
      body: 'All project milestones from every engagement document are combined into a single timeline — with dates, descriptions, and Google Calendar sync. You\'re all set to explore ContractIQ! 🎉',
      position: 'bottom',
    },
  ];

  // ---- State ----
  var currentPhase = 'dashboard'; // 'dashboard' | 'project'
  var currentStep = 0;
  var overlay, spotlight, tooltip, skipBtn, nextBtn, stepCounter;
  var allSteps = [];
  var activeHighlight = null;
  var pollTimer = null;

  // ---- Poll DOM until elementId appears, then unlock Next ----
  function pollUntilEl(elementId, timeoutMs) {
    if (pollTimer) clearInterval(pollTimer);
    nextBtn.disabled = true;
    nextBtn.innerHTML = '<span class="tour-btn-spinner"></span> Loading\u2026';
    var elapsed = 0;
    var interval = 250;
    var isLastStep = (currentStep === allSteps.length - 1);
    pollTimer = setInterval(function () {
      elapsed += interval;
      var found = !!document.getElementById(elementId);
      var timedOut = elapsed >= (timeoutMs || 12000);
      if (found || timedOut) {
        clearInterval(pollTimer);
        pollTimer = null;
        nextBtn.disabled = false;
        nextBtn.innerHTML = isLastStep ? 'Finish \u2713' : 'Next \u2192';
      }
    }, interval);
  }

  // ---- DOM helpers ----
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  // ---- Build tour UI ----
  function buildUI() {
    // Dark overlay (click outside does nothing — user must use Next/Skip)
    overlay = el('div', 'tour-overlay');
    document.body.appendChild(overlay);

    // Spotlight cutout (absolutely positioned, matches target)
    spotlight = el('div', 'tour-spotlight');
    document.body.appendChild(spotlight);

    // Tooltip card
    tooltip = el('div', 'tour-tooltip');

    var header = el('div', 'tour-tooltip-header');
    var titleEl = el('div', 'tour-tooltip-title');
    header.appendChild(titleEl);
    tooltip.appendChild(header);

    var bodyEl = el('div', 'tour-tooltip-body');
    tooltip.appendChild(bodyEl);

    var footer = el('div', 'tour-tooltip-footer');

    skipBtn = el('button', 'tour-btn tour-btn-skip', 'Skip tour');
    skipBtn.addEventListener('click', endTour);

    stepCounter = el('span', 'tour-step-counter');

    nextBtn = el('button', 'tour-btn tour-btn-next', 'Next →');
    nextBtn.addEventListener('click', advanceStep);

    footer.appendChild(skipBtn);
    footer.appendChild(stepCounter);
    footer.appendChild(nextBtn);
    tooltip.appendChild(footer);

    tooltip.classList.add('tour-fading'); // start hidden; showStep will fade in
    document.body.appendChild(tooltip);
  }

  // ---- Compute tooltip (top, left) from position + target rect ----
  function computeTooltipPos(position, rect, yOffset) {
    var pad = 18;
    var scrollTop  = window.pageYOffset  || document.documentElement.scrollTop;
    var scrollLeft = window.pageXOffset  || document.documentElement.scrollLeft;
    var ttW = tooltip.offsetWidth  || 320;
    var ttH = tooltip.offsetHeight || 170;
    var vW  = window.innerWidth;
    var vH  = window.innerHeight;
    var t   = rect.top  + scrollTop;
    var l   = rect.left + scrollLeft;
    var r   = rect.right + scrollLeft;
    var b   = rect.bottom + scrollTop;
    var cx  = l + rect.width / 2;
    var top, left;

    if (position === 'bottom' || position === 'bottom-left') {
      top  = b + pad;
      left = position === 'bottom-left' ? r - ttW : cx - ttW / 2;
    } else if (position === 'top' || position === 'top-left') {
      top  = t - ttH - pad;
      left = position === 'top-left' ? r - ttW : cx - ttW / 2;
    } else if (position === 'right') {
      top  = t + rect.height / 2 - ttH / 2;
      left = r + pad;
    } else if (position === 'left') {
      top  = t + rect.height / 2 - ttH / 2;
      left = l - ttW - pad;
    } else {
      top  = scrollTop  + vH / 2 - ttH / 2;
      left = scrollLeft + vW / 2 - ttW / 2;
    }
    if (yOffset) top += yOffset;
    // 'top-viewport': pin near top of visible screen, centered horizontally
    if (position === 'top-viewport') {
      top  = scrollTop + 80;
      left = scrollLeft + vW / 2 - ttW / 2;
    }
    left = Math.max(scrollLeft + 12, Math.min(left, scrollLeft + vW - ttW - 12));
    top  = Math.max(scrollTop  + 12, Math.min(top,  scrollTop  + vH - ttH - 12));
    return { top: top, left: left };
  }

  // ---- Move spotlight to target (CSS transition does the glide) ----
  function moveSpotlight(targetEl) {
    if (!targetEl) { spotlight.style.opacity = '0'; return; }
    var pad = 10;
    var rect = targetEl.getBoundingClientRect();
    var scrollTop  = window.pageYOffset || document.documentElement.scrollTop;
    var scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
    spotlight.style.left   = (rect.left + scrollLeft - pad) + 'px';
    spotlight.style.top    = (rect.top  + scrollTop  - pad) + 'px';
    spotlight.style.width  = (rect.width  + pad * 2) + 'px';
    spotlight.style.height = (rect.height + pad * 2) + 'px';
    spotlight.style.opacity = '1';
  }

  // ---- Show a specific step — smooth sequenced transition ----
  function showStep(index) {
    var step = allSteps[index];
    if (!step) { endTour(); return; }

    var isLast = (index === allSteps.length - 1);

    // 1. Fade tooltip OUT (or it's already hidden on first step)
    var alreadyHidden = tooltip.classList.contains('tour-fading');
    tooltip.classList.add('tour-fading');
    var fadeDelay = alreadyHidden ? 0 : 200;

    setTimeout(function () {
      // 2. Run onEnter (tab clicks etc.) while tooltip is invisible
      if (step.onEnter) step.onEnter();

      var targetEl = step.targetFn ? step.targetFn() : null;

      // 3. Scroll target into view — use 'center' for anchors deep in contractDetail
      if (targetEl) {
        var isAnchor = targetEl.id && targetEl.id.indexOf('tour-') === 0;
        targetEl.scrollIntoView({ behavior: 'smooth', block: isAnchor ? 'center' : 'nearest' });
      }

      // 4. Update content while hidden
      tooltip.querySelector('.tour-tooltip-title').textContent = step.title;
      tooltip.querySelector('.tour-tooltip-body').innerHTML = step.body;
      nextBtn.innerHTML = isLast ? 'Finish ✓' : 'Next →';
      stepCounter.textContent = (index + 1) + ' / ' + allSteps.length;

      // 5. Wait for scroll + any DOM changes to settle, then reposition everything
      var isAnchorStep = targetEl && targetEl.id && targetEl.id.indexOf('tour-') === 0;
      var isViewportPin = step.position === 'top-viewport';
      var settleDelay = step.scrollFirst ? 650 : (isAnchorStep ? 420 : 220);
      setTimeout(function () {
        // For viewport-pinned steps: hide spotlight, position tooltip at top of screen
        if (isViewportPin) {
          moveSpotlight(targetEl); // still highlight the tabs bar
          var scrollTop  = window.pageYOffset || document.documentElement.scrollTop;
          var scrollLeft = window.pageXOffset || document.documentElement.scrollLeft;
          var ttW = tooltip.offsetWidth || 320;
          tooltip.style.transition = 'none';
          tooltip.style.top  = (scrollTop + 80) + 'px';
          tooltip.style.left = (scrollLeft + window.innerWidth / 2 - ttW / 2) + 'px';
        } else {
          // Move spotlight (glides via CSS transition)
          moveSpotlight(targetEl);

          // Compute tooltip position from fresh rect
          var rect = targetEl ? targetEl.getBoundingClientRect() : null;
          if (rect) {
            var pos = computeTooltipPos(step.position || 'bottom', rect, step.yOffset || 0);
            tooltip.style.transition = 'none';
            tooltip.style.top  = pos.top  + 'px';
            tooltip.style.left = pos.left + 'px';
          }
        }

        // 6. Re-enable transition and fade tooltip IN on next frame
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            tooltip.style.transition = '';
            tooltip.classList.remove('tour-fading');
          });
        });
      }, settleDelay);

    }, fadeDelay); // matches fade-out duration (0 on first step)

    // Handle Next button locking — poll DOM or use fixed delay
    if (step.waitForEl) {
      pollUntilEl(step.waitForEl, 12000);
    } else if (step.waitFor) {
      nextBtn.disabled = true;
      setTimeout(function () { nextBtn.disabled = false; }, step.waitFor);
    } else {
      nextBtn.disabled = false;
    }
  }

  // ---- Advance step — handle phase transitions ----
  function advanceStep() {
    currentStep++;

    if (currentPhase === 'dashboard' && currentStep >= DASHBOARD_STEPS.length) {
      // Transition to project phase — auto-open first client
      currentPhase = 'project';
      currentStep  = 0;
      allSteps     = PROJECT_STEPS;

      // Open the first client card to get into project view
      var firstCard = document.querySelector('#clientsRow .card:not(.add-card)');
      if (firstCard) {
        firstCard.click();
        // Wait for project view + files section to fully render
        setTimeout(function () { showStep(0); }, 1000);
      } else {
        showStep(0);
      }
      return;
    }

    // Within project steps, wait for file-related DOM if needed
    if (currentPhase === 'project' && currentStep >= PROJECT_STEPS.length) {
      endTour();
      return;
    }

    showStep(currentStep);
  }

  // ---- End tour ----
  function endTour() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    localStorage.setItem(TOUR_KEY, 'true');
    if (overlay)   overlay.remove();
    if (spotlight) spotlight.remove();
    if (tooltip)   tooltip.remove();
  }

  // ---- Start tour ----
  function startTour() {
    currentPhase = 'dashboard';
    currentStep  = 0;
    allSteps     = DASHBOARD_STEPS;
    buildUI();
    // Small delay so the dashboard fully renders
    setTimeout(function () { showStep(0); }, 600);
  }

  // ---- Entry point — called after app initialises ----
  window.initGuidedTour = function () {
    if (localStorage.getItem(TOUR_KEY)) return; // already done
    startTour();
  };

  // ---- Allow restarting from user menu (optional hook) ----
  window.restartGuidedTour = function () {
    localStorage.removeItem(TOUR_KEY);
    // Clean up any existing tour elements
    var old = document.querySelectorAll('.tour-overlay, .tour-spotlight, .tour-tooltip');
    old.forEach(function (e) { e.remove(); });
    startTour();
  };
})();
