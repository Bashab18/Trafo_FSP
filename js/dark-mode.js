// Dark-mode state and controls.
const DarkMode = globalThis.DarkMode = (() => {
  const KEY = 'tfsp_dark_mode';
  let sessionChoice = null;
  const systemDark = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { return false; } };
  const stored = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  function isDark() {
    const value = stored();
    return value !== null ? value === 'true' : (sessionChoice !== null ? sessionChoice : systemDark());
  }
  function apply(dark) {
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    document.querySelectorAll('.theme-icon-moon').forEach(el => { el.style.display = dark ? 'none' : ''; });
    document.querySelectorAll('.theme-icon-sun').forEach(el => { el.style.display = dark ? '' : 'none'; });
    const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => { btn.setAttribute('aria-label', label); btn.title = label; });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      let light = '#4f46e5';
      try { light = getComputedStyle(root).getPropertyValue('--brand-600').trim() || light; } catch (_) {}
      meta.setAttribute('content', dark ? '#0f172a' : light);
    }
  }
  function toggle() {
    const value = !isDark();
    sessionChoice = value;
    try { localStorage.setItem(KEY, String(value)); } catch (_) {}
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    apply(value);
    setTimeout(() => root.classList.remove('theme-transitioning'), 320);
  }
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (stored() === null && sessionChoice === null) apply(systemDark()); }); } catch (_) {}
  apply(isDark());
  return { toggle, isDark, apply };
})();
