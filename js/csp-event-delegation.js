/* Execute legacy view actions without inline event handlers or eval. */
(function () {
  'use strict';

  const ATTR = {
    click: 'data-csp-onclick',
    change: 'data-csp-onchange',
    submit: 'data-csp-onsubmit',
    input: 'data-csp-oninput',
    mousemove: 'data-csp-onmousemove',
    mouseenter: 'data-csp-onmouseenter',
    mouseleave: 'data-csp-onmouseleave'
  };
  const ALLOWED_ROOTS = new Set([
    'App', 'BulkActions', 'CommandPalette', 'DarkMode', 'FilterChips', 'GlobalSearch',
    'Modal', 'Notifications', 'Print', 'Router', 'document', 'event', 'history',
    'showTab', 'this', 'window', 'Paginator', 'SortTable'
  ]);

  function allowedRoot(root) {
    return ALLOWED_ROOTS.has(root) || root.startsWith('View');
  }
  const forbidden = new Set(['__proto__', 'prototype', 'constructor', 'eval', 'Function', 'call', 'apply', 'bind']);
  const pending = new Map();
  const bindings = new WeakMap();
  const MAX_PENDING = 16384;
  const TOKEN_LIFETIME = 30000;
  let expiryTimer;
  function prune() {
    const now = Date.now();
    for (const [token, entry] of pending) {
      if (entry.expires > now) break;
      pending.delete(token);
    }
  }
  function scheduleExpiry() {
    if (expiryTimer || !pending.size) return;
    const first = pending.values().next().value;
    expiryTimer = setTimeout(() => {
      expiryTimer = undefined;
      prune();
      scheduleExpiry();
    }, Math.max(1, first.expires - Date.now()));
  }
  let activeArgs = [];
  // Interpolations remain values. They never become interpreter source.
  window.sealDelegatedAction = function (strings, ...args) {
    if (!Array.isArray(strings) || !Object.isFrozen(strings.raw)) throw new TypeError('Use a tagged template');
    const source = strings.reduce((s, part, i) => s + (i ? '__CSP_ARG_' + (i - 1) + '__' : '') + part, '');
    prune();
    while (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    pending.set(token, { source, args, expires: Date.now() + TOKEN_LIFETIME });
    scheduleExpiry();
    return token;
  };
  window.isSealedDelegatedAction = token => {
    prune();
    return pending.has(token);
  };
  // Called immediately after a sanitized insertion. Tokens are consumed once
  // and never stored on bound elements, including when those elements are cloned.
  window.bindDelegatedActions = function (root) {
    if (!root?.querySelectorAll) return;
    prune();
    const selector = Object.values(ATTR).map(attr => `[${attr}]`).join(',');
    const nodes = [...root.querySelectorAll(selector)];
    if (root.matches?.(selector)) nodes.unshift(root);
    for (const node of nodes) {
      for (const [type, attr] of Object.entries(ATTR)) {
        if (!node.hasAttribute(attr)) continue;
        const token = node.getAttribute(attr);
        const entry = pending.get(token);
        node.removeAttribute(attr);
        if (!entry) continue;
        pending.delete(token);
        let actions = bindings.get(node);
        if (!actions) { actions = new Map(); bindings.set(node, actions); }
        actions.set(type, { source: entry.source, args: entry.args });
      }
    }
  };

  function splitTopLevel(source, separator) {
    const parts = [];
    let start = 0, depth = 0, quote = null, escaped = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
      if ('([{'.includes(ch)) depth += 1;
      else if (')]}'.includes(ch)) depth -= 1;
      else if (ch === separator && depth === 0) {
        parts.push(source.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(source.slice(start));
    return parts;
  }

  function splitArgs(source) {
    return source.trim() ? splitTopLevel(source, ',') : [];
  }

  function unquote(value) {
    const quote = value[0];
    if (quote === '`') return value.slice(1, -1);
    try { return JSON.parse(quote === "'" ? `"${value.slice(1, -1).replace(/"/g, '\\"')}"` : value); }
    catch (_) { return value.slice(1, -1); }
  }

  function readCall(source) {
    const open = source.indexOf('(');
    if (open < 1 || !source.endsWith(')')) return null;
    let depth = 0, quote = null, escaped = false, close = -1;
    for (let i = open; i < source.length; i += 1) {
      const ch = source[i];
      if (quote) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
      if (ch === '(') depth += 1;
      else if (ch === ')' && --depth === 0) { close = i; break; }
    }
    return close === source.length - 1 ? { callee: source.slice(0, open).trim(), args: splitArgs(source.slice(open + 1, -1)) } : null;
  }

  function valueOf(source, element, event) {
    const value = source.trim();
    const argument = value.match(/^__CSP_ARG_(\d+)__$/);
    if (argument) return activeArgs[Number(argument[1])];
    if (!value) return undefined;
    if ((value[0] === "'" || value[0] === '"' || value[0] === '`') && value[value.length - 1] === value[0]) {
      return String(unquote(value)).replace(/__CSP_ARG_(\d+)__/g, (_, i) => String(activeArgs[Number(i)] ?? ''));
    }
    if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (value === 'null') return null;
    if (value === 'undefined') return undefined;
    if (value === 'this') return element;
    if (value === 'event') return event;
    if (value === 'this.value') return element.value;
    if (value === 'this.checked') return element.checked;
    if (value === 'this.files') return element.files;
    if (value === 'event.target') return event.target;
    if (value === 'event.currentTarget') return event.currentTarget;
    if (value === 'event.key') return event.key;
    // The legacy checkbox handlers use a conditional to choose a display value.
    const displayChoice = value.match(/^this\.checked\s*\?\s*('(?:[^']*)'|"(?:[^"]*)")\s*:\s*('(?:[^']*)'|"(?:[^"]*)")$/);
    if (displayChoice) return valueOf(element.checked ? displayChoice[1] : displayChoice[2], element, event);
    if (value.startsWith('!')) return !valueOf(value.slice(1), element, event);
    for (const operator of ['!==', '===', '!=', '==']) {
      const index = value.indexOf(operator);
      if (index > -1) {
        const left = valueOf(value.slice(0, index), element, event);
        const right = valueOf(value.slice(index + operator.length), element, event);
        if (operator === '!==') return left !== right;
        if (operator === '===') return left === right;
        if (operator === '!=') return left != right;
        return left == right;
      }
    }
    if (value.includes('||')) return value.split('||').map(v => valueOf(v, element, event)).find(Boolean);
    if (value.startsWith('[') && value.endsWith(']')) return splitArgs(value.slice(1, -1)).map(v => valueOf(v, element, event));
    const call = readCall(value);
    if (call) {
      const ref = resolveMember(call.callee, element, event);
      if (ref && typeof ref.value === 'function') return ref.value.apply(ref.receiver, call.args.map(arg => valueOf(arg, element, event)));
    }
    const member = value.match(/^(this|event|document)\.(.+)$/);
    if (member) {
      let base = valueOf(member[1], element, event);
      for (const key of member[2].split('.')) base = base?.[key];
      return base;
    }
    return undefined;
  }

  function resolveMember(source, element, event) {
    const dynamic = source.trim().match(/^__CSP_ARG_(\d+)__$/);
    if (dynamic) source = String(activeArgs[Number(dynamic[1])] ?? '');
    const parts = source.trim().split('.');
    if (parts.some(part => !/^[A-Za-z_$][\w$]*$/.test(part) || forbidden.has(part))) return null;
    if (parts.length === 1 && allowedRoot(parts[0]) && Object.prototype.hasOwnProperty.call(window, parts[0])) {
      return { receiver: window, name: parts[0], value: window[parts[0]] };
    }
    let receiver = window;
    if (parts[0] === 'this') { receiver = element; parts.shift(); }
    else if (parts[0] === 'event') { receiver = event; parts.shift(); }
    else if (parts[0] === 'document') { receiver = document; parts.shift(); }
    else if (parts[0] === 'window') {
      parts.shift();
      if (!parts.length || !allowedRoot(parts[0]) || !Object.prototype.hasOwnProperty.call(window, parts[0])) return null;
    }
    else if (!allowedRoot(parts[0]) || !Object.prototype.hasOwnProperty.call(window, parts[0])) return null;
    else { receiver = window[parts.shift()]; }
    for (const part of parts.slice(0, -1)) {
      if (!receiver || !Object.prototype.hasOwnProperty.call(receiver, part)) return null;
      receiver = receiver[part];
    }
    const name = parts.at(-1);
    return receiver && name ? { receiver, name, value: receiver[name] } : null;
  }

  function executeCall(source, element, event) {
    const call = readCall(source.trim());
    if (!call) return undefined;
    const ref = resolveMember(call.callee, element, event);
    if (!ref || typeof ref.value !== 'function') return undefined;
    return ref.value.apply(ref.receiver, call.args.map(arg => valueOf(arg, element, event)));
  }

  function execute(statement, element, event) {
    let code = statement.trim().replace(/^return\s+/, '').trim();
    if (!code) return undefined;
    if (code === 'false') return false;
    const conditional = code.match(/^if\((.*)\)\{([\s\S]*)\}$/);
    if (conditional) return valueOf(conditional[1], element, event) ? execute(conditional[2], element, event) : undefined;
    const toggle = code.match(/^\(function\(el\)\{el\.classList\.toggle\((['"].*['"])\);?\}\)\((.*)\)$/);
    if (toggle) {
      const node = valueOf(toggle[2], element, event);
      if (node) node.classList.toggle(unquote(toggle[1]));
      return undefined;
    }
    if (code.startsWith('event.stopPropagation')) { event.stopPropagation(); return executeCall(code, element, event); }
    if (code.startsWith('event.preventDefault')) { event.preventDefault(); return executeCall(code, element, event); }
    if (code.startsWith('this.closest') && code.endsWith('.remove()')) {
      const call = code.match(/^this\.closest\((['"].*['"])\)\.remove\(\)$/);
      if (call) element.closest(unquote(call[1]))?.remove();
      return undefined;
    }
    const removeById = code.match(/^document\.getElementById\((['"][\s\S]*['"])\)\.remove\(\)$/);
    if (removeById) {
      document.getElementById(valueOf(removeById[1], element, event))?.remove();
      return undefined;
    }
    const assign = code.match(/^(.+?)\s*=\s*(.+)$/);
    if (assign && !/[=!<>]=/.test(assign[1])) {
      const target = assign[1].trim();
      const targetMatch = target.match(/^document\.getElementById\((['"].*['"])\)\.(.+)$/);
      if (targetMatch) {
        const node = document.getElementById(valueOf(targetMatch[1], element, event));
        if (node) {
          const path = targetMatch[2].split('.');
          if (path.length === 1 && /^(textContent|innerHTML|value|checked|hidden)$/.test(path[0])) {
            node[path[0]] = valueOf(assign[2], element, event);
          }
          else if (path.length === 2 && path[0] === 'style' && /^(display|background|color|visibility)$/.test(path[1])) {
            node.style[path[1]] = valueOf(assign[2], element, event);
          }
        }
        return undefined;
      }
      const thisMatch = target.match(/^this\.(value|checked|dataset\.[\w-]+|style\.[\w-]+)$/);
      if (thisMatch) {
        const path = thisMatch[1].split('.'); let object = element;
        for (const part of path.slice(0, -1)) object = object[part];
        object[path.at(-1)] = valueOf(assign[2], element, event);
        return undefined;
      }
    }
    return executeCall(code, element, event);
  }

  function dispatch(event) {
    if (!ATTR[event.type]) return;
    let element = event.target?.nodeType === 1 ? event.target : event.target?.parentElement;
    let registration;
    while (element) {
      registration = bindings.get(element)?.get(event.type);
      if (registration) break;
      element = element.parentElement;
    }
    if (!registration) return;
    const previous = activeArgs;
    activeArgs = registration.args;
    try {
      const result = splitTopLevel(registration.source, ';').reduce((last, statement) => execute(statement, element, event) ?? last, undefined);
      if (result === false) event.preventDefault();
    } finally { activeArgs = previous; }
  }

  Object.keys(ATTR).forEach(type => document.addEventListener(type, dispatch, type === 'mouseenter' || type === 'mouseleave'));
})();
