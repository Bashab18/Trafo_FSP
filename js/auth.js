/**
 * auth.js — Session management for Transformer FSP
 */

const Auth = (() => {
  const KEY      = 'tfsp_session';
  const PERM_KEY = 'tfsp_session_persist';   // localStorage persistent session
  const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours for session-only

  function login(email, password, remember = false) {
    const user = Users.byEmail(email.trim().toLowerCase());
    if (!user) return { ok: false, error: 'No account found with that email.' };
    if (!user.isActive) return { ok: false, error: 'Account is deactivated. Contact admin.' };
    if (user.passwordHash !== password) return { ok: false, error: 'Incorrect password.' };
    const session = { userId: user.id, loginAt: now(), remember };
    if (remember) {
      localStorage.setItem(PERM_KEY, JSON.stringify(session));
    } else {
      sessionStorage.setItem(KEY, JSON.stringify(session));
      localStorage.removeItem(PERM_KEY);
    }
    Users.update(user.id, { lastLoginAt: now() }, user.id);
    return { ok: true, user };
  }

  function logout() {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(PERM_KEY);
  }

  function getSession() {
    try {
      // Try persistent first, then session-only
      const perm = localStorage.getItem(PERM_KEY);
      if (perm) return JSON.parse(perm);
      const raw = sessionStorage.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      // Expire session-only sessions after 8 hours
      if (s.loginAt && (Date.now() - new Date(s.loginAt).getTime()) > SESSION_TTL_MS) {
        sessionStorage.removeItem(KEY);
        return null;
      }
      return s;
    } catch(e) { return null; }
  }

  function isAuthenticated() { return !!getSession(); }

  function currentUser() {
    const s = getSession();
    if (!s) return null;
    return Users.find(s.userId);
  }

  function can(roles) {
    const u = currentUser();
    if (!u) return false;
    if (!roles || roles.length === 0) return true;
    return roles.includes(u.role);
  }

  /* Permission matrix */
  const PERMS = {
    manageUsers:     ['ADMIN'],
    manageProjects:  ['ADMIN', 'HQ_MANAGER'],
    createWorkOrder: ['ADMIN', 'HQ_MANAGER', 'MANUFACTURER_ENGINEER'],
    updateStep:      ['ADMIN', 'HQ_MANAGER', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR'],
    addTestRecord:   ['ADMIN', 'MANUFACTURER_ENGINEER', 'QA_INSPECTOR', 'THIRD_PARTY_INSPECTOR'],
    issuePTW:        ['ADMIN', 'SAFETY_OFFICER'],
    viewAudit:       ['ADMIN', 'HQ_MANAGER', 'SAFETY_OFFICER'],
  };

  function canDo(perm) { return can(PERMS[perm]); }

  return { login, logout, isAuthenticated, currentUser, can, canDo, getSession };
})();
