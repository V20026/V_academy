(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORAGE_KEY = 'vacademy.ai-course.v2';
  const LEGACY_STORAGE_KEY = 'vacademy.ai-course.v1';
  const toast = $('#toast');
  let toastTimer;
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
  }

  // The only active course in this release is V AI. Other learning paths are Coming Soon.
  const lessons = [
    {
      title: 'هوش مصنوعی دقیقاً چیست؟', duration: '۶ دقیقه', kicker: '01 / FOUNDATIONS',
      blocks: [
        {type:'lead', text:'هوش مصنوعی فقط یک چت‌بات نیست؛ نام یک حوزهٔ گسترده از علوم رایانه است که می‌کوشد سامانه‌هایی بسازد که برای انجام وظایف مشخص، رفتارهایی شبیه توانایی‌های هوشمندانه نشان دهند.'},
        {type:'p', text:'وقتی یک سامانه تصویر را دسته‌بندی می‌کند، گفتار را به متن تبدیل می‌کند، مسیر مناسبی پیشنهاد می‌دهد یا متن تولید می‌کند، ممکن است از روش‌های متفاوتی از هوش مصنوعی استفاده کرده باشد. بنابراین بهتر است به‌جای تصور یک «مغز جادویی»، AI را مجموعه‌ای از روش‌ها، مدل‌ها، داده‌ها و معیارهای ارزیابی ببینیم.'},
        {type:'heading', text:'سه مفهوم را از هم جدا کنیم'},
        {type:'p', text:'هوش مصنوعی (AI) چتر مفهومی بزرگی است. یادگیری ماشین (Machine Learning) زیرمجموعه‌ای از AI است که در آن مدل از داده‌ها الگو می‌آموزد. یادگیری عمیق (Deep Learning) نیز زیرمجموعه‌ای از یادگیری ماشین است که از شبکه‌های عصبی چندلایه استفاده می‌کند.'},
        {type:'callout', title:'نکتهٔ تخصصی', text:'هر سیستم هوشمند الزاماً یادگیرنده نیست. یک سیستم قانون‌محور می‌تواند رفتار هوشمندانه‌ای داشته باشد، بی‌آنکه از داده آموزش دیده باشد.'},
        {type:'p', text:'همچنین «هوش مصنوعی عمومی» یا AGI با ابزارهای محدود و تخصصی امروزی یکسان نیست. دربارهٔ زمان، تعریف و امکان تحقق آن اختلاف‌نظر وجود دارد؛ پس نباید قابلیت یک ابزار امروزی را با هوش عمومی انسانی یکی گرفت.'}
      ],
      activity:{type:'mcq', title:'مرز مفاهیم را تشخیص بده', prompt:'کدام گزینه رابطهٔ میان AI، یادگیری ماشین و یادگیری عمیق را درست بیان می‌کند؟', options:[['deep','یادگیری عمیق ⊂ یادگیری ماشین ⊂ هوش مصنوعی'],['same','هر سه اصطلاح دقیقاً یک معنی دارند'],['reverse','هوش مصنوعی زیرمجموعهٔ یادگیری عمیق است']], correct:'deep', feedback:'درست است. یادگیری عمیق بخشی از یادگیری ماشین و یادگیری ماشین بخشی از حوزهٔ گسترده‌تر هوش مصنوعی است.'}
    },
    {
      title:'داده؛ مادهٔ خام یادگیری', duration:'۶ دقیقه', kicker:'02 / DATA & FEATURES',
      blocks:[
        {type:'lead',text:'مدل بدون دادهٔ مناسب چیزی برای آموختن ندارد. کیفیت مسئله‌ای که تعریف می‌کنیم و داده‌ای که در اختیار مدل می‌گذاریم، معمولاً به‌اندازهٔ انتخاب الگوریتم اهمیت دارد.'},
        {type:'p',text:'فرض کن می‌خواهیم قیمت یک خانه را تخمین بزنیم. مساحت، تعداد اتاق‌ها، سن ساختمان و فاصله تا مرکز شهر می‌توانند ویژگی (Feature) باشند. قیمت واقعی خانه در داده‌های آموزشی، برچسب یا هدف (Label/Target) است.'},
        {type:'heading',text:'داده فقط یک جدول مرتب نیست'},
        {type:'p',text:'داده می‌تواند عددی، دسته‌ای، متنی، تصویری، صوتی یا زمانی باشد. پیش‌پردازش ممکن است شامل رسیدگی به مقادیر گمشده، یکسان‌سازی واحدها، حذف رکوردهای تکراری، کدگذاری ویژگی‌های دسته‌ای و بررسی خطاهای ثبت باشد.'},
        {type:'callout',title:'کیفیت داده یعنی چه؟',text:'نمایندگی مناسب از دنیای واقعی، برچسب‌های قابل اعتماد، پوشش گروه‌های مرتبط، اندازهٔ کافی و رعایت حریم خصوصی. دادهٔ زیاد اما نامرتبط یا جانبدارانه الزاماً مفید نیست.'},
        {type:'p',text:'نشت داده (Data Leakage) زمانی رخ می‌دهد که اطلاعاتی که در زمان پیش‌بینی واقعی در دسترس نخواهد بود، ناخواسته وارد آموزش یا ارزیابی شود. این خطا می‌تواند نتیجه‌ای ظاهراً عالی و عملکردی ضعیف در دنیای واقعی بسازد.'}
      ],
      activity:{type:'mcq',title:'ویژگی یا برچسب؟',prompt:'برای ساخت مدلی که قیمت خانه را پیش‌بینی می‌کند، «قیمت نهایی معامله» در مجموعهٔ آموزشی معمولاً چه نقشی دارد؟',options:[['feature','ویژگی ورودی'],['label','برچسب یا هدف پیش‌بینی'],['noise','نویز بی‌استفاده']],correct:'label',feedback:'آفرین. قیمت نهایی همان هدفی است که مدل می‌خواهد از روی ویژگی‌هایی مثل مساحت و سن بنا تخمین بزند.'}
    },
    {
      title:'سه شیوهٔ اصلی یادگیری ماشین',duration:'۶ دقیقه',kicker:'03 / LEARNING PARADIGMS',
      blocks:[
        {type:'lead',text:'یادگیری ماشین یک الگوریتم واحد نیست. نوع مسئله و شکل داده تعیین می‌کند از چه چارچوبی استفاده کنیم.'},
        {type:'heading',text:'۱) یادگیری نظارت‌شده (Supervised)'},
        {type:'p',text:'در این روش نمونه‌های آموزشی همراه با پاسخ درست یا برچسب در اختیار مدل قرار می‌گیرند. مدل رابطهٔ میان ورودی و هدف را یاد می‌گیرد. تشخیص ایمیل هرزنامه و پیش‌بینی قیمت، نمونه‌هایی از این خانواده‌اند.'},
        {type:'heading',text:'۲) یادگیری بدون نظارت (Unsupervised)'},
        {type:'p',text:'در این چارچوب، داده‌ها برچسب هدف ندارند و الگوریتم به‌دنبال ساختار، گروه‌ها یا نمایش‌های معنادار می‌گردد. خوشه‌بندی مشتریان یا کشف گروه‌های مشابه در داده، مثال‌های متداول‌اند.'},
        {type:'heading',text:'۳) یادگیری تقویتی (Reinforcement)'},
        {type:'p',text:'یک عامل با محیط تعامل می‌کند، عمل انجام می‌دهد و بازخوردی به شکل پاداش یا جریمه دریافت می‌کند. هدف، یادگیری سیاستی است که در طول زمان مجموع پاداش را بهبود دهد.'},
        {type:'callout',title:'یک تمایز مهم',text:'در یادگیری تقویتی، بازخورد لزوماً برچسب مستقیمِ پاسخ درست برای هر ورودی نیست؛ عامل باید پیامد عمل‌هایش را در طول زمان تجربه کند.'}
      ],
      activity:{type:'mcq',title:'روش مناسب را انتخاب کن',prompt:'یک پژوهشگر می‌خواهد بدون داشتن برچسب، گروه‌های طبیعی کاربران با الگوهای رفتاری مشابه را کشف کند. نقطهٔ شروع مناسب‌تر چیست؟',options:[['supervised','یادگیری نظارت‌شده'],['unsupervised','یادگیری بدون نظارت و خوشه‌بندی'],['reinforcement','یادگیری تقویتی']],correct:'unsupervised',feedback:'درست است. وقتی برچسب هدف نداریم و می‌خواهیم ساختار پنهان داده را پیدا کنیم، روش‌های بدون نظارت گزینهٔ طبیعی‌تری هستند.'}
    },
    {
      title:'طبقه‌بندی، رگرسیون و آستانهٔ تصمیم',duration:'۶ دقیقه',kicker:'04 / PREDICTION TASKS',
      blocks:[
        {type:'lead',text:'قبل از انتخاب مدل باید بدانیم خروجی مورد انتظار چیست. آیا می‌خواهیم یک دسته را پیش‌بینی کنیم یا یک مقدار عددی؟ این تفاوت، نوع مسئله و معیار ارزیابی را عوض می‌کند.'},
        {type:'p',text:'طبقه‌بندی (Classification) خروجی دسته‌ای دارد؛ مانند تشخیص نوع گل یا شناسایی پیام مشکوک. رگرسیون (Regression) مقدار عددی پیوسته تخمین می‌زند؛ مانند زمان سفر یا مصرف انرژی.'},
        {type:'heading',text:'احتمال خروجی با تصمیم نهایی یکی نیست'},
        {type:'p',text:'در یک طبقه‌بند دودسته‌ای، مدل ممکن است برای یک نمونه احتمال ۰٫۶۸ برای کلاس مثبت برآورد کند. برای تبدیل این امتیاز به تصمیم، آستانه (Threshold) انتخاب می‌کنیم. اگر آستانه ۰٫۵ باشد، نمونه مثبت اعلام می‌شود؛ اگر آستانه ۰٫۸ باشد، منفی اعلام خواهد شد.'},
        {type:'callout',title:'هیچ آستانه‌ای همیشه بهترین نیست',text:'پایین آوردن آستانه معمولاً موارد مثبت بیشتری پیدا می‌کند اما می‌تواند مثبت کاذب را افزایش دهد. بالا بردن آن می‌تواند تصمیم‌های مثبت را محدود کند و برخی موارد واقعی را از دست بدهد.'}
      ],
      activity:{type:'threshold',title:'آزمایش آستانهٔ تصمیم',prompt:'مدل برای یک نمونه امتیاز ۰٫۶۸ داده است. آستانه را تغییر بده و ببین تصمیم طبقه‌بند چطور عوض می‌شود.'}
    },
    {
      title:'آموزش، اعتبارسنجی و آزمون',duration:'۶ دقیقه',kicker:'05 / MODEL EVALUATION',
      blocks:[
        {type:'lead',text:'اگر مدل را روی همان داده‌ای ارزیابی کنیم که با آن آموزش دیده، نمی‌فهمیم روی نمونه‌های تازه چقدر خوب عمل می‌کند. برای همین داده را با دقت به بخش‌های جدا تقسیم می‌کنیم.'},
        {type:'p',text:'مجموعهٔ آموزش (Training Set) برای یادگیری پارامترهای مدل استفاده می‌شود. مجموعهٔ اعتبارسنجی (Validation Set) برای انتخاب مدل، تنظیم ابرپارامترها و تصمیم‌های طراحی به کار می‌رود. مجموعهٔ آزمون (Test Set) باید تا پایان توسعه کنار گذاشته شود تا برآورد نهایی منصفانه‌تری بدهد.'},
        {type:'heading',text:'چرا آزمون را بارها نگاه نمی‌کنیم؟'},
        {type:'p',text:'اگر بارها بر اساس نتیجهٔ مجموعهٔ آزمون تصمیم بگیریم، به‌طور غیرمستقیم خود را با همان داده هماهنگ می‌کنیم. در این صورت آزمون دیگر سنجش مستقل و بی‌طرفانه‌ای نیست.'},
        {type:'callout',title:'ترتیب زمانی را فراموش نکن',text:'در داده‌های سری زمانی، تقسیم تصادفی ممکن است اطلاعات آینده را وارد آموزش کند. اغلب باید داده‌های قدیمی‌تر برای آموزش و بازه‌های بعدی برای ارزیابی استفاده شوند.'},
        {type:'p',text:'در پروژه‌های کوچک، اعتبارسنجی متقاطع (Cross-validation) می‌تواند از دادهٔ محدود بهتر استفاده کند؛ البته باید ساختار زمانی، گروهی یا وابستگی نمونه‌ها در طراحی تقسیم‌بندی حفظ شود.'}
      ],
      activity:{type:'mcq',title:'اشتباه رایج را پیدا کن',prompt:'تیمی پس از هر تغییر مدل، نتیجهٔ مجموعهٔ آزمون را می‌بیند و بر اساس آن تنظیمات را تغییر می‌دهد. مشکل اصلی چیست؟',options:[['ok','این بهترین روش است؛ آزمون باید همیشه در دسترس باشد'],['leak','مجموعهٔ آزمون عملاً وارد فرایند انتخاب مدل شده و استقلالش را از دست می‌دهد'],['size','تنها مشکل این است که مجموعهٔ آزمون کوچک است']],correct:'leak',feedback:'دقیقاً. وقتی تصمیم‌ها بارها با نگاه‌کردن به آزمون گرفته می‌شوند، آزمون دیگر ارزیابی مستقل نهایی نیست.'}
    },
    {
      title:'مدل را چگونه منصفانه ارزیابی کنیم؟',duration:'۶ دقیقه',kicker:'06 / METRICS & ERROR',
      blocks:[
        {type:'lead',text:'یک عدد مثل Accuracy یا دقت کلی، تمام داستان عملکرد مدل را تعریف نمی‌کند. معیار درست به هزینهٔ خطاها و نوع مسئله وابسته است.'},
        {type:'p',text:'در طبقه‌بندی دودسته‌ای، چهار حالت مهم داریم: مثبت درست (TP)، مثبت کاذب (FP)، منفی کاذب (FN) و منفی درست (TN). این چهار مقدار در ماتریس درهم‌ریختگی یا Confusion Matrix ثبت می‌شوند.'},
        {type:'heading',text:'سه معیار کلیدی'},
        {type:'p',text:'Accuracy = (TP + TN) / کل نمونه‌ها. Precision = TP / (TP + FP)؛ یعنی از مواردی که مدل مثبت اعلام کرده، چه سهمی واقعاً مثبت بوده‌اند. Recall = TP / (TP + FN)؛ یعنی از تمام مثبت‌های واقعی، چه سهمی پیدا شده‌اند.'},
        {type:'p',text:'امتیاز F1 میانگین هارمونیک Precision و Recall است و زمانی مفید است که بخواهیم هر دو را با هم در نظر بگیریم. اما هیچ معیار واحدی جای تحلیل خطاها، هزینهٔ واقعی پیامدها و عملکرد گروه‌های مختلف را نمی‌گیرد.'},
        {type:'callout',title:'مثال حساس',text:'در غربالگری پزشکی، از دست‌دادن یک مورد واقعی ممکن است هزینهٔ زیادی داشته باشد؛ در سامانهٔ هشدار، مثبت کاذب زیاد هم می‌تواند باعث خستگی و بی‌اعتمادی شود. معیارها باید با کاربرد هماهنگ شوند.'}
      ],
      activity:{type:'metrics',title:'ماشین‌حساب معیارها',prompt:'مقادیر یک مدل آزمایشی را ببین و Precision و Recall را محاسبه کن. این داده‌ها ساختگی و صرفاً آموزشی‌اند.'}
    },
    {
      title:'بیش‌برازش و تعمیم‌پذیری',duration:'۶ دقیقه',kicker:'07 / GENERALIZATION',
      blocks:[
        {type:'lead',text:'هدف آموزش، حفظ‌کردن نمونه‌های آموزشی نیست؛ می‌خواهیم مدل الگوهایی بیاموزد که روی داده‌های جدید هم کار کنند. این توانایی را تعمیم‌پذیری (Generalization) می‌نامیم.'},
        {type:'p',text:'بیش‌برازش (Overfitting) وقتی رخ می‌دهد که مدل جزئیات و حتی نویز دادهٔ آموزش را بیش از اندازه یاد می‌گیرد. در نتیجه عملکرد آموزش عالی است، اما روی دادهٔ تازه افت می‌کند. کم‌برازش (Underfitting) زمانی رخ می‌دهد که مدل حتی الگوهای اصلی را هم به‌اندازهٔ کافی یاد نگرفته باشد.'},
        {type:'heading',text:'چطور تعادل بسازیم؟'},
        {type:'p',text:'راهکارها بسته به مسئله شامل ساده‌ترکردن مدل، افزایش دادهٔ معتبر، داده‌افزایی مناسب، توقف زودهنگام (Early Stopping)، منظم‌سازی (Regularization)، و تنظیم درست ابرپارامترها هستند.'},
        {type:'callout',title:'هشدار دربارهٔ داده‌افزایی',text:'داده‌افزایی باید برچسب و معنای نمونه را حفظ کند. تبدیل نامناسب تصویر یا متن می‌تواند نمونه‌ای غیرواقعی یا دارای برچسب نادرست بسازد.'},
        {type:'p',text:'برای تشخیص، منحنی‌های خطا یا امتیاز آموزش و اعتبارسنجی را در طول زمان بررسی می‌کنیم. فاصلهٔ رو به افزایش میان آن‌ها می‌تواند نشانهٔ بیش‌برازش باشد، اما باید همراه با طراحی آزمایش و کیفیت داده تفسیر شود.'}
      ],
      activity:{type:'mcq',title:'الگوی خطا را تفسیر کن',prompt:'مدلی در آموزش امتیاز بسیار بالا و در اعتبارسنجی امتیاز به‌مراتب پایین‌تری دارد. محتمل‌ترین تشخیص اولیه چیست؟',options:[['under','کم‌برازش'],['over','بیش‌برازش'],['perfect','تعمیم‌پذیری عالی']],correct:'over',feedback:'درست است. شکاف زیاد میان عملکرد آموزش و اعتبارسنجی یکی از نشانه‌های رایج بیش‌برازش است.'}
    },
    {
      title:'شبکه‌های عصبی چگونه یاد می‌گیرند؟',duration:'۶ دقیقه',kicker:'08 / NEURAL NETWORKS',
      blocks:[
        {type:'lead',text:'شبکهٔ عصبی مصنوعی مدلی محاسباتی از لایه‌هایی از واحدهای ساده است. هر واحد ورودی‌ها را با وزن‌ها ترکیب می‌کند، بایاس را می‌افزاید و از یک تابع فعال‌سازی عبور می‌دهد.'},
        {type:'p',text:'در گذر رو به جلو (Forward Pass)، ورودی از لایه‌ها عبور می‌کند و پیش‌بینی تولید می‌شود. سپس تابع زیان (Loss Function) اختلاف میان پیش‌بینی و هدف را اندازه می‌گیرد.'},
        {type:'heading',text:'پس وزن‌ها چطور اصلاح می‌شوند؟'},
        {type:'p',text:'پس‌انتشار خطا (Backpropagation) با استفاده از قاعدهٔ زنجیره‌ای مشتق‌ها را برای پارامترهای شبکه محاسبه می‌کند. سپس بهینه‌سازهایی مانند گرادیان کاهشی (Gradient Descent) پارامترها را در جهتی به‌روزرسانی می‌کنند که زیان کاهش یابد.'},
        {type:'callout',title:'یک سوءبرداشت را کنار بگذار',text:'شبکهٔ عصبی صرفاً با «تعداد زیاد نورون» هوشمند نمی‌شود. معماری، داده، تابع زیان، روش بهینه‌سازی، تنظیمات و کیفیت ارزیابی همگی مهم‌اند.'},
        {type:'p',text:'این آزمایش کوچک فقط یک استعارهٔ آموزشی از شدت خروجی یک واحد است؛ شبکهٔ واقعی از محاسبات چندبعدی، وزن‌های فراوان و توابع غیرخطی استفاده می‌کند.'}
      ],
      activity:{type:'neuron',title:'آزمایش واحد ساده',prompt:'شدت ورودی را تغییر بده و ببین خروجی فرضی واحد چگونه تغییر می‌کند. این نمایش مفهومی است، نه شبیه‌ساز آموزش یک شبکهٔ واقعی.'}
    },
    {
      title:'ترنسفورمرها و سازوکار توجه',duration:'۶ دقیقه',kicker:'09 / TRANSFORMERS & ATTENTION',
      blocks:[
        {type:'lead',text:'بخش بزرگی از مدل‌های زبانی مدرن بر معماری ترنسفورمر (Transformer) تکیه دارند. ایدهٔ کلیدی آن، سازوکار توجه (Attention) است که به مدل اجازه می‌دهد هنگام ساخت نمایش هر بخش، به بخش‌های مرتبط دیگر هم وزن بدهد.'},
        {type:'p',text:'متن ابتدا به توکن‌ها (Tokens) تبدیل می‌شود. هر توکن به برداری عددی یا Embedding نگاشت می‌شود. سپس لایه‌های توجه و شبکه‌های پیش‌خور این نمایش‌ها را پردازش می‌کنند.'},
        {type:'heading',text:'Query، Key و Value به زبان مفهومی'},
        {type:'p',text:'در توجه، هر موقعیت یک Query برای جست‌وجوی اطلاعات مرتبط دارد و با Keyهای موقعیت‌های دیگر مقایسه می‌شود. وزن‌های حاصل برای ترکیب Valueها به کار می‌روند. در Self-Attention، این تعامل درون توالی خود ورودی انجام می‌شود.'},
        {type:'p',text:'در مدل‌های زبانی خودرگرسیو، ماسک علّی مانع نگاه‌کردن به توکن‌های آینده می‌شود تا مدل هنگام پیش‌بینی، فقط از زمینهٔ مجاز استفاده کند. پنجرهٔ زمینه (Context Window) نیز مقدار متنی را محدود می‌کند که مدل در یک نوبت می‌تواند در نظر بگیرد.'},
        {type:'callout',title:'چرا این موضوع مهم است؟',text:'توجه به مدل کمک می‌کند وابستگی‌های دورتر را در توالی بررسی کند؛ اما به‌تنهایی تضمین‌کنندهٔ فهم انسانی، حقیقت‌گویی یا استدلال بی‌خطا نیست.'}
      ],
      activity:{type:'mcq',title:'توجه را بفهم',prompt:'در یک مدل زبانی خودرگرسیو، ماسک علّی چه کاری انجام می‌دهد؟',options:[['future','اجازه می‌دهد مدل از توکن‌های آینده برای پیش‌بینی گذشته استفاده کند'],['block','دسترسی به توکن‌های آینده را هنگام پیش‌بینی محدود می‌کند'],['translate','همهٔ توکن‌ها را به یک زبان دیگر ترجمه می‌کند']],correct:'block',feedback:'دقیقاً. ماسک علّی مانع نشت اطلاعات آینده می‌شود و ترتیب پیش‌بینی توکن‌به‌توکن را حفظ می‌کند.'}
    },
    {
      title:'هوش مصنوعی مسئولانه؛ از آزمایش تا دنیای واقعی',duration:'۶ دقیقه',kicker:'10 / RESPONSIBLE AI & DEPLOYMENT',
      blocks:[
        {type:'lead',text:'ساخت یک مدل با امتیاز خوب، پایان کار نیست. پیش از استفادهٔ واقعی باید بپرسیم: مدل برای چه کسی کار می‌کند؟ کجا اشتباه می‌کند؟ چه داده‌ای مصرف می‌کند؟ و چه کسی پاسخ‌گوی پیامدهای آن است؟'},
        {type:'p',text:'سوگیری (Bias) می‌تواند از نمونه‌گیری نامتوازن، برچسب‌گذاری نادرست، ویژگی‌های جانشین یا بازتاب نابرابری‌های تاریخی وارد مدل شود. حریم خصوصی، امنیت، توضیح‌پذیری، دسترس‌پذیری و امکان اعتراض نیز در طراحی سامانه اهمیت دارند.'},
        {type:'heading',text:'چرخهٔ مسئولانهٔ توسعه'},
        {type:'p',text:'مسئله را محدود و روشن تعریف کن؛ داده و مجوز استفاده از آن را بررسی کن؛ خط مبنا بساز؛ مدل را با معیارهای متناسب و روی گروه‌های مرتبط ارزیابی کن؛ محدودیت‌ها را مستند کن؛ سپس با نظارت انسانی، پایش و امکان بازگشت امن به کار بگیر.'},
        {type:'callout',title:'مدل زبانی ممکن است با اطمینان اشتباه کند',text:'خروجی روان و قاطع لزوماً درست نیست. اطلاعات مهم باید با منابع معتبر بررسی شوند و تصمیم‌های پرخطر نباید صرفاً به خروجی مدل واگذار شوند.'},
        {type:'p',text:'پروژهٔ پایانی تو می‌تواند یک طبقه‌بند ساده برای دسته‌بندی متن‌های آموزشی باشد. ابتدا مسئله و برچسب‌ها را تعریف کن، نمونه‌های متنوع و مجاز جمع‌آوری کن، داده را درست تقسیم کن، یک خط مبنا بساز و خطاهای مدل را تحلیل کن. هدف، ساخت محصول پرادعا نیست؛ هدف، آزمایش علمی شفاف است.'}
      ],
      activity:{type:'mcq',title:'تصمیم مسئولانه بگیر',prompt:'یک مدل در مجموع عملکرد خوبی دارد، اما برای یک گروه از کاربران خطای بسیار بیشتری نشان می‌دهد. بهترین قدم بعدی چیست؟',options:[['ignore','چون میانگین خوب است، آن را منتشر کنیم'],['audit','خطا را به تفکیک گروه‌ها بررسی کنیم، علت را تحلیل کنیم و پیش از استقرار اصلاح و ارزیابی مجدد انجام دهیم'],['hide','نتیجهٔ گروهی را از گزارش حذف کنیم']],correct:'audit',feedback:'انتخاب مسئولانه همین است. میانگین کلی می‌تواند نابرابری مهمی را پنهان کند؛ باید خطاها را شفاف و متناسب با کاربرد بررسی کرد.'}
    }
  ];

  // Local-first persistence. Firebase can later replace this adapter without changing the lesson UI.
  const blankState = () => ({schemaVersion:2,currentIndex:0,completed:[],answers:{},attempts:{},reflections:{},updatedAt:null});
  function loadState(){
    try {
      let raw=localStorage.getItem(STORAGE_KEY);
      // Upgrade the earlier local-only schema without discarding learners' existing progress.
      if(!raw){raw=localStorage.getItem(LEGACY_STORAGE_KEY); if(raw){localStorage.setItem(STORAGE_KEY,raw);}}
      if(!raw) return blankState();
      const parsed=JSON.parse(raw);
      if(!parsed || typeof parsed!=='object') return blankState();
      const safeCompleted=Array.isArray(parsed.completed)?[...new Set(parsed.completed.filter(n=>Number.isInteger(n)&&n>=0&&n<lessons.length))].sort((a,b)=>a-b):[];
      let unlockedIndex=0; while(unlockedIndex<lessons.length-1 && safeCompleted.includes(unlockedIndex)) unlockedIndex++;
      const safeIndex=Number.isInteger(parsed.currentIndex)?Math.max(0,Math.min(unlockedIndex,parsed.currentIndex)):0;
      return {schemaVersion:2,currentIndex:safeIndex,completed:safeCompleted,answers:parsed.answers&&typeof parsed.answers==='object'?parsed.answers:{},attempts:parsed.attempts&&typeof parsed.attempts==='object'?parsed.attempts:{},reflections:parsed.reflections&&typeof parsed.reflections==='object'?parsed.reflections:{},updatedAt:typeof parsed.updatedAt==='string'?parsed.updatedAt:null};
    } catch { return blankState(); }
  }
  let state=loadState();
  function saveState(){
    state.schemaVersion=2; state.updatedAt=new Date().toISOString();
    try { localStorage.setItem(STORAGE_KEY,JSON.stringify(state)); $('#saveStatus').textContent='پیشرفت روی همین دستگاه ذخیره شد.'; }
    catch { $('#saveStatus').textContent='مرورگر اجازهٔ ذخیره‌سازی محلی نداد؛ اطلاعات فقط تا زمان بازبودن صفحه در دسترس است.'; }
    updateProgress();
    // TODO(Firebase): after project setup, replace/extend this local adapter with an authenticated,
    // consent-based Firestore write. Never store identity or student data without clear permission.
  }

  const moduleList=$('#moduleList');
  const titleEl=$('#lessonTitle');
  const durationEl=$('#lessonDuration');
  const counterEl=$('#lessonCounter');
  const progressLine=$('#lessonProgressLine');
  const typedLesson=$('#typedLesson');
  const typingState=$('#typingState');
  const typingToggle=$('#typingToggle');
  const typingSkip=$('#typingSkip');
  const activitySection=$('#lessonActivity');
  const activityTitle=$('#activityTitle');
  const activityPrompt=$('#activityPrompt');
  const activityControl=$('#activityControl');
  const activityFeedback=$('#activityFeedback');
  const nextButton=$('#lessonNext');
  const prevButton=$('#lessonPrev');
  const hintEl=$('#lessonHint');
  const reflectionPanel=$('#reflectionPanel');
  let currentIndex=-1;
  let queue=[];
  let queueItem=0;
  let charIndex=0;
  let typingTimer=null;
  let typingPaused=false;
  let typingFinished=false;
  let typingDelay=18;
  let activityDone=false;

  function updateProgress(){
    const done=state.completed.length;
    const pct=Math.round(done/lessons.length*100);
    $('#coursePercent').textContent=`${pct.toLocaleString('fa-IR')}٪`;
    $('#courseProgressBar').style.width=`${pct}%`;
    const progressText=$('#courseProgressText'); if(progressText) progressText.textContent=`${done.toLocaleString('fa-IR')} از ${lessons.length.toLocaleString('fa-IR')} مرحله تکمیل شده`; 
    // Only the next sequential module is unlocked; progress cannot unlock later modules by browsing.
    let unlocked=0;
    while(unlocked<lessons.length-1 && state.completed.includes(unlocked)) unlocked++;
    $$('.module-button',moduleList).forEach((button,i)=>{
      button.classList.toggle('is-done',state.completed.includes(i));
      button.classList.toggle('is-current',i===currentIndex);
      button.disabled=i>unlocked;
      button.setAttribute('aria-current',i===currentIndex?'step':'false');
      const status=$('.module-state',button); if(status) status.textContent=state.completed.includes(i)?'تکمیل':String(i+1).padStart(2,'0');
    });
  }
  function buildModuleList(){
    moduleList.innerHTML='';
    lessons.forEach((lesson,i)=>{
      const button=document.createElement('button'); button.type='button'; button.className='module-button';
      const number=document.createElement('span'); number.className='module-state'; number.textContent=String(i+1).padStart(2,'0');
      const text=document.createElement('span'); text.className='module-name'; text.textContent=lesson.title;
      button.append(number,text); button.addEventListener('click',()=>{if(!button.disabled) showLesson(i);}); moduleList.append(button);
    });
  }
  function stopTyping(){if(typingTimer){clearInterval(typingTimer);typingTimer=null;}}
  function finishTyping(){
    stopTyping();
    queue.slice(queueItem).forEach(item=>{item.node.textContent=item.text;});
    queueItem=queue.length; typingFinished=true; typingPaused=false; typedLesson.classList.remove('is-typing');
    typingState.textContent='متن مرحله کامل شد'; typingToggle.textContent='پخش دوباره';
    activitySection.hidden=false; nextButton.disabled=!activityDone;
    hintEl.textContent=activityDone?'این مرحله کامل شده؛ می‌توانی به مرحلهٔ بعد بروی.':'تمرین این مرحله را انجام بده تا ادامهٔ مسیر باز شود.';
  }
  function startTyping(){
    if(typingFinished){
      const all=$$('.typed-block',typedLesson); all.forEach(el=>el.classList.add('typing-replay'));
      typingState.textContent='متن کامل است'; return;
    }
    typingPaused=false; typedLesson.classList.add('is-typing'); typingState.textContent='در حال نمایش تایپی…'; typingToggle.textContent='توقف تایپ';
    if(typingTimer) return;
    typingTimer=setInterval(()=>{
      const item=queue[queueItem];
      if(!item){finishTyping();return;}
      if(charIndex<item.text.length){item.node.textContent+=item.text.charAt(charIndex++);}
      else {queueItem++;charIndex=0;}
    },typingDelay);
  }
  function pauseTyping(){if(!typingTimer)return;stopTyping();typingPaused=true;typingState.textContent='تایپ متوقف شد';typingToggle.textContent='ادامهٔ تایپ';}
  function buildTypedBlocks(blocks){
    typedLesson.innerHTML=''; typedLesson.classList.remove('is-typing'); queue=[]; queueItem=0; charIndex=0; typingFinished=false; typingPaused=false;
    blocks.forEach(block=>{
      let wrap,node;
      if(block.type==='callout'){
        wrap=document.createElement('aside');wrap.className='typed-callout';
        const label=document.createElement('b');wrap.append(label);queue.push({node:label,text:block.title});
        node=document.createElement('p');wrap.append(node);
      } else if(block.type==='heading') {wrap=document.createElement('h4');wrap.className='typed-heading';node=wrap;}
      else if(block.type==='lead'){wrap=document.createElement('p');wrap.className='typed-lead';node=wrap;}
      else {wrap=document.createElement('p');wrap.className='typed-paragraph';node=wrap;}
      typedLesson.append(wrap); queue.push({node,text:block.text});
    });
  }
  function recordAttempt(correct){
    const key=String(currentIndex);
    state.attempts[key]=(state.attempts[key]||0)+1;
    state.answers[key]={...(state.answers[key]||{}),lastAttemptCorrect:!!correct,attempts:state.attempts[key]};
  }
  function completeActivity(){
    activityDone=true; nextButton.disabled=false;
    if(!state.completed.includes(currentIndex)) state.completed.push(currentIndex);
    state.completed.sort((a,b)=>a-b);
    state.currentIndex=currentIndex===lessons.length-1?currentIndex:currentIndex+1;
    saveState();
    hintEl.textContent='عالی! این مرحله ثبت شد. برای ادامه، مرحلهٔ بعد را بزن.';
  }
  function renderMcq(activity){
    activity.options.forEach(([value,label])=>{
      const button=document.createElement('button');button.type='button';button.className='activity-option';button.textContent=label;
      button.addEventListener('click',()=>{
        if(activityDone)return;
        $$('.activity-option',activityControl).forEach(b=>b.disabled=true);
        if(value===activity.correct){button.classList.add('is-correct');activityFeedback.textContent=activity.feedback;activityFeedback.className='activity-feedback success';state.answers[currentIndex]={answer:value,correct:true};recordAttempt(true);completeActivity();}
        else {button.classList.add('is-wrong');activityFeedback.textContent='این گزینه دقیق نیست. دوباره به توضیح مرحله برگرد و یک بار دیگر امتحان کن.';activityFeedback.className='activity-feedback retry';state.answers[currentIndex]={answer:value,correct:false};recordAttempt(false);saveState();setTimeout(()=>{$$('.activity-option',activityControl).forEach(b=>{b.disabled=false;b.classList.remove('is-wrong');});},650);}
      });activityControl.append(button);
    });
  }
  function renderActivity(activity){
    activityTitle.textContent=activity.title;activityPrompt.textContent=activity.prompt;activityControl.innerHTML='';activityFeedback.textContent='';activityFeedback.className='activity-feedback';
    if(activity.type==='mcq'){renderMcq(activity);return;}
    if(activity.type==='threshold'){
      activityControl.innerHTML='<div class="sim-card"><div class="sim-readout"><span>امتیاز مدل</span><b>۰٫۶۸</b></div><label class="sim-label" for="thresholdRange">آستانهٔ تصمیم: <output id="thresholdOutput">۰٫۵۰</output></label><input id="thresholdRange" type="range" min="0" max="100" value="50"><div class="sim-scale"><span>۰</span><span>۱</span></div><button type="button" class="activity-submit" id="runThreshold">تحلیل تصمیم</button><p class="sim-result" id="thresholdResult">آستانه را تغییر بده و تحلیل را اجرا کن.</p></div>';
      const range=$('#thresholdRange');range.addEventListener('input',()=>$('#thresholdOutput').textContent=(range.value/100).toFixed(2).replace('.', '٫'));
      $('#runThreshold').addEventListener('click',()=>{const t=Number(range.value)/100;const positive=.68>=t;$('#thresholdResult').textContent=positive?'با این آستانه، نمونه مثبت پیش‌بینی می‌شود. آستانهٔ پایین‌تر معمولاً مثبت‌های بیشتری عبور می‌دهد.':'با این آستانه، نمونه منفی پیش‌بینی می‌شود؛ چون امتیاز ۰٫۶۸ از آستانه کمتر است.';activityFeedback.textContent='نکته: برای انتخاب آستانه باید هزینهٔ مثبت کاذب و منفی کاذب را با توجه به کاربرد بررسی کنی.';activityFeedback.className='activity-feedback success';state.answers[currentIndex]={threshold:t,prediction:positive?'positive':'negative'};recordAttempt(true);completeActivity();});
      return;
    }
    if(activity.type==='metrics'){
      activityControl.innerHTML='<div class="metric-inputs"><label>TP <input id="metricTP" type="number" min="0" value="40"></label><label>FP <input id="metricFP" type="number" min="0" value="10"></label><label>FN <input id="metricFN" type="number" min="0" value="5"></label><label>TN <input id="metricTN" type="number" min="0" value="45"></label></div><button type="button" class="activity-submit" id="calcMetrics">محاسبهٔ معیارها</button><div class="metric-results" id="metricResults">Precision و Recall هنوز محاسبه نشده‌اند.</div>';
      $('#calcMetrics').addEventListener('click',()=>{const tp=Number($('#metricTP').value),fp=Number($('#metricFP').value),fn=Number($('#metricFN').value),tn=Number($('#metricTN').value);if([tp,fp,fn,tn].some(v=>!Number.isFinite(v)||v<0)){activityFeedback.textContent='همهٔ مقادیر باید عدد نامنفی باشند.';return;}const precision=tp+fp?tp/(tp+fp):0,recall=tp+fn?tp/(tp+fn):0,f1=precision+recall?2*precision*recall/(precision+recall):0,accuracy=(tp+tn)/(tp+fp+fn+tn||1);$('#metricResults').textContent=`Precision: ${(precision*100).toFixed(1)}٪   |   Recall: ${(recall*100).toFixed(1)}٪   |   F1: ${(f1*100).toFixed(1)}٪   |   Accuracy: ${(accuracy*100).toFixed(1)}٪`;activityFeedback.textContent='خوب است. حالا به کاربرد فکر کن: کدام نوع خطا هزینهٔ بیشتری دارد؟';activityFeedback.className='activity-feedback success';state.answers[currentIndex]={tp,fp,fn,tn,precision,recall,f1,accuracy};recordAttempt(true);completeActivity();});
      return;
    }
    if(activity.type==='neuron'){
      activityControl.innerHTML='<div class="sim-card"><label class="sim-label" for="neuronRange">مجموع ورودی وزن‌دارِ فرضی: <output id="neuronOutput">۵۰</output></label><input id="neuronRange" type="range" min="0" max="100" value="50"><div class="neuron-meter"><span id="neuronMeter"></span></div><p class="sim-result" id="neuronResult">خروجی فرضی واحد: ۵۰٪</p><button type="button" class="activity-submit" id="confirmNeuron">ثبت مشاهده</button></div>';
      $('#neuronRange').addEventListener('input',()=>{const n=Number($('#neuronRange').value);$('#neuronOutput').textContent=n.toLocaleString('fa-IR');$('#neuronMeter').style.width=`${n}%`;$('#neuronResult').textContent=`خروجی فرضی واحد: ${n.toLocaleString('fa-IR')}٪`;});
      $('#confirmNeuron').addEventListener('click',()=>{state.answers[currentIndex]={input:Number($('#neuronRange').value)};recordAttempt(true);activityFeedback.textContent='این آزمایش فقط رابطهٔ ورودی و خروجی را به‌شکل ساده نشان می‌دهد؛ یادگیری واقعی شبکه با محاسبهٔ زیان و به‌روزرسانی وزن‌ها انجام می‌شود.';activityFeedback.className='activity-feedback success';completeActivity();});
    }
  }
  function showLesson(index){
    if(index<0||index>=lessons.length)return;
    currentIndex=index;state.currentIndex=index;saveState();stopTyping();reflectionPanel.hidden=true;
    const lesson=lessons[index];titleEl.textContent=lesson.title;durationEl.textContent=`حدود ${lesson.duration}`;counterEl.textContent=`مرحله ${String(index+1).padStart(2,'0')} / ۱۰`;
    progressLine.style.width=`${(index+1)/lessons.length*100}%`;
    activityDone=state.completed.includes(index);activitySection.hidden=true;activityControl.innerHTML='';activityFeedback.textContent='';
    prevButton.disabled=index===0;nextButton.disabled=true;nextButton.textContent=index===lessons.length-1?'پایان دوره':'مرحلهٔ بعد ←';
    hintEl.textContent='متن با افکت تایپی نمایش داده می‌شود؛ می‌توانی مکث کنی یا نمایش کامل را انتخاب کنی.';
    buildTypedBlocks(lesson.blocks);renderActivity(lesson.activity);activitySection.hidden=true;
    typingToggle.textContent='توقف تایپ';typingSkip.disabled=false;typingState.textContent='در حال آماده‌سازی درس…';
    updateProgress();
    $('#aiCourseShell').scrollIntoView({behavior:document.documentElement.classList.contains('reduce-motion')?'auto':'smooth',block:'start'});
    startTyping();
  }
  function showReflection(){
    stopTyping();$('#aiCourseShell').hidden=true;reflectionPanel.hidden=false;
    const fields=$$('#reflectionForm textarea');fields.forEach(field=>{field.value=state.reflections[field.name]||'';});
    $('#reflectionPanel').scrollIntoView({behavior:'smooth',block:'start'});
    $('#saveStatus').textContent='دورهٔ ده‌مرحله‌ای کامل شد. پاسخ‌های پایانی را بنویس و ذخیره کن.';
  }
  $('#startAiCourse').addEventListener('click',()=>{
    $('#sample-lesson').scrollIntoView({behavior:'smooth',block:'start'});
    const resume=Math.min(Math.max(Number(state.currentIndex)||0,0,0),lessons.length-1);
    showLesson(resume);
  });
  nextButton.addEventListener('click',()=>{
    if(currentIndex<0){showLesson(0);return;}
    if(!activityDone)return;
    if(currentIndex===lessons.length-1){showReflection();return;}
    showLesson(currentIndex+1);
  });
  prevButton.addEventListener('click',()=>{if(currentIndex>0)showLesson(currentIndex-1);});
  typingToggle.addEventListener('click',()=>{
    if(typingFinished){showLesson(currentIndex);return;}
    if(typingTimer)pauseTyping();else startTyping();
  });
  typingSkip.addEventListener('click',finishTyping);
  const typingSpeed=$('#typingSpeed');
  if(typingSpeed){typingSpeed.addEventListener('change',()=>{typingDelay=Math.max(5,Math.min(60,Number(typingSpeed.value)||18));if(typingTimer){pauseTyping();startTyping();typingState.textContent='سرعت تغییر کرد؛ تایپ ادامه دارد';}});}
  $('#reflectionForm').addEventListener('submit',event=>{
    event.preventDefault();const form=new FormData(event.currentTarget);
    state.reflections={insight:String(form.get('insight')||'').slice(0,5000),project:String(form.get('project')||'').slice(0,5000),responsibility:String(form.get('responsibility')||'').slice(0,5000)};
    saveState();$('#saveStatus').textContent='پاسخ‌های پایانی با موفقیت روی همین دستگاه ذخیره شدند.';showToast('یادداشت‌های یادگیری ذخیره شدند.');
  });
  $('#clearProgress').addEventListener('click',()=>{
    if(!confirm('تمام پیشرفت، پاسخ‌ها و یادداشت‌های ذخیره‌شده روی همین دستگاه پاک شوند؟'))return;
    try{localStorage.removeItem(STORAGE_KEY);localStorage.removeItem(LEGACY_STORAGE_KEY);}catch{}
    state=blankState();currentIndex=-1;$('#aiCourseShell').hidden=false;reflectionPanel.hidden=true;buildModuleList();updateProgress();
    titleEl.textContent='آماده‌ای با AI دقیق‌تر فکر کنی؟';durationEl.textContent='حدود ۶ دقیقه';counterEl.textContent='مرحله ۰۱ / ۱۰';typedLesson.innerHTML='<p class="typed-placeholder">برای شروع دوره، دکمهٔ آغاز را انتخاب کن.</p>';activitySection.hidden=true;nextButton.disabled=false;nextButton.textContent='آغاز دوره ←';prevButton.disabled=true;$('#saveStatus').textContent='پیشرفت این دستگاه پاک شد.';$('#startAiCourse').textContent='شروع دوره ←';$('#lessonProgressLine').style.width='0%';showToast('اطلاعات محلی پاک شد.');
  });

  // Search remains useful for the course catalogue, but all inactive paths are visibly Coming Soon.
  const search=$('#courseSearch');
  if(search){search.addEventListener('input',()=>{const q=search.value.trim().toLocaleLowerCase('fa');let count=0;$$('.course-card').forEach(card=>{const match=(card.innerText+' '+(card.dataset.search||'')).toLocaleLowerCase('fa').includes(q);card.hidden=!match;if(match)count++;});$('#emptyState').hidden=count>0;});}
  $$('.hero-hotspots a').forEach(link=>{link.addEventListener('focus',()=>link.classList.add('keyboard-focus'));link.addEventListener('blur',()=>link.classList.remove('keyboard-focus'));});
  $('#year').textContent=String(new Date().getFullYear());
  buildModuleList();updateProgress();
  if(state.currentIndex>0 || state.completed.length>0) $('#startAiCourse').textContent='ادامهٔ دوره ←';
  if(state.completed.length===lessons.length){nextButton.textContent='پایان و مشاهدهٔ جمع‌بندی';}
})();
