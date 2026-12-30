// Classic/Enterprise shell template controls.
const Template = (() => {
  const KEY = 'tfsp_template';
  function current() { try { return localStorage.getItem(KEY) || 'classic'; } catch (_) { return 'classic'; } }
  function apply(name) {
    document.documentElement.classList.toggle('theme-enterprise', name === 'enterprise');
    const button = document.getElementById('template-toggle');
    if (button) button.title = name === 'enterprise' ? 'UI template: Enterprise — click for Classic' : 'UI template: Classic — click for Enterprise';
  }
  function set(name) {
    try { localStorage.setItem(KEY, name); } catch (_) {}
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    apply(name);
    if (typeof DarkMode !== 'undefined') DarkMode.apply(DarkMode.isDark());
    if (typeof App !== 'undefined' && App.renderSidebar && document.getElementById('sidebar-nav')) App.renderSidebar();
    setTimeout(() => root.classList.remove('theme-transitioning'), 320);
  }
  function toggle() { set(current() === 'enterprise' ? 'classic' : 'enterprise'); }
  return { current, apply, set, toggle };
})();
