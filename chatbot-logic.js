const { OpenAI } = require('openai');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// استخدام مفتاح OpenAI من البيئة أو تركه فارغاً ليتم تعيينه لاحقاً
const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || 'YOUR_OPENAI_API_KEY_HERE'
});

const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

async function getSystemData() {
    return new Promise((resolve, reject) => {
        db.all("SELECT * FROM purchases", (err, purchases) => {
            if (err) return reject(err);
            db.all("SELECT * FROM sales", (err, sales) => {
                if (err) return reject(err);
                db.all("SELECT * FROM filament", (err, filament) => {
                    if (err) return reject(err);
                    // التحقق من وجود جدول الإعدادات وعمود العملة
                    db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'", (err, table) => {
                        if (err || !table) {
                            return resolve({ stock: {}, purchases: purchases || [], sales: sales || [], filament: filament || [], currency: 'JOD' });
                        }
                        db.get("SELECT currency FROM settings WHERE id = 1", (err, settings) => {
                            let stock = {};
                            if (purchases) purchases.forEach(p => stock[p.product] = (stock[p.product] || 0) + p.quantity);
                            if (sales) sales.forEach(s => stock[s.product] = (stock[s.product] || 0) - s.quantity);
                            
                            resolve({ 
                                stock, 
                                purchases: purchases || [], 
                                sales: sales || [], 
                                filament: filament || [],
                                currency: settings ? settings.currency : 'JOD'
                            });
                        });
                    });
                });
            });
        });
    });
}

async function handleChat(message, user) {
    // التحقق من وجود مفتاح API قبل المحاولة
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'YOUR_OPENAI_API_KEY_HERE') {
        console.error("Missing OPENAI_API_KEY in environment variables.");
        return "⚠️ عذراً، يبدو أن مفتاح الذكاء الاصطناعي (API Key) غير مفعل في إعدادات السيرفر. يرجى إضافته ليعمل الشات بوت.";
    }

    try {
        const data = await getSystemData();
        
        const lowStockItems = Object.keys(data.stock).filter(p => data.stock[p] < 5).map(p => `${p}: ${data.stock[p]}`);
        const filamentInfo = data.filament.map(f => `- ${f.color} (${f.material}): السعر ${f.price} لـ ${f.weight} جرام`).join('\n');

        const systemPrompt = `
أنت "مساعد Nextap الذكي"، خبير في إدارة المخازن والطباعة ثلاثية الأبعاد. 
مهمتك هي مساعدة المستخدم (${user.name}) في إدارة نظامه وتقديم حسابات دقيقة.

البيانات الحالية للنظام:
- العملة: ${data.currency}
- المخزون المتوفر: ${JSON.stringify(data.stock)}
- المواد الخام (Filament): 
${filamentInfo || "لا توجد مواد خام مسجلة حالياً."}
- تنبيهات النقص: ${lowStockItems.length > 0 ? lowStockItems.join(', ') : 'المخزون سليم'}

قواعد الرد (صارمة):
1. الترتيب: استخدم النقاط (Bullet points) والجداول البسيطة لتنظيم المعلومات.
2. حساب التكاليف: إذا طلب المستخدم حساب تكلفة وزن معين:
   - ابحث عن سعر الجرام من المواد الخام المتوفرة (السعر ÷ الوزن).
   - احسب التكلفة الأساسية (سعر الجرام × الوزن المطلوب).
   - اقترح سعر بيع (التكلفة × 2.5) مع توضيح هامش الربح.
   - اعرض النتيجة بتنسيق مرتب جداً.
3. اللغة: استخدم لغة عربية مهنية، ودودة، وواضحة.
4. التنسيق: استخدم Markdown (مثل **Bold** للعناوين) لجعل النص مريحاً للعين.
5. الذكاء: إذا سأل المستخدم سؤالاً عاماً، اربطه ببيانات مخزنه الحالية لتقديم نصيحة مخصصة.

مثال لتنسيق الرد عند الحساب:
**تحليل التكلفة للمجسم (20 جرام):**
- **المادة المستخدمة:** ذهبي (PLA)
- **التكلفة الأساسية:** 0.50 JOD
- **هامش الربح المقترح:** 0.75 JOD
- **سعر البيع النهائي:** 1.25 JOD
---
*نصيحة: هذا السعر يغطي تكلفة المواد والكهرباء وهامش ربح جيد.*
`;

        const response = await client.chat.completions.create({
            model: "gpt-4.1-mini",
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: message }
            ],
            temperature: 0.5
        });

        return response.choices[0].message.content;
    } catch (error) {
        console.error("Chatbot Error:", error);
        if (error.status === 401) {
            return "⚠️ مفتاح الذكاء الاصطناعي (API Key) غير صحيح أو منتهي الصلاحية. يرجى تحديثه في إعدادات السيرفر.";
        }
        return "عذراً، واجهت مشكلة في معالجة طلبك. يرجى التأكد من اتصال السيرفر بالإنترنت وإعداد مفتاح OpenAI بشكل صحيح.";
    }
}

module.exports = { handleChat };
