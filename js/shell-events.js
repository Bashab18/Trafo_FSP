// Event listeners for the static application shell. Dynamic view actions are
// migrated separately; this file keeps index.html free of event attributes.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-shell-action]').forEach(button => {
    button.addEventListener('click', () => {
      switch (button.dataset.shellAction) {
        case 'toggle-theme': DarkMode.toggle(); break;
        case 'search': GlobalSearch.openSearch(); break;
        case 'command-palette': CommandPalette.openPalette(); break;
        case 'notifications': Router.navigate('/notifications'); break;
        case 'print': window.print(); break;
        case 'template': Template.toggle(); break;
        case 'install': App.installPWA(); break;
        case 'dismiss-install': document.getElementById('pwa-install-bar')?.style.setProperty('display', 'none'); break;
        default: break;
      }
    });
  });
});
