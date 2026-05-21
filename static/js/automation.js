// ====== TỰ ĐỘNG GÁN NHÓM ======
function toggleAutoAssign(isChecked) {
    let config = JSON.parse(localStorage.getItem('autoAssignConfig') || '{"enabled":false, "group":""}');
    config.enabled = isChecked; localStorage.setItem('autoAssignConfig', JSON.stringify(config));
    Toast.fire({ icon: isChecked ? 'success' : 'info', title: isChecked ? 'Đã BẬT Auto Gán Nhóm' : 'Đã TẮT Auto Gán Nhóm' });
    if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
    processAutoAssign(); 
}

function changeAutoAssignGroup(groupName) {
    let config = JSON.parse(localStorage.getItem('autoAssignConfig') || '{"enabled":false, "group":""}');
    config.group = groupName; localStorage.setItem('autoAssignConfig', JSON.stringify(config));
    if (config.enabled && groupName) { 
        Toast.fire({ icon: 'success', title: `Sẽ tự động gán đơn cho: ${groupName}` }); 
        processAutoAssign(); 
    }
}

function processAutoAssign() {
    let config = JSON.parse(localStorage.getItem('autoAssignConfig') || '{"enabled":false, "group":""}');
    if (!config.enabled || !config.group) return;

    let unassignedOrders = globalAllPendingOrders.filter(po => !globalAssignments[String(po.id)]);
    if (unassignedOrders.length > 0) {
        unassignedOrders.forEach((po, index) => {
            let poIdStr = String(po.id);
            if (!assigningOrders.has(poIdStr)) {
                assigningOrders.add(poIdStr);
                setTimeout(() => {
                    addTerminalLog(`[AUTO-ASSIGN] Tự động gán đơn ${poIdStr} cho nhóm [${config.group}]`, 'info');
                    assignOrderGroup(poIdStr, config.group, true);
                }, index * 1000); 
            }
        });
    }
}

// ====== TỰ ĐỘNG TẠO QC BÁN ======
function toggleAutoCreateSellAd(isChecked) {
    let config = JSON.parse(localStorage.getItem('autoCreateSellAdConfig') || '{"enabled":false}');
    config.enabled = isChecked; localStorage.setItem('autoCreateSellAdConfig', JSON.stringify(config));
    Toast.fire({ icon: isChecked ? 'success' : 'info', title: isChecked ? 'Đã BẬT Auto Tạo QC Bán' : 'Đã TẮT Auto Tạo QC Bán' });
    processAutoCreateSellAds(); 
}

function processAutoCreateSellAds() {
    let config = JSON.parse(localStorage.getItem('autoCreateSellAdConfig') || '{"enabled":false}');
    if (!config.enabled) return;

    const allPendingOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
    
    latestConfigs.forEach(cfg => {
        let matchedPending = allPendingOrders.filter(po => String(po.side) === '0' && (po.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && cfg.payments_active.includes(po.payment_method_name));
        
        matchedPending.forEach((po, index) => {
            let st = String(po.status);
            if (st !== '40' && st !== '80' && st !== '50') {
                if (globalConfirmedOrders[po.id] && !globalLinkedSellAds[po.id] && !creatingSellAds.has(String(po.id))) {
                    creatingSellAds.add(String(po.id));
                    let expectedPrice = parseFloat(po.expected_sell_price || cfg.ref_price);
                    let decimalPlaces = String(expectedPrice).includes('.') ? String(expectedPrice).split('.')[1].length : 2;
                    if (decimalPlaces < 2) decimalPlaces = 2; 
                    let uniquePrice = getUniquePrice(expectedPrice, po.account_name, '1', cfg.fiat, decimalPlaces);

                    setTimeout(() => {
                        addTerminalLog(`[AUTO-SELL-AD] Tự động tạo QC bán cho đơn ${po.id} với giá ${uniquePrice}`, 'info');
                        triggerCreateSellAd(po.id, po.account_name, cfg.fiat, po.payment_method_name, po.amount, uniquePrice, true);
                    }, index * 2000); 
                }
            }
        });
    });
}

// ====== TỰ ĐỘNG XÓA QC BÁN KHI ĐƠN BỊ HỦY HOẶC HOÀN THÀNH ======
function processAutoCancelAdsForCancelledOrders() {
    const group = document.getElementById('groupSelect').value; if (!group) return;
    const allOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
    
    allOrders.forEach(po => {
        let st = String(po.status);
        if (st === '40' || st === '80' || st === '50') {
            if (globalLinkedSellAds[po.id]) {
                let ad = globalLinkedSellAds[po.id];
                let adId = String(ad.itemId || ad.id);
                
                if (!cancellingSellAds.has(adId)) {
                    cancellingSellAds.add(adId);
                    let reason = (st === '50') ? 'ĐÃ HOÀN THÀNH' : 'ĐÃ HỦY';
                    addTerminalLog(`[AUTO-XÓA-QC] Đơn mua ${po.id} ${reason}. Tiến hành tự động xóa QC Bán đính kèm: ${adId}`, 'warn');
                    let email = ad.account_email || ad.account || po.account_name;
                    
                    fetch('/api/cancel_ad', { 
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
                        body: JSON.stringify({ group, email, item_id: adId }) 
                    }).then(r => r.json()).then(d => {
                        if(d.status === 'success') {
                            addTerminalLog(`[AUTO-XÓA-QC] ✅ Đã dọn dẹp thành công QC Bán ${adId}`, 'success');
                            if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
                        } else {
                            addTerminalLog(`[AUTO-XÓA-QC] ❌ Lỗi xóa QC ${adId}: ${d.message}`, 'error');
                            cancellingSellAds.delete(adId); 
                        }
                    }).catch(e => {
                        addTerminalLog(`[AUTO-XÓA-QC] ❌ Lỗi mạng xóa QC ${adId}: ${e.message}`, 'error');
                        cancellingSellAds.delete(adId);
                    });
                }
            }
        }
    });
}

// ====== TỰ ĐỘNG UPDATE GIÁ ======
function isAutoUpdateAd(adId) {
    let set = new Set(JSON.parse(localStorage.getItem('autoUpdateAdIds') || '[]'));
    return set.has(String(adId));
}

function toggleAutoUpdateAd(adId, isChecked) {
    let set = new Set(JSON.parse(localStorage.getItem('autoUpdateAdIds') || '[]'));
    if(isChecked) set.add(String(adId)); else set.delete(String(adId));
    localStorage.setItem('autoUpdateAdIds', JSON.stringify([...set]));
    Toast.fire({ icon: isChecked ? 'success' : 'info', title: isChecked ? 'Đã BẬT Auto Update Giá' : 'Đã TẮT Auto Update Giá' });
    checkAndRunAutoUpdates(); 
}

function silentUpdateAdPrice(ad, targetPrice, group, email, reasonTag = "") {
    let adId = String(ad.id || ad.itemId);
    if(updatingAds.has(adId)) return; 
    updatingAds.add(adId);

    let logPrefix = reasonTag ? `[AUTO-UPDATE] ${reasonTag}` : `[AUTO-UPDATE]`;
    addTerminalLog(`${logPrefix} Đang cập nhật giá QC ${adId}. Giá cũ: ${ad.price} -> Giá mới: ${targetPrice}`, 'warn');

    const tp = ad.tradingPreferenceSet || {};
    const pIds = ad.paymentTerms ? ad.paymentTerms.map(p => String(p.paymentType)).filter(id => id && id !== "undefined" && id !== "null" && id !== "-1") : [];
    const ptttStr = ad.mapped_payments_str || (ad.paymentTerms ? ad.paymentTerms.map(p => p.paymentConfig ? p.paymentConfig.paymentName : p.paymentType).join(', ') : "");

    let targetPriceNum = Number(targetPrice);
    let maxFiat = Number(ad.maxAmount || 0);
    let newQuantityStr = String(ad.quantity || ad.lastQuantity || 0);

    if (targetPriceNum > 0 && maxFiat > 0) {
        let requiredQty = maxFiat / targetPriceNum;
        requiredQty = Math.ceil(requiredQty * 10000) / 10000; 
        newQuantityStr = requiredQty.toString();
        addTerminalLog(`${logPrefix} Tự động điều chỉnh Số lượng: ${newQuantityStr} USDT (để giữ nguyên Limit Max Fiat: ${maxFiat})`, 'info');
    }

    const payload = {
        group: group, email: email, id: adId, price: targetPrice.toString(), quantity: newQuantityStr, minAmount: String(ad.minAmount || 0), maxAmount: String(ad.maxAmount || 0), remark: ad.remark || "", paymentPeriod: String(ad.paymentPeriod || 15), pttt_str: ptttStr, paymentIds: pIds,
        tradingPreferenceSet: {
            isKyc: String(tp.isKyc) === "1" ? "1" : "0", isEmail: String(tp.isEmail) === "1" ? "1" : "0", isMobile: String(tp.isMobile) === "1" ? "1" : "0", hasUnPostAd: String(tp.hasUnPostAd) === "1" ? "1" : "0", hasRegisterTime: String(tp.hasRegisterTime) === "1" ? "1" : "0", registerTimeThreshold: String(tp.registerTimeThreshold || "0"), hasOrderFinishNumberDay30: String(tp.hasOrderFinishNumberDay30) === "1" ? "1" : "0", orderFinishNumberDay30: String(tp.orderFinishNumberDay30 || "0"), hasCompleteRateDay30: String(tp.hasCompleteRateDay30) === "1" ? "1" : "0", completeRateDay30: String(tp.completeRateDay30 || "0")
        }
    };

    fetch('/api/update_ad', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).then(r => r.json()).then(d => {
        updatingAds.delete(adId);
        if(d.status === 'success') {
            addTerminalLog(`${logPrefix} ✅ Cập nhật thành công QC ${adId} (Giá: ${targetPrice}, Qty: ${newQuantityStr})`, 'success');
            ad.price = targetPrice.toString(); ad.quantity = newQuantityStr; ad.lastQuantity = newQuantityStr;
            if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
        } else {
            addTerminalLog(`${logPrefix} ❌ Lỗi QC ${adId}: ${d.message}`, 'error');
        }
    }).catch(e => { updatingAds.delete(adId); addTerminalLog(`${logPrefix} ❌ Lỗi mạng QC ${adId}: ${e.message}`, 'error'); });
}

function checkAndRunAutoUpdates() {
    const group = document.getElementById('groupSelect').value; if(!group) return;
    let autoUpdateSet = new Set(JSON.parse(localStorage.getItem('autoUpdateAdIds') || '[]'));
    if(autoUpdateSet.size === 0) return;
    
    window.adCutLevels = window.adCutLevels || {}; 

    // 1. Kiểm tra QC MUA
    latestConfigs.forEach(cfg => {
        let matchedAds = globalAllAds.filter(ad => ad.status == 10 && String(ad.side) === '0' && (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && (ad.mapped_payments_str ? ad.mapped_payments_str.split(',').some(p => cfg.payments_active.includes(p.trim())) : true));
        let targetPriceStr = (cfg.ref_price_str || "0").toString().replace(/,/g, '');
        let targetPriceNum = Number(targetPriceStr);
        if(targetPriceNum > 0) {
            matchedAds.forEach(ad => {
                let adIdStr = String(ad.id);
                // Bỏ qua nếu QC đang trong hàng đợi BỊ TẮT (Chống quá tải, hết giờ làm việc, hủy thủ công)
                if (cancellingSellAds.has(adIdStr)) return;
                if (updatingAds.has(adIdStr)) return;
                if(autoUpdateSet.has(adIdStr)) {
                    let currentPrice = Number(ad.price || 0);
                    if(currentPrice > 0 && Math.abs(currentPrice - targetPriceNum) > 0.000001) 
                        silentUpdateAdPrice(ad, targetPriceStr, group, ad.account_email || ad.account);
                }
            });
        }
    });

    // 2. Kiểm tra QC BÁN (Linked Sell Ads)
    const allPendingOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
    Object.keys(globalLinkedSellAds).forEach(poId => {
        let sAd = globalLinkedSellAds[poId];
        let sAdId = String(sAd.itemId || sAd.id);
        
        // Bỏ qua nếu QC bán đang trong hàng đợi BỊ TẮT
        if (cancellingSellAds.has(sAdId)) return;
        if (updatingAds.has(sAdId)) return;
        
        if(sAd && sAd.status == 10 && autoUpdateSet.has(sAdId)) {
            let po = allPendingOrders.find(o => String(o.id) === String(poId));
            if(po) {
                let st = String(po.status); if (st === '40' || st === '80' || st === '50') return;
                let hasPendingSellOrders = globalLinkedSellOrders[poId] && globalLinkedSellOrders[poId].length > 0;
                let targetPriceNum = Number(po.expected_sell_price || 0);
                let isCuttingProfit = false; let appliedLevel = 0;
                
                if (targetPriceNum > 0) {
                    let reduceConfig = getAutoReduceConfig();
                    if (reduceConfig.enabled) {
                        let createTimeMs = parseInt(po.createDate || Date.now());
                        let elapsedMinutes = (Date.now() - createTimeMs) / 60000;
                        let highestLvl = null; let highestIdx = -1;
                        for(let i = 0; i < reduceConfig.levelsCount; i++) {
                            let lvl = reduceConfig.levels[i];
                            if (elapsedMinutes >= lvl.minutes && (!highestLvl || lvl.minutes > highestLvl.minutes)) { highestLvl = lvl; highestIdx = i + 1; }
                        }
                        if (highestLvl) {
                            if (hasPendingSellOrders) return;
                            let buyQty = parseFloat(po.current_usdt || po.quantity || 0);
                            let adFiat = parseFloat(sAd.maxAmount || po.amount || 0);
                            let originalTargetAdUsdt = adFiat / targetPriceNum;
                            let originalProfitUsdt = buyQty - originalTargetAdUsdt;
                            let minProfitRequired = reduceConfig.minProfit !== undefined ? reduceConfig.minProfit : 0.1;

                            // Chặn giảm giá nếu Lãi khởi điểm đã thấp hơn Min Profit
                            if (originalProfitUsdt > minProfitRequired) {
                                let newProfitUsdt = originalProfitUsdt * (highestLvl.percent / 100);
                                
                                // Ép Lãi cắt không được thủng qua mốc Min Profit
                                if (newProfitUsdt < minProfitRequired) newProfitUsdt = minProfitRequired;
                                
                                let newTargetAdUsdt = buyQty - newProfitUsdt;
                                targetPriceNum = adFiat / newTargetAdUsdt; 
                                isCuttingProfit = true; appliedLevel = highestIdx;
                            }
                        } else if (hasPendingSellOrders) return; 
                    } else if (hasPendingSellOrders) return; 
                } else if (hasPendingSellOrders) return;

                let currentPrice = Number(sAd.price || 0); let oldPriceStr = String(sAd.price || '0');
                let decimalPlaces = oldPriceStr.includes('.') ? oldPriceStr.split('.')[1].length : 0;
                if (decimalPlaces < 2) decimalPlaces = 2; 

                targetPriceNum = Number(targetPriceNum.toFixed(decimalPlaces));
                let fiat = sAd.currencyId || po.currencyId || '';
                let accEmail = sAd.account_email || sAd.account || po.account_name;
                targetPriceNum = getUniquePrice(targetPriceNum, accEmail, '1', fiat, decimalPlaces, sAdId);

                if(targetPriceNum > 0 && currentPrice > 0 && Math.abs(currentPrice - targetPriceNum) > Math.pow(10, -(decimalPlaces + 1))) {
                    let targetPriceStr = targetPriceNum.toFixed(decimalPlaces);
                    let reasonTag = "";
                    if (isCuttingProfit) { reasonTag = `[Cắt lãi xả hàng MỐC ${appliedLevel}]`; window.adCutLevels[sAdId] = appliedLevel; } 
                    else { delete window.adCutLevels[sAdId]; }
                    silentUpdateAdPrice(sAd, targetPriceStr, group, sAd.account_email || sAd.account || po.account_name, reasonTag);
                } else {
                    if (isCuttingProfit) window.adCutLevels[sAdId] = appliedLevel; else delete window.adCutLevels[sAdId];
                }
            }
        }
    });
}

// ====== HÀM SINH GIÁ ĐỘC NHẤT (Ngăn lỗi Bybit Duplicate) ======
function getUniquePrice(targetPriceNum, accountEmail, side, fiat, decimalPlaces, currentAdId = null) {
    let usedPrices = new Set();
    globalAllAds.forEach(ad => {
        if (ad.account_email === accountEmail && String(ad.side) === String(side) && (ad.currencyId || '').toUpperCase() === fiat.toUpperCase()) {
            if (currentAdId && String(ad.id) === String(currentAdId)) return;
            usedPrices.add(Number(ad.price));
        }
    });

    if (window.recentlyAssignedPrices) {
        window.recentlyAssignedPrices.forEach(key => {
            let parts = key.split('_');
            if (parts[0] === accountEmail && parts[1] === String(side) && parts[2] === fiat.toUpperCase()) {
                if (currentAdId && parts[4] === String(currentAdId)) return; 
                usedPrices.add(Number(parts[3]));
            }
        });
    }

    let step = Math.pow(10, -decimalPlaces); if (step >= 1) step = 0.01; 
    let newPrice = targetPriceNum; let isUp = true; let multiplier = 1;

    while (usedPrices.has(Number(newPrice.toFixed(decimalPlaces)))) {
        let offset = (isUp ? 1 : -1) * Math.ceil(multiplier / 2) * step;
        newPrice = targetPriceNum + offset; isUp = !isUp; multiplier++;
        if (multiplier > 50) break; 
    }
    
    let finalPrice = Number(newPrice.toFixed(decimalPlaces));
    window.recentlyAssignedPrices = window.recentlyAssignedPrices || new Set();
    window.recentlyAssignedPrices.add(`${accountEmail}_${side}_${fiat.toUpperCase()}_${finalPrice}_${currentAdId || 'new'}`);
    return finalPrice;
}

// ====== TÍNH NĂNG CHỐNG QUÁ TẢI MUA ======
function toggleAutoStopConfig(isChecked) { let c = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false,"xValue":3,"globalLimit":false,"yValue":10,"autoResume":false}'); c.perConfigLimit = isChecked; localStorage.setItem('autoStopAdsConfig', JSON.stringify(c)); Toast.fire({ icon: isChecked ? 'success':'info', title: isChecked ? 'Đã BẬT Giới hạn Cục bộ' : 'Đã TẮT Giới hạn Cục bộ' }); processAutoStopAds(); }
function updateAutoStopX(val) { let c = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false,"xValue":3,"globalLimit":false,"yValue":10,"autoResume":false}'); c.xValue = parseInt(val) || 3; localStorage.setItem('autoStopAdsConfig', JSON.stringify(c)); processAutoStopAds(); }
function toggleAutoStopGlobal(isChecked) { let c = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false,"xValue":3,"globalLimit":false,"yValue":10,"autoResume":false}'); c.globalLimit = isChecked; localStorage.setItem('autoStopAdsConfig', JSON.stringify(c)); Toast.fire({ icon: isChecked ? 'success':'info', title: isChecked ? 'Đã BẬT Giới hạn Toàn cục' : 'Đã TẮT Giới hạn Toàn cục' }); processAutoStopAds(); }
function updateAutoStopY(val) { let c = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false,"xValue":3,"globalLimit":false,"yValue":10,"autoResume":false}'); c.yValue = parseInt(val) || 10; localStorage.setItem('autoStopAdsConfig', JSON.stringify(c)); processAutoStopAds(); }
function toggleAutoResume(isChecked) { let c = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false,"xValue":3,"globalLimit":false,"yValue":10,"autoResume":false}'); c.autoResume = isChecked; localStorage.setItem('autoStopAdsConfig', JSON.stringify(c)); Toast.fire({ icon: isChecked ? 'success':'info', title: isChecked ? 'Đã BẬT Tự tạo lại QC' : 'Đã TẮT Tự tạo lại QC' }); processAutoStopAds(); }

// ====== XỬ LÝ CHUYỂN TRẠNG THÁI GIỜ LÀM VIỆC (CHỈ 1 LẦN ĐẦU/CUỐI GIỜ) ======
function processWorkingHourTransition() {
    if (!window.globalWorkSchedule || !window.globalWorkSchedule.enabled) return;
    if (typeof checkIsWorkingHour !== 'function') return;

    const group = document.getElementById('groupSelect').value;
    if (!group) return;

    const isWorking = checkIsWorkingHour();
    const lastStateRaw = localStorage.getItem('lastWorkingState'); // 'true' | 'false' | null

    // Lần đầu tiên chạy (chưa có state) -> chỉ ghi nhận, KHÔNG kích hoạt bật/tắt
    if (lastStateRaw === null) {
        localStorage.setItem('lastWorkingState', isWorking ? 'true' : 'false');
        return;
    }

    const wasWorking = (lastStateRaw === 'true');
    if (wasWorking === isWorking) return; // Không có chuyển đổi -> bỏ qua

    // Có chuyển đổi -> cập nhật state mới
    localStorage.setItem('lastWorkingState', isWorking ? 'true' : 'false');

    if (!isWorking && wasWorking) {
        // CUỐI GIỜ: tắt toàn bộ QC Mua MỘT LẦN
        addTerminalLog(`[GIỜ LÀM VIỆC] 🌙 Đã HẾT giờ làm việc. Tự động TẮT TOÀN BỘ QC Mua (1 lần)!`, 'warn');
        fetch('/api/turn_off_ads', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ group: group, type: 'buy' })
        }).then(r => r.json()).then(d => {
            if (d.status === 'success') {
                addTerminalLog(`✅ Đã tắt toàn bộ QC Mua (kết phiên).`, 'success');
                if (typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
            } else {
                addTerminalLog(`❌ Lỗi tắt QC kết phiên: ${d.message || ''}`, 'error');
            }
        }).catch(e => addTerminalLog(`❌ Lỗi mạng khi tắt QC kết phiên: ${e.message}`, 'error'));

    } else if (isWorking && !wasWorking) {
        // ĐẦU GIỜ: mở QC Mua MỘT LẦN cho các cấu hình chưa có QC online
        addTerminalLog(`[GIỜ LÀM VIỆC] ☀️ Đã ĐẾN giờ làm việc. Tự động MỞ QC Mua đầu giờ (1 lần)!`, 'success');
        if (!Array.isArray(latestConfigs) || latestConfigs.length === 0) {
            addTerminalLog(`[GIỜ LÀM VIỆC] Không có cấu hình QC nào để mở.`, 'warn');
            return;
        }

        latestConfigs.forEach((cfg, idx) => {
            const cfgKey = cfg.fiat.toUpperCase() + '_' + cfg.payments_active.join(',');
            const hasOnline = globalAllAds.some(ad =>
                String(ad.status) === '10' &&
                String(ad.side) === '0' &&
                (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() &&
                (ad.mapped_payments_str ? ad.mapped_payments_str.split(',').some(p => cfg.payments_active.includes(p.trim())) : true)
            );
            if (hasOnline) return; // Đã có sẵn -> bỏ qua
            if (isAutoCreatingBuyAd.has(cfgKey)) return;

            isAutoCreatingBuyAd.add(cfgKey);
            setTimeout(() => {
                const rawPtttStr = cfg.payments_active.join(',');
                fetch('/api/auto_create_ad', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ group: group, fiat: cfg.fiat, pttt_str: rawPtttStr })
                }).then(r => r.json()).then(d => {
                    isAutoCreatingBuyAd.delete(cfgKey);
                    if (d.logs) d.logs.forEach(l => {
                        let t = 'info';
                        if (l.toLowerCase().includes('lỗi') || l.toLowerCase().includes('thất bại')) t = 'error';
                        else if (l.toLowerCase().includes('thành công')) t = 'success';
                        addTerminalLog(l, t);
                    });
                    if (d.status === 'success') {
                        Toast.fire({ icon: 'success', title: `Đã tự động Mở QC Mua ${cfg.fiat} (đầu giờ)!` });
                        if (typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
                    }
                }).catch(e => {
                    isAutoCreatingBuyAd.delete(cfgKey);
                    addTerminalLog(`[GIỜ LÀM VIỆC] Lỗi mạng khi tạo QC ${cfg.fiat}: ${e.message}`, 'error');
                });
            }, idx * 3000); // Stagger 3s/cấu hình tránh spam
        });
    }
}

function processAutoStopAds() {
    let config = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false, "xValue":3, "globalLimit":false, "yValue":10, "autoResume":false}');
    const group = document.getElementById('groupSelect').value; if (!group) return;

    // --- Xử lý chuyển trạng thái Giờ Làm Việc (chỉ 1 lần đầu giờ / cuối giờ) ---
    if (typeof processWorkingHourTransition === 'function') processWorkingHourTransition();

    // Nếu không bật bất kỳ tính năng chống quá tải nào -> dừng
    if (!config.perConfigLimit && !config.globalLimit && !config.autoResume) return;

    const allOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
    let pendingBuyOrders = allOrders.filter(po => String(po.side) === '0' && !['40','80','50'].includes(String(po.status)));

    // 1. KIỂM TRA TOÀN CỤC QUÁ TẢI
    if (config.globalLimit && pendingBuyOrders.length >= config.yValue) {
        let hasOnlineBuyAds = globalAllAds.some(ad => String(ad.status) === '10' && String(ad.side) === '0');
        if (hasOnlineBuyAds && !isGlobalCancelling) {
            isGlobalCancelling = true;
            addTerminalLog(`[CHỐNG-QUÁ-TẢI] TỔNG ĐƠN MUA đạt ${pendingBuyOrders.length}/${config.yValue}. Đang TẮT TOÀN BỘ QC MUA!`, 'error');
            
            let configsToPause = new Set();
            latestConfigs.forEach(cfg => {
                let cfgKey = cfg.fiat.toUpperCase() + '_' + cfg.payments_active.join(',');
                if(globalAllAds.some(ad => String(ad.status) === '10' && String(ad.side) === '0' && (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase())) configsToPause.add(cfgKey);
            });

            fetch('/api/turn_off_ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: group, type: 'buy' }) }).then(r => r.json()).then(d => {
                isGlobalCancelling = false;
                if(d.status === 'success') {
                    addTerminalLog(`✅ Đã tắt toàn bộ QC Mua thành công (Global Limit)`, 'success');
                    let currentPaused = new Set(JSON.parse(localStorage.getItem('overloadPausedConfigs') || '[]'));
                    configsToPause.forEach(f => currentPaused.add(f)); localStorage.setItem('overloadPausedConfigs', JSON.stringify([...currentPaused]));
                    if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
                }
            }).catch(e => { isGlobalCancelling = false; });
        }
        return; 
    }

    // 2. KIỂM TRA CỤC BỘ & TỰ ĐỘNG TẠO LẠI (CHỈ AUTO-RESUME - KHÔNG CÒN WORKING HOUR)
    latestConfigs.forEach(cfg => {
        let cfgKey = cfg.fiat.toUpperCase() + '_' + cfg.payments_active.join(',');
        let matchedPending = pendingBuyOrders.filter(po => (po.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && cfg.payments_active.includes(po.payment_method_name));
        let isConfigOverloaded = config.perConfigLimit && matchedPending.length >= config.xValue;
        
        if (isConfigOverloaded) {
            let matchedAds = globalAllAds.filter(ad => String(ad.status) === '10' && String(ad.side) === '0' && (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && (ad.mapped_payments_str ? ad.mapped_payments_str.split(',').some(p => cfg.payments_active.includes(p.trim())) : true));
            if (matchedAds.length > 0) {
                matchedAds.forEach(ad => {
                    let adId = String(ad.id);
                    if (!cancellingSellAds.has(adId)) {
                        cancellingSellAds.add(adId);
                        addTerminalLog(`[CHỐNG-QUÁ-TẢI] Cấu hình ${cfg.fiat} đạt ${matchedPending.length}/${config.xValue} đơn. Tự động tắt QC ${adId}`, 'warn');
                        fetch('/api/cancel_ad', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: group, email: ad.account_email || ad.account, item_id: adId }) }).then(r => r.json()).then(d => {
                            if(d.status === 'success') {
                                addTerminalLog(`✅ Đã tắt QC Mua ${adId} (Cục bộ)`, 'success');
                                let currentPaused = new Set(JSON.parse(localStorage.getItem('overloadPausedConfigs') || '[]'));
                                currentPaused.add(cfgKey); localStorage.setItem('overloadPausedConfigs', JSON.stringify([...currentPaused]));
                                if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
                            } else { cancellingSellAds.delete(adId); }
                        }).catch(e => { cancellingSellAds.delete(adId); });
                    }
                });
            }
        } else {
            // Không bị quá tải -> Chỉ Auto Resume (cấu hình từng bị tạm dừng do quá tải) mới tạo lại
            let currentPaused = new Set(JSON.parse(localStorage.getItem('overloadPausedConfigs') || '[]'));
            let shouldCheckCreate = (config.autoResume && currentPaused.has(cfgKey));
            
            if (shouldCheckCreate) {
                let hasOnlineBuyAds = globalAllAds.some(ad => String(ad.status) === '10' && String(ad.side) === '0' && (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && (ad.mapped_payments_str ? ad.mapped_payments_str.split(',').some(p => cfg.payments_active.includes(p.trim())) : true));
                if (!hasOnlineBuyAds && !isAutoCreatingBuyAd.has(cfgKey)) {
                    isAutoCreatingBuyAd.add(cfgKey);
                    let rawPtttStr = cfg.payments_active.join(',');
                    
                    window.autoResumeQueueCounter = window.autoResumeQueueCounter || 0;
                    let currentDelay = window.autoResumeQueueCounter * 3000; 
                    window.autoResumeQueueCounter++;
                    
                    setTimeout(() => {
                        window.autoResumeQueueCounter = Math.max(0, window.autoResumeQueueCounter - 1);
                        addTerminalLog(`[HỆ THỐNG] Cấu hình ${cfg.fiat} an toàn (${matchedPending.length} đơn pending). Tự động TẠO LẠI QC Mua!`, 'info');
                        currentPaused.delete(cfgKey); localStorage.setItem('overloadPausedConfigs', JSON.stringify([...currentPaused]));
                        fetch('/api/auto_create_ad', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: group, fiat: cfg.fiat, pttt_str: rawPtttStr }) }).then(r => r.json()).then(d => {
                            isAutoCreatingBuyAd.delete(cfgKey);
                            if(d.logs) d.logs.forEach(l => { let t = 'info'; if(l.toLowerCase().includes('lỗi')||l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; addTerminalLog(l, t); }); 
                            if (d.status === 'success') { Toast.fire({ icon: 'success', title: `Đã tự động Mở QC Mua ${cfg.fiat}!` }); if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true); }
                        }).catch(e => { isAutoCreatingBuyAd.delete(cfgKey); addTerminalLog(`[HỆ THỐNG] Lỗi mạng khi tạo QC ${cfg.fiat}: ${e.message}`, 'error'); });
                    }, currentDelay);
                } else if (hasOnlineBuyAds) {
                    currentPaused.delete(cfgKey); localStorage.setItem('overloadPausedConfigs', JSON.stringify([...currentPaused]));
                }
            }
        }
    });
}

// ====== CẤU HÌNH CẮT LÃI ĐA CẤP ======
function getAutoReduceConfig() {
    let cfg = JSON.parse(localStorage.getItem('autoReduceProfitConfig') || '{}');
    if (cfg.xMinutes !== undefined) cfg = { enabled: cfg.enabled||false, levelsCount: 1, levels: [{minutes: cfg.xMinutes, percent: cfg.yPercent}, {minutes: 10, percent: 30}, {minutes: 15, percent: 10}] };
    if (!cfg.levels) cfg = { enabled: false, levelsCount: 1, levels: [{minutes: 5, percent: 50}, {minutes: 10, percent: 30}, {minutes: 15, percent: 10}] };
    return cfg;
}
function toggleAutoReduceProfit(isChecked) { let cfg = getAutoReduceConfig(); cfg.enabled = isChecked; localStorage.setItem('autoReduceProfitConfig', JSON.stringify(cfg)); Toast.fire({ icon: isChecked ? 'success' : 'info', title: isChecked ? 'Đã BẬT Tự động cắt lãi' : 'Đã TẮT Tự động cắt lãi' }); }
function updateAutoReduceLevelsCount(val) {
    let cfg = getAutoReduceConfig(); cfg.levelsCount = parseInt(val) || 1; localStorage.setItem('autoReduceProfitConfig', JSON.stringify(cfg));
    for (let i=0; i<3; i++) { let el = document.getElementById('reduceLevelRow_'+i); if (el) el.style.display = (i < cfg.levelsCount) ? 'block' : 'none'; }
}
function updateAutoReduceLevel(idx, field, val) {
    let cfg = getAutoReduceConfig();
    if(field === 'min') cfg.levels[idx].minutes = parseInt(val) || 0;
    if(field === 'pct') cfg.levels[idx].percent = parseInt(val) || 0;
    localStorage.setItem('autoReduceProfitConfig', JSON.stringify(cfg));
}

function updateAutoReduceMinProfit(val) {
    let cfg = getAutoReduceConfig();
    cfg.minProfit = parseFloat(val) || 0;
    localStorage.setItem('autoReduceProfitConfig', JSON.stringify(cfg));
}
// ====== GIỜ LÀM VIỆC (NÂNG CẤP VỚI UTC+7 & NÚT TIME PICKER) ======
window.globalWorkSchedule = { enabled: false, days: {} };
window.lastWorkingState = null;

// Tải lịch từ Server khi khởi động
fetch('/api/get_schedule').then(r=>r.json()).then(d => { if(d.status === 'success') window.globalWorkSchedule = d.schedule; });

function openScheduleModal() {
    let html = `
    <div class="modal fade" id="scheduleModal" tabindex="-1">
        <div class="modal-dialog modal-lg">
            <div class="modal-content border-info border-2">
                <div class="modal-header bg-info text-white"><h5 class="modal-title fw-bold"><i class="bi bi-clock-history"></i> CÀI ĐẶT LỊCH LÀM VIỆC (Múi giờ: VN UTC+7)</h5><button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button></div>
                <div class="modal-body p-4 bg-light">
                    <div class="form-check form-switch mb-4 d-flex align-items-center gap-2 pb-3 border-bottom border-secondary border-opacity-25">
                        <input class="form-check-input fs-4 m-0 border-info shadow-sm" type="checkbox" id="schEnabled" ${globalWorkSchedule.enabled?'checked':''}>
                        <label class="form-check-label fw-bold text-dark fs-6 mt-1">Kích hoạt Tự động Mở/Tắt QC Mua theo Giờ</label>
                    </div>
                    <div id="schDaysContainer" class="d-flex flex-column gap-3"></div>
                    <div class="text-secondary small mt-3 fw-bold fst-italic"><i class="bi bi-info-circle"></i> HD: Bấm "+" để thêm ca làm việc. Nếu không có ca nào, ngày đó coi như NGHỈ.</div>
                </div>
                <div class="modal-footer bg-white border-top"><button class="btn btn-secondary shadow-sm fw-bold" data-bs-dismiss="modal">Đóng</button><button class="btn btn-info text-white shadow-sm fw-bold px-4" onclick="saveSchedule()">LƯU LỊCH LÀM VIỆC</button></div>
            </div>
        </div>
    </div>`;
    if(!document.getElementById('scheduleModal')) document.body.insertAdjacentHTML('beforeend', html);
    
    renderScheduleUI();
    new bootstrap.Modal(document.getElementById('scheduleModal')).show();
}

function renderScheduleUI() {
    const dayNames = {1:'Thứ 2', 2:'Thứ 3', 3:'Thứ 4', 4:'Thứ 5', 5:'Thứ 6', 6:'Thứ 7', 7:'Chủ Nhật'};
    let containerHtml = '';
    
    for(let i=1; i<=7; i++) {
        let slots = globalWorkSchedule.days[i] || [];
        let isSunday = (i === 7);
        let headerColor = isSunday ? 'text-danger' : 'text-primary';
        let borderColor = isSunday ? 'border-danger' : 'border-primary';
        
        let slotsHtml = '';
        slots.forEach((s, idx) => {
            slotsHtml += `
            <div class="d-flex align-items-center gap-2 mb-2 sch-slot" data-day="${i}" data-idx="${idx}">
                <input type="time" class="form-control form-control-sm text-center fw-bold shadow-sm sch-start" style="width: 120px;" value="${s.start}">
                <span class="text-muted fw-bold">~</span>
                <input type="time" class="form-control form-control-sm text-center fw-bold shadow-sm sch-end" style="width: 120px;" value="${s.end}">
                <button class="btn btn-sm btn-outline-danger shadow-sm px-2 py-1" onclick="removeScheduleSlot(${i}, ${idx})"><i class="bi bi-trash-fill"></i></button>
            </div>`;
        });

        if (slots.length === 0) slotsHtml = `<div class="text-muted small fst-italic mb-2 pt-1"><i class="bi bi-cup-hot"></i> Nghỉ nguyên ngày</div>`;

        containerHtml += `
        <div class="row align-items-center bg-white p-3 rounded shadow-sm border border-opacity-25 ${borderColor}">
            <div class="col-sm-2 text-center text-sm-start border-end border-opacity-25 ${borderColor}">
                <div class="fw-bold fs-5 ${headerColor}">${dayNames[i]}</div>
                <button class="btn btn-sm btn-outline-${isSunday?'danger':'primary'} mt-1 fw-bold px-2 py-0" style="font-size: 0.75rem;" onclick="addScheduleSlot(${i})"><i class="bi bi-plus-circle"></i> Thêm Ca</button>
            </div>
            <div class="col-sm-10 pt-2 pt-sm-0 ps-sm-4 d-flex flex-wrap gap-4 align-items-center">
                ${slotsHtml}
            </div>
        </div>`;
    }
    document.getElementById('schDaysContainer').innerHTML = containerHtml;
}

// Cập nhật mảng tạm thời từ giao diện trước khi thêm/xóa để không mất dữ liệu đang gõ dở
function syncTempSchedule() {
    for(let i=1; i<=7; i++) globalWorkSchedule.days[i] = [];
    document.querySelectorAll('.sch-slot').forEach(el => {
        let day = el.getAttribute('data-day');
        let start = el.querySelector('.sch-start').value;
        let end = el.querySelector('.sch-end').value;
        if(start && end) { globalWorkSchedule.days[day].push({start: start, end: end}); }
    });
}

function addScheduleSlot(day) {
    syncTempSchedule();
    if(!globalWorkSchedule.days[day]) globalWorkSchedule.days[day] = [];
    globalWorkSchedule.days[day].push({start: "08:00", end: "17:30"});
    renderScheduleUI();
}

function removeScheduleSlot(day, idx) {
    syncTempSchedule();
    if(globalWorkSchedule.days[day]) globalWorkSchedule.days[day].splice(idx, 1);
    renderScheduleUI();
}

function saveSchedule() {
    syncTempSchedule(); // Chốt sổ dữ liệu
    globalWorkSchedule.enabled = document.getElementById('schEnabled').checked;
    
    fetch('/api/save_schedule', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({schedule: globalWorkSchedule}) }).then(r=>r.json()).then(d => {
        if(d.status === 'success') {
            Toast.fire({icon:'success', title:'Đã lưu Giờ làm việc!'});
            bootstrap.Modal.getInstance(document.getElementById('scheduleModal')).hide();
            // Reset state để lần kiểm tra kế tiếp chỉ "ghi nhận", không kích hoạt bật/tắt
            localStorage.removeItem('lastWorkingState');
            window.lastWorkingState = null;
            if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
        }
    });
}

// Trả về true nếu ĐANG TRONG GIỜ LÀM VIỆC. Ép cứng múi giờ UTC+7 (VN)
function checkIsWorkingHour() {
    if (!globalWorkSchedule.enabled) return true; 
    
    // Lấy thời gian hiện tại chuẩn UTC+7 (Bỏ qua múi giờ local của trình duyệt/server)
    let d = new Date();
    let utc = d.getTime() + (d.getTimezoneOffset() * 60000);
    let vnTime = new Date(utc + (3600000 * 7)); 

    let day = vnTime.getDay(); let dayNum = day === 0 ? 7 : day; 
    let slots = globalWorkSchedule.days[dayNum] || [];
    if (slots.length === 0) return false;
    
    let curMins = vnTime.getHours() * 60 + vnTime.getMinutes();
    
    for (let s of slots) {
        if (!s.start || !s.end) continue;
        let [sh, sm] = s.start.split(':'); let [eh, em] = s.end.split(':');
        let startMins = parseInt(sh)*60 + parseInt(sm);
        let endMins = parseInt(eh)*60 + parseInt(em);
        
        // Cùng trong 1 ca làm việc
        if (curMins >= startMins && curMins < endMins) return true;
    }
    return false;
}