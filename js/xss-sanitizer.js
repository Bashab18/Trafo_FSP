/* Sanitize HTML at the DOM sinks used by legacy view templates and print reports. */
(function () {
  'use strict';
  const innerHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  const write = Document.prototype.write;
  const blockedTags = 'script,iframe,object,embed,applet,base,meta,link'.split(',');

  function sanitizeMarkup(value) {
    const template = document.createElement('template');
    innerHTML.set.call(template, String(value ?? ''));
    template.content.querySelectorAll(blockedTags.join(',')).forEach(node => node.remove());
    template.content.querySelectorAll('*').forEach(node => {
      [...node.attributes].forEach(attribute => {
        const name = attribute.name.toLowerCase();
        const val = attribute.value.trim().toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction' || name === 'xlink:href') {
          node.removeAttribute(attribute.name);
        } else if ((name === 'href' || name === 'src' || name === 'action') && /^(javascript|vbscript):/.test(val)) {
          node.removeAttribute(attribute.name);
        } else if (name === 'style' && /expression\s*\(|url\s*\(\s*["']?\s*javascript:|@import/i.test(attribute.value)) {
          node.removeAttribute(attribute.name);
        }
      });
      const dynamicStyle = node.getAttribute('data-csp-style');
      if (dynamicStyle && !/expression\s*\(|url\s*\(\s*["']?\s*javascript:|@import/i.test(dynamicStyle)) {
        node.style.cssText = dynamicStyle;
      }
    });
    return innerHTML.get.call(template);
  }

  window.sanitizeMarkup = sanitizeMarkup;
  Object.defineProperty(Element.prototype, 'innerHTML', {
    configurable: innerHTML.configurable,
    enumerable: innerHTML.enumerable,
    get: innerHTML.get,
    set(value) { innerHTML.set.call(this, sanitizeMarkup(value)); }
  });
  Document.prototype.write = function (...chunks) {
    return write.apply(this, chunks.map(sanitizeMarkup));
  };
})();
