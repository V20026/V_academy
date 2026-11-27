# راه‌اندازی V ACADEMY با Action API (به‌جای Firebase)

## تنظیم اتصال API
در `config.js` آدرس پایه و مسیر جداگانه تنظیم شده‌اند:
- `apiBaseURL`: `https://v-academy-backend-5x3s.onrender.com`
- `apiPath`: `/action`
- Endpoint نهایی: `https://v-academy-backend-5x3s.onrender.com/action`

تمام عملیات Action API با `POST` و هدرهای `Content-Type: application/json` و `Accept: application/json` انجام می‌شوند. `api-client.js` کلاینت مشترک همه عملیات این API است. این پروژه Firebase SDK یا Firebase Config ندارد.

## حساب دانش‌آموز
فرانت‌اند فعلی `username` و `password` را از کاربر می‌گیرد؛ برای سازگاری با سرور Action API، نام کاربری به فیلد `name` و شناسه داخلی `phone` فرستاده می‌شود (شماره تلفن واقعی از کاربر درخواست نمی‌شود). ورود با همان مقدار در فیلد `phone` انجام می‌شود و در پاسخ موفق `user_hash` یا `hash` برمی‌گردانند. بخش کامل قرارداد این دو action در دستورالعمل دریافتی نبود؛ باید با سرور واقعی تأیید شود.

## مدیر و محتوای درس
پیاده‌سازی بر اساس قرارداد ارسالی:
- `admin_login`: `username`, `password`; پاسخ مورد انتظار: `status=success`, `role=admin`, `user_hash`
- `admin_get_category`: `admin_hash`
- `admin_get_lessons`: `admin_hash`, `category_name`
- `admin_lsnlst`: `admin_hash`, `ctgrfol`
- `admin_create_category`: `admin_hash`, `category_name`
- `admin_create_lesson_folder`: `admin_hash`, `category_name`, `lesson_name`
- `add_lesson`: `admin_hash`, `ctgrfol`, `lsnfol`, `lesson_text`
- `gttpic`: `user_hash`, `ctgrfol`, `lsnfol`; متن درس انتظار می‌رود در `data.text` باشد؛ فایل هر پوشه `lesson.json` است.

Hashها در `sessionStorage` نگهداری می‌شوند و رمز عبور ذخیره نمی‌شود.

## پنل
- `admin.html`: پنل مدیریت دسته‌ها، پوشه‌های درس و ذخیره متن Markdown.
- `lessons.html`: نمایش درس‌های دریافت‌شده از API؛ برای نمایش امن HTML از Marked و DOMPurify استفاده می‌کند.
- `classroom.html`: محتوای دوره همراه پروژه به‌صورت آفلاین در دسترس است. حساب می‌تواند ورود را از Action API تأیید کند، اما پیشرفت آموزشی در این نسخه محلی می‌ماند.

## APIهای جداگانه/قدیمی
پوشه `backend/` و بخش‌های REST قدیمی، یک API جدا با مسیرهای `/api/...` هستند و قرارداد آن‌ها با Action API یکسان نیست. این نسخه درخواست REST قدیمی را به‌طور پیش‌فرض به Render ارسال نمی‌کند. اگر API REST دیگری دارید، فقط بعد از بررسی قرارداد، URL آن را جداگانه تنظیم کنید.

## انتشار GitHub Pages
1. ZIP را استخراج کنید.
2. محتویات پوشه `V_ACADEMY_V7_1` را در ریشه مخزن قرار دهید؛ `index.html` باید در ریشه باشد.
3. GitHub → Repository → **Settings → Pages**.
4. **Deploy from a branch** را انتخاب کنید.
5. Branch: `main`; Folder: `/ (root)`; سپس Save.
6. پس از انتشار، صفحه `signup.html` را تست کنید.
7. پنل مدیر: `admin.html`; کتابخانه درس: `lessons.html`.

## چک پس از انتشار
- ثبت‌نام و ورود دانش‌آموز
- ورود مدیر
- ساخت دسته
- ساخت پوشه درس
- ذخیره متن درس و دریافت آن در کتابخانه
- بررسی خطاهای 400/401/404 و پیام‌های API

## گزارش تست
Syntax همه فایل‌های JavaScript و اسکریپت‌های inline، مسیرهای assetهای محلی و تست‌های پروژه بررسی می‌شوند. در این نشست DNS سرور Render قابل resolve نبود؛ بنابراین درخواست واقعی به سرور، CORS، ثبت‌نام و عملیات مدیریت زنده تأیید نشده است.
