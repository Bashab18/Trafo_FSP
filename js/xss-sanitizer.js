/* Sanitize HTML at the DOM sinks used by legacy view templates and print reports. */
(function () {
  'use strict';
  const innerHTML = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  const write = Document.prototype.write;
  const adjacent = Element.prototype.insertAdjacentHTML;
  const blockedTags = 'script,iframe,object,embed,applet,base,meta,link,foreignObject,animate,animateMotion,animateTransform,animateColor,set,discard,math,template,noscript'.split(',');
  const unsafeStyle = /[\\\\@<>]|\/\*|(?:url|expression|image-set|var)\s*\(/i;

  function sanitizeMarkup(value) {
    const template = document.createElement('template');
    innerHTML.set.call(template, String(value ?? ''));
    template.content.querySelectorAll(blockedTags.join(',')).forEach(node => node.remove());
    template.content.querySelectorAll('*').forEach(node => {
      [...node.attributes].forEach(attribute => {
        const name = attribute.name.toLowerCase();
        const val = attribute.value.trim().toLowerCase();
        if (name.startsWith('on') || (name.startsWith('data-csp-on') && !window.isSealedDelegatedAction?.(attribute.value)) ||
            name === 'srcdoc' || name === 'formaction' || name === 'xlink:href') {
          node.removeAttribute(attribute.name);
        } else if (['href', 'src', 'action', 'poster', 'background', 'srcset'].includes(name) &&
                   (name === 'srcset' || (() => {
                     try { return !['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(attribute.value, document.baseURI).protocol); }
                     catch (_) { return true; }
                   })())) {
          node.removeAttribute(attribute.name);
        } else if ((name === 'style' || name === 'data-csp-style') && unsafeStyle.test(attribute.value)) {
          node.removeAttribute(attribute.name);
        }
      });
      const dynamicStyle = node.getAttribute('data-csp-style');
      if (dynamicStyle && !unsafeStyle.test(dynamicStyle)) {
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
    set(value) {
      innerHTML.set.call(this, sanitizeMarkup(value));
      window.bindDelegatedActions?.(this instanceof HTMLTemplateElement ? this.content : this);
    }
  });
  Element.prototype.insertAdjacentHTML = function (position, value) {
    const result = adjacent.call(this, position, sanitizeMarkup(value));
    const outside = /^(beforebegin|afterend)$/i.test(position);
    window.bindDelegatedActions?.(outside ? this.parentElement : this);
    return result;
  };
  Document.prototype.write = function (...chunks) {
    const result = write.call(this, sanitizeMarkup(chunks.join('')));
    window.bindDelegatedActions?.(this);
    return result;
  };
})();
