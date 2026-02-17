const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

// دالة تحويل التاريخ إلى صيغة ميلادية
function formatGregorianDate(dateString) {
    if (!dateString) return new Date().toLocaleDateString('ar-SA', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
    });
    
    const date = new Date(dateString);
    return date.toLocaleDateString('ar-SA', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
    });
}

// دالة توليد رقم فاتورة فريد
function generateInvoiceNumber() {
    const timestamp = Date.now();
    const random = Math.floor(Math.random() * 1000);
    return `INV-${timestamp}-${random}`;
}

// دالة توليد فاتورة PDF
async function generateInvoicePDF(saleData, invoiceNumber) {
    return new Promise((resolve, reject) => {
        try {
            const uploadsDir = path.join(__dirname, 'assets', 'invoices');
            
            // إنشاء مجلد الفواتير إذا لم يكن موجوداً
            if (!fs.existsSync(uploadsDir)) {
                fs.mkdirSync(uploadsDir, { recursive: true });
            }
            
            const fileName = `${invoiceNumber}.pdf`;
            const filePath = path.join(uploadsDir, fileName);
            
            const doc = new PDFDocument({
                size: 'A4',
                margin: 40,
                bufferPages: true
            });
            
            const stream = fs.createWriteStream(filePath);
            doc.pipe(stream);
            
            // رأس الفاتورة
            doc.fontSize(24).font('Helvetica-Bold').text('فاتورة مبيعات', { align: 'center' });
            doc.fontSize(10).font('Helvetica').text('SALES INVOICE', { align: 'center' });
            doc.moveTo(40, doc.y + 5).lineTo(555, doc.y + 5).stroke();
            doc.moveDown(1);
            
            // معلومات الفاتورة
            doc.fontSize(10).font('Helvetica-Bold');
            doc.text(`رقم الفاتورة: ${invoiceNumber}`, { align: 'right' });
            doc.text(`التاريخ: ${formatGregorianDate(saleData.date)}`, { align: 'right' });
            doc.moveDown(0.5);
            
            // معلومات العميل
            doc.fontSize(11).font('Helvetica-Bold').text('بيانات العميل:', { align: 'right' });
            doc.fontSize(10).font('Helvetica');
            doc.text(`الاسم: ${saleData.customerName || 'عميل عام'}`, { align: 'right' });
            doc.text(`الهاتف: ${saleData.customerPhone || 'غير محدد'}`, { align: 'right' });
            doc.moveDown(1);
            
            // جدول البيانات
            const tableTop = doc.y;
            const col1 = 50;
            const col2 = 200;
            const col3 = 350;
            const col4 = 450;
            
            // رؤوس الجدول
            doc.fontSize(10).font('Helvetica-Bold');
            doc.text('الكمية', col1, tableTop, { width: 100, align: 'center' });
            doc.text('المنتج', col2, tableTop, { width: 100, align: 'center' });
            doc.text('السعر الواحد', col3, tableTop, { width: 100, align: 'center' });
            doc.text('الإجمالي', col4, tableTop, { width: 100, align: 'center' });
            
            doc.moveTo(40, tableTop + 20).lineTo(555, tableTop + 20).stroke();
            
            // بيانات الفاتورة
            doc.fontSize(10).font('Helvetica');
            const rowTop = tableTop + 30;
            
            doc.text(saleData.quantity.toString(), col1, rowTop, { width: 100, align: 'center' });
            doc.text(saleData.product || 'منتج', col2, rowTop, { width: 100, align: 'center' });
            doc.text(saleData.price.toFixed(3), col3, rowTop, { width: 100, align: 'center' });
            
            const total = saleData.quantity * saleData.price;
            doc.text(total.toFixed(3), col4, rowTop, { width: 100, align: 'center' });
            
            doc.moveTo(40, rowTop + 20).lineTo(555, rowTop + 20).stroke();
            
            // الإجمالي
            doc.moveDown(2);
            doc.fontSize(12).font('Helvetica-Bold');
            doc.text(`الإجمالي: ${total.toFixed(3)} JOD`, { align: 'right' });
            
            // طريقة الدفع
            doc.fontSize(10).font('Helvetica');
            doc.moveDown(1);
            doc.text(`طريقة الدفع: ${saleData.paymentMethod || 'نقداً'}`, { align: 'right' });
            
            // التوقيع
            doc.moveDown(3);
            doc.moveTo(40, doc.y).lineTo(200, doc.y).stroke();
            doc.text('توقيع المسؤول', 50, doc.y + 5);
            
            // تذييل
            doc.fontSize(8).text('شكراً لتعاملك معنا', { align: 'center' });
            doc.text('Thank you for your business', { align: 'center' });
            
            doc.end();
            
            stream.on('finish', () => {
                resolve({
                    success: true,
                    fileName: fileName,
                    filePath: `/assets/invoices/${fileName}`,
                    invoiceNumber: invoiceNumber
                });
            });
            
            stream.on('error', (err) => {
                reject(err);
            });
            
        } catch (error) {
            reject(error);
        }
    });
}

module.exports = { generateInvoicePDF, generateInvoiceNumber, formatGregorianDate };
