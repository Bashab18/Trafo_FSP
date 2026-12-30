/**
 * router.js — Hash-based SPA router with per-route permission guards
 */

const Router = globalThis.Router = (() => {
  const routes = {};
  let currentRoute = null;

  /**
   * Register a route handler.
   * @param {string} path    - route pattern, e.g. 'projects/:id'
   * @param {Function} handler
   * @param {string|null} perm - Auth permission key; null = any authenticated user
   */
  function register(path, handler, perm = null) {
    routes[path] = { handler, perm };
  }

  function navigate(path, replace = false) {
    if (replace) {
      history.replaceState(null, '', '#' + path);
    } else {
      location.hash = path;
    }
  }

  function parse(hash) {
    const path = hash.replace(/^#/, '') || '/';
    const parts = path.split('/').filter(Boolean);
    return { path, parts };
  }

  let _navSeq = 0;

  function dispatch() {
    const seq = ++_navSeq;
    if (!Auth.isAuthenticated()) {
      App.showLogin();
      return;
    }

    const { path, parts } = parse(location.hash);
    currentRoute = { path, parts };

    let handler = null;
    let perm    = null;
    let params  = {};

    for (const [pattern, entry] of Object.entries(routes)) {
      const m = matchRoute(pattern, parts);
      if (m) { handler = entry.handler; perm = entry.perm; params = m; break; }
    }

    if (!handler) {
      navigate('/dashboard', true);
      dispatch();
      return;
    }

    // ── Permission guard ────────────────────────────────────────────────
    if (perm && !Auth.canDo(perm)) {
      App.showShell();
      App.showAccessDenied(perm);
      return;
    }

    // ── v5.1: per-user module visibility guard (Admin Panel → User Access).
    // Blocks direct links to modules hidden for this user; ADMIN exempt.
    try {
      const me = Auth.currentUser();
      if (me && me.role !== 'ADMIN' && typeof AdminSettings !== 'undefined' && parts.length
          && parts[0] !== 'dashboard') {          // dashboard is never blockable (no lock-out)
        const hidden = (AdminSettings.get().userModuleHidden || {})[me.id] || [];
        if (hidden.includes('/' + parts[0])) {
          toast('This module is not enabled for your account. Contact your administrator.', 'warning', 5000);
          navigate('/dashboard', true);
          dispatch();
          return;
        }
      }
    } catch (e) {}

    App.showShell();

    // v4: lazy view loading — if the handler references view modules that
    // haven't been injected yet, load them (plus deps) first, then render.
    if (typeof LazyViews !== 'undefined') {
      const missing = LazyViews.missingForHandler(handler);
      if (missing.length) {
        // renderSkeleton() RETURNS markup — the previous call discarded it, so
        // the loading state was never shown and the user stared at the previous
        // page (or a blank pane on cold boot) for the whole fetch.
        if (typeof renderSkeleton === 'function' && typeof renderMain === 'function') {
          try { renderMain(renderSkeleton()); } catch (e) {}
        }
        LazyViews.load(missing)
          .then(() => {
            if (seq !== _navSeq) return;
            try {
              handler(params);
            } catch (e) {
              console.error('TFSP: view render failed', e);
              if (typeof renderMain === 'function') {
                renderMain(`
                  <div class="empty-state" role="alert">
                    <h3>This page could not be displayed</h3>
                    <p>Something went wrong while opening this record. Go back and try again.</p>
                    <button type="button" class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`Router.dispatch()`}">Retry</button>
                  </div>`);
              }
            }
          })
          .catch(err => {
            if (seq !== _navSeq) return;
            console.error('TFSP: view module failed to load', err);
            // A toast told the user to "retry" but offered no way to: the hash
            // is already this route, so re-clicking fires no hashchange and
            // dispatch() never re-runs. Render a real retry affordance instead.
            if (typeof renderMain === 'function') {
              renderMain(`
                <div class="empty-state" role="alert">
                  <h3>This module could not be loaded</h3>
                  <p>Check your connection, then try again. Any work already saved on this device is safe.</p>
                  <button type="button" class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`Router.dispatch()`}">Retry</button>
                </div>`);
            } else if (typeof toast === 'function') {
              toast('Failed to load this module. Check your connection and retry.', 'danger');
            }
          });
        return;
      }
    }
    handler(params);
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

  function permFor(href) {
    const { parts } = parse(String(href || ''));
    for (const [pattern, entry] of Object.entries(routes)) {
      if (matchRoute(pattern, parts)) return entry.perm;
    }
    return null;
  }

  window.addEventListener('hashchange', dispatch);

  return { register, navigate, dispatch, getCurrent, permFor };
})();
