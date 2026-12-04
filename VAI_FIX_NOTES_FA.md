# پچ اصلاح V AI — فقط فایل‌های تغییرکرده

این بسته، کل پروژه نیست؛ فقط فایل‌های اصلاح‌شده و فایل‌های تست جدید را دارد. ZIP را از ریشهٔ مخزن پروژه Extract کنید و اجازه دهید فایل‌های هم‌نام جایگزین شوند.

## فایل‌های فرانت‌اند برای GitHub Pages
در ریشهٔ سایت این سه فایل جایگزین شوند:
- `v-ai.html`
- `v-ai-chat.js`
- `v-ai-chat.css`

نسخهٔ کپی‌شدهٔ همین سه فایل زیر `frontend/` نیز برای همگام‌ماندن ساختار داخلی بسته قرار داده شده است.

## فایل‌های بک‌اند برای Render
این فایل‌ها را در مخزن بک‌اند جایگزین/اضافه کنید:
- `backend/src/server.js`
- `backend/src/cloudflare-ai.js`
- `backend/test/cloudflare-ai.test.js` (جدید)
- `backend/test/v14.test.js`
- `backend/test/openai.test.js` (تبدیل به تست اطمینان از نبود وابستگی پولی)
- `AI_SETUP_FA.md`
- `backend/README.md`

این اصلاح یک خطای راه‌اندازی بک‌اند را هم رفع می‌کند: نسخهٔ قبلی فایل `openai.js` را نداشت اما هنوز آن را import می‌کرد؛ در نتیجه Node می‌توانست پیش از اجرای سرور متوقف شود. ارجاع به متغیر تعریف‌نشدهٔ `openai` در endpoint وضعیت نیز حذف شده است.

## تنظیمات Cloudflare در Render
این مقادیر را در Environment موجود بررسی کنید؛ کلید واقعی را در فایل یا GitHub قرار ندهید:

```env
CF_ACCOUNT_ID=...
CF_API_TOKEN=...
CF_AI_MODEL=@cf/zai-org/glm-4.7-flash
CF_AI_TIMEOUT_MS=35000
```

`CF_API_TOKEN` باید مجوز اجرای Workers AI داشته باشد. اگر دامنهٔ سایت غیر از `https://v20026.github.io` است، مبدأ دقیق سایت را به `CORS_ORIGINS` اضافه کنید؛ بدون مسیر مخزن و بدون اسلش پایانی.

## تست‌هایی که اجرا شدند

```text
node --check backend/src/server.js             PASS
node --check backend/src/cloudflare-ai.js      PASS
node --check v-ai-chat.js                      PASS
node --test backend/test/cloudflare-ai.test.js backend/test/openai.test.js backend/test/v14.test.js
8 tests passed, 0 failed
```

تست‌ها با `fetch` ساختگی انجام شدند؛ اتصال واقعی به Cloudflare، وضعیت Render، دامنهٔ CORS و کلید حساب شما از این محیط قابل تأیید نیست. بعد از جایگزینی فایل‌ها، بک‌اند باید در Render دوباره Deploy شود.
