const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');
const session = require('express-session');
const { createObjectCsvWriter } = require('csv-writer');
const sqlite3 = require('sqlite3').verbose();
const multer = require('multer');
const { handleChat } = require('./chatbot-logic');
const { generateInvoicePDF, generateInvoiceNumber, formatGregorianDate } = require('./invoice-generator');

const app = express();
const PORT = process.env.PORT || 3000;

// إعداد تخزين الملفات
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'assets/uploads/')
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname))
    }
});
const upload = multer({ storage: storage });

// إعداد قاعدة البيانات
const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, password TEXT, role TEXT, name TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, product TEXT, quantity INTEGER, price REAL, date TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS sales (id INTEGER PRIMARY KEY AUTOINCREMENT, product TEXT, quantity INTEGER, price REAL, customerName TEXT, customerPhone TEXT, paymentMethod TEXT, date TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS prep_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, product TEXT, quantity INTEGER, status TEXT, date TEXT, note TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS filament (id INTEGER PRIMARY KEY AUTOINCREMENT, color TEXT, weight REAL, material TEXT, quantity INTEGER, price REAL, date TEXT)");
    db.run("CREATE TABLE IF NOT EXISTS returns (id INTEGER PRIMARY KEY AUTOINCREMENT, product TEXT, quantity INTEGER, reason TEXT, date TEXT, status TEXT DEFAULT 'pending')");
    db.run("CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY AUTOINCREMENT, companyName TEXT, companyAddress TEXT, companyPhone TEXT, companyEmail TEXT, defaultMaterial TEXT, printerSettings TEXT, nfcTagProvider TEXT, nfcProgrammingSoftware TEXT, currency TEXT DEFAULT 'JOD')");
    db.run("CREATE TABLE IF NOT EXISTS digital_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, name TEXT, title TEXT, bio TEXT, phone TEXT, email TEXT, website TEXT, linkedin TEXT, instagram TEXT, twitter TEXT, template TEXT, theme_color TEXT, profile_image TEXT, cover_image TEXT, font_family TEXT, animation_type TEXT, custom_css TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)");
    
    db.get("SELECT * FROM settings WHERE id = 1", (err, row) => {
        if (!row) {
            db.run("INSERT INTO settings (companyName, companyAddress, companyPhone, companyEmail, defaultMaterial, printerSettings, nfcTagProvider, nfcProgrammingSoftware, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", 
            ["Nextap 3D Printing", "الرياض، المملكة العربية السعودية", "+966 50 123 4567", "info@nextap3d.com", "PLA", "سرعة الطباعة: 60 مم/ثانية، درجة حرارة الفوهة: 200 درجة مئوية", "NXP Semiconductors", "NFC Tools Pro", "JOD"]);
        }
    });

    db.get("SELECT * FROM users WHERE username = 'admin'", (err, row) => {
        if (!row) {
            db.run("INSERT INTO users (username, password, role, name) VALUES ('admin', 'FARES HTS 2020', 'admin', 'فارس (المدير)')");
        }
    });
});

const ejsMate = require("ejs-mate");
app.engine("ejs", ejsMate);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use('/assets', express.static(path.join(__dirname, 'assets')));

app.use(session({
    secret: process.env.SESSION_SECRET || 'nextap-secret-key',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

const isAuthenticated = (req, res, next) => {
    if (req.session.user) return next();
    res.redirect('/login');
};

const isAdmin = (req, res, next) => {
    if (req.session.user && req.session.user.role === 'admin') return next();
    res.status(403).send('عذراً، لا تملك صلاحية الوصول لهذه الصفحة');
};

// مسارات تسجيل الدخول
app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect('/');
    res.render('login', { error: null });
});

app.post('/login', (req, res) => {
    const { username, password } = req.body;
    db.get("SELECT * FROM users WHERE (username = ? AND password = ?) OR (role = 'admin' AND password = ? AND ? = '')", 
    [username, password, password, username || ''], (err, user) => {
        if (user) {
            req.session.user = user;
            res.redirect('/');
        } else {
            res.render('login', { error: 'اسم المستخدم أو كلمة السر غير صحيحة!' });
        }
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login');
});

// الداشبورد
app.get('/', isAuthenticated, (req, res) => {
    db.all("SELECT * FROM purchases", (err, purchases) => {
        db.all("SELECT * FROM sales", (err, sales) => {
            db.all("SELECT * FROM prep_orders WHERE status = 'pending'", (err, pendingPrep) => {
                const totalPurchases = purchases ? purchases.reduce((sum, p) => sum + (p.quantity * p.price), 0) : 0;
                const totalSales = sales ? sales.reduce((sum, s) => sum + (s.quantity * s.price), 0) : 0;
                
                let stock = {};
                if (purchases) purchases.forEach(p => stock[p.product] = (stock[p.product] || 0) + p.quantity);
                if (sales) sales.forEach(s => stock[s.product] = (stock[s.product] || 0) - s.quantity);
                
                const profit = totalSales - (sales ? sales.reduce((sum, s) => {
                    const pItem = purchases.find(p => p.product === s.product);
                    return sum + (s.quantity * (pItem ? pItem.price : 0));
                }, 0) : 0);

                db.get("SELECT currency FROM settings WHERE id = 1", (err, setting) => {
                    const currency = setting ? setting.currency : 'JOD';
                    const stats = {
                        totalPurchases: totalPurchases.toFixed(2),
                        totalSales: totalSales.toFixed(2),
                        profit: profit.toFixed(2),
                        lowStock: Object.keys(stock).filter(p => stock[p] < 5).length,
                        stockCount: Object.keys(stock).length,
                        recentSales: sales ? sales.slice(-5).reverse() : [],
                        pendingPrep: pendingPrep ? pendingPrep.length : 0
                    };
                    res.render("index", { stats, user: req.session.user, currency });
                });
            });
        });
    });
});

// إدارة المستخدمين
app.get('/users', isAuthenticated, isAdmin, (req, res) => {
    db.all("SELECT * FROM users", (err, rows) => {
        res.render('users', { usersList: rows, user: req.session.user });
    });
});

app.post('/users/add', isAuthenticated, isAdmin, (req, res) => {
    const { username, password, name, role } = req.body;
    db.run("INSERT INTO users (username, password, name, role) VALUES (?, ?, ?, ?)", [username, password, name, role], () => {
        res.redirect('/users');
    });
});

app.post('/users/delete', isAuthenticated, isAdmin, (req, res) => {
    const { id } = req.body;
    if (id == req.session.user.id) return res.json({ success: false, message: 'لا يمكنك حذف نفسك!' });
    db.run("DELETE FROM users WHERE id = ?", [id], () => {
        res.json({ success: true });
    });
});

// المواد الخام (Filament)
app.get("/filament", isAuthenticated, (req, res) => {
    db.all("SELECT * FROM filament", (err, rows) => {
        res.render("filament", { filament: rows, user: req.session.user });
    });
});

app.post("/filament/add", isAuthenticated, (req, res) => {
    const { color, weight, material, quantity, price, date } = req.body;
    db.run("INSERT INTO filament (color, weight, material, quantity, price, date) VALUES (?, ?, ?, ?, ?, ?)", 
    [color, weight, material, quantity, price, date], () => {
        res.redirect("/filament");
    });
});

app.post("/filament/update", isAuthenticated, (req, res) => {
    const { id, field, value } = req.body;
    db.run(`UPDATE filament SET ${field} = ? WHERE id = ?`, [value, id], () => {
        res.json({ success: true });
    });
});

app.post("/filament/delete", isAuthenticated, (req, res) => {
    const { id } = req.body;
    db.run("DELETE FROM filament WHERE id = ?", [id], () => {
        res.json({ success: true });
    });
});

// المخزون
app.get("/stock", isAuthenticated, (req, res) => {
    db.all("SELECT * FROM purchases", (err, purchases) => {
        db.all("SELECT * FROM sales", (err, sales) => {
            let stockMap = {};
            if (purchases) purchases.forEach(p => stockMap[p.product] = (stockMap[p.product] || 0) + p.quantity);
            if (sales) sales.forEach(s => stockMap[s.product] = (stockMap[s.product] || 0) - s.quantity);
            
            const stockList = Object.keys(stockMap).map(product => ({
                product,
                quantity: stockMap[product]
            }));
            
            res.render("stock", { stock: stockList, user: req.session.user });
        });
    });
});

// الإعادات
app.get("/returns", isAuthenticated, (req, res) => {
    db.all("SELECT * FROM returns", (err, rows) => {
        res.render("returns", { returns: rows, user: req.session.user });
    });
});

app.post("/returns/add", isAuthenticated, (req, res) => {
    const { product, quantity, reason, date } = req.body;
    db.run("INSERT INTO returns (product, quantity, reason, date) VALUES (?, ?, ?, ?)", 
    [product, quantity, reason, date], () => {
        res.redirect("/returns");
    });
});

app.post("/returns/update-status", isAuthenticated, (req, res) => {
    const { id, status } = req.body;
    db.run("UPDATE returns SET status = ? WHERE id = ?", [status, id], () => {
        res.json({ success: true });
    });
});

// المشتريات
app.get('/purchases', isAuthenticated, (req, res) => {
    db.all("SELECT * FROM purchases", (err, rows) => {
        db.get("SELECT currency FROM settings WHERE id = 1", (err, setting) => {
            const currency = setting ? setting.currency : 'JOD';
            res.render('purchases', { purchases: rows, user: req.session.user, currency });
        });
    });
});

app.post('/purchases/add', isAuthenticated, (req, res) => {
    const { product, quantity, price, date } = req.body;
    db.run("INSERT INTO purchases (product, quantity, price, date) VALUES (?, ?, ?, ?)", [product, quantity, price, date], () => {
        res.redirect('/purchases');
    });
});

app.post('/purchases/delete', isAuthenticated, (req, res) => {
    const { id } = req.body;
    db.run("DELETE FROM purchases WHERE id = ?", [id], () => {
        res.json({ success: true });
    });
});

// المبيعات
app.get("/sales", isAuthenticated, (req, res) => {
    db.all("SELECT * FROM sales", (err, rows) => {
        db.get("SELECT currency FROM settings WHERE id = 1", (err, setting) => {
            const currency = setting ? setting.currency : 'JOD';
            res.render("sales", { sales: rows, user: req.session.user, currency });
        });
    });
});

app.post("/sales/add", isAuthenticated, (req, res) => {
    const { product, quantity, price, customerName, customerPhone, paymentMethod, date } = req.body;
    db.run("INSERT INTO sales (product, quantity, price, customerName, customerPhone, paymentMethod, date) VALUES (?, ?, ?, ?, ?, ?, ?)", 
    [product, quantity, price, customerName, customerPhone, paymentMethod, date], () => {
        res.redirect("/sales");
    });
});

app.post("/sales/delete", isAuthenticated, (req, res) => {
    const { id } = req.body;
    db.run("DELETE FROM sales WHERE id = ?", [id], () => {
        res.json({ success: true });
    });
});

// البطاقات الرقمية
app.get('/digital-cards', isAuthenticated, (req, res) => {
    db.all("SELECT * FROM digital_cards", (err, rows) => {
        res.render('digital-cards/index', { cards: rows, user: req.session.user });
    });
});

app.get('/digital-cards/create', isAuthenticated, (req, res) => {
    res.render('digital-cards/create', { user: req.session.user });
});

app.post('/digital-cards/create', isAuthenticated, upload.fields([{ name: 'profile_image', maxCount: 1 }, { name: 'cover_image', maxCount: 1 }]), (req, res) => {
    const { slug, name, title, bio, phone, email, website, linkedin, instagram, twitter, template, theme_color, animation_type } = req.body;
    
    const profile_image = req.files['profile_image'] ? '/assets/uploads/' + req.files['profile_image'][0].filename : '';
    const cover_image = req.files['cover_image'] ? '/assets/uploads/' + req.files['cover_image'][0].filename : '';

    db.run("INSERT INTO digital_cards (slug, name, title, bio, phone, email, website, linkedin, instagram, twitter, template, theme_color, profile_image, cover_image, animation_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", 
    [slug, name, title, bio, phone, email, website, linkedin, instagram, twitter, template, theme_color, profile_image, cover_image, animation_type], (err) => {
        if (err) {
            console.error(err);
            return res.render('digital-cards/create', { error: 'الرابط المختصر مستخدم بالفعل أو حدث خطأ في البيانات', user: req.session.user });
        }
        res.redirect('/digital-cards');
    });
});

app.post('/digital-cards/delete', isAuthenticated, (req, res) => {
    const { id } = req.body;
    db.run("DELETE FROM digital_cards WHERE id = ?", [id], () => {
        res.redirect('/digital-cards');
    });
});

// تعديل البطاقة الرقمية
app.get('/digital-cards/edit/:id', isAuthenticated, (req, res) => {
    const { id } = req.params;
    db.get("SELECT * FROM digital_cards WHERE id = ?", [id], (err, card) => {
        if (err || !card) return res.status(404).send('البطاقة غير موجودة');
        res.render('digital-cards/edit', { card, user: req.session.user });
    });
});

app.post('/digital-cards/edit/:id', isAuthenticated, upload.fields([{ name: 'profile_image', maxCount: 1 }, { name: 'cover_image', maxCount: 1 }]), (req, res) => {
    const { id } = req.params;
    const { name, title, bio, phone, email, website, linkedin, instagram, twitter, template, theme_color, animation_type } = req.body;
    
    // الحصول على البطاقة الحالية
    db.get("SELECT * FROM digital_cards WHERE id = ?", [id], (err, card) => {
        if (err || !card) return res.status(404).send('البطاقة غير موجودة');
        
        // استخدام الصور الجديدة أو الاحتفاظ بالقديمة
        const profile_image = req.files['profile_image'] ? '/assets/uploads/' + req.files['profile_image'][0].filename : card.profile_image;
        const cover_image = req.files['cover_image'] ? '/assets/uploads/' + req.files['cover_image'][0].filename : card.cover_image;
        
        db.run("UPDATE digital_cards SET name = ?, title = ?, bio = ?, phone = ?, email = ?, website = ?, linkedin = ?, instagram = ?, twitter = ?, template = ?, theme_color = ?, profile_image = ?, cover_image = ?, animation_type = ? WHERE id = ?", 
        [name, title, bio, phone, email, website, linkedin, instagram, twitter, template, theme_color, profile_image, cover_image, animation_type, id], (err) => {
            if (err) {
                console.error(err);
                return res.render('digital-cards/edit', { card, error: 'حدث خطأ في حفظ التعديلات', user: req.session.user });
            }
            res.redirect('/digital-cards');
        });
    });
});

// عرض البطاقة الرقمية عبر الرابط المختصر
app.get('/c/:slug', (req, res) => {
    const { slug } = req.params;
    db.get("SELECT * FROM digital_cards WHERE slug = ?", [slug], (err, card) => {
        if (err || !card) return res.status(404).send('البطاقة غير موجودة');
        res.render(`digital-cards/templates/${card.template || 'modern'}`, { card, layout: false });
    });
});

// الفواتير
app.post('/invoices/generate', isAuthenticated, async (req, res) => {
    const { saleId } = req.body;
    
    db.get("SELECT * FROM sales WHERE id = ?", [saleId], async (err, sale) => {
        if (err || !sale) return res.status(404).json({ error: 'المبيعة غير موجودة' });
        
        try {
            const invoiceNumber = generateInvoiceNumber();
            const saleData = {
                ...sale,
                date: sale.date || new Date().toISOString()
            };
            
            const result = await generateInvoicePDF(saleData, invoiceNumber);
            
            // حفظ بيانات الفاتورة في قاعدة البيانات
            db.run("INSERT INTO invoices (invoice_number, sale_id, customer_name, customer_phone, product, quantity, price, total, payment_method, created_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [invoiceNumber, saleId, sale.customerName, sale.customerPhone, sale.product, sale.quantity, sale.price, sale.quantity * sale.price, sale.paymentMethod, new Date().toISOString()],
            (err) => {
                if (err) console.error(err);
            });
            
            res.json({ success: true, filePath: result.filePath, invoiceNumber: invoiceNumber });
        } catch (error) {
            console.error(error);
            res.status(500).json({ error: 'حدث خطأ في الفاتورة' });
        }
    });
});

app.get('/invoices', isAuthenticated, (req, res) => {
    db.all("SELECT * FROM invoices ORDER BY created_date DESC", (err, rows) => {
        res.render('invoices', { invoices: rows, user: req.session.user, formatGregorianDate });
    });
});

// الشات بوت
app.post('/api/chat', isAuthenticated, async (req, res) => {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'Message is required' });
    const response = await handleChat(message, req.session.user);
    res.json({ response });
});

// تشغيل الخادم
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
