const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// استيراد OpenAI بطريقة آمنة
let client = null;
try {
    const { OpenAI } = require('openai');
    if (process.env.OPENAI_API_KEY) {
        client = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY
        });
    }
} catch (e) {
    console.warn("OpenAI module not available or API key not set");
}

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
}

async function handleChat(message, user) {
    try {
        // التحقق من وجود مفتاح OpenAI
        if (!process.env.OPENAI_API_KEY || !client) {
            return "⚠️ **مفتاح الذكاء الاصطناعي غير مفعل**\n\nالشات بوت يحتاج إلى مفتاح OpenAI API ليعمل. إذا كنت تستخدم النسخة المحلية، يرجى إضافة المفتاح في ملف `.env`. إذا كنت تستخدم Render أو أي منصة استضافة، أضف `OPENAI_API_KEY` في إعدادات البيئة (Environment Variables).";
        }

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
            temperature: 0.5,
            max_tokens: 1000
        });

        return response.choices[0].message.content;
    } catch (error) {
        console.error("Chatbot Error:", error.message);
        
        if (error.status === 401 || error.code === 'invalid_api_key') {
            return "❌ **مفتاح OpenAI غير صحيح**\n\nالمفتاح المستخدم غير صحيح أو منتهي الصلاحية. يرجى التحقق من إعدادات البيئة.";
        } else if (error.status === 429) {
            return "⏳ **تم تجاوز حد الطلبات**\n\nيرجى الانتظار قليلاً قبل محاولة مرة أخرى.";
        }
        
        return "عذراً، واجهت مشكلة تقنية. يرجى التأكد من:\n- اتصال الإنترنت\n- صحة مفتاح OpenAI\n- توفر خدمة OpenAI";
    }
}

module.exports = { handleChat };
