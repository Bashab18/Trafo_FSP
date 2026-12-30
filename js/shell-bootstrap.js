document.addEventListener('DOMContentLoaded', () => {
  GlobalSearch.init();
  CommandPalette.init();
  DarkMode.apply(DarkMode.isDark());
  Template.apply(Template.current());
});
