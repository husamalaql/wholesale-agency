import './styles.css';
import { apiRequest } from './services/api.js';

const app = document.querySelector('#app');
const state = { user: null, page: 'loading', users: [], message: '', busy: false };

const roleNames = { admin: 'مدير النظام', manager: 'مدير', employee: 'موظف' };
const errorNames = {
  INVALID_INPUT: 'تحقق من البيانات المدخلة وكلمة المرور (12 محرفاً على الأقل).',
  INVALID_CREDENTIALS: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
  INITIAL_SETUP_COMPLETED: 'تم إنشاء حساب المدير مسبقاً.',
  DEVICE_ALREADY_APPROVED: 'هذا الحساب مرتبط بجهاز معتمد بالفعل.',
  DEVICE_ENROLLMENT_REQUIRED: 'يجب اعتماد الجهاز أولاً.',
  NO_ACTIVE_DEVICE: 'لا يوجد جهاز معتمد لنقله.',
  LAST_ACTIVE_ADMIN: 'لا يمكن تعطيل أو تغيير دور آخر مدير نشط.',
  USERNAME_EXISTS: 'اسم المستخدم مستخدم مسبقاً.',
  USER_NOT_FOUND: 'المستخدم غير موجود.',
  ADMIN_REQUIRED: 'ليس لديك صلاحية إدارة المستخدمين.'
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function showMessage(message = '', isError = false) {
  state.message = message;
  state.messageIsError = isError;
}

async function request(path, options = {}) {
  try {
    return await apiRequest(path, options);
  } catch (error) {
    const message = errorNames[error.code] || error.message || 'حدث خطأ أثناء تنفيذ الطلب.';
    showMessage(message, true);
    render();
    throw error;
  }
}

function field(label, name, type = 'text', attributes = '') {
  return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" ${attributes} required /></label>`;
}

function shell(content) {
  const user = state.user;
  return `
    <header class="topbar">
      <a class="brand" href="#" data-action="home">وكالة الجملة</a>
      ${user ? `<div class="account"><span>${escapeHtml(user.displayName)}</span><button class="button button-quiet" data-action="logout">تسجيل الخروج</button></div>` : ''}
    </header>
    <main class="content">${content}</main>
    <footer>نظام إدارة وكالة بيع بالجملة</footer>
  `;
}

function card(title, description, form, buttonText) {
  return `<section class="panel narrow"><p class="eyebrow">وكالة الجملة</p><h1>${title}</h1><p class="muted">${description}</p><form id="main-form">${form}<button class="button button-primary" type="submit">${buttonText}</button></form></section>`;
}

function render() {
  let content = '';
  if (state.page === 'loading') {
    content = '<section class="panel narrow"><p>جارٍ تحميل النظام...</p></section>';
  } else if (state.page === 'setup') {
    content = card('التهيئة الأولى', 'أنشئ حساب مدير النظام الأول. هذا الإجراء متاح مرة واحدة فقط.', 
      field('الاسم الظاهر', 'displayName', 'text', 'maxlength="160" autocomplete="name"') +
      field('اسم المستخدم', 'username', 'text', 'maxlength="80" autocomplete="username"') +
      field('كلمة المرور', 'password', 'password', 'minlength="12" maxlength="256" autocomplete="new-password"'),
      'إنشاء حساب المدير');
  } else if (state.page === 'login') {
    content = card('تسجيل الدخول', 'أدخل بيانات حسابك للمتابعة.',
      field('اسم المستخدم', 'username', 'text', 'autocomplete="username"') +
      field('كلمة المرور', 'password', 'password', 'autocomplete="current-password"'),
      'دخول');
  } else if (state.page === 'enroll') {
    content = card('اعتماد هذا الجهاز', 'سيتم ربط حسابك بهذا الجهاز. لا يمكن استخدام الحساب من جهاز آخر إلا بعد نقل الاعتماد.',
      field('اسم الجهاز', 'deviceLabel', 'text', 'maxlength="120" value="جهاز العمل"'),
      'اعتماد الجهاز');
  } else if (state.page === 'change-device') {
    content = card('تغيير الجهاز المعتمد', 'أدخل كلمة المرور لتأكيد نقل اعتماد الحساب إلى هذا الجهاز. سيُلغى اعتماد الجهاز السابق وتُنهى جلساته.',
      field('اسم الجهاز الجديد', 'deviceLabel', 'text', 'maxlength="120" value="جهاز جديد"') +
      field('كلمة المرور', 'password', 'password', 'autocomplete="current-password"'),
      'تأكيد نقل الاعتماد');
  } else if (state.page === 'users') {
    content = usersPage();
  } else {
    content = dashboardPage();
  }

  app.innerHTML = shell(content) + (state.message ? `<div class="notice ${state.messageIsError ? 'notice-error' : ''}" role="status">${escapeHtml(state.message)}</div>` : '');
  bindEvents();
}

function dashboardPage() {
  const isAdmin = state.user?.role === 'admin';
  return `
    <section class="welcome">
      <p class="eyebrow">لوحة التحكم</p>
      <h1>مرحباً، ${escapeHtml(state.user?.displayName)}</h1>
      <p class="muted">تم تسجيل الدخول واعتماد هذا الجهاز بنجاح.</p>
    </section>
    <section class="dashboard-grid">
      <article class="dashboard-card"><span class="card-icon">▦</span><h2>النظام</h2><p>الهيكل الرئيسي للنظام جاهز.</p><span class="status-pill">متصل</span></article>
      <article class="dashboard-card"><span class="card-icon">♙</span><h2>الحساب</h2><p>الصلاحية: ${roleNames[state.user?.role] || 'مستخدم'}</p><p>اسم المستخدم: ${escapeHtml(state.user?.username)}</p></article>
      ${isAdmin ? '<article class="dashboard-card"><span class="card-icon">♧</span><h2>إدارة المستخدمين</h2><p>إضافة الحسابات وتعديل الأدوار وحالة التفعيل.</p><button class="button button-primary" data-action="users">فتح إدارة المستخدمين</button></article>' : ''}
    </section>`;
}

function usersPage() {
  const rows = state.users.map((user) => `
    <tr>
      <td>${escapeHtml(user.display_name)}</td><td>${escapeHtml(user.username)}</td>
      <td>${roleNames[user.role] || user.role}</td>
      <td><span class="status-pill ${user.is_active ? '' : 'status-off'}">${user.is_active ? 'نشط' : 'معطل'}</span></td>
      <td><button class="button button-small button-outline" data-edit-user="${user.user_id}">تعديل</button></td>
    </tr>`).join('');
  return `
    <div class="section-heading"><div><p class="eyebrow">إدارة النظام</p><h1>المستخدمون</h1></div><button class="button button-outline" data-action="dashboard">العودة للوحة التحكم</button></div>
    <section class="panel">
      <h2>إضافة مستخدم</h2>
      <form id="create-user-form" class="form-grid">
        ${field('الاسم الظاهر', 'displayName', 'text', 'maxlength="160"')}
        ${field('اسم المستخدم', 'username', 'text', 'maxlength="80"')}
        ${field('كلمة المرور', 'password', 'password', 'minlength="12" maxlength="256"')}
        <label class="field"><span>الدور</span><select name="role"><option value="employee">موظف</option><option value="manager">مدير</option><option value="admin">مدير النظام</option></select></label>
        <button class="button button-primary" type="submit">إضافة المستخدم</button>
      </form>
    </section>
    <section class="panel table-panel"><h2>قائمة المستخدمين</h2><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>${rows || '<tr><td colspan="5">لا يوجد مستخدمون.</td></tr>'}</tbody></table></div></section>
    <section id="edit-panel"></section>`;
}

function bindEvents() {
  app.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', async (event) => {
    event.preventDefault();
    const action = button.dataset.action;
    if (action === 'logout') {
      await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
      state.user = null; state.page = 'login'; showMessage('تم تسجيل الخروج.'); render();
    } else if (action === 'users') {
      await loadUsers();
    } else if (action === 'dashboard' || action === 'home') {
      state.page = 'dashboard'; showMessage(); render();
    }
  }));

  const form = app.querySelector('#main-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.busy) return;
    const values = Object.fromEntries(new FormData(form));
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      if (state.page === 'setup') {
        const result = await request('/api/auth/bootstrap', { method: 'POST', body: values });
        state.user = { userId: result.user.user_id, username: result.user.username, displayName: result.user.display_name, role: result.user.role };
        state.page = 'enroll';
      } else if (state.page === 'login') {
        const result = await request('/api/auth/login', { method: 'POST', body: values });
        state.user = result.user;
        state.page = result.deviceEnrollmentRequired ? 'enroll' : result.deviceChangeRequired ? 'change-device' : 'dashboard';
      } else if (state.page === 'enroll') {
        await request('/api/auth/enroll-device', { method: 'POST', body: values });
        state.page = 'dashboard';
      } else if (state.page === 'change-device') {
        await request('/api/auth/change-device', { method: 'POST', body: values });
        state.page = 'dashboard';
      }
      showMessage(); render();
    } catch {}
    finally { state.busy = false; }
  });

  app.querySelector('#create-user-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const values = Object.fromEntries(new FormData(formElement));
    try {
      await request('/api/users', { method: 'POST', body: values });
      showMessage('تم إنشاء المستخدم.');
      await loadUsers(false);
    } catch {}
  });

  app.querySelectorAll('[data-edit-user]').forEach((button) => button.addEventListener('click', () => {
    const user = state.users.find((item) => String(item.user_id) === button.dataset.editUser);
    if (!user) return;
    const target = app.querySelector('#edit-panel');
    target.innerHTML = `
      <section class="panel"><h2>تعديل المستخدم: ${escapeHtml(user.display_name)}</h2>
        <form id="edit-user-form" data-user-id="${user.user_id}" class="form-grid">
          ${field('الاسم الظاهر', 'displayName', 'text', `value="${escapeHtml(user.display_name)}" maxlength="160"`)}
          <label class="field"><span>الدور</span><select name="role">
            <option value="employee" ${user.role === 'employee' ? 'selected' : ''}>موظف</option>
            <option value="manager" ${user.role === 'manager' ? 'selected' : ''}>مدير</option>
            <option value="admin" ${user.role === 'admin' ? 'selected' : ''}>مدير النظام</option>
          </select></label>
          <label class="field"><span>الحالة</span><select name="isActive"><option value="true" ${user.is_active ? 'selected' : ''}>نشط</option><option value="false" ${!user.is_active ? 'selected' : ''}>معطل</option></select></label>
          <label class="field"><span>كلمة مرور جديدة (اختياري)</span><input name="password" type="password" minlength="12" maxlength="256" autocomplete="new-password" /></label>
          <button class="button button-primary" type="submit">حفظ التغييرات</button>
        </form>
      </section>`;
    target.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      data.isActive = data.isActive === 'true';
      if (!data.password) delete data.password;
      try {
        await request(`/api/users/${user.user_id}`, { method: 'PATCH', body: data });
        showMessage('تم تحديث بيانات المستخدم.');
        await loadUsers(false);
      } catch {}
    });
  }));
}

async function loadUsers(clearMessage = true) {
  try {
    const result = await request('/api/users');
    state.users = result.users;
    state.page = 'users';
    if (clearMessage) showMessage();
    render();
  } catch {}
}

async function start() {
  try {
    const me = await apiRequest('/api/auth/me');
    state.user = me.user;
    state.page = me.deviceEnrollmentRequired ? 'enroll' : me.deviceChangeRequired ? 'change-device' : 'dashboard';
  } catch {
    try {
      const status = await apiRequest('/api/auth/status');
      state.page = status.initialized ? 'login' : 'setup';
    } catch {
      state.page = 'login';
      showMessage('تعذر الاتصال بالخادم. تحقق من إعداد قاعدة البيانات والخادم.', true);
    }
  }
  render();
}

start();
