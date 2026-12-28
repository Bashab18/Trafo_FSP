// Replace an older service worker once, then reload into the new bundle.
if ('serviceWorker' in navigator) {
  var swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (swReloading) return;
    swReloading = true;
    location.reload();
  });
  navigator.serviceWorker.getRegistrations().then(function (registrations) {
    registrations.forEach(function (registration) {
      if (registration.scope.startsWith(location.origin)) registration.unregister();
    });
  }).catch(function () {});
}
