# گزارش کنترل کیفیت نسخه Action API (فارسی)

## تنظیم اتصال
- Base URL: `https://v-academy-backend-5x3s.onrender.com`
- مسیر: `/action`
- URL نهایی: `https://v-academy-backend-5x3s.onrender.com/action`
- متد: `POST`
- Content-Type: `application/json`
- Accept: `application/json`

## اصلاحات انجام‌شده
- بهبود `api-client.js`: خطای شبکه/CORS، پاسخ غیر JSON، 404 و 502/503/504 پیام واضح‌تری دارند.
- مقدار action پس از fields قرار می‌گیرد تا ناخواسته با action داخل fields جایگزین نشود.
- پنل ادمین تا دریافت موفق فهرست دسته‌ها نمایش داده نمی‌شود؛ در شکست ورود/بارگذاری دسته‌ها hash پاک می‌شود.
- ذخیره hash ادمین در sessionStorage فقط پس از بارگذاری موفق دسته‌ها انجام می‌شود.
- درخواست GET پیش‌فرض به مسیر قدیمی `/api/courses/ai-foundations` حذف شد؛ دوره همراه سایت است و remoteCourseUrl فقط با تنظیم جداگانه فعال می‌شود.
- همگام‌سازی REST قدیمی پیش‌فرض غیرفعال است؛ چون مسیرهای REST در قرارداد Action API ارائه‌شده تعریف نشده‌اند. پیشرفت دوره محلی ذخیره می‌شود.
- تست قدیمی فرم ثبت‌نام با شناسه displayName اصلاح شد تا با فرم واقعی username/password هماهنگ باشد.

## تست‌های انجام‌شده
- بررسی syntax تمام فایل‌های JavaScript
- تست قرارداد POST، JSON، endpoint و payload با fetch mock
- تست پیام 404 و پیام خطای JSON
- تست پیام شبکه/CORS
- تست ساختار محتوای دوره و اعتبارسنجی‌های پروژه
- بررسی وجود مسیرهای محلی script/style/image در HTML

## محدودیت
در زمان بررسی، DNS دامنه Render در محیط QA قابل resolve نبود؛ بنابراین درخواست واقعی به سرور، CORS، پاسخ ورود/ثبت‌نام و عملیات ادمین روی سرویس زنده قابل تأیید نبود. 404 زنده یا موفقیت عملیات ادعا نمی‌شود.


## اتصال به بک‌اند Render جدید
- API Base: `https://v-academy-backend-5x3s.onrender.com`
- Frontend username is mapped to the backend legacy `phone` identifier for registration/login; no phone number is collected in the UI.
- Admin calls send `user_hash`; lesson folders use `category_name`/`lesson_name`; each folder stores `lesson.json`.
- Backend compatibility update is required before deploying the matching frontend.
