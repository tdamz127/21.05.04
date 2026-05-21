window.onload = function() { 
    if(typeof fetchGroups === 'function') fetchGroups(); 
    if(typeof loadProxy === 'function') loadProxy(); 
    startCountdownTimer();
    if(document.getElementById('apiUrlDisplay')) document.getElementById('apiUrlDisplay').innerText = window.location.origin + '/api/export_orders';
    if(document.getElementById('apiConfirmUrlDisplay')) document.getElementById('apiConfirmUrlDisplay').innerText = window.location.origin + '/api/confirm_order';
};

function startCountdownTimer() {
    setInterval(() => {
        let needsReRender = false; const now = Date.now();
        Object.keys(globalArchivingOrders).forEach(id => { if (now - globalArchivingOrders[id].archiveStartTime >= 600000) { globalArchivedOrders[id] = globalArchivingOrders[id]; delete globalArchivingOrders[id]; needsReRender = true; } });
        Object.keys(globalArchivingSellOrders).forEach(id => { if (now - globalArchivingSellOrders[id].archiveStartTime >= 600000) { globalArchivedSellOrders[id] = globalArchivingSellOrders[id]; delete globalArchivingSellOrders[id]; needsReRender = true; } });
        
        if (needsReRender) { 
            if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
            if(typeof renderArchiveTab === 'function') renderArchiveTab(); 
        }
        
        document.querySelectorAll('.archive-countdown').forEach(el => {
            const start = parseInt(el.getAttribute('data-start')); const remain = 600000 - (Date.now() - start);
            if(remain > 0) { const m = Math.floor(remain / 60000); const s = Math.floor((remain % 60000) / 1000); el.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`; }
            else el.innerText = '00:00';
        });

        document.querySelectorAll('.payment-countdown').forEach(el => {
            const expire = parseInt(el.getAttribute('data-expire'));
            const remainMs = expire - Date.now();
            if(remainMs > 0) {
                const m = Math.floor(remainMs / 60000);
                const s = Math.floor((remainMs % 60000) / 1000);
                el.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
            } else el.innerText = `00:00`;
        });
    }, 1000);
}

let isLoadingDashboard = false;  // Guard chặn fetch chồng

function loadBuyAdsDashboard(isSilent = false) {
    const group = document.getElementById('groupSelect').value; if (!group) return; 

    // Nếu request trước CHƯA xong → bỏ qua lần này
    if (isLoadingDashboard) {
        console.warn('[loadBuyAdsDashboard] Request trước chưa xong, bỏ qua lần này.');
        return;
    }
    isLoadingDashboard = true;

    if (autoRefreshTimer) clearInterval(autoRefreshTimer); 
    document.getElementById('updateTimeText').innerHTML = `Đang cập nhật...`; 
    
    if (!isSilent && document.getElementById('dashboardAdsContent').innerHTML.includes('Bấm "Làm mới Bảng"')) { 
        document.getElementById('dashboardAdsContent').style.display = 'none'; 
        document.getElementById('adsLoadingArea').style.display = 'block'; 
    }

    // Abort sau 25s để tránh fetch treo vô hạn
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 25000);
    
    fetch(`/api/get_buy_ads_dashboard?group=${group}`, { signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        document.getElementById('adsLoadingArea').style.display = 'none'; 
        document.getElementById('updateTimeText').innerHTML = `${new Date().toLocaleTimeString('vi-VN')} (Tự động 30s)`; 
        
        if(data.status === 'success') {
            window.recentlyAssignedPrices = new Set();
            latestConfigs = data.configs || []; latestBuyAds = data.buy_ads || []; globalAllAds = data.all_ads || []; globalAllPendingOrders = data.all_pending_orders || [];
            globalConfirmedOrders = data.confirmed_orders || {};
            if(globalAllPendingOrders.length > 0 && typeof checkAndNotifyNewOrders === 'function') {
                checkAndNotifyNewOrders(globalAllPendingOrders);
            }

            let knownAdsSet = new Set(JSON.parse(localStorage.getItem('knownAdIds') || '[]'));
            let autoUpdateSet = new Set(JSON.parse(localStorage.getItem('autoUpdateAdIds') || '[]'));
            let hasNewAd = false; let isFirstTimeKnownAds = knownAdsSet.size === 0; 
            
            globalAllAds.forEach(ad => {
                let adId = String(ad.id);
                if (!knownAdsSet.has(adId)) {
                    knownAdsSet.add(adId);
                    if (!isFirstTimeKnownAds) autoUpdateSet.add(adId); 
                    hasNewAd = true;
                }
            });
            
            if (hasNewAd) {
                let arr = [...knownAdsSet];
                if (arr.length > 1000) arr = arr.slice(arr.length - 1000);
                localStorage.setItem('knownAdIds', JSON.stringify(arr));
                if (!isFirstTimeKnownAds) localStorage.setItem('autoUpdateAdIds', JSON.stringify([...autoUpdateSet]));
            }
            
            let forceArchivedSet = new Set(JSON.parse(localStorage.getItem('forceArchivedOrders') || '[]'));

            if (data.saved_orders_history) {
                const now = Date.now();
                data.saved_orders_history.forEach(dbOrd => {
                    const st = String(dbOrd.db_status);
                    if (!['1', '2', '10', '20', 'New', 'Pending', 'InProgress'].includes(st)) {
                        const updatedTimeMs = (dbOrd.updated_at || (now / 1000)) * 1000;
                        const remainMs = 3600000 - (now - updatedTimeMs);
                        dbOrd.status = st;
                        if (remainMs > 0 && !forceArchivedSet.has(String(dbOrd.id))) {
                            if (String(dbOrd.side) === '0') {
                                if (!globalArchivingOrders[dbOrd.id] && !globalArchivedOrders[dbOrd.id]) { dbOrd.archiveStartTime = updatedTimeMs; globalArchivingOrders[dbOrd.id] = dbOrd; }
                            } else {
                                if (!globalArchivingSellOrders[dbOrd.id] && !globalArchivedSellOrders[dbOrd.id]) { dbOrd.archiveStartTime = updatedTimeMs; globalArchivingSellOrders[dbOrd.id] = dbOrd; }
                            }
                        } else {
                            if (String(dbOrd.side) === '0') globalArchivedOrders[dbOrd.id] = dbOrd; else globalArchivedSellOrders[dbOrd.id] = dbOrd;
                        }
                    }
                });
            }

            const currentBuyIds = new Set((data.pending_orders || []).map(o => String(o.id)));
            (data.pending_orders || []).forEach(po => { globalActiveOrders[po.id] = po; if (globalArchivingOrders[po.id]) delete globalArchivingOrders[po.id]; });
            Object.keys(globalActiveOrders).forEach(id => { 
                if (!currentBuyIds.has(id)) { 
                    let po = globalActiveOrders[id]; delete globalActiveOrders[id]; 
                    if (!globalArchivingOrders[id] && !globalArchivedOrders[id]) { 
                        if (forceArchivedSet.has(String(id))) globalArchivedOrders[id] = po;
                        else { globalArchivingOrders[id] = { ...po, archiveStartTime: Date.now() }; if(typeof fetchOrderInfo === 'function') fetchOrderInfo(po.account_name, id, false); }
                    } 
                } 
            });
            
            if(data.linked_sell_orders) { globalLinkedSellOrders = data.linked_sell_orders; Object.keys(globalLinkedSellOrders).forEach(buyId => { globalLinkedSellOrders[buyId].forEach(spo => { spo.linked_buy_order_id = buyId; }); }); }
            if(data.linked_sell_ads) globalLinkedSellAds = data.linked_sell_ads;

            let currentSellObjects = {}; (data.all_pending_orders || []).forEach(o => { if (String(o.side) === '1') currentSellObjects[o.id] = o; });
            Object.keys(globalLinkedSellOrders).forEach(buyId => { globalLinkedSellOrders[buyId].forEach(spo => { if (currentSellObjects[spo.id]) currentSellObjects[spo.id].linked_buy_order_id = buyId; }); });

            const currentSellIds = new Set(Object.keys(currentSellObjects));
            Object.keys(globalActiveSellOrders).forEach(id => { 
                if (!currentSellIds.has(id)) { 
                    let spo = globalActiveSellOrders[id]; delete globalActiveSellOrders[id]; 
                    if (!globalArchivingSellOrders[id] && !globalArchivedSellOrders[id]) { 
                        if (forceArchivedSet.has(String(id))) globalArchivedSellOrders[id] = spo;
                        else { globalArchivingSellOrders[id] = { ...spo, archiveStartTime: Date.now() }; if(typeof fetchOrderInfo === 'function') fetchOrderInfo(spo.account_name, id, true); }
                    } 
                } 
            });
            Object.keys(currentSellObjects).forEach(id => { globalActiveSellOrders[id] = currentSellObjects[id]; if (globalArchivingSellOrders[id]) delete globalArchivingSellOrders[id]; });

            if(typeof renderDashboardUI === 'function') renderDashboardUI();
            if(typeof processAutoCreateSellAds === 'function') processAutoCreateSellAds();
            if(typeof processAutoCancelAdsForCancelledOrders === 'function') processAutoCancelAdsForCancelledOrders();
            if(typeof processAutoStopAds === 'function') processAutoStopAds(); 
        }
      })
      .catch(err => {
        document.getElementById('adsLoadingArea').style.display = 'none';
        document.getElementById('updateTimeText').innerHTML = `❌ Lỗi tải dashboard - sẽ thử lại sau 30s`;
        if (err.name === 'AbortError') {
            console.warn('[loadBuyAdsDashboard] Request timeout sau 25s, abort.');
        } else {
            console.error('[loadBuyAdsDashboard] Lỗi fetch:', err);
        }
      })
      .finally(() => {
        clearTimeout(abortTimer);
        isLoadingDashboard = false;
        // Lên lịch lần refresh kế tiếp DUY NHẤT ở đây (bất kể thành công/thất bại)
        autoRefreshTimer = setInterval(() => loadBuyAdsDashboard(true), 30000);
      });
}