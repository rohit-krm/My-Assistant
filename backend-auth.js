// =========================================================
// backend-auth.js - Backend Connector, Google Sign-In, Credits & Approval Gate
// =========================================================

const APPS_SCRIPT_API_URL = "https://script.google.com/macros/s/AKfycbxOxUN1RcHShfhXOCjyRoXQO8yq_uZ2Ej6FA0TYbYibriV_EJMMdDSOG0CTJjI3vwdj/exec";

let currentUserProfile = null;
let isBackendConnected = false;

// Pending Approval Polling & 3-Click Cooldown State
let pendingUserEmail = null;
let pendingAutoPollTimer = null;
let manualCheckAttempts = 0;
let cooldownSecondsLeft = 0;
let cooldownIntervalTimer = null;

function callBackend(action, dataObj) {
  if (!APPS_SCRIPT_API_URL || APPS_SCRIPT_API_URL.includes("YAHAN_APNA")) {
    return Promise.reject(new Error("APPS_SCRIPT_API_URL सेट नहीं है।"));
  }
  return fetch(APPS_SCRIPT_API_URL, {
    method: 'POST',
    redirect: 'follow',
    body: JSON.stringify({ action, ...dataObj })
  }).then(r => r.json());
}

function loadSavedUserSession() {
  try {
    const raw = localStorage.getItem('saarthi_google_user');
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function saveUserSession(userObj) {
  const prev = currentUserProfile || loadSavedUserSession() || {};
  const mergedUser = {
    ...prev,
    ...userObj,
    email: (userObj.email || prev.email || '').toLowerCase().trim(),
    fullName: userObj.fullName || prev.fullName || 'User',
    dpUrl: userObj.dpUrl !== undefined ? userObj.dpUrl : (prev.dpUrl || '')
  };
  
  currentUserProfile = mergedUser;
  pendingUserEmail = null;
  localStorage.removeItem('saarthi_pending_email');
  stopPendingAutoPoll();
  localStorage.setItem('saarthi_google_user', JSON.stringify(mergedUser));
  renderUserProfileAndCredits(mergedUser);
  if (typeof activeAssistant !== 'undefined' && activeAssistant && typeof renderChatMessages === 'function') {
    renderChatMessages(activeAssistant, getPalette(activeAssistant.id), false);
  }
}

function renderUserProfileAndCredits(u) {
  if (!u) return;
  const initial = (u.fullName || u.email || 'U').charAt(0).toUpperCase();

  const headerImg = document.getElementById('headerUserDpImg');
  const headerFb = document.getElementById('headerUserDpFallback');
  const menuImg = document.getElementById('menuUserDpImg');

  if (u.dpUrl) {
    headerImg.src = u.dpUrl;
    headerImg.classList.remove('hidden');
    headerFb.classList.add('hidden');
    menuImg.src = u.dpUrl;
    menuImg.classList.remove('hidden');
  } else {
    headerImg.classList.add('hidden');
    headerFb.textContent = initial;
    headerFb.classList.remove('hidden');
    menuImg.classList.add('hidden');
  }

  document.getElementById('sidebarUserName').textContent = u.fullName || u.email;
  document.getElementById('userInitialAvatar').textContent = initial;
  document.getElementById('menuUserName').textContent = u.fullName || 'User';
  document.getElementById('menuUserEmail').textContent = u.email || '';

  const used = Number(u.todayUsed) || 0;
  const total = Number(u.totalAllowed) || 10;
  const bonus = Number(u.bonusCredits) || 0;
  const rem = Math.max(0, total - used);
  const pct = Math.min(100, Math.round((used / Math.max(1, total)) * 100));

  document.getElementById('menuCreditRatio').textContent = `${used} / ${total} Used`;
  document.getElementById('menuRemainingText').textContent = `${rem} शेष`;

  const bar = document.getElementById('menuCreditBar');
  bar.style.width = pct + '%';
  bar.className = `h-full rounded-full transition-all duration-300 ${rem === 0 ? 'bg-rose-600' : (rem <= 2 ? 'bg-amber-500' : 'bg-emerald-600')}`;

  const bonusBadge = document.getElementById('menuBonusBadge');
  if (bonus > 0) {
    bonusBadge.textContent = `+${bonus} Bonus Active`;
    bonusBadge.classList.remove('hidden');
  } else {
    bonusBadge.classList.add('hidden');
  }
}

function showAuthModalView(viewName, emailForPending, customMsg) {
  const modal = document.getElementById('authModal');
  const signInSec = document.getElementById('googleSignInSection');
  const spinnerSec = document.getElementById('authVerifyingSpinner');
  const pendingSec = document.getElementById('authPendingSection');
  const errEl = document.getElementById('authErrorMsg');

  modal.classList.remove('hidden');
  modal.classList.add('flex');
  errEl.classList.add('hidden');

  signInSec.classList.add('hidden');
  spinnerSec.classList.add('hidden');
  spinnerSec.classList.remove('flex');
  pendingSec.classList.add('hidden');

  if (viewName === 'SIGN_IN') {
    document.getElementById('authModalTitle').textContent = 'Saarthi में स्वागत है';
    document.getElementById('authModalSub').innerHTML = 'सहायक से चर्चा करने के लिए अपने सत्यापित <b>Gmail खाते</b> से लॉगिन करें।';
    signInSec.classList.remove('hidden');
    if (customMsg) {
      errEl.textContent = customMsg;
      errEl.classList.remove('hidden');
    }
  } else if (viewName === 'VERIFYING') {
    document.getElementById('authModalTitle').textContent = 'खाता सत्यापन';
    document.getElementById('authModalSub').textContent = 'कृपया कुछ क्षण प्रतीक्षा करें...';
    spinnerSec.classList.remove('hidden');
    spinnerSec.classList.add('flex');
  } else if (viewName === 'PENDING') {
    document.getElementById('authModalTitle').textContent = 'पंजीकरण प्राप्त हुआ';
    document.getElementById('authModalSub').textContent = 'व्यवस्थापक की स्वीकृति मिलते ही ऐप अपने-आप खुल जाएगा।';
    pendingSec.classList.remove('hidden');
    if (emailForPending) {
      pendingUserEmail = emailForPending.toLowerCase().trim();
      localStorage.setItem('saarthi_pending_email', pendingUserEmail);
      document.getElementById('pendingUserEmailBadge').textContent = pendingUserEmail;
    }
    if (customMsg) {
      document.getElementById('pendingStatusMessage').textContent = customMsg;
    }
    if (window.lucide) lucide.createIcons();
    startPendingAutoPoll();
  }
}

function initGoogleSignInButton(clientId) {
  if (!clientId || clientId === "PASTE_GOOGLE_CLIENT_ID_HERE") return;
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.id) {
    setTimeout(() => initGoogleSignInButton(clientId), 400);
    return;
  }

  google.accounts.id.initialize({
    client_id: clientId,
    callback: handleGoogleCredentialResponse
  });

  const btnWrap = document.getElementById('googleSignInBtnWrap');
  if (btnWrap) {
    btnWrap.innerHTML = '';
    google.accounts.id.renderButton(btnWrap, {
      theme: 'filled_blue',
      size: 'large',
      shape: 'pill',
      text: 'signin_with',
      width: 260
    });
  }
}

function handleGoogleCredentialResponse(response) {
  showAuthModalView('VERIFYING');

  callBackend('googleLogin', { idToken: response.credential, deviceInfo: navigator.userAgent })
    .then(res => {
      if (res && res.success && res.user) {
        saveUserSession(res.user);
        document.getElementById('authModal').classList.add('hidden');
        document.getElementById('authModal').classList.remove('flex');
        showToast(`स्वागत है, ${res.user.fullName}!`);
      } else if (res && res.status === 'PENDING') {
        const em = (res.user && res.user.email) || '';
        showAuthModalView('PENDING', em, res.message);
      } else {
        showAuthModalView('SIGN_IN', null, (res && res.message) || 'लॉगिन अस्वीकृत।');
      }
    })
    .catch(err => {
      showAuthModalView('SIGN_IN', null, 'कनेक्शन त्रुटि: ' + err.message);
    });
}

function startPendingAutoPoll() {
  stopPendingAutoPoll();
  if (!pendingUserEmail) return;
  pendingAutoPollTimer = setInterval(() => {
    if (!pendingUserEmail || currentUserProfile) {
      stopPendingAutoPoll();
      return;
    }
    pollSessionApprovalSilently(false);
  }, 15000);
}

function stopPendingAutoPoll() {
  if (pendingAutoPollTimer) {
    clearInterval(pendingAutoPollTimer);
    pendingAutoPollTimer = null;
  }
}

function manualCheckApprovalStatus() {
  if (!pendingUserEmail || cooldownSecondsLeft > 0) return;

  manualCheckAttempts++;
  const icon = document.getElementById('checkApprovalIcon');
  if (icon) icon.classList.add('animate-spin');

  pollSessionApprovalSilently(true).finally(() => {
    if (icon) icon.classList.remove('animate-spin');
    if (!currentUserProfile && manualCheckAttempts >= 3) {
      startApprovalButtonCooldown(30);
    }
  });
}

function startApprovalButtonCooldown(seconds) {
  cooldownSecondsLeft = seconds;
  const btn = document.getElementById('checkApprovalBtn');
  const txt = document.getElementById('checkApprovalBtnText');
  const note = document.getElementById('cooldownNoticeText');

  if (btn) btn.disabled = true;
  if (note) {
    note.textContent = `अधिक बार जांचने के कारण कृपया ${cooldownSecondsLeft} सेकंड प्रतीक्षा करें...`;
    note.classList.remove('hidden');
  }

  if (cooldownIntervalTimer) clearInterval(cooldownIntervalTimer);
  cooldownIntervalTimer = setInterval(() => {
    cooldownSecondsLeft--;
    if (cooldownSecondsLeft <= 0) {
      clearInterval(cooldownIntervalTimer);
      cooldownIntervalTimer = null;
      manualCheckAttempts = 0;
      if (btn) btn.disabled = false;
      if (txt) txt.textContent = 'अप्रूवल स्थिति जांचें';
      if (note) note.classList.add('hidden');
    } else {
      if (txt) txt.textContent = `प्रतीक्षा करें (${cooldownSecondsLeft}s)`;
      if (note) note.textContent = `कृपया ${cooldownSecondsLeft} सेकंड बाद पुनः प्रयास करें (बैकग्राउंड में ऑटो-चेक जारी है)`;
    }
  }, 1000);
}

function pollSessionApprovalSilently(isManualClick) {
  if (!pendingUserEmail) return Promise.resolve();
  return callBackend('checkSession', { email: pendingUserEmail })
    .then(res => {
      if (res && res.allowed && res.credits) {
        saveUserSession(res.credits);
        document.getElementById('authModal').classList.add('hidden');
        document.getElementById('authModal').classList.remove('flex');
        showToast(`स्वीकृति मिल गई! स्वागत है, ${res.credits.fullName}`);
      } else if (res && res.code === 'REVOKED') {
        resetToGoogleSignIn(res.reason);
      } else if (isManualClick) {
        showToast('अभी भी स्वीकृति की प्रतीक्षा है। कृपया थोड़ी देर बाद जांचें।');
      }
    })
    .catch(() => {});
}

function resetToGoogleSignIn(msg) {
  stopPendingAutoPoll();
  pendingUserEmail = null;
  manualCheckAttempts = 0;
  localStorage.removeItem('saarthi_pending_email');
  showAuthModalView('SIGN_IN', null, msg || '');
}

function checkLogin() {
  const saved = loadSavedUserSession();
  const savedPending = localStorage.getItem('saarthi_pending_email');

  if (!saved || !saved.email) {
    if (savedPending) {
      showAuthModalView('PENDING', savedPending);
      pollSessionApprovalSilently(false);
    } else {
      showAuthModalView('SIGN_IN');
    }
    return;
  }

  currentUserProfile = saved;
  renderUserProfileAndCredits(saved);

  callBackend('checkSession', { email: saved.email })
    .then(res => {
      if (res && res.allowed && res.credits) {
        saveUserSession(res.credits);
      } else if (res && res.code === 'PENDING') {
        localStorage.removeItem('saarthi_google_user');
        currentUserProfile = null;
        showAuthModalView('PENDING', saved.email, res.reason);
      } else if (res && res.code === 'REVOKED') {
        localStorage.removeItem('saarthi_google_user');
        currentUserProfile = null;
        showAuthModalView('SIGN_IN', null, res.reason);
      }
    })
    .catch(() => {});
}

function logoutUser() {
  stopPendingAutoPoll();
  localStorage.removeItem('saarthi_google_user');
  localStorage.removeItem('saarthi_pending_email');
  currentUserProfile = null;
  pendingUserEmail = null;

  document.getElementById('headerDropdown').classList.add('hidden');
  document.getElementById('headerUserDpImg').classList.add('hidden');
  document.getElementById('headerUserDpFallback').textContent = 'U';
  document.getElementById('headerUserDpFallback').classList.remove('hidden');

  if (typeof activeAssistant !== 'undefined' && activeAssistant && typeof renderChatMessages === 'function') {
    renderChatMessages(activeAssistant, getPalette(activeAssistant.id), false);
  }
  showAuthModalView('SIGN_IN');
}
