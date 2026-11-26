# راه‌اندازی V ACADEMY با Action API (به‌جای Firebase)

## تنظیم API
فایل `config.js`:
- `apiBaseURL`: `https://vacadmiv1srvrr.onrender.com`
- `apiPath`: `/` (طبق قطعه دستورالعمل ارسالی؛ اگر endpoint اصلی سرور مسیر دیگری است، همین مقدار را عوض کن.)

تمام درخواست‌ها POST JSON با فیلد `action` ارسال می‌شوند. این پروژه هیچ Firebase SDK یا Firebase Config ندارد.

## حساب دانش‌آموز
فرانت‌اند فعلی فرض می‌کند actionهای `new_user` و `login` فیلدهای `username` و `password` می‌گیرند و در پاسخ موفق `user_hash` یا `hash` برمی‌گردانند. این بخش از قرارداد API در دستورالعمل ارسالی کامل نبود؛ بنابراین باید با سرور واقعی تأیید شود.

## مدیر و محتوای درس
پیاده‌سازی براساس قرارداد فرستاده‌شده:
- `admin_login`: `username`, `password`; پاسخ مورد انتظار: `status=success`, `role=admin`, `user_hash`
- `admin_get_category`: `admin_hash`
- `admin_get_lessons`: `admin_hash`, `category_name`
- `admin_lsnlst`: `admin_hash`, `ctgrfol`
- `admin_create_category`: `admin_hash`, `category_name`
- `admin_create_lesson_folder`: `admin_hash`, `category_name`, `lesson_name`
- `add_lesson`: `admin_hash`, `ctgrfol`, `lsnfol`, `lesson_text`
- `gttpic`: `user_hash`, `ctgrfol`, `lsnfol`; expected lesson text at `data.text` or `text`

Hashes فقط در sessionStorage نگهداری می‌شوند (در مرورگر). رمزها ذخیره نمی‌شوند.

## پنل
- `admin.html`: پنل مدیر، ایجاد دسته، پوشه، نوشتن متن Markdown.
- `lessons.html`: نمایش متن درس با Markdown. برای نمایش امن HTML از Marked و DOMPurify استفاده می‌کند.

## پیشرفت آموزشی
پیشرفت کلاس فعلی همچنان به‌صورت محلی در مرورگر ذخیره می‌شود. Endpointهای همگام‌سازی پیشرفت برای Action API در دستورالعمل ارائه نشده، بنابراین این نسخه آن‌ها را به سرور ارسال نمی‌کند.

## انتشار در GitHub Pages
1. ZIP را استخراج کن.
2. کل پوشه `V_ACADEMY_V7_1` را به مخزن GitHub منتقل کن؛ `index.html` باید در ریشهٔ مخزن/شاخهٔ انتشار باشد.
3. در مخزن GitHub برو: **Settings → Pages**.
4. Source را **Deploy from a branch** انتخاب کن.
5. Branch را `main` و Folder را `/ (root)` انتخاب کن و Save.
6. پس از انتشار، صفحهٔ `signup.html` را باز کن.
7. پنل مدیر: `admin.html`; کتابخانهٔ درس: `lessons.html`.

## تست‌های لازم پس از انتشار
- ثبت‌نام و ورود دانش‌آموز
- ورود مدیر
- ساخت دسته
- ساخت پوشه درس
- ذخیرهٔ متن درس و بازخوانی آن در `lessons.html`
- خطاهای 400/401/404 و پاسخ‌های سرور

در این نشست به‌علت خطای DNS، دسترسی به سرور Render و تست واقعی API انجام نشد.
