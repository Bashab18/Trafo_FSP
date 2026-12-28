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
    'showTab', 'this', 'window'
  ]);

  function allowedRoot(root) {
    return ALLOWED_ROOTS.has(root) || root.startsWith('View');
  }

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
    if (!value) return undefined;
    if ((value[0] === "'" || value[0] === '"' || value[0] === '`') && value[value.length - 1] === value[0]) return unquote(value);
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
    return window[value];
  }

  function resolveMember(source, element, event) {
    const parts = source.trim().split('.');
    let receiver = window;
    if (parts[0] === 'this') { receiver = element; parts.shift(); }
    else if (parts[0] === 'event') { receiver = event; parts.shift(); }
    else if (parts[0] === 'document') { receiver = document; parts.shift(); }
    else if (parts[0] === 'window') parts.shift();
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
    const assign = code.match(/^(.+?)\s*=\s*(.+)$/);
    if (assign && !/[=!<>]=/.test(assign[1])) {
      const target = assign[1].trim();
      const targetMatch = target.match(/^document\.getElementById\((['"].*['"])\)\.(.+)$/);
      if (targetMatch) {
        const node = document.getElementById(unquote(targetMatch[1]));
        if (node) node[targetMatch[2]] = valueOf(assign[2], element, event);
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
    const attr = ATTR[event.type];
    if (!attr) return;
    const element = event.target.closest?.(`[${attr}]`);
    if (!element) return;
    const result = splitTopLevel(element.getAttribute(attr) || '', ';').reduce((last, statement) => execute(statement, element, event) ?? last, undefined);
    if (result === false) event.preventDefault();
  }

  Object.keys(ATTR).forEach(type => document.addEventListener(type, dispatch, type === 'mouseenter' || type === 'mouseleave'));
})();
