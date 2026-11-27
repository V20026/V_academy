'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
function loadClient(fetchImpl) {
  const window = {};
  const context = { window, fetch: fetchImpl, console, Error, JSON, String };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'config.js'), 'utf8'), context);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'api-client.js'), 'utf8'), context);
  return window.VAApi;
}
test('Action API config points at the exact /action endpoint', () => {
  const api = loadClient(async () => { throw new Error('fetch should not be called'); });
  assert.equal(api.endpoint, 'https://v-academy-backend-5x3s.onrender.com/action');
});
test('API client sends POST JSON to /action and preserves the action field', async () => {
  let captured;
  const api = loadClient(async (url, options) => {
    captured = { url, options };
    return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'success', user_hash: 'test-hash' }) };
  });
  const result = await api.call('login', { username: 'student', password: 'pass', action: 'override-attempt' });
  assert.equal(captured.url, 'https://v-academy-backend-5x3s.onrender.com/action');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.headers['Content-Type'], 'application/json');
  assert.equal(captured.options.headers.Accept, 'application/json');
  assert.deepEqual(JSON.parse(captured.options.body), { username: 'student', password: 'pass', action: 'login' });
  assert.equal(result.status, 'success');
});
test('API client reports a clear route-specific message on 404', async () => {
  const api = loadClient(async () => ({ ok: false, status: 404, text: async () => '<html>Not found</html>' }));
  await assert.rejects(api.call('login', {}), /مسیر API پیدا نشد.*\/action/);
});
test('API client surfaces JSON server error messages', async () => {
  const api = loadClient(async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ error: 'invalid credentials' }) }));
  await assert.rejects(api.call('login', {}), /invalid credentials/);
});
test('API client explains network/CORS failures', async () => {
  const api = loadClient(async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(api.call('login', {}), /شبکه\/CORS/);
});
test('all documented admin actions use the shared Action API client', () => {
  const adminJs = fs.readFileSync(path.join(root, 'admin-actions.js'), 'utf8');
  for (const action of ['admin_login','admin_get_category','admin_lsnlst','admin_create_category','admin_create_lesson_folder','add_lesson']) {
    assert.match(adminJs, new RegExp(`['\\\"]${action}['\\\"]`), `missing admin action ${action}`);
  }
  assert.match(adminJs, /VAApi\.call/);
  assert.doesNotMatch(adminJs, /fetch\s*\(/, 'admin action UI should not bypass the shared client');
});
test('classroom uses shared login client and has no default REST course request', () => {
  const classroomJs = fs.readFileSync(path.join(root, 'learning.js'), 'utf8');
  assert.match(classroomJs, /VAApi\.call\('login'/);
  assert.match(classroomJs, /remoteCourseUrl/);
  assert.match(classroomJs, /legacySyncApiBase/);
});

test('frontend auth maps username to legacy backend account fields', () => {
  const signup = fs.readFileSync(path.join(root, 'signup.html'), 'utf8');
  assert.match(signup, /name:username,phone:username,password/);
  assert.match(signup, /phone:username,password/);
});
test('admin and lesson requests use the deployed Action API field names', () => {
  const admin = fs.readFileSync(path.join(root, 'admin-actions.js'), 'utf8');
  const reader = fs.readFileSync(path.join(root, 'lesson-reader.js'), 'utf8');
  assert.match(admin, /user_hash: state\.hash/);
  assert.match(admin, /category_name: category/);
  assert.match(admin, /category_name: String\(form\.get\('ctgrfol'\)\)/);
  assert.match(admin, /lesson_name: String\(form\.get\('lsnfol'\)\)/);
  assert.match(reader, /category_name:category,lesson_name:folder/);
});

test('classroom login uses backend account identifier field', () => {
  const classroomJs = fs.readFileSync(path.join(root, 'learning.js'), 'utf8');
  assert.match(classroomJs, /VAApi\.call\('login',\{phone:String\(form\.get\('username'\)\)/);
});
