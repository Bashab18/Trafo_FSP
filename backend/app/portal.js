'use strict';
const $ = id => document.getElementById(id);
let csrf = '';
let currentUser = null;

function notice(message) { $('notice').textContent = message; }
async function api(path, method = 'GET', data) {
  const options = { method, credentials: 'same-origin', headers: {} };
  if (data !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(data);
  }
  if (method !== 'GET' && csrf) options.headers['X-CSRF-Token'] = csrf;
  const response = await fetch('/api/v1/' + path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail?.message || body.detail || `Request failed (${response.status})`);
  return body;
}
function item(list, primary, secondary) {
  const li = document.createElement('li');
  const strong = document.createElement('strong'); strong.textContent = primary; li.append(strong);
  if (secondary) { const detail = document.createElement('div'); detail.textContent = secondary; li.append(detail); }
  list.append(li);
  return li;
}
function issuedPassword(label, password) {
  const box = $('issued-password');
  box.replaceChildren();
  const title = document.createElement('strong'); title.textContent = `${label} — copy this password now`;
  const value = document.createElement('code'); value.textContent = password;
  box.append(title, value);
  box.hidden = false;
}
async function allTransformers() {
  const found = [];
  for (let offset = '0'; offset !== null;) {
    const page = await api(`transformers?offset=${encodeURIComponent(offset)}`);
    found.push(...page.items);
    offset = page.next_cursor;
  }
  return found;
}
function assignmentControl(user, transformers) {
  const label = document.createElement('label'); label.textContent = 'Assigned transformer ';
  const select = document.createElement('select');
  select.append(new Option('— Not assigned —', ''));
  for (const transformer of transformers) select.append(new Option(transformer.tag, transformer.id));
  if (user.assigned_transformer_id && !transformers.some(t => t.id === user.assigned_transformer_id)) {
    select.append(new Option('Current assignment (deleted transformer)', user.assigned_transformer_id));
  }
  select.value = user.assigned_transformer_id || '';
  select.addEventListener('change', async () => {
    select.disabled = true;
    try { await api(`admin/users/${encodeURIComponent(user.id)}/assigned-transformer`, 'PUT', { transformer_id: select.value || null }); await refreshUsers(); notice('Assignment saved; existing sessions were revoked.'); }
    catch (error) { select.value = user.assigned_transformer_id || ''; select.disabled = false; notice(String(error.message)); }
  });
  label.append(select);
  return label;
}
async function refreshUsers() {
  const users = (await api('admin/users')).items;
  const transformers = users.some(user => user.role === 'CUSTOMER_REP') ? await allTransformers() : [];
  $('users').replaceChildren();
  for (const user of users) {
    const unassigned = user.role === 'CUSTOMER_REP' && !user.extra_roles.length && !user.assigned_transformer_id;
    const li = item($('users'), `${user.display_name} · ${user.email}`, `${user.role} · ${user.is_active ? 'Active' : 'Inactive'}${unassigned ? ' · No transformer assigned: sees only their own records' : ''}`);
    if (user.id === currentUser.id || !user.is_active) continue;
    const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Reset password';
    reset.addEventListener('click', async () => {
      try { const result = await api(`admin/users/${encodeURIComponent(user.id)}/reset-password`, 'POST'); issuedPassword(user.email, result.temporary_password); notice('Password reset; existing sessions were revoked.'); }
      catch (error) { notice(String(error.message)); }
    });
    const disable = document.createElement('button'); disable.type = 'button'; disable.textContent = 'Deactivate';
    disable.addEventListener('click', async () => {
      if (!window.confirm(`Deactivate ${user.email}?`)) return;
      try { await api(`admin/users/${encodeURIComponent(user.id)}/deactivate`, 'POST'); await refreshUsers(); notice('Tester deactivated.'); }
      catch (error) { notice(String(error.message)); }
    });
    if (user.role === 'CUSTOMER_REP') li.append(assignmentControl(user, transformers));
    li.append(reset, disable);
  }
}
async function showAccount(user) {
  currentUser = user; csrf = user.csrf_token;
  $('login-panel').hidden = true; $('account-panel').hidden = false;
  $('account-name').textContent = user.email;
  $('account-detail').textContent = `${user.role} · ${user.tenant.name}`;
  $('password').value = '';
  const [projects, transformers] = await Promise.all([api('projects'), api('transformers')]);
  $('projects').replaceChildren(); $('transformers').replaceChildren();
  for (const project of projects.items) item($('projects'), project.name, project.status);
  for (const transformer of transformers.items) item($('transformers'), transformer.tag, transformer.status);
  if (!projects.items.length) item($('projects'), 'No projects yet');
  if (!transformers.items.length) item($('transformers'), 'No transformers yet');
  $('admin-panel').hidden = user.role !== 'ADMIN';
  if (user.role === 'ADMIN') await refreshUsers();
  notice('Connected to the live database.');
}
async function start() {
  try { await showAccount(await api('auth/me')); }
  catch { $('login-panel').hidden = false; notice('Sign in to the live backend.'); }
}
$('login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.target.querySelector('button'); button.disabled = true;
  notice('Signing in… The free server may need time to wake up.');
  try { await showAccount(await api('auth/login', 'POST', { email: $('email').value, password: $('password').value, otp: $('otp').value || null })); }
  catch (error) { notice(String(error.message)); }
  finally { button.disabled = false; }
});
$('logout').addEventListener('click', async () => {
  try { await api('auth/logout', 'POST'); } catch { /* Clear this page even if the server is unavailable. */ }
  csrf = ''; currentUser = null; $('account-panel').hidden = true; $('login-panel').hidden = false; $('issued-password').hidden = true;
  notice('Signed out.');
});
$('password-form').addEventListener('submit', async event => {
  event.preventDefault();
  try { await api('auth/password', 'POST', { current_password: $('current-password').value, new_password: $('new-password').value }); event.target.reset(); notice('Password changed.'); }
  catch (error) { notice(String(error.message)); }
});
$('user-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const result = await api('admin/users', 'POST', { display_name: $('tester-name').value, email: $('tester-email').value, role: $('tester-role').value });
    issuedPassword(result.user.email, result.temporary_password); event.target.reset(); await refreshUsers(); notice('Live tester account created.');
  } catch (error) { notice(String(error.message)); }
});
start();
