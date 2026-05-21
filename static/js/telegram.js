// ====== CẤU HÌNH TELEGRAM (LẤY TỪ SERVER, RIÊNG MỖI CỔNG) ======
window.TG_CFG = { bot_token: "", chat_id: "" };

let notifiedOrderIds = new Set(JSON.parse(localStorage.getItem('notifiedOrders') || '[]'));
let isFirstLoadForTele = notifiedOrderIds.size === 0;

// Tải config từ server khi khởi động
function loadTelegramConfig() {
    return fetch('/api/get_telegram').then(r => r.json()).then(d => {
        if (d.status === 'success' && d.telegram) {
            window.TG_CFG.bot_token = d.telegram.bot_token || "";
            window.TG_CFG.chat_id = d.telegram.chat_id || "";
        }
    }).catch(e => console.error('Lỗi tải Telegram config:', e));
}
loadTelegramConfig();

function openTelegramModal() {
    loadTelegramConfig().then(() => {
        document.getElementById('tgBotToken').value = window.TG_CFG.bot_token || "";
        document.getElementById('tgChatId').value = window.TG_CFG.chat_id || "";
        new bootstrap.Modal(document.getElementById('telegramModal')).show();
    });
}

function saveTelegramConfig() {
    const bot_token = document.getElementById('tgBotToken').value.trim();
    const chat_id = document.getElementById('tgChatId').value.trim();
    fetch('/api/save_telegram', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({bot_token, chat_id})
    }).then(r => r.json()).then(d => {
        if (d.status === 'success') {
            window.TG_CFG.bot_token = bot_token;
            window.TG_CFG.chat_id = chat_id;
            Toast.fire({icon: 'success', title: 'Đã lưu cấu hình Telegram!'});
            bootstrap.Modal.getInstance(document.getElementById('telegramModal')).hide();
        } else {
            Toast.fire({icon: 'error', title: d.message || 'Lưu thất bại'});
        }
    });
}

function testTelegram() {
    // Lưu trước đã (để dùng giá trị đang gõ trong ô)
    const bot_token = document.getElementById('tgBotToken').value.trim();
    const chat_id = document.getElementById('tgChatId').value.trim();
    if (!bot_token || !chat_id) {
        Toast.fire({icon: 'warning', title: 'Chưa nhập bot_token và chat_id'});
        return;
    }
    fetch('/api/save_telegram', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({bot_token, chat_id})
    }).then(r => r.json()).then(() => {
        return fetch('/api/test_telegram', {method: 'POST'});
    }).then(r => r.json()).then(d => {
        if (d.status === 'success') {
            Toast.fire({icon: 'success', title: 'Đã gửi test! Kiểm tra Telegram nhé.'});
            window.TG_CFG.bot_token = bot_token;
            window.TG_CFG.chat_id = chat_id;
        } else {
            Toast.fire({icon: 'error', title: d.message || 'Gửi test thất bại'});
        }
    });
}

function sendTelegramNotification(msg) {
    const token = window.TG_CFG.bot_token;
    const chatId = window.TG_CFG.chat_id;
    if (!token || !chatId) return;
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    fetch(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({chat_id: chatId, text: msg, parse_mode: 'HTML'})
    }).catch(err => console.error("Lỗi gửi Tele:", err));
}

// ====== CHECK & THÔNG BÁO ĐƠN MỚI (CẢ MUA + BÁN, CHỈ KHI ĐANG PENDING) ======
function checkAndNotifyNewOrders(orders) {
    if (!Array.isArray(orders) || orders.length === 0) { isFirstLoadForTele = false; return; }

    const PENDING_STATUSES = new Set(['10', '20', 'New', 'Pending', 'InProgress']);
    const appName = (window.APP_CONFIG && window.APP_CONFIG.coreGroup) || '';

    let hasNew = false;
    orders.forEach(po => {
        const oid = String(po.id);
        if (notifiedOrderIds.has(oid)) return;

        // Chỉ thông báo nếu đơn đang ở trạng thái pending
        const st = String(po.status);
        if (!PENDING_STATUSES.has(st)) {
            // Vẫn đánh dấu đã xử lý để không quét lại
            notifiedOrderIds.add(oid);
            hasNew = true;
            return;
        }

        notifiedOrderIds.add(oid);
        hasNew = true;

        if (isFirstLoadForTele) return; // Bỏ qua đơn cũ lần đầu mở app

        const sideStr = String(po.side) === '0' ? '🟢 ĐƠN MUA' : '🔴 ĐƠN BÁN';
        const amount = parseFloat(po.amount || 0).toLocaleString();
        const qty = parseFloat(po.quantity || po.current_usdt || 0).toFixed(2);
        const headerApp = appName ? `[${appName}] ` : '';
        const msg = `🚨 <b>${headerApp}CÓ ${sideStr} MỚI!</b>\n\n` +
                    `🆔 ID: <code>${po.id}</code>\n` +
                    `👤 Nick: <b>${po.account_name || '-'}</b>\n` +
                    `💵 Giá trị: <b>${amount} ${po.currencyId || '?'}</b> (~ ${qty} USDT)\n` +
                    `💳 PTTT: <b>${po.payment_method_name || '-'}</b>\n` +
                    `📌 Trạng thái: <b>${st}</b>\n` +
                    `⏳ Lúc: ${new Date().toLocaleTimeString('vi-VN')}`;
        sendTelegramNotification(msg);
    });

    if (hasNew) {
        let arr = [...notifiedOrderIds];
        if (arr.length > 1000) arr = arr.slice(arr.length - 1000);
        notifiedOrderIds = new Set(arr);
        localStorage.setItem('notifiedOrders', JSON.stringify(arr));
    }
    isFirstLoadForTele = false;
}