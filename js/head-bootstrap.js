// Apply persisted shell preferences before first paint.
(function () {
  var root = document.documentElement;
  try {
    if (location.hostname === 'trafo-frp.pages.dev') {
      localStorage.setItem('tfsp_api_url', 'https://transformer-fsp-api.onrender.com');
      localStorage.setItem('tfsp_api_enabled', 'true');
    }
    if ((localStorage.getItem('tfsp_template') || 'classic') === 'enterprise') {
      root.classList.add('theme-enterprise');
    }
    var value = localStorage.getItem('tfsp_dark_mode');
    if ((value === null ? matchMedia('(prefers-color-scheme: dark)').matches : value === 'true')) {
      root.classList.add('dark');
    }
  } catch (_) {}

  function refreshHolidayDecorations() {
    var today = new Date();
    root.classList.toggle('holiday-snow', today.getMonth() === 11 || (today.getMonth() === 0 && today.getDate() <= 6));
    var nextMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    setTimeout(refreshHolidayDecorations, nextMidnight - today);
  }
  refreshHolidayDecorations();
})();
