/**
 * router.js — Hash-based SPA router
 */

const Router = (() => {
  // route table populated by app.js via Router.register()
  const routes = {};
  let currentRoute = null;

  function register(path, handler) { routes[path] = handler; }

  function navigate(path, replace = false) {
    if (replace) {
      history.replaceState(null, '', '#' + path);
    } else {
      location.hash = path;
    }
  }

  function parse(hash) {
    // e.g. #/projects/abc123/transformers/xyz/workorders
    const path = hash.replace(/^#/, '') || '/';
    const parts = path.split('/').filter(Boolean);
    return { path, parts };
  }

  function dispatch() {
    if (!Auth.isAuthenticated()) {
      App.showLogin();
      return;
    }

    const { path, parts } = parse(location.hash);
    currentRoute = { path, parts };

    // Try exact match first, then pattern match
    let handler = null;
    let params  = {};

    // Try patterns: /segment, /segment/:id, /segment/:id/sub, etc.
    for (const [pattern, h] of Object.entries(routes)) {
      const m = matchRoute(pattern, parts);
      if (m) { handler = h; params = m; break; }
    }

    if (handler) {
      App.showShell();
      handler(params);
    } else {
      navigate('/dashboard', true);
    }
  }

  function matchRoute(pattern, parts) {
    const pParts = pattern.split('/').filter(Boolean);
    if (pParts.length !== parts.length) return null;
    const params = {};
    for (let i = 0; i < pParts.length; i++) {
      if (pParts[i].startsWith(':')) {
        params[pParts[i].slice(1)] = parts[i];
      } else if (pParts[i] !== parts[i]) {
        return null;
      }
    }
    return params;
  }

  function getCurrent() { return currentRoute; }

  window.addEventListener('hashchange', dispatch);

  return { register, navigate, dispatch, getCurrent };
})();
