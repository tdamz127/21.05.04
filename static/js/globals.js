// ====== BIẾN TRẠNG THÁI TOÀN CỤC ======
let currentCoreGroup = window.APP_CONFIG ? window.APP_CONFIG.coreGroup : ""; 
let currentAccountsList = []; 
let isEditMode = !currentCoreGroup; 
let autoRefreshTimer = null; 
let currentRefPrice = 0; 

let globalAllGroups = [], globalAssignments = {}, globalConfirmedOrders = {}; 
let globalActiveOrders = {}, globalArchivingOrders = {}, globalArchivedOrders = {}; 
let globalActiveSellOrders = {}, globalArchivingSellOrders = {}, globalArchivedSellOrders = {};
let latestConfigs = [], latestBuyAds = [], globalAllAds = [], globalAllPendingOrders = [];
let globalLinkedSellAds = {}, globalLinkedSellOrders = {}; 

// SET lưu trạng thái chống spam API
let updatingAds = new Set(); 
let creatingSellAds = new Set(); 
let cancellingSellAds = new Set(); 
let assigningOrders = new Set();
let isGlobalCancelling = false; 
let isAutoCreatingBuyAd = new Set(); 

// ====== TIỆN ÍCH HIỂN THỊ (TOAST, LOG, COPY) ======
const Toast = Swal.mixin({ 
    toast: true, position: 'top-end', showConfirmButton: false, 
    showCloseButton: true, timer: 5000, timerProgressBar: true, 
    customClass: { popup: 'custom-dark-toast' } 
});

function showErrorToast(msg) { 
    Toast.fire({ icon: 'error', title: msg, customClass: { popup: 'custom-dark-toast toast-error-bg' } }); 
}

function copyAdId(id) { 
    navigator.clipboard.writeText(id).then(() => Toast.fire({ icon: 'success', title: `Đã copy: ${id}`})); 
}

function addTerminalLog(msg, type="info") { 
    const term = document.getElementById('terminalLogs'); 
    if(!term) return;
    const time = new Date().toLocaleTimeString('vi-VN', {hour12: false}); 
    let colorClass = type === 'error' ? 'log-error' : (type === 'success' ? 'log-success' : (type === 'warn' ? 'log-warn' : 'log-info'));
    term.innerHTML += `<div><span class="log-time">[${time}]</span> <span class="${colorClass}">${msg}</span></div>`; 
    term.scrollTop = term.scrollHeight; 
}

// Hàm ép lưu trữ ngay lập tức (sửa state global và gọi render lại UI)
function forceArchiveOrder(orderId, isSell) {
    let set = new Set(JSON.parse(localStorage.getItem('forceArchivedOrders') || '[]'));
    set.add(String(orderId));
    let arr = [...set];
    if (arr.length > 2000) arr = arr.slice(arr.length - 2000); 
    localStorage.setItem('forceArchivedOrders', JSON.stringify(arr));

    if (isSell) {
        if (globalArchivingSellOrders[orderId]) {
            globalArchivedSellOrders[orderId] = globalArchivingSellOrders[orderId];
            delete globalArchivingSellOrders[orderId];
        }
    } else {
        if (globalArchivingOrders[orderId]) {
            globalArchivedOrders[orderId] = globalArchivingOrders[orderId];
            delete globalArchivingOrders[orderId];
        }
    }
    if(typeof renderDashboardUI === 'function') renderDashboardUI();
    if(typeof renderArchiveTab === 'function') renderArchiveTab();
    Toast.fire({ icon: 'success', title: 'Đã chuyển vào Lưu trữ!' });
}