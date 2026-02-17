# دليل النشر الدائم لمشروع Nextap 🚀

لتحويل هذا المشروع إلى موقع دائم يعمل 24/7، نوصي باستخدام منصة **Render** أو **Railway** لسهولة التعامل مع Node.js و SQLite.

## الخطوة 1: رفع الكود إلى GitHub
1. قم بإنشاء مستودع (Repository) جديد على [GitHub](https://github.com).
2. ارفع ملفات المشروع (باستثناء `node_modules` و `database.sqlite`).

## الخطوة 2: النشر على Render.com (مجاني/مدفوع)
1. قم بإنشاء حساب على [Render.com](https://render.com).
2. اضغط على **New +** ثم اختر **Web Service**.
3. اربط حساب GitHub الخاص بك واختر المستودع.
4. استخدم الإعدادات التالية:
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node nextap-server.js`

## الخطوة 3: إعدادات هامة (Environment Variables) ⚠️
في لوحة تحكم Render، اذهب إلى قسم **Environment** وأضف المتغيرات التالية:
- `OPENAI_API_KEY`: مفتاح OpenAI الخاص بك (بدونه لن يعمل الشات بوت).
- `SESSION_SECRET`: أي نص عشوائي لتأمين الجلسات.
- `PORT`: `3000`

**ملاحظة هامة**: إذا ظهرت رسالة "مشكلة في معالجة طلبك" في الشات بوت، فهذا يعني غالباً أن مفتاح `OPENAI_API_KEY` غير صحيح أو لم يتم إضافته في إعدادات السيرفر.

## الخطوة 4: الحفاظ على البيانات (Persistent Disk)
بما أن المشروع يستخدم **SQLite**، فإن البيانات ستُحذف عند كل إعادة تشغيل للموقع ما لم تقم بإضافة قرص تخزين (Disk):
1. في Render، اذهب إلى **Advanced**.
2. أضف **Persistent Disk**:
   - **Name**: `database_disk`
   - **Mount Path**: `/home/render/project/src/data`
   - **Size**: `1GB`
3. قم بتحديث مسار قاعدة البيانات في كود `nextap-server.js` ليشير إلى المجلد الجديد إذا لزم الأمر.

---

### خيارات أخرى للاستضافة:
*   **Railway.app**: ممتاز جداً ويدعم SQLite بسهولة أكبر.
*   **DigitalOcean**: إذا كنت تفضل سيرفر خاص (VPS).

تهانينا! موقعك الآن سيكون متاحاً برابط دائم مثل `nextap.onrender.com`.
