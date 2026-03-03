document.addEventListener('DOMContentLoaded', async function () {
  const registerForm    = document.getElementById('register-form');
  const loginForm       = document.getElementById('login-form');
  const counsellingForm = document.getElementById('counselling-form');
  const logoutBtn       = document.getElementById('btn-logout');
  const navAdmin        = document.getElementById('nav-admin');
  const navDashboard    = document.getElementById('nav-dashboard');
  const navMydata       = document.getElementById('nav-mydata');
  const navWellness     = document.getElementById('nav-wellness');
  const navAppointments = document.getElementById('nav-appointments');
  const navSupport      = document.getElementById('nav-support');
  const navReminders    = document.getElementById('nav-reminders');
  const navRegister     = document.getElementById('nav-register');
  const navLogin        = document.getElementById('nav-login');

  /* ── Fetch current user from server session ── */
  async function whoami() {
    try {
      const res  = await fetch('/api/whoami');
      const data = await res.json();
      return data.username ? data : null;
    } catch { return null; }
  }

  /* ── Update nav based on server session ── */
  async function updateNav() {
    const u = await whoami();
    if (u) {
      if (logoutBtn)      logoutBtn.style.display      = 'inline-block';
      if (navDashboard)   navDashboard.style.display   = 'inline-block';
      if (navMydata)      navMydata.style.display      = 'inline-block';
      if (navAdmin)       navAdmin.style.display       = (u.role === 'admin' || u.role === 'counsellor') ? 'inline-block' : 'none';
      // Wellness & Appointments only for students with consent granted
      const isStudent = (u.role === 'student');
      if (navWellness)     navWellness.style.display     = (isStudent && u.consent_given === 1) ? 'inline-block' : 'none';
      if (navAppointments) navAppointments.style.display = isStudent ? 'inline-block' : 'none';
      if (navSupport)      navSupport.style.display      = isStudent ? 'inline-block' : 'none';
      if (navReminders)    navReminders.style.display    = isStudent ? 'inline-block' : 'none';
      if (navRegister)     navRegister.style.display     = 'none';
      if (navLogin)        navLogin.style.display        = 'none';
    } else {
      if (logoutBtn)       logoutBtn.style.display       = 'none';
      if (navDashboard)    navDashboard.style.display    = 'none';
      if (navMydata)       navMydata.style.display       = 'none';
      if (navAdmin)        navAdmin.style.display        = 'none';
      if (navWellness)     navWellness.style.display     = 'none';
      if (navAppointments) navAppointments.style.display = 'none';
      if (navSupport)      navSupport.style.display      = 'none';
      if (navReminders)    navReminders.style.display    = 'none';
      if (navRegister)     navRegister.style.display     = 'inline-block';
      if (navLogin)        navLogin.style.display        = 'inline-block';
    }
  }

  /* ── Show styled message ── */
  function showMsg(el, text, type) {
    if (!el) return;
    el.textContent = text;
    el.className   = 'msg ' + (type || 'error');
  }

  /* ── Password strength indicator ── */
  const pwInput    = document.getElementById('password');
  const pwStrength = document.getElementById('pw-strength');
  const pwHint     = document.getElementById('pw-hint');
  if (pwInput && pwStrength) {
    pwInput.addEventListener('input', () => {
      const val     = pwInput.value;
      pwStrength.className = '';
      if (pwHint) pwHint.textContent = '';
      if (!val) return;
      const hasLen    = val.length >= 8;
      const hasNumber = /\d/.test(val);
      const hasUpper  = /[A-Z]/.test(val);
      if (!hasLen) {
        pwStrength.className = 'strength-weak';
        if (pwHint) pwHint.textContent = 'Too short — needs 8+ characters';
      } else if (!hasNumber) {
        pwStrength.className = 'strength-fair';
        if (pwHint) pwHint.textContent = 'Add a number to strengthen';
      } else if (hasLen && hasNumber && hasUpper) {
        pwStrength.className = 'strength-strong';
        if (pwHint) pwHint.textContent = '✓ Strong password';
      } else {
        pwStrength.className = 'strength-fair';
        if (pwHint) pwHint.textContent = 'Add an uppercase letter to strengthen';
      }
    });
  }

  /* ── Register (with full student fields) ── */
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd  = new FormData(registerForm);
      const msg = document.getElementById('register-msg');
      const data = {
        full_name:      fd.get('full_name'),
        student_number: fd.get('student_number'),
        email:          fd.get('email'),
        username:       fd.get('username'),
        password:       fd.get('password')
      };
      try {
        const res  = await fetch('/api/register', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify(data)
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Registration failed', 'error'); return; }
        window.location = json.next || '/consent';
      } catch { showMsg(msg, 'Network error — please try again', 'error'); }
    });
  }

  /* ── Login ── */
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd  = new FormData(loginForm);
      const msg = document.getElementById('login-msg');
      const data = { username: fd.get('username'), password: fd.get('password') };
      try {
        const res  = await fetch('/api/login', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify(data)
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Login failed', 'error'); return; }
        window.location = json.next || '/dashboard';
      } catch { showMsg(msg, 'Network error — please try again', 'error'); }
    });
  }

  /* ── Logout ── */
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await fetch('/api/logout', {method:'POST'});
      window.location = '/';
    });
  }

  /* ── Consent page buttons ── */
  const btnGrant   = document.getElementById('btn-grant-consent');
  const btnDecline = document.getElementById('btn-decline-consent');
  const consentMsg = document.getElementById('consent-msg');
  async function sendConsent(action) {
    try {
      const res  = await fetch('/api/consent', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action})
      });
      const json = await res.json();
      if (!res.ok) { showMsg(consentMsg, json.error || 'Error saving consent', 'error'); return; }
      window.location = json.next || '/dashboard';
    } catch { showMsg(consentMsg, 'Network error — please try again', 'error'); }
  }
  if (btnGrant)   btnGrant.addEventListener('click',   () => sendConsent('grant'));
  if (btnDecline) btnDecline.addEventListener('click', () => sendConsent('revoke'));

  /* ── Dashboard consent-toggle buttons ── */
  const btnRevoke = document.getElementById('btn-revoke');
  const btnReGrant = document.getElementById('btn-grant');
  if (btnRevoke)  btnRevoke.addEventListener('click',  () => sendConsent('revoke'));
  if (btnReGrant) btnReGrant.addEventListener('click', () => sendConsent('grant'));

  /* ── Dashboard: populate user info + conditional sections ── */
  const whoamiEl         = document.getElementById('whoami');
  const badgeEl          = document.getElementById('role-badge');
  const consentBadgeEl   = document.getElementById('consent-badge');
  const wellnessSection  = document.getElementById('wellness-section');
  const noConsentSection = document.getElementById('no-consent-section');
  const noDecisionSection= document.getElementById('no-decision-section');
  const adminHint        = document.getElementById('admin-link-hint');

  if (whoamiEl) {
    const u = await whoami();
    if (u) {
      whoamiEl.textContent = u.full_name ? `${u.full_name} (${u.username})` : u.username;
      if (badgeEl) { badgeEl.textContent = u.role; badgeEl.className = `badge badge-${u.role}`; }
      if (consentBadgeEl) {
        if (u.consent_given === 1)         { consentBadgeEl.textContent = 'Given';   consentBadgeEl.className = 'badge badge-consent-yes'; }
        else if (u.consent_given === 0)    { consentBadgeEl.textContent = 'Declined'; consentBadgeEl.className = 'badge badge-consent-no'; }
        else                               { consentBadgeEl.textContent = 'Pending';  consentBadgeEl.className = 'badge badge-consent-pending'; }
      }
      if (wellnessSection)   wellnessSection.style.display   = u.consent_given === 1 ? 'block' : 'none';
      if (noConsentSection)  noConsentSection.style.display  = u.consent_given === 0 ? 'block' : 'none';
      if (noDecisionSection) noDecisionSection.style.display = (u.consent_given === null || u.consent_given === undefined) ? 'block' : 'none';
      if (adminHint && (u.role === 'admin' || u.role === 'counsellor')) {
        adminHint.innerHTML = '<hr style="margin:20px 0"/><a href="/admin" class="btn">Go to Admin Panel</a>';
      }
    } else {
      whoamiEl.textContent = 'Session expired — please log in again';
    }
  }

  /* ── Admin: load counselling requests table ── */
  const requestsBody  = document.getElementById('requests-body');
  const requestsWrap  = document.getElementById('requests-table-wrap');
  const requestsLoading = document.getElementById('requests-loading');
  const requestsEmpty = document.getElementById('requests-empty');
  if (requestsBody) {
    try {
      const res  = await fetch('/api/counselling-requests');
      if (res.ok) {
        const rows = await res.json();
        if (requestsLoading) requestsLoading.style.display = 'none';
        if (rows.length === 0) {
          if (requestsEmpty) requestsEmpty.style.display = 'block';
        } else {
          if (requestsWrap) requestsWrap.style.display = 'block';
          const urgencyClass = {low:'badge-urgency-low', normal:'badge-urgency-normal', high:'badge-urgency-high', crisis:'badge-urgency-crisis'};
          rows.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
              <td>${new Date(r.submitted_at).toLocaleString()}</td>
              <td>${r.full_name || r.username}</td>
              <td>${r.student_number || '—'}</td>
              <td>${r.email || '—'}</td>
              <td>${r.reason.replace(/_/g,' ')}</td>
              <td><span class="badge ${urgencyClass[r.urgency] || ''}">${r.urgency}</span></td>
              <td>
                <select class="status-select" data-id="${r.id}" data-original="${r.status}">
                  <option value="pending"     ${r.status==='pending'     ? 'selected' : ''}>Pending</option>
                  <option value="in_progress" ${r.status==='in_progress' ? 'selected' : ''}>In Progress</option>
                  <option value="resolved"    ${r.status==='resolved'    ? 'selected' : ''}>Resolved</option>
                  <option value="referred"    ${r.status==='referred'    ? 'selected' : ''}>Referred</option>
                </select>
              </td>
              <td>${r.consent_given === 1 ? '✓ Yes' : r.consent_given === 0 ? '✗ No' : 'Pending'}</td>
              <td>${r.message || '—'}</td>`;
            requestsBody.appendChild(tr);
          });
          // Wire status-update dropdowns
          requestsBody.querySelectorAll('.status-select').forEach(sel => {
            sel.addEventListener('change', async () => {
              const id     = sel.dataset.id;
              const status = sel.value;
              try {
                const pr = await fetch(`/api/counselling-requests/${id}/status`, {
                  method: 'PATCH', headers: {'Content-Type':'application/json'},
                  body: JSON.stringify({status})
                });
                if (pr.ok) {
                  sel.dataset.original = status;
                } else {
                  const je = await pr.json();
                  alert(je.error || 'Failed to update status');
                  sel.value = sel.dataset.original;
                }
              } catch {
                alert('Network error — status not saved');
                sel.value = sel.dataset.original;
              }
            });
          });
        }
      }
    } catch (err) {
      if (requestsLoading) requestsLoading.textContent = 'Failed to load requests.';
    }
    // Also show current admin username
    const u = await whoami();
    if (u && whoamiEl) whoamiEl.textContent = u.username;
  }

  /* ── Counselling request form ── */
  if (counsellingForm) {
    counsellingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd  = new FormData(counsellingForm);
      const msg = document.getElementById('counselling-msg');
      const data = {
        reason:  fd.get('reason'),
        urgency: fd.get('urgency'),
        message: fd.get('message')
      };
      try {
        const res  = await fetch('/api/counselling-request', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify(data)
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Submission failed', 'error'); return; }
        showMsg(msg, json.message || 'Request submitted successfully.', 'success');
        counsellingForm.reset();
      } catch { showMsg(msg, 'Network error — please try again', 'error'); }
    });
  }

  /* ── My Data page ── */
  const dataLoading = document.getElementById('data-loading');
  const dataContent = document.getElementById('data-content');
  if (dataLoading) {
    try {
      const res = await fetch('/api/my-data');
      if (res.ok) {
        const d = await res.json();
        dataLoading.style.display = 'none';
        dataContent.style.display = 'block';

        // Profile table
        const profileTbody = document.querySelector('#profile-table tbody');
        if (profileTbody) {
          const p = d.profile;
          const fields = [
            ['Full Name',      p.full_name      || '—'],
            ['Student Number', p.student_number || '—'],
            ['Email',          p.email          || '—'],
            ['Username',       p.username],
            ['Role',           p.role],
            ['Consent',        p.consent_given === 1 ? 'Given ✓' : p.consent_given === 0 ? 'Declined ✗' : 'Pending'],
            ['Registered',     new Date(p.created).toLocaleDateString()],
          ];
          fields.forEach(([label, val]) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<th scope="row" class="profile-label">${label}</th><td>${val}</td>`;
            profileTbody.appendChild(tr);
          });
        }

        // Consent history
        const consentBody  = document.getElementById('consent-history-body');
        const consentEmpty = document.getElementById('consent-history-empty');
        const consentWrap  = document.getElementById('consent-history-wrap');
        if (d.consent_history.length === 0) {
          if (consentWrap)  consentWrap.style.display  = 'none';
          if (consentEmpty) consentEmpty.style.display = 'block';
        } else if (consentBody) {
          d.consent_history.forEach(c => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td>${c.action}</td><td>${new Date(c.logged_at).toLocaleString()}</td><td>${c.ip_address || '—'}</td>`;
            consentBody.appendChild(tr);
          });
        }

        // Counselling history
        const counselBody  = document.getElementById('counselling-history-body');
        const counselEmpty = document.getElementById('counselling-history-empty');
        const counselWrap  = document.getElementById('counselling-history-wrap');
        if (d.counselling_requests.length === 0) {
          if (counselWrap)  counselWrap.style.display  = 'none';
          if (counselEmpty) counselEmpty.style.display = 'block';
        } else if (counselBody) {
          d.counselling_requests.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td>${new Date(r.submitted_at).toLocaleString()}</td><td>${r.reason.replace(/_/g,' ')}</td><td>${r.urgency}</td><td>${r.status}</td>`;
            counselBody.appendChild(tr);
          });
        }
      } else {
        dataLoading.textContent = 'Failed to load your data. Please refresh or log in again.';
      }
    } catch {
      dataLoading.textContent = 'Network error — please try again.';
    }

    // Delete account button
    const btnDelete = document.getElementById('btn-delete-account');
    const deleteMsg = document.getElementById('delete-msg');
    if (btnDelete) {
      btnDelete.addEventListener('click', async () => {
        const confirmed = confirm(
          'Are you absolutely sure?\n\nThis will permanently delete your account and ALL your personal data.\nThis action CANNOT be undone.'
        );
        if (!confirmed) return;
        btnDelete.disabled = true;
        btnDelete.textContent = 'Deleting…';
        try {
          const res  = await fetch('/api/my-account', {method: 'DELETE'});
          const json = await res.json();
          if (res.ok) {
            showMsg(deleteMsg, 'Your account has been permanently deleted. Redirecting…', 'success');
            setTimeout(() => window.location = '/', 2500);
          } else {
            showMsg(deleteMsg, json.error || 'Deletion failed — please try again.', 'error');
            btnDelete.disabled = false;
            btnDelete.textContent = 'Delete My Account & All Data';
          }
        } catch {
          showMsg(deleteMsg, 'Network error — please try again.', 'error');
          btnDelete.disabled = false;
          btnDelete.textContent = 'Delete My Account & All Data';
        }
      });
    }
  }

  /* ── Wellness page ── */
  const moodButtonsEl = document.getElementById('mood-buttons');
  if (moodButtonsEl) {
    // Build 1-10 mood buttons
    for (let i = 1; i <= 10; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = i;
      btn.className = 'mood-btn';
      btn.dataset.score = i;
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
      moodButtonsEl.appendChild(btn);
    }

    document.getElementById('btn-log-mood').addEventListener('click', async () => {
      const active = document.querySelector('.mood-btn.active');
      const moodMsg = document.getElementById('mood-msg');
      if (!active) { showMsg(moodMsg, 'Please select a mood score 1-10', 'error'); return; }
      const score = parseInt(active.dataset.score);
      const note  = document.getElementById('mood-note').value.trim();
      try {
        const res  = await fetch('/api/mood', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({score, note})
        });
        const json = await res.json();
        if (!res.ok) { showMsg(moodMsg, json.error || 'Error saving mood', 'error'); return; }
        showMsg(moodMsg, `Mood entry saved (score: ${score})`, 'success');
        document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('mood-note').value = '';
        loadMoodHistory();
      } catch { showMsg(moodMsg, 'Network error', 'error'); }
    });

    async function loadMoodHistory() {
      const loading = document.getElementById('mood-history-loading');
      const wrap    = document.getElementById('mood-chart-wrap');
      const empty   = document.getElementById('mood-history-empty');
      try {
        const res  = await fetch('/api/mood');
        const rows = await res.json();
        if (loading) loading.style.display = 'none';
        if (rows.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (wrap) wrap.style.display = 'block';
        // CSS bar chart
        const chart = document.getElementById('mood-chart');
        chart.innerHTML = '';
        const recent = [...rows].reverse().slice(-14);
        recent.forEach(r => {
          const bar = document.createElement('div');
          bar.className = 'mood-bar';
          bar.title = `${new Date(r.logged_at).toLocaleDateString()} — Score: ${r.score}${r.note ? '\n' + r.note : ''}`;
          bar.style.height = (r.score * 10) + '%';
          bar.style.background = r.score >= 7 ? '#2ecc71' : r.score >= 4 ? '#f39c12' : '#e74c3c';
          chart.appendChild(bar);
        });
        // List
        const list = document.getElementById('mood-history-list');
        list.innerHTML = rows.slice(0,5).map(r =>
          `<span style="margin-right:12px">📅 ${new Date(r.logged_at).toLocaleDateString()} — <strong>${r.score}/10</strong>${r.note ? ` — ${r.note}` : ''}</span>`
        ).join('<br>');
      } catch { if (loading) loading.textContent = 'Failed to load mood history.'; }
    }
    loadMoodHistory();

    // Survey
    const surveyTypeEl   = document.getElementById('survey-type-select');
    const surveyQsEl     = document.getElementById('survey-questions');
    const btnSurvey      = document.getElementById('btn-submit-survey');
    const surveyMsg      = document.getElementById('survey-msg');
    let   currentAnswers = [];

    if (surveyTypeEl) {
      surveyTypeEl.addEventListener('change', async () => {
        const type = surveyTypeEl.value;
        surveyQsEl.innerHTML = '';
        btnSurvey.style.display = 'none';
        currentAnswers = [];
        if (!type) return;
        const res = await fetch(`/api/survey/questions/${type}`);
        const data = await res.json();
        data.questions.forEach((q, i) => {
          const div = document.createElement('div');
          div.className = 'survey-question';
          div.innerHTML = `<p style="margin:12px 0 6px;font-weight:600">${i+1}. ${q}</p>
            <div class="survey-scale">
              ${[1,2,3,4,5].map(v =>
                `<label class="scale-label"><input type="radio" name="q${i}" value="${v}" required />${v}</label>`
              ).join('')}
            </div>
            <div style="display:flex;justify-content:space-between;font-size:.75em;color:#888;padding:2px 4px">
              <span>Strongly Disagree</span><span>Strongly Agree</span>
            </div>`;
          surveyQsEl.appendChild(div);
        });
        btnSurvey.style.display = 'inline-block';
      });

      btnSurvey.addEventListener('click', async () => {
        const type = surveyTypeEl.value;
        const qs   = surveyQsEl.querySelectorAll('.survey-question');
        const answers = [];
        let valid = true;
        qs.forEach((div, i) => {
          const sel = div.querySelector(`input[name="q${i}"]:checked`);
          if (!sel) { valid = false; } else { answers.push(parseInt(sel.value)); }
        });
        if (!valid || answers.length !== qs.length) {
          showMsg(surveyMsg, 'Please answer all questions before submitting', 'error'); return;
        }
        try {
          const res  = await fetch('/api/survey', {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({survey_type: type, answers})
          });
          const json = await res.json();
          if (!res.ok) { showMsg(surveyMsg, json.error || 'Submission failed', 'error'); return; }
          showMsg(surveyMsg, `Survey submitted — your score: ${json.score}/${qs.length * 5}`, 'success');
          surveyQsEl.innerHTML = ''; btnSurvey.style.display = 'none'; surveyTypeEl.value = '';
          loadSurveyHistory();
        } catch { showMsg(surveyMsg, 'Network error', 'error'); }
      });
    }

    async function loadSurveyHistory() {
      const loading = document.getElementById('survey-history-loading');
      const table   = document.getElementById('survey-history-table');
      const tbody   = document.getElementById('survey-history-body');
      const empty   = document.getElementById('survey-history-empty');
      try {
        const res  = await fetch('/api/survey/history');
        const rows = await res.json();
        if (loading) loading.style.display = 'none';
        if (rows.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (table) table.style.display = 'table';
        const maxScores = {stress:25, anxiety:25, sleep:25, academic:25};
        rows.forEach(r => {
          const max   = maxScores[r.survey_type] || 25;
          const pct   = Math.round((r.score / max) * 100);
          const level = pct >= 70 ? 'High concern' : pct >= 40 ? 'Moderate' : 'Low concern';
          const color = pct >= 70 ? '#e74c3c' : pct >= 40 ? '#f39c12' : '#2ecc71';
          const tr = document.createElement('tr');
          tr.innerHTML = `<td>${new Date(r.submitted_at).toLocaleDateString()}</td>
            <td>${r.survey_type.charAt(0).toUpperCase()+r.survey_type.slice(1)}</td>
            <td>${r.score}/${max}</td>
            <td style="color:${color};font-weight:700">${level}</td>`;
          tbody.appendChild(tr);
        });
      } catch { if (loading) loading.textContent = 'Failed to load history.'; }
    }
    loadSurveyHistory();
  }

  /* ── Appointments page ── */
  const counsellorsListEl = document.getElementById('counsellors-list');
  if (counsellorsListEl) {
    let selectedCounsellorId = null;

    async function loadCounsellors() {
      const loading = document.getElementById('counsellors-loading');
      try {
        const res  = await fetch('/api/counsellors');
        const list = await res.json();
        if (loading) loading.style.display = 'none';
        counsellorsListEl.style.display = 'block';
        if (list.length === 0) {
          counsellorsListEl.innerHTML = '<p style="color:#888">No counsellors available at this time.</p>';
          return;
        }
        list.forEach(c => {
          const card = document.createElement('div');
          card.className = 'counsellor-card';
          card.dataset.id = c.id;
          card.innerHTML = `
            <h4 style="margin:0 0 4px">${c.full_name}</h4>
            <p style="margin:2px 0;font-size:.85em;color:#666">${c.specialisation || ''}</p>
            <p style="margin:2px 0;font-size:.82em;color:#888">${c.bio || ''}</p>
            <p style="margin:4px 0;font-size:.82em">
              <span class="badge" style="background:#667eea;color:white">${(c.session_types||'').replace(',', ' · ')}</span>
            </p>`;
          card.addEventListener('click', () => {
            document.querySelectorAll('.counsellor-card').forEach(x => x.classList.remove('selected'));
            card.classList.add('selected');
            selectedCounsellorId = c.id;
            document.getElementById('slot-picker').style.display = 'block';
            loadSlots();
          });
          counsellorsListEl.appendChild(card);
        });
      } catch { if (loading) loading.textContent = 'Failed to load counsellors.'; }
    }

    async function loadSlots() {
      const sloading = document.getElementById('slots-loading');
      const sgrid    = document.getElementById('slots-grid');
      const sempty   = document.getElementById('slots-empty');
      const filterType = document.getElementById('filter-session-type').value;
      if (sgrid) sgrid.innerHTML = '';
      if (sloading) sloading.style.display = 'block';
      if (sempty) sempty.style.display = 'none';
      try {
        let url = `/api/slots?counsellor_id=${selectedCounsellorId}`;
        if (filterType) url += `&session_type=${filterType}`;
        const res  = await fetch(url);
        const slots = await res.json();
        if (sloading) sloading.style.display = 'none';
        if (slots.length === 0) { if (sempty) sempty.style.display = 'block'; return; }
        if (sgrid) sgrid.style.display = 'grid';
        slots.forEach(s => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'slot-btn';
          const start = new Date(s.slot_start);
          const end   = new Date(s.slot_end);
          btn.innerHTML = `<strong>${start.toLocaleDateString()}</strong><br>${start.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}–${end.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}<br><small>${s.session_type.replace('_',' ')}</small>`;
          btn.addEventListener('click', () => {
            document.querySelectorAll('.slot-btn').forEach(x => x.classList.remove('selected'));
            btn.classList.add('selected');
            btn.dataset.slotId = s.id;
            bookSlot(s.id);
          });
          if (sgrid) sgrid.appendChild(btn);
        });
      } catch { if (sloading) sloading.textContent = 'Failed to load slots.'; }
    }

    async function bookSlot(slotId) {
      const isEmergency = document.getElementById('chk-emergency').checked;
      const bookingMsg  = document.getElementById('booking-msg');
      try {
        const res  = await fetch('/api/appointments', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({slot_id: slotId, is_emergency: isEmergency})
        });
        const json = await res.json();
        if (!res.ok) { showMsg(bookingMsg, json.error || 'Booking failed', 'error'); return; }
        showMsg(bookingMsg, json.message, 'success');
        loadSlots();
        loadMyAppointments();
      } catch { showMsg(bookingMsg, 'Network error', 'error'); }
    }

    document.getElementById('filter-session-type').addEventListener('change', () => {
      if (selectedCounsellorId) loadSlots();
    });

    async function loadMyAppointments() {
      const loading = document.getElementById('my-appts-loading');
      const wrap    = document.getElementById('my-appts-wrap');
      const list    = document.getElementById('my-appts-list');
      const empty   = document.getElementById('my-appts-empty');
      try {
        const res   = await fetch('/api/my-appointments');
        const appts = await res.json();
        if (loading) loading.style.display = 'none';
        if (appts.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (wrap) wrap.style.display = 'block';
        list.innerHTML = '';
        const statusColor = {confirmed:'#2ecc71', cancelled:'#e74c3c', completed:'#3498db', rescheduled:'#f39c12', no_show:'#95a5a6'};
        appts.forEach(a => {
          const card = document.createElement('div');
          card.className = 'appt-card';
          const start = new Date(a.slot_start);
          card.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start">
              <div>
                <strong>${start.toLocaleDateString()} ${start.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</strong>
                ${a.is_emergency ? '<span class="badge badge-urgency-crisis" style="margin-left:8px">Emergency</span>' : ''}
                <div style="font-size:.85em;color:#555;margin-top:4px">Counsellor: ${a.counsellor_name} &nbsp;·&nbsp; ${a.session_type.replace('_',' ')}</div>
                ${a.notes ? `<div style="font-size:.82em;color:#888;margin-top:4px">${a.notes}</div>` : ''}
              </div>
              <span class="badge" style="background:${statusColor[a.status]||'#95a5a6'};color:white;white-space:nowrap">${a.status}</span>
            </div>
            ${a.status === 'confirmed' ? `<button class="btn btn-outline btn-danger btn-cancel-appt" style="margin-top:10px;padding:5px 14px;font-size:.82em" data-id="${a.id}">Cancel</button>` : ''}`;
          list.appendChild(card);
        });
        list.querySelectorAll('.btn-cancel-appt').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (!confirm('Cancel this appointment?')) return;
            const res  = await fetch(`/api/appointments/${btn.dataset.id}/cancel`, {method:'DELETE'});
            const json = await res.json();
            if (res.ok) loadMyAppointments();
            else alert(json.error || 'Could not cancel');
          });
        });
      } catch { if (loading) loading.textContent = 'Failed to load appointments.'; }
    }

    loadCounsellors();
    loadMyAppointments();
  }

  /* ── Admin appointments page ── */
  const adminApptsBody = document.getElementById('admin-appts-body');
  if (adminApptsBody) {
    const loading = document.getElementById('admin-appts-loading');
    const wrap    = document.getElementById('admin-appts-wrap');
    const empty   = document.getElementById('admin-appts-empty');

    async function loadAdminAppts() {
      try {
        const res   = await fetch('/api/admin/appointments');
        const appts = await res.json();
        if (loading) loading.style.display = 'none';
        if (appts.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (wrap) wrap.style.display = 'block';
        adminApptsBody.innerHTML = '';
        appts.forEach(a => {
          const start = new Date(a.slot_start);
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${start.toLocaleDateString()} ${start.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</td>
            <td>${a.student_name||'—'}<br><small>${a.student_email||''}</small></td>
            <td>${a.student_number||'—'}</td>
            <td>${a.counsellor_name||'—'}</td>
            <td>${a.session_type.replace('_',' ')}</td>
            <td>${a.is_emergency ? '<span class="badge badge-urgency-crisis">Yes</span>' : 'No'}</td>
            <td>
              <select class="status-select" data-id="${a.id}" data-original="${a.status}">
                ${['confirmed','completed','cancelled','rescheduled','no_show'].map(s =>
                  `<option value="${s}" ${a.status===s?'selected':''}>${s.replace('_',' ')}</option>`
                ).join('')}
              </select>
            </td>
            <td><input class="notes-input" type="text" value="${a.notes||''}" placeholder="Add notes…" data-id="${a.id}" style="width:140px;padding:5px;border:1px solid #ccc;border-radius:4px;font-size:.82em" /></td>`;
          adminApptsBody.appendChild(tr);
        });
        // Wire status selects
        adminApptsBody.querySelectorAll('.status-select').forEach(sel => {
          sel.addEventListener('change', async () => {
            const id    = sel.dataset.id;
            const notes = adminApptsBody.querySelector(`.notes-input[data-id="${id}"]`)?.value || '';
            const res   = await fetch(`/api/admin/appointments/${id}/status`, {
              method: 'PATCH', headers: {'Content-Type':'application/json'},
              body: JSON.stringify({status: sel.value, notes})
            });
            if (!res.ok) { alert('Failed to update status'); sel.value = sel.dataset.original; }
            else sel.dataset.original = sel.value;
          });
        });
      } catch { if (loading) loading.textContent = 'Failed to load appointments.'; }
    }
    loadAdminAppts();

    // Set minimum datetime on slot inputs to right now (prevent past dates)
    (function setSlotMinNow() {
      const now    = new Date();
      const pad    = n => String(n).padStart(2, '0');
      const minVal = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const sStart = document.getElementById('slot-start');
      const sEnd   = document.getElementById('slot-end');
      if (sStart) sStart.min = minVal;
      if (sEnd)   sEnd.min   = minVal;
    })();

    // Add slot form
    const btnAddSlot = document.getElementById('btn-add-slot');
    if (btnAddSlot) {
      btnAddSlot.addEventListener('click', async () => {
        const slotMsg = document.getElementById('slot-msg');
        const start   = document.getElementById('slot-start').value;
        const end     = document.getElementById('slot-end').value;
        const type    = document.getElementById('slot-type').value;
        if (!start || !end) { showMsg(slotMsg, 'Please fill in both start and end times', 'error'); return; }
        if (new Date(start) <= new Date()) { showMsg(slotMsg, 'Slot start time must be in the future', 'error'); return; }
        if (new Date(end) <= new Date(start)) { showMsg(slotMsg, 'End time must be after start time', 'error'); return; }
        try {
          const res  = await fetch('/api/admin/slots', {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({slot_start: start.replace('T',' ')+':00', slot_end: end.replace('T',' ')+':00', session_type: type})
          });
          const json = await res.json();
          if (!res.ok) { showMsg(slotMsg, json.error || 'Failed to add slot', 'error'); return; }
          showMsg(slotMsg, 'Slot added successfully', 'success');
          document.getElementById('slot-start').value = '';
          document.getElementById('slot-end').value   = '';
        } catch { showMsg(slotMsg, 'Network error', 'error'); }
      });
    }
  }

  /* ── Support page (anonymous request + peer support) ── */
  const anonMsgEl = document.getElementById('anon-message');
  if (anonMsgEl) {
    // Character counter
    const charEl = document.getElementById('anon-char');
    anonMsgEl.addEventListener('input', () => { if (charEl) charEl.textContent = `${anonMsgEl.value.length} / 2000`; });

    // Anonymous request submit
    document.getElementById('btn-anon-submit').addEventListener('click', async () => {
      const msg      = document.getElementById('anon-msg');
      const message  = anonMsgEl.value.trim();
      const category = document.getElementById('anon-category').value;
      const urgency  = document.getElementById('anon-urgency').value;
      if (!message) { showMsg(msg, 'Please enter a message before submitting', 'error'); return; }
      try {
        const res  = await fetch('/api/anonymous-request', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({category, message, urgency})
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Submission failed', 'error'); return; }
        showMsg(msg, json.message, 'success');
        anonMsgEl.value = ''; if (charEl) charEl.textContent = '0 / 2000';
      } catch { showMsg(msg, 'Network error', 'error'); }
    });

    // Peer posts
    const postsList = document.getElementById('posts-list');
    const postsLoading = document.getElementById('posts-loading');
    const postsEmpty   = document.getElementById('posts-empty');
    const filterSel    = document.getElementById('posts-filter');
    let   allPosts     = [];

    async function loadPosts() {
      postsLoading.style.display = 'block';
      postsList.innerHTML = '';
      if (postsEmpty) postsEmpty.style.display = 'none';
      try {
        const res = await fetch('/api/peer-posts');
        allPosts  = await res.json();
        postsLoading.style.display = 'none';
        renderPosts();
      } catch { postsLoading.textContent = 'Failed to load posts.'; }
    }

    function renderPosts() {
      const filter = filterSel ? filterSel.value : '';
      const toShow = filter ? allPosts.filter(p => p.category === filter) : allPosts;
      postsList.innerHTML = '';
      if (toShow.length === 0) { if (postsEmpty) postsEmpty.style.display = 'block'; return; }
      if (postsEmpty) postsEmpty.style.display = 'none';
      const catLabels = {general:'General',stress:'Stress & Anxiety',academic:'Academic',self_care:'Self-Care',motivation:'Motivation',crisis_support:'In Crisis'};
      toShow.forEach(p => {
        const card = document.createElement('div');
        card.className = 'peer-post-card';
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px">
            <div>
              <strong>${p.display_name}</strong>
              <span class="badge" style="margin-left:8px;background:#764ba2;color:white;font-size:.72em">${catLabels[p.category]||p.category}</span>
            </div>
            <span style="font-size:.78em;color:#aaa">${new Date(p.posted_at).toLocaleDateString()}</span>
          </div>
          <p style="margin:0 0 10px;white-space:pre-wrap">${p.content.replace(/</g,'&lt;')}</p>
          <div class="peer-replies" id="replies-${p.id}" style="display:none;margin:8px 0 8px 16px"></div>
          <div style="display:flex;gap:8px;align-items:center">
            <button class="btn btn-outline btn-toggle-replies" style="padding:4px 12px;font-size:.8em" data-id="${p.id}">💬 ${p.reply_count} ${p.reply_count===1?'reply':'replies'}</button>
            <button class="btn btn-outline btn-add-reply" style="padding:4px 12px;font-size:.8em" data-id="${p.id}">Reply</button>
          </div>
          <div class="reply-form" id="reply-form-${p.id}" style="display:none;margin-top:8px">
            <input type="text" placeholder="Display name (optional)" class="reply-name" maxlength="40" style="width:48%;margin-right:4px;box-sizing:border-box;padding:5px;border:1px solid #ccc;border-radius:4px;font-size:.84em" />
            <textarea class="reply-content" rows="2" placeholder="Write a supportive reply…" style="width:100%;box-sizing:border-box;margin-top:6px;padding:6px;border:1px solid #ccc;border-radius:4px;font-size:.84em"></textarea>
            <div style="display:flex;gap:8px;align-items:center;margin-top:6px">
              <label style="margin:0;font-size:.8em;display:flex;align-items:center;gap:4px"><input type="checkbox" class="reply-anon" /> Post anonymously</label>
              <button class="btn btn-submit-reply" style="padding:4px 12px;font-size:.82em" data-id="${p.id}">Send Reply</button>
            </div>
          </div>`;
        postsList.appendChild(card);
      });

      // Toggle replies
      postsList.querySelectorAll('.btn-toggle-replies').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id   = btn.dataset.id;
          const wrap = document.getElementById(`replies-${id}`);
          if (wrap.style.display === 'none') {
            wrap.style.display = 'block';
            wrap.innerHTML = '<em style="font-size:.82em;color:#aaa">Loading…</em>';
            const res    = await fetch(`/api/peer-posts/${id}/replies`);
            const replies = await res.json();
            wrap.innerHTML = replies.length === 0 ? '<em style="font-size:.82em;color:#aaa">No replies yet.</em>' :
              replies.map(r => `<div class="peer-reply"><strong>${r.display_name}</strong> <span style="font-size:.76em;color:#aaa">${new Date(r.posted_at).toLocaleString()}</span><p style="margin:2px 0">${r.content.replace(/</g,'&lt;')}</p></div>`).join('');
          } else { wrap.style.display = 'none'; }
        });
      });

      // Show/hide reply form
      postsList.querySelectorAll('.btn-add-reply').forEach(btn => {
        btn.addEventListener('click', () => {
          const form = document.getElementById(`reply-form-${btn.dataset.id}`);
          form.style.display = form.style.display === 'none' ? 'block' : 'none';
        });
      });

      // Submit reply
      postsList.querySelectorAll('.btn-submit-reply').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id      = btn.dataset.id;
          const form    = document.getElementById(`reply-form-${id}`);
          const content = form.querySelector('.reply-content').value.trim();
          const name    = form.querySelector('.reply-name').value.trim() || 'Peer';
          const anon    = form.querySelector('.reply-anon').checked;
          if (!content) { alert('Reply cannot be empty'); return; }
          const res = await fetch(`/api/peer-posts/${id}/replies`, {
            method: 'POST', headers: {'Content-Type':'application/json'},
            body: JSON.stringify({content, display_name: name, post_anonymously: anon})
          });
          if (res.ok) { form.style.display = 'none'; form.querySelector('.reply-content').value = ''; loadPosts(); }
          else { alert('Failed to post reply'); }
        });
      });
    }

    if (filterSel) filterSel.addEventListener('change', renderPosts);
    document.getElementById('btn-refresh-posts').addEventListener('click', loadPosts);

    // Post submit
    document.getElementById('btn-post-submit').addEventListener('click', async () => {
      const msg     = document.getElementById('post-msg');
      const content = document.getElementById('post-content').value.trim();
      const cat     = document.getElementById('post-category').value;
      const name    = document.getElementById('post-display-name').value.trim() || 'Anonymous';
      const anon    = document.getElementById('post-anon').checked;
      if (!content) { showMsg(msg, 'Post content cannot be empty', 'error'); return; }
      try {
        const res  = await fetch('/api/peer-posts', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({content, category: cat, display_name: name, post_anonymously: anon})
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Post failed', 'error'); return; }
        showMsg(msg, json.message, 'success');
        document.getElementById('post-content').value = '';
        loadPosts();
      } catch { showMsg(msg, 'Network error', 'error'); }
    });

    loadPosts();
  }

  /* ── Reminders page ── */
  const remListEl = document.getElementById('rem-list');
  if (remListEl) {
    // Set min on datetime input
    (function () {
      const now = new Date();
      const pad = n => String(n).padStart(2,'0');
      const minVal = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
      const dt = document.getElementById('rem-datetime');
      if (dt) dt.min = minVal;
    })();

    // Load due reminders banner
    async function loadDueReminders() {
      try {
        const res  = await fetch('/api/reminders/due');
        const due  = await res.json();
        const banner = document.getElementById('due-reminders-banner');
        const list   = document.getElementById('due-reminders-list');
        if (due.length > 0 && banner && list) {
          list.innerHTML = due.map(r => `<li><strong>${r.title}</strong>${r.body ? ' — ' + r.body : ''} <em style="color:#888;font-size:.85em">(${new Date(r.remind_at).toLocaleString()})</em></li>`).join('');
          banner.style.display = 'block';
        }
      } catch {}
    }
    loadDueReminders();

    // Load all reminders
    async function loadReminders() {
      const loading = document.getElementById('rem-loading');
      const empty   = document.getElementById('rem-empty');
      try {
        const res  = await fetch('/api/reminders');
        const rows = await res.json();
        if (loading) loading.style.display = 'none';
        remListEl.innerHTML = '';
        if (rows.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (empty) empty.style.display = 'none';
        rows.forEach(r => {
          const item = document.createElement('div');
          item.className = 'reminder-item';
          const recurText = r.recur_days ? `↻ every ${r.recur_days} day${r.recur_days>1?'s':''}` : 'One-time';
          item.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:flex-start">
              <div>
                <strong>${r.title}</strong>
                ${r.student_name ? `<span style="margin-left:6px;font-size:.82em;color:#764ba2">→ ${r.student_name}</span>` : ''}
                ${r.body ? `<p style="margin:3px 0;font-size:.85em;color:#666">${r.body}</p>` : ''}
                <p style="margin:3px 0;font-size:.8em;color:#aaa">⏰ ${new Date(r.remind_at).toLocaleString()} &nbsp;·&nbsp; ${recurText}</p>
              </div>
              <button class="btn btn-outline btn-danger btn-delete-reminder" style="padding:4px 10px;font-size:.78em;white-space:nowrap" data-id="${r.id}">Delete</button>
            </div>`;
          remListEl.appendChild(item);
        });
        remListEl.querySelectorAll('.btn-delete-reminder').forEach(btn => {
          btn.addEventListener('click', async () => {
            if (!confirm('Delete this reminder?')) return;
            const res = await fetch(`/api/reminders/${btn.dataset.id}`, {method:'DELETE'});
            if (res.ok) loadReminders();
            else alert('Could not delete reminder');
          });
        });
      } catch { if (loading) loading.textContent = 'Failed to load reminders.'; }
    }
    loadReminders();

    // Add reminder
    document.getElementById('btn-add-reminder').addEventListener('click', async () => {
      const msg    = document.getElementById('rem-msg');
      const title  = document.getElementById('rem-title').value.trim();
      const body   = document.getElementById('rem-body').value.trim();
      const dt     = document.getElementById('rem-datetime').value;
      const recur  = document.getElementById('rem-recur').value;
      if (!title) { showMsg(msg, 'Title is required', 'error'); return; }
      if (!dt)    { showMsg(msg, 'Date and time are required', 'error'); return; }
      if (new Date(dt) <= new Date()) { showMsg(msg, 'Reminder must be in the future', 'error'); return; }
      try {
        const res  = await fetch('/api/reminders', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({title, body, remind_at: dt.replace('T',' '), recur_days: recur ? parseInt(recur) : null})
        });
        const json = await res.json();
        if (!res.ok) { showMsg(msg, json.error || 'Failed', 'error'); return; }
        showMsg(msg, json.message, 'success');
        document.getElementById('rem-title').value = '';
        document.getElementById('rem-body').value  = '';
        document.getElementById('rem-datetime').value = '';
        document.getElementById('rem-recur').value = '';
        loadReminders();
      } catch { showMsg(msg, 'Network error', 'error'); }
    });
  }

  /* ── Counsellor students page ── */
  const studentsBody = document.getElementById('students-body');
  if (studentsBody) {
    let allStudents = [];
    let activeStudentId = null;

    // Urgent flags
    async function loadFlags() {
      const loading = document.getElementById('flags-loading');
      const wrap    = document.getElementById('flags-wrap');
      const tbody   = document.getElementById('flags-body');
      const empty   = document.getElementById('flags-empty');
      try {
        const res   = await fetch('/api/urgent-flags');
        const flags = await res.json();
        if (loading) loading.style.display = 'none';
        const active = flags.filter(f => !f.resolved);
        if (active.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (wrap) wrap.style.display = 'block';
        tbody.innerHTML = '';
        active.forEach(f => {
          const tr = document.createElement('tr');
          tr.innerHTML = `
            <td>${f.student_name}<br><small>${f.student_number||''}</small></td>
            <td>${f.reason}</td>
            <td>${new Date(f.flagged_at).toLocaleString()}</td>
            <td><span class="badge badge-urgency-crisis">Active</span></td>
            <td><button class="btn btn-outline btn-resolve-flag" style="padding:4px 10px;font-size:.8em" data-id="${f.id}">Resolve</button></td>`;
          tbody.appendChild(tr);
        });
        tbody.querySelectorAll('.btn-resolve-flag').forEach(btn => {
          btn.addEventListener('click', async () => {
            const res = await fetch(`/api/urgent-flags/${btn.dataset.id}/resolve`, {method:'PATCH'});
            if (res.ok) loadFlags();
          });
        });
      } catch { if (loading) loading.textContent = 'Failed to load flags.'; }
    }
    loadFlags();

    // Student list
    async function loadStudents() {
      const loading = document.getElementById('students-loading');
      const wrap    = document.getElementById('students-wrap');
      const empty   = document.getElementById('students-empty');
      try {
        const res    = await fetch('/api/admin/students');
        allStudents  = await res.json();
        if (loading) loading.style.display = 'none';
        renderStudents(allStudents);
        if (allStudents.length === 0) { if (empty) empty.style.display = 'block'; return; }
        if (wrap) wrap.style.display = 'block';
      } catch { if (loading) loading.textContent = 'Failed to load students.'; }
    }

    function renderStudents(list) {
      const wrap  = document.getElementById('students-wrap');
      const empty = document.getElementById('students-empty');
      studentsBody.innerHTML = '';
      if (list.length === 0) { if (empty) empty.style.display = 'block'; if (wrap) wrap.style.display = 'none'; return; }
      if (wrap) wrap.style.display = 'block'; if (empty) empty.style.display = 'none';
      list.forEach(s => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${s.full_name||'—'}</td>
          <td>${s.student_number||'—'}</td>
          <td>${s.email||'—'}</td>
          <td>${s.consent_given===1?'<span class="badge" style="background:#2ecc71;color:white">Given</span>':s.consent_given===0?'<span class="badge" style="background:#e74c3c;color:white">Declined</span>':'<span class="badge">Pending</span>'}</td>
          <td>${s.appt_count}</td>
          <td>${s.flag_count>0?`<span class="badge badge-urgency-crisis">${s.flag_count} flag${s.flag_count>1?'s':''}</span>`:'—'}</td>
          <td><button class="btn btn-outline btn-view-student" style="padding:4px 12px;font-size:.82em" data-id="${s.id}" data-name="${(s.full_name||s.email||'').replace(/"/g,'&quot;')}" data-info="${(s.student_number||'').replace(/"/g,'&quot;')} · ${(s.email||'').replace(/"/g,'&quot;')}">View Wellness</button></td>`;
        studentsBody.appendChild(tr);
      });
      studentsBody.querySelectorAll('.btn-view-student').forEach(btn => {
        btn.addEventListener('click', () => openStudentDetail(parseInt(btn.dataset.id), btn.dataset.name, btn.dataset.info));
      });
    }

    // Search
    document.getElementById('student-search').addEventListener('input', function() {
      const q = this.value.toLowerCase();
      renderStudents(allStudents.filter(s =>
        (s.full_name||'').toLowerCase().includes(q) ||
        (s.email||'').toLowerCase().includes(q) ||
        (s.student_number||'').toLowerCase().includes(q)
      ));
    });
    document.getElementById('btn-refresh-students').addEventListener('click', loadStudents);
    loadStudents();

    // Detail panel
    const detailPanel   = document.getElementById('wellness-detail');
    const detailOverlay = document.getElementById('detail-overlay');

    async function openStudentDetail(id, name, info) {
      activeStudentId = id;
      document.getElementById('detail-student-name').textContent = name;
      document.getElementById('detail-student-info').textContent = info;
      document.getElementById('detail-mood-chart').innerHTML = '';
      document.getElementById('detail-mood-empty').style.display = 'none';
      document.getElementById('detail-survey-table').style.display = 'none';
      document.getElementById('detail-survey-empty').style.display = 'none';
      document.getElementById('detail-flags-list').innerHTML = '';
      document.getElementById('detail-flags-empty').style.display = 'none';
      document.getElementById('flag-msg').textContent = '';
      document.getElementById('outcome-msg').textContent = '';

      // Load student appointments into outcome selector
      const apptSel = document.getElementById('outcome-appt-select');
      apptSel.innerHTML = '<option value="">— select appointment —</option>';
      try {
        const res   = await fetch('/api/admin/appointments');
        const appts = await res.json();
        appts.filter(a => a.student_name === name || true).forEach(a => {
          // We match by approximate name — ideally use student_id but API returns all
        });
        // Reload student-specific appointments via admin endpoint, filtered by name match
        const mine = appts.filter(a => {
          const startDt = new Date(a.slot_start);
          return a.student_name === name;
        });
        mine.forEach(a => {
          const opt = document.createElement('option');
          opt.value = a.id;
          opt.textContent = `${new Date(a.slot_start).toLocaleString()} — ${a.status}`;
          apptSel.appendChild(opt);
        });
      } catch {}

      // Load wellness data
      try {
        const res = await fetch(`/api/admin/student-wellness/${id}`);
        if (!res.ok) {
          const json = await res.json();
          document.getElementById('detail-mood-empty').textContent = json.error || 'Cannot load wellness data.';
          document.getElementById('detail-mood-empty').style.display = 'block';
        } else {
          const d = await res.json();
          // Mood chart
          if (d.moods.length === 0) {
            document.getElementById('detail-mood-empty').style.display = 'block';
          } else {
            const chart = document.getElementById('detail-mood-chart');
            [...d.moods].reverse().slice(-14).forEach(m => {
              const bar = document.createElement('div');
              bar.className = 'mood-bar';
              bar.title = `${new Date(m.logged_at).toLocaleDateString()} — ${m.score}/10${m.note?' — '+m.note:''}`;
              bar.style.height = (m.score * 10) + '%';
              bar.style.background = m.score >= 7 ? '#2ecc71' : m.score >= 4 ? '#f39c12' : '#e74c3c';
              chart.appendChild(bar);
            });
          }
          // Surveys
          if (d.surveys.length === 0) {
            document.getElementById('detail-survey-empty').style.display = 'block';
          } else {
            const tbl = document.getElementById('detail-survey-table');
            const tbody2 = document.getElementById('detail-survey-body');
            tbl.style.display = 'table';
            tbody2.innerHTML = '';
            d.surveys.forEach(s => {
              const pct = Math.round((s.score / 25) * 100);
              const level = pct >= 70 ? 'High concern' : pct >= 40 ? 'Moderate' : 'Low concern';
              const color = pct >= 70 ? '#e74c3c' : pct >= 40 ? '#f39c12' : '#2ecc71';
              const tr = document.createElement('tr');
              tr.innerHTML = `<td>${new Date(s.submitted_at).toLocaleDateString()}</td><td>${s.survey_type}</td><td>${s.score}/25</td><td style="color:${color};font-weight:700">${level}</td>`;
              tbody2.appendChild(tr);
            });
          }
          // Flags
          if (d.flags.length === 0) {
            document.getElementById('detail-flags-empty').style.display = 'block';
          } else {
            const fl = document.getElementById('detail-flags-list');
            fl.innerHTML = d.flags.map(f =>
              `<div style="padding:6px 0;border-bottom:1px solid #f0f0f0;font-size:.85em">
                <span class="badge ${f.resolved?'':'badge-urgency-crisis'}">${f.resolved?'Resolved':'Active'}</span>
                <span style="margin-left:8px">${f.reason}</span>
                <span style="float:right;color:#aaa">${new Date(f.flagged_at).toLocaleDateString()}</span>
              </div>`
            ).join('');
          }
        }
      } catch {}

      detailPanel.style.display = 'block';
      detailOverlay.style.display = 'block';
    }

    function closeDetail() {
      detailPanel.style.display = 'none';
      detailOverlay.style.display = 'none';
      activeStudentId = null;
    }
    document.getElementById('btn-close-detail').addEventListener('click', closeDetail);
    detailOverlay.addEventListener('click', closeDetail);

    // Flag student
    document.getElementById('btn-flag-student').addEventListener('click', async () => {
      const msg    = document.getElementById('flag-msg');
      const reason = document.getElementById('flag-reason').value.trim();
      if (!reason) { showMsg(msg, 'Reason is required', 'error'); return; }
      if (!activeStudentId) return;
      const res  = await fetch('/api/urgent-flags', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({student_id: activeStudentId, reason})
      });
      const json = await res.json();
      if (res.ok) { showMsg(msg, json.message, 'success'); document.getElementById('flag-reason').value = ''; loadFlags(); }
      else showMsg(msg, json.error || 'Failed', 'error');
    });

    // Toggle recurring field
    document.getElementById('outcome-session-type').addEventListener('change', function() {
      document.getElementById('outcome-recur-wrap').style.display = this.value === 'recurring' ? 'block' : 'none';
    });

    // Save session outcome
    document.getElementById('btn-save-outcome').addEventListener('click', async () => {
      const msg      = document.getElementById('outcome-msg');
      const apptId   = document.getElementById('outcome-appt-select').value;
      const summary  = document.getElementById('outcome-summary').value.trim();
      const goals    = document.getElementById('outcome-goals').value.trim();
      const followUp = document.getElementById('outcome-followup').value;
      const sesType  = document.getElementById('outcome-session-type').value;
      const recurDays= document.getElementById('outcome-recur-days').value;
      if (!apptId) { showMsg(msg, 'Please select an appointment', 'error'); return; }
      const res  = await fetch('/api/session-outcomes', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          appointment_id: parseInt(apptId),
          summary, goals,
          follow_up_date: followUp ? followUp.replace('T',' ') : null,
          next_session_type: sesType,
          recur_days: sesType === 'recurring' && recurDays ? parseInt(recurDays) : null
        })
      });
      const json = await res.json();
      if (res.ok) showMsg(msg, json.message, 'success');
      else showMsg(msg, json.error || 'Failed to save outcome', 'error');
    });
  }

  /* ── Admin: anonymous requests panel ── */
  const btnShowAnon = document.getElementById('btn-show-anon');
  if (btnShowAnon) {
    const section = document.getElementById('anon-requests-section');
    let loaded = false;
    btnShowAnon.addEventListener('click', async () => {
      section.style.display = section.style.display === 'none' ? 'block' : 'none';
      if (!loaded && section.style.display === 'block') {
        loaded = true;
        const loading = document.getElementById('anon-req-loading');
        const wrap    = document.getElementById('anon-req-wrap');
        const tbody   = document.getElementById('anon-req-body');
        const empty   = document.getElementById('anon-req-empty');
        try {
          const res  = await fetch('/api/anonymous-requests');
          const rows = await res.json();
          if (loading) loading.style.display = 'none';
          if (rows.length === 0) { if (empty) empty.style.display = 'block'; return; }
          if (wrap) wrap.style.display = 'block';
          const urgColors = {low:'#95a5a6',normal:'#3498db',high:'#e67e22',crisis:'#e74c3c'};
          rows.forEach(r => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
              <td style="white-space:nowrap">${new Date(r.submitted_at).toLocaleString()}</td>
              <td>${r.category.replace(/_/g,' ')}</td>
              <td><span class="badge" style="background:${urgColors[r.urgency]||'#3498db'};color:white">${r.urgency}</span></td>
              <td style="max-width:260px;word-break:break-word">${r.message.replace(/</g,'&lt;')}</td>
              <td>
                <select class="anon-status-sel" data-id="${r.id}" data-orig="${r.status}">
                  ${['open','in_progress','resolved'].map(s=>`<option value="${s}" ${r.status===s?'selected':''}>${s.replace('_',' ')}</option>`).join('')}
                </select>
              </td>
              <td><input type="text" class="anon-resp-input" value="${(r.response||'').replace(/"/g,'&quot;')}" placeholder="Optional response…" style="width:140px;padding:4px;border:1px solid #ccc;border-radius:4px;font-size:.82em" data-id="${r.id}" /></td>
              <td><button class="btn btn-anon-save" style="padding:4px 10px;font-size:.8em" data-id="${r.id}">Save</button></td>`;
            tbody.appendChild(tr);
          });
          tbody.querySelectorAll('.btn-anon-save').forEach(btn => {
            btn.addEventListener('click', async () => {
              const id     = btn.dataset.id;
              const status = tbody.querySelector(`.anon-status-sel[data-id="${id}"]`).value;
              const resp   = tbody.querySelector(`.anon-resp-input[data-id="${id}"]`).value.trim();
              const res    = await fetch(`/api/anonymous-requests/${id}/respond`, {
                method: 'PATCH', headers: {'Content-Type':'application/json'},
                body: JSON.stringify({status, response: resp})
              });
              if (res.ok) btn.textContent = '✓ Saved';
              else alert('Failed to save');
            });
          });
        } catch { if (loading) loading.textContent = 'Failed to load.'; }
      }
    });
  }

  updateNav();
});
