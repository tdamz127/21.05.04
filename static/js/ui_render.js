function renderArchiveTab() {
    const contentDiv = document.getElementById('archiveOrdersContent'), orders = Object.values(globalArchivedOrders), sellOrders = Object.values(globalArchivedSellOrders);
    if(orders.length === 0 && sellOrders.length === 0) { contentDiv.innerHTML = `<div class="text-center py-5 text-muted"><i class="bi bi-inbox fs-1"></i><br>Chưa có đơn nào.</div>`; } 
    else {
        let html = '<div class="list-group shadow-sm p-2">'; 
        orders.forEach(po => { html += generateOrderRowHtml(po, {fiat: po.currencyId||'?', coin: po.tokenId||'USDT'}, false, true); }); 
        sellOrders.forEach(spo => { html += generateSellOrderHtml(spo, false, true); }); 
        html += '</div>'; contentDiv.innerHTML = html;
    }
}

function generateSellOrderHtml(spo, isArchiving, isArchiveView = false) {
    const fPrice = parseFloat(spo.price || 0).toLocaleString('en-US'); 
    const fAmount = parseFloat(spo.amount || 0).toLocaleString('en-US'); 
    const usdtVal = parseFloat(spo.quantity || spo.current_usdt || 0); const usdt = usdtVal.toFixed(2); 
    
    // --- Lấy và format thời gian tạo đơn ---
    let cTimeStr = '--:--';
    if(spo.createDate || spo.create_time) {
        let d = new Date(parseInt(spo.createDate || spo.create_time));
        cTimeStr = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}:${d.getSeconds().toString().padStart(2,'0')} ${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}`;
    }

    let st = String(spo.status); 
    let sbText = "Không rõ", sbColor = "bg-secondary";
    if(st === '5') { sbText = "Chờ Web3"; sbColor = "bg-info text-dark"; }
    else if(st === '10') { sbText = "Chờ Mua Pay"; sbColor = "bg-warning text-dark"; }
    else if(st === '20') { sbText = "Chờ Bán Nhả"; sbColor = "bg-primary"; }
    else if(st === '30') { sbText = "Khiếu nại"; sbColor = "bg-danger"; }
    else if(st === '40' || st === '80') { sbText = "Đã Hủy"; sbColor = "bg-dark"; }
    else if(st === '50') { sbText = "Đã hoàn thành"; sbColor = "bg-success"; }
    let sb = `<span class="badge ${sbColor} shadow-sm">Trạng thái: ${st} - ${sbText}</span>`;
    
    let archiveHtml = '';
    if (isArchiving) {
        let startTime = spo.archiveStartTime || Date.now();
        archiveHtml = `<div class="text-danger mt-2 fw-bold d-flex flex-column gap-1" style="font-size: 0.85rem;"><div class="d-flex align-items-center gap-1"><i class="bi bi-clock-history"></i> Lưu trữ sau: <span class="archive-countdown ms-1 bg-danger text-white px-2 py-0 rounded shadow-sm" data-start="${startTime}">--:--</span></div></div>`;
    }
    
    let paymentCountdownHtml = '<span class="text-danger fw-bold ms-1">N/A</span>';
    if(spo.transferLastSeconds !== undefined && spo.transferLastSeconds !== null) {
        const expireTime = Date.now() + (parseInt(spo.transferLastSeconds) * 1000);
        const m = Math.floor(spo.transferLastSeconds / 60).toString().padStart(2, '0');
        const s = (spo.transferLastSeconds % 60).toString().padStart(2, '0');
        paymentCountdownHtml = `<span class="text-danger fw-bold ms-1 payment-countdown" data-expire="${expireTime}">${m}:${s}</span>`;
    }

    let confirmedBadge = ''; 
    if (globalConfirmedOrders[spo.id]) { confirmedBadge = '<div class="d-flex align-items-center justify-content-end gap-1 w-100"><div class="badge bg-success text-white border border-success flex-grow-1 py-1 shadow-sm" style="font-size: 0.85rem;"><i class="bi bi-check-circle-fill"></i> Đã Báo Cáo</div><button class="btn btn-sm btn-outline-danger shadow-sm px-2 py-0" title="Gỡ Xác Nhận" onclick="unconfirmOrder(\'' + spo.id + '\')"><i class="bi bi-x-lg"></i></button></div>'; } 
    else { confirmedBadge = '<button class="btn btn-sm btn-primary w-100 py-1 shadow-sm fw-bold" style="font-size: 0.85rem;" onclick="confirmOrder(\'' + spo.id + '\')"><i class="bi bi-check-circle me-1"></i> Xác Nhận</button>'; }

    let diffUHtml = '';
    if (spo.linked_buy_order_id) {
        let parentBuyOrder = globalActiveOrders[spo.linked_buy_order_id] || globalArchivingOrders[spo.linked_buy_order_id] || globalArchivedOrders[spo.linked_buy_order_id];
        if (parentBuyOrder) {
            let buyQty = parseFloat(parentBuyOrder.current_usdt || parentBuyOrder.quantity || 0);
            let diff = (buyQty - usdtVal).toFixed(2);
            let diffSign = diff >= 0 ? '+' : '';
            let diffColor = diff >= 0 ? 'text-success' : 'text-danger';
            diffUHtml = `<div class="mt-1 pt-1 border-top border-danger border-opacity-25" style="font-size: 0.8rem;">Lãi: <b class="${diffColor}">${diffSign}${diff} USDT</b></div>`;
        }
    }

    let bodyHtml = `<div class="row align-items-center g-2 p-2 bg-danger bg-opacity-10 m-0" style="font-size: 0.85rem;">
        <div class="col-12 d-flex justify-content-between align-items-center mb-1 border-bottom border-danger border-opacity-25 pb-1">
            <div class="text-danger fw-bold d-flex align-items-center gap-2"><i class="bi bi-link-45deg me-1"></i> ĐƠN BÁN KHỚP LỆNH: <span class="copy-id bg-white px-2 py-0 border border-danger border-opacity-25 rounded shadow-sm text-danger user-select-all" onclick="copyAdId('${spo.id}')" title="Copy">${spo.id}</span> <span class="badge bg-danger shadow-sm"><i class="bi bi-robot"></i> ${spo.account_name || spo.nickName || 'N/A'}</span></div>
            <div class="text-end fw-bold text-secondary" style="font-size: 0.75rem;"><i class="bi bi-calendar-event"></i> Tạo lúc: ${cTimeStr}</div>
        </div>
        <div class="col-sm-3 border-end border-danger border-opacity-25 px-2">
            <div class="text-danger fw-bold"><i class="bi bi-credit-card"></i> ${spo.payment_method_name||'N/A'}</div>
            <div class="mt-1">${sb}</div>
            <div class="text-muted mt-1 fw-semibold d-flex align-items-center gap-1"><i class="bi bi-clock"></i> T.gian thanh toán: ${paymentCountdownHtml}</div>
            ${archiveHtml}
        </div>
        <div class="col-sm-4 text-center border-end border-danger border-opacity-25 px-2">
            <div class="text-danger fw-bold mb-1">Giá: ${fPrice} <span class="text-secondary fw-normal">${spo.currencyId||'?'}/${spo.tokenId||'?'}</span></div>
            <div class="text-muted" style="font-size: 0.8rem;">(Giá Khớp)</div>
        </div>
        <div class="col-sm-3 text-center border-end border-danger border-opacity-25 px-2">
            <div class="text-muted mb-1 fw-bold">Tổng Nhận</div>
            <div class="border border-danger border-opacity-25 rounded p-1 bg-white shadow-sm">
                <div>Số tiền: <b class="text-danger">${fAmount} ${spo.currencyId||'?'}</b></div>
                <div>Số lượng: <b class="text-success">${usdt} ${spo.tokenId||'USDT'}</b></div>
                ${diffUHtml}
            </div>
        </div>
        <div class="col-sm-2 px-2 text-center d-flex align-items-center justify-content-center">
            ${confirmedBadge}
        </div>
    </div>`;
    return '<div class="border-top border-danger border-opacity-50">' + bodyHtml + '</div>';
}

function generateOrderRowHtml(po, cfg, isArchiving, isArchiveView = false) {
    const fPrice = parseFloat(po.price || 0).toLocaleString('en-US'); const fAmount = parseFloat(po.amount || 0).toLocaleString('en-US'); const usdt = parseFloat(po.current_usdt || po.quantity || 0).toFixed(2);
    
    // --- Lấy và format thời gian tạo đơn ---
    let cTimeStr = '--:--';
    if(po.createDate || po.create_time) {
        let d = new Date(parseInt(po.createDate || po.create_time));
        cTimeStr = `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}:${d.getSeconds().toString().padStart(2,'0')} ${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')}`;
    }

    let paymentCountdownHtml = '<span class="text-danger fw-bold ms-1">N/A</span>';
    if(po.transferLastSeconds !== undefined && po.transferLastSeconds !== null) {
        const expireTime = Date.now() + (parseInt(po.transferLastSeconds) * 1000);
        const m = Math.floor(po.transferLastSeconds / 60).toString().padStart(2, '0');
        const s = (po.transferLastSeconds % 60).toString().padStart(2, '0');
        paymentCountdownHtml = `<span class="text-danger fw-bold ms-1 payment-countdown" data-expire="${expireTime}">${m}:${s}</span>`;
    }

    let st = String(po.status); 
    let sbText = "Không rõ", sbColor = "bg-secondary";
    if(st === '5') { sbText = "Chờ Web3"; sbColor = "bg-info text-dark"; }
    else if(st === '10') { sbText = "Chờ thanh toán"; sbColor = "bg-warning text-dark"; }
    else if(st === '20') { sbText = "Chờ mở khóa"; sbColor = "bg-primary"; }
    else if(st === '30') { sbText = "Đang khiếu nại"; sbColor = "bg-danger"; }
    else if(st === '40') { sbText = "Đã hủy (User)"; sbColor = "bg-dark"; }
    else if(st === '50') { sbText = "Đã hoàn thành"; sbColor = "bg-success"; }
    else if(st === '60') { sbText = "Đang thanh toán"; sbColor = "bg-info text-dark"; }
    else if(st === '70') { sbText = "Lỗi thanh toán"; sbColor = "bg-danger"; }
    else if(st === '80') { sbText = "Đã hủy (Ngoại lệ)"; sbColor = "bg-dark"; }
    else if(st === '90') { sbText = "Chờ người mua chọn Coin"; sbColor = "bg-secondary"; }
    else if(st === '100') { sbText = "Đang phản đối"; sbColor = "bg-danger"; }
    else if(st === '110') { sbText = "Chờ người dùng phản đối"; sbColor = "bg-warning text-dark"; }
    let sb = `<span class="badge ${sbColor} shadow-sm">Trạng thái: ${st} - ${sbText}</span>`;

    let archiveHtml = '';
    if (isArchiving) {
        let isSellOrder = String(po.side) === '1';
        let startTime = isSellOrder ? (globalArchivingSellOrders[po.id]?.archiveStartTime || Date.now()) : (globalArchivingOrders[po.id]?.archiveStartTime || Date.now());
        archiveHtml = `<div class="text-danger mt-2 fw-bold d-flex flex-column gap-1" style="font-size: 0.85rem;"><div class="d-flex align-items-center gap-1"><i class="bi bi-clock-history"></i> Lưu trữ sau: <span class="archive-countdown ms-1 bg-danger text-white px-2 py-0 rounded shadow-sm" data-start="${startTime}">--:--</span></div></div>`;
    }

    let confirmedBadge = ''; let linkedAdHtml = ''; let sellOrdersHtml = '';
    
    if (String(po.side) === '1') { 
        if (globalConfirmedOrders[po.id]) { confirmedBadge = `<div class="d-flex align-items-center justify-content-end gap-1 w-100"><div class="badge bg-success text-white border border-success flex-grow-1 py-1 shadow-sm" style="font-size: 0.85rem;"><i class="bi bi-check-circle-fill"></i> Đã Xác Nhận</div><button class="btn btn-sm btn-outline-danger shadow-sm px-2 py-0" title="Gỡ Xác Nhận" onclick="unconfirmOrder('${po.id}')"><i class="bi bi-x-lg"></i></button></div>`; } 
        else { confirmedBadge = `<button class="btn btn-sm btn-primary w-100 py-1 shadow-sm fw-bold" style="font-size: 0.85rem;" onclick="confirmOrder('${po.id}')"><i class="bi bi-check-circle me-1"></i> Xác Nhận</button>`; }
    } else {
        let allSpoForThisBuy = [];
        if (globalLinkedSellOrders[po.id]) allSpoForThisBuy.push(...globalLinkedSellOrders[po.id]);
        Object.values(globalArchivingSellOrders).forEach(spo => { if (spo.linked_buy_order_id === po.id) allSpoForThisBuy.push(spo); });
        
        let uniqueSpoMap = {}; allSpoForThisBuy.forEach(spo => { uniqueSpoMap[spo.id] = spo; });
        Object.values(uniqueSpoMap).forEach(spo => { sellOrdersHtml += generateSellOrderHtml(spo, !!globalArchivingSellOrders[spo.id], false); });

        if (globalConfirmedOrders[po.id]) {
            let sellAdBtn = '';
            if (globalLinkedSellAds[po.id]) {
                let sAd = globalLinkedSellAds[po.id]; let group = document.getElementById('groupSelect').value; let adId = sAd.itemId || sAd.id || 'N/A'; let account = sAd.account || sAd.account_email || 'N/A';
                let adQty = parseFloat(sAd.quantity || sAd.lastQuantity || 0); let buyQty = parseFloat(po.current_usdt || po.quantity || 0);
                let diffU = (buyQty - adQty).toFixed(2); let diffHtml = diffU >= 0 ? `<span class="text-success fw-bold">+${diffU}</span>` : `<span class="text-danger fw-bold">${diffU}</span>`;

                let switchAutoUpdate = `<div class="form-check form-switch m-0 d-flex align-items-center gap-1"><input class="form-check-input m-0 border-warning" type="checkbox" id="autoUpdate_${adId}" ${isAutoUpdateAd(adId)?'checked':''} onchange="toggleAutoUpdateAd('${adId}', this.checked)"><label class="form-check-label text-warning fw-bold mb-0" style="font-size: 0.75rem; cursor:pointer;" for="autoUpdate_${adId}">Auto Giá</label></div>`;
                
                let rankHtml = ''; let currentAdPrice = parseFloat(sAd.price || 0); let expectedPrice = parseFloat(po.expected_sell_price || cfg.ref_price || 0);
                window.adCutLevels = window.adCutLevels || {}; let savedCutLevel = window.adCutLevels[adId] || 0;
                let cutProfitBadge = savedCutLevel > 0 ? `<span class="badge bg-warning text-dark ms-2 border border-warning shadow-sm" style="font-size: 0.7rem;"><i class="bi bi-scissors"></i> [Cắt lãi ${savedCutLevel}]</span>` : '';
                
                if (currentAdPrice > 0 && expectedPrice > 0 && Math.abs(currentAdPrice - expectedPrice) < 0.000001) {
                    let rRank = po.raw_rank !== undefined ? po.raw_rank : '--'; let fRank = po.filtered_rank !== undefined ? po.filtered_rank : '--';
                    rankHtml = `<div class="text-primary fw-bold mt-1" style="font-size: 0.75rem;"><i class="bi bi-bar-chart-fill"></i> (Top raw: ${rRank} | Filtered: ${fRank})</div>`;
                }
            
                linkedAdHtml = `
                <div class="bg-warning bg-opacity-10 border-top border-bottom mt-0 pt-2 pb-2 px-2" style="font-size: 0.85rem;">
                    <div class="d-flex justify-content-between align-items-center mb-2 border-bottom border-warning pb-1">
                        <div class="fw-bold text-danger d-flex align-items-center gap-1"><i class="bi bi-arrow-return-right"></i> QC BÁN ĐANG CHẠY: <span class="user-select-all bg-white px-2 py-0 border rounded shadow-sm">${adId}</span></div>
                        <div class="d-flex gap-2 align-items-center">${switchAutoUpdate}<button class="btn btn-sm btn-outline-success fw-bold shadow-sm py-0 px-2" style="font-size: 0.75rem;" onclick="showAdDetails('${group}', '${account}', '${adId}')"><i class="bi bi-eye"></i> QC</button><button class="btn btn-sm btn-outline-danger fw-bold shadow-sm py-0 px-2" style="font-size: 0.75rem;" onclick="triggerCancelAd('${group}', '${account}', '${adId}', true)"><i class="bi bi-x-circle"></i> Xóa</button></div>
                    </div>
                    <div class="row align-items-center g-2">
                        <div class="col-sm-3 border-end border-warning text-start">
                            <div class="fw-bold text-primary mb-1"><i class="bi bi-robot me-1"></i> ${account}</div>
                            <div class="text-danger fw-bold"><i class="bi bi-credit-card me-1"></i> ${po.payment_method_name||'N/A'}</div>
                        </div>
                        <div class="col-sm-3 text-sm-center border-end border-warning">
                            <div class="text-muted fw-bold mb-1">Giá & Giới hạn</div>
                            <div class="fw-bold text-dark">Giá Bán: <span class="text-danger">${currentAdPrice.toLocaleString('en-US')}</span>${cutProfitBadge}</div>
                            <div class="text-muted" style="font-size: 0.75rem;">Limit: ${Number(sAd.minAmount||0).toLocaleString('en-US')} - ${Number(sAd.maxAmount||0).toLocaleString('en-US')}</div>
                            ${rankHtml}
                        </div>
                        <div class="col-sm-4 text-sm-center border-end border-warning">
                            <div class="text-muted fw-bold mb-1">Số dư USDT</div>
                            <div class="fw-bold text-dark" style="font-size: 0.8rem;">Khả dụng: <span class="text-success">${parseFloat(sAd.lastQuantity||0)} USDT</span> <span class="text-danger fw-semibold" style="font-size: 0.75rem;">(Khóa: ${parseFloat(sAd.frozenQuantity||0)})</span></div>
                            <div class="text-muted" style="font-size: 0.75rem;">(Lãi tạm tính: ${diffHtml} USDT)</div>
                        </div>
                    </div>
                </div>`;
            } else { sellAdBtn = `<button class="btn btn-sm btn-warning w-100 mt-1 py-1 shadow-sm fw-bold text-dark" style="font-size: 0.85rem;" onclick="triggerCreateSellAd('${po.id}', '${po.account_name||''}')"><i class="bi bi-plus-circle me-1"></i> Tạo QC Bán (Xả)</button>`; }
            confirmedBadge = `<div class="d-flex align-items-center justify-content-end gap-1 w-100"><div class="badge bg-success text-white border border-success flex-grow-1 py-1 shadow-sm" style="font-size: 0.85rem;"><i class="bi bi-check-circle-fill"></i> Đã Xác Nhận</div><button class="btn btn-sm btn-outline-danger shadow-sm px-2 py-0" title="Gỡ Xác Nhận" onclick="unconfirmOrder('${po.id}')"><i class="bi bi-x-lg"></i></button></div>${sellAdBtn}`;
        } else { confirmedBadge = `<button class="btn btn-sm btn-primary w-100 py-1 shadow-sm fw-bold" style="font-size: 0.85rem;" onclick="confirmOrder('${po.id}')"><i class="bi bi-check-circle me-1"></i> Xác Nhận</button>`; }
    }

    let headerHtml = ''; let bodyHtml = '';
    if (String(po.side) === '0') {
        headerHtml = `<div class="bg-warning bg-opacity-25 text-dark px-2 py-1 fw-bold border-bottom border-warning d-flex justify-content-between align-items-center" style="font-size: 0.85rem;"><div class="d-flex align-items-center gap-2"><i class="bi bi-bag-check-fill text-success"></i> ĐƠN MUA HÀNG <span class="copy-id bg-white px-2 py-0 border rounded shadow-sm text-primary user-select-all" onclick="copyAdId('${po.id}')" title="Copy">${po.id}</span> <span class="badge bg-success shadow-sm"><i class="bi bi-robot"></i> ${po.account_name || po.nickName || 'N/A'}</span></div><div class="text-end fw-bold text-secondary" style="font-size: 0.75rem;"><i class="bi bi-calendar-event"></i> Tạo lúc: ${cTimeStr}</div></div>`;
        bodyHtml = `<div class="row align-items-center g-2 p-2 m-0" style="font-size: 0.85rem;">
            <div class="col-sm-3 border-end border-light px-2"><div class="text-danger fw-bold"><i class="bi bi-credit-card"></i> ${po.payment_method_name}</div><div class="mt-1">${sb}</div><div class="text-muted mt-1 fw-semibold d-flex align-items-center gap-1"><i class="bi bi-clock"></i> T.gian thanh toán: ${paymentCountdownHtml}</div>${archiveHtml}</div>
            <div class="col-sm-4 text-center border-end border-light px-2"><div class="text-success fw-bold mb-1">Giá: ${fPrice} <span class="text-secondary fw-normal">${cfg.fiat||'?'}/${cfg.coin||'USDT'}</span></div></div>
            <div class="col-sm-3 text-center border-end border-light px-2"><div class="text-muted mb-1 fw-bold">Số Tiền Giao Dịch</div><div class="border rounded p-1 bg-light shadow-sm"><div>Số tiền: <b class="text-danger">${fAmount} ${cfg.fiat||'?'}</b></div><div>Số lượng: <b class="text-success">${usdt} ${cfg.coin||'USDT'}</b></div></div></div>
            <div class="col-sm-2 px-2 text-center d-flex flex-column align-items-center justify-content-center gap-1">${confirmedBadge}</div>
        </div>`; 
    } else {
        headerHtml = `<div class="bg-danger bg-opacity-25 text-dark px-2 py-1 fw-bold border-bottom border-danger d-flex justify-content-between align-items-center" style="font-size: 0.85rem;"><div class="d-flex align-items-center gap-2"><i class="bi bi-bag-dash-fill text-danger"></i> ĐƠN BÁN HÀNG <span class="copy-id bg-white px-2 py-0 border rounded shadow-sm text-primary user-select-all" onclick="copyAdId('${po.id}')" title="Copy">${po.id}</span> <span class="badge bg-danger shadow-sm"><i class="bi bi-robot"></i> ${po.account_name || po.nickName || 'N/A'}</span></div><div class="text-end fw-bold text-secondary" style="font-size: 0.75rem;"><i class="bi bi-calendar-event"></i> Tạo lúc: ${cTimeStr}</div></div>`;
        bodyHtml = `<div class="row align-items-center g-2 p-2 m-0" style="font-size: 0.85rem;">
            <div class="col-sm-3 border-end border-light px-2"><div class="text-danger fw-bold"><i class="bi bi-credit-card"></i> ${po.payment_method_name}</div><div class="mt-1">${sb}</div><div class="text-muted mt-1 fw-semibold d-flex align-items-center gap-1"><i class="bi bi-clock"></i> T.gian thanh toán: ${paymentCountdownHtml}</div>${archiveHtml}</div>
            <div class="col-sm-4 text-center border-end border-light px-2"><div class="text-danger fw-bold mb-1">Giá: ${fPrice} <span class="text-secondary fw-normal">${cfg.fiat||'?'}/${cfg.coin||'USDT'}</span></div></div>
            <div class="col-sm-3 text-center border-end border-light px-2"><div class="text-muted mb-1 fw-bold">Số Tiền Giao Dịch</div><div class="border rounded p-1 bg-light shadow-sm"><div>Số tiền: <b class="text-danger">${fAmount} ${cfg.fiat||'?'}</b></div><div>Số lượng: <b class="text-success">${usdt} ${cfg.coin||'USDT'}</b></div></div></div>
            <div class="col-sm-2 px-2 text-center d-flex flex-column align-items-center justify-content-center gap-1">${confirmedBadge}</div>
        </div>`;
    }

    return `<div class="list-group-item ${isArchiving ? "archiving-list-item" : "pending-list-item"} p-0 mb-3 border rounded shadow-sm overflow-hidden" style="border-width: 2px !important; border-color: ${isArchiving?'#ffc107':'#dee2e6'} !important;">${headerHtml}${bodyHtml}${linkedAdHtml}${sellOrdersHtml}</div>`;
}

function generateAdRowHtml(ad, group, cfg = {}) {
    const pPrice = Number(ad.price || 0); const pMin = Number(ad.minAmount || 0); const pMax = Number(ad.maxAmount || 0);
    const minUsdt = pPrice > 0 ? (pMin / pPrice).toLocaleString('en-US', {maximumFractionDigits: 2}) : 0;
    const maxUsdt = pPrice > 0 ? (pMax / pPrice).toLocaleString('en-US', {maximumFractionDigits: 2}) : 0;
    const pAvail = Number(ad.lastQuantity || 0); const pFrozen = Number(ad.frozenQuantity || 0);
    const fiat = ad.currencyId || cfg.fiat || '?'; const coin = ad.tokenId || cfg.coin || '?';
    const isBuy = String(ad.side) === '0';
    const sideBadge = isBuy ? '<span class="badge bg-success shadow-sm">MUA</span>' : '<span class="badge bg-danger shadow-sm">BÁN</span>';
    const priceText = isBuy ? 'Giá Mua' : 'Giá Bán'; const priceColor = isBuy ? 'text-success' : 'text-danger';
    const ptttStr = ad.mapped_payments_str || 'N/A';

    const tp = ad.tradingPreferenceSet || {}; let tpBadges = [];
    if (String(tp.hasUnPostAd) === "1") tpBadges.push('<span class="badge bg-warning text-dark border border-warning shadow-sm py-1 px-2" style="font-size: 0.85rem; font-weight: 500;"><i class="bi bi-exclamation-triangle"></i> Có đơn chưa thanh toán</span>');
    if (String(tp.hasRegisterTime) === "1") tpBadges.push(`<span class="badge bg-light text-dark border shadow-sm py-1 px-2" style="font-size: 0.85rem; font-weight: 500;"><i class="bi bi-calendar-check"></i> Đăng ký &ge; ${tp.registerTimeThreshold||0} ngày</span>`);
    if (String(tp.hasOrderFinishNumberDay30) === "1") tpBadges.push(`<span class="badge bg-light text-dark border shadow-sm py-1 px-2" style="font-size: 0.85rem; font-weight: 500;"><i class="bi bi-list-check"></i> Đơn (30d) &ge; ${tp.orderFinishNumberDay30||0}</span>`);
    if (String(tp.hasCompleteRateDay30) === "1") tpBadges.push(`<span class="badge bg-light text-dark border shadow-sm py-1 px-2" style="font-size: 0.85rem; font-weight: 500;"><i class="bi bi-percent"></i> Tỷ lệ (30d) &ge; ${tp.completeRateDay30||0}%</span>`);
    const tpWrap = tpBadges.length > 0 ? `<div class="mt-3 pt-3 border-top border-light d-flex flex-wrap gap-2 align-items-center"><span class="text-muted fw-bold"><i class="bi bi-shield-check"></i> Điều kiện:</span> ${tpBadges.join('')}</div>` : '';

    return `
    <div class="list-group-item ad-list-item py-3 px-3 shadow-sm mb-3 rounded border bg-white" style="font-size: 0.85rem;">
        <div class="row align-items-center g-3">
            <div class="col-sm-3 border-end border-light">
                <div class="fw-bold text-primary mb-2"><i class="bi bi-robot me-1"></i>${ad.account_email || 'Unknown'}</div>
                <div class="d-flex align-items-center gap-1 mb-2 text-muted" style="font-size: 0.8rem; cursor: pointer;" onclick="copyAdId('${ad.id}')" title="Click Copy"><span class="fw-bold">ID:</span> <span class="user-select-all bg-light px-2 py-0 border rounded">${ad.id}</span></div>
                <div class="text-danger fw-bold mt-1"><i class="bi bi-credit-card me-1"></i>${ptttStr}</div>
            </div>
            <div class="col-sm-3 text-sm-center border-end border-light">
                <div class="text-muted mb-2 fw-bold">Loại QC: ${sideBadge}</div>
                <div class="fw-bold ${priceColor}">${priceText}: ${pPrice.toLocaleString('en-US')} <span class="text-secondary fw-normal">${fiat}/${coin}</span></div>
            </div>
            <div class="col-sm-4 text-sm-center border-end border-light">
                <div class="fw-semibold text-dark mb-2">Giới hạn: ${pMin.toLocaleString('en-US')} - ${pMax.toLocaleString('en-US')} ${fiat}<br><span class="text-secondary opacity-75 fw-normal">(${minUsdt} - ${maxUsdt} USDT)</span></div>
                <div class="d-inline-block px-3 py-1 bg-light border rounded shadow-sm text-dark">Khả dụng: <b class="text-success">${pAvail.toLocaleString('en-US')} USDT</b> <span class="text-danger fw-semibold" style="font-size: 0.8rem;">(Khóa: ${pFrozen})</span></div>
            </div>
            <div class="col-sm-2 text-sm-end text-center">
                <div class="d-flex flex-sm-column flex-row justify-content-center justify-content-sm-end gap-2">
                    <button class="btn btn-sm btn-success fw-bold shadow-sm" style="font-size: 0.85rem;" onclick="showAdDetails('${group}', '${ad.account_email}', '${ad.id}')"><i class="bi bi-eye"></i> Xem QC</button>
                    <button class="btn btn-sm btn-outline-danger fw-bold shadow-sm" style="font-size: 0.85rem;" onclick="triggerCancelAd('${group}', '${ad.account_email}', '${ad.id}')"><i class="bi bi-x-circle"></i> Xóa QC</button>
                </div>
                <div class="form-check form-switch mt-3 d-flex justify-content-sm-end justify-content-center align-items-center gap-1">
                    <input class="form-check-input m-0 border-primary shadow-sm" type="checkbox" id="autoUpdate_${ad.id}" ${isAutoUpdateAd(ad.id)?'checked':''} onchange="toggleAutoUpdateAd('${ad.id}', this.checked)">
                    <label class="form-check-label text-primary fw-bold mb-0" style="font-size: 0.8rem; cursor:pointer;" for="autoUpdate_${ad.id}">Auto Giá</label>
                </div>
            </div>
        </div>
        ${tpWrap}
    </div>`;
}

function renderDashboardUI() {
    const content = document.getElementById('dashboardAdsContent'); const group = document.getElementById('groupSelect').value;
    if(latestConfigs.length === 0) { content.innerHTML = '<div class="text-warning small fst-italic">Chưa có cấu hình.</div>'; content.style.display = 'block'; return; }
    
    let autoSellConfig = JSON.parse(localStorage.getItem('autoCreateSellAdConfig') || '{"enabled":false}');
    let autoStopAdsConfig = JSON.parse(localStorage.getItem('autoStopAdsConfig') || '{"perConfigLimit":false, "xValue":3, "globalLimit":false, "yValue":10, "autoResume":false}');
    
    let reduceConfig = getAutoReduceConfig(); let levelsHtml = '';
    for(let i = 0; i < 3; i++) {
        let display = (i < reduceConfig.levelsCount) ? 'block' : 'none'; let lvl = reduceConfig.levels[i];
        levelsHtml += `<div class="mt-2 text-dark fw-semibold d-flex align-items-center gap-1" id="reduceLevelRow_${i}" style="font-size: 0.85rem; display: ${display};"><span class="badge ${i===0 ? 'bg-secondary' : i===1 ? 'bg-warning text-dark' : 'bg-danger'}">Mốc ${i+1}</span> Sau <input type="number" class="form-control form-control-sm text-center fw-bold text-danger border-danger px-1 py-0" style="width: 45px;" value="${lvl.minutes}" oninput="updateAutoReduceLevel(${i}, 'min', this.value)"> phút <i class="bi bi-arrow-right-short text-muted"></i> giữ <input type="number" class="form-control form-control-sm text-center fw-bold text-success border-success px-1 py-0" style="width: 45px;" value="${lvl.percent}" oninput="updateAutoReduceLevel(${i}, 'pct', this.value)"> % lãi</div>`;
    }
    
    // Thêm Input Lãi tối thiểu
    let minProfitVal = reduceConfig.minProfit !== undefined ? reduceConfig.minProfit : 0.1;
    let minProfitHtml = `<div class="mt-3 pt-2 border-top border-warning border-opacity-50 d-flex justify-content-between align-items-center"><label class="fw-bold text-dark" style="font-size: 0.85rem;"><i class="bi bi-shield-check text-success"></i> Chặn lỗ (Lãi Min):</label><div class="d-flex align-items-center gap-1"><input type="number" step="0.01" class="form-control form-control-sm text-center fw-bold text-primary border-primary shadow-sm px-1 py-0" style="width: 60px;" value="${minProfitVal}" oninput="updateAutoReduceMinProfit(this.value)"><span class="fw-bold text-muted" style="font-size: 0.8rem;">USDT</span></div></div>`;
    
    let html = `<div class="card mb-3 shadow-sm border-info bg-light">
        <div class="card-body py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
            <div class="d-flex flex-wrap align-items-center gap-3">
                <div class="form-check form-switch m-0 d-flex align-items-center gap-1 border-end border-secondary pe-2"><input class="form-check-input m-0 border-warning" type="checkbox" id="autoCreateSellSwitch" ${autoSellConfig.enabled ? 'checked' : ''} onchange="toggleAutoCreateSellAd(this.checked)"><label class="form-check-label fw-bold text-dark" for="autoCreateSellSwitch" style="cursor: pointer; font-size: 0.8rem;">Auto tạo QC Bán</label></div>
                <div class="dropdown border-end border-secondary pe-2"><button class="btn btn-sm btn-danger dropdown-toggle fw-bold shadow-sm" style="font-size: 0.8rem;" type="button" data-bs-toggle="dropdown"><i class="bi bi-x-circle-fill"></i> Tắt QC</button>
                    <ul class="dropdown-menu shadow"><li><a class="dropdown-item fw-bold text-success" href="#" onclick="turnOffAds('buy')"><i class="bi bi-cart-x-fill me-2"></i> Tắt QC MUA</a></li><li><a class="dropdown-item fw-bold text-danger" href="#" onclick="turnOffAds('sell')"><i class="bi bi-tags-fill me-2"></i> Tắt QC BÁN</a></li><li><a class="dropdown-item fw-bold text-dark" href="#" onclick="turnOffAds('all')"><i class="bi bi-x-octagon-fill me-2"></i> Tắt TẤT CẢ</a></li></ul>
                </div>
                <div class="dropdown border-end border-secondary pe-2"><button class="btn btn-sm btn-outline-danger dropdown-toggle fw-bold shadow-sm" style="font-size: 0.8rem;" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside"><i class="bi bi-shield-lock-fill"></i> Chống Quá Tải</button>
                    <ul class="dropdown-menu shadow p-3 border-danger" style="width: 350px;">
                        <li><div class="form-check form-switch m-0 d-flex align-items-center gap-2"><input class="form-check-input fs-5 m-0 border-danger" type="checkbox" id="autoStopConfigSwitch" ${autoStopAdsConfig.perConfigLimit ? 'checked' : ''} onchange="toggleAutoStopConfig(this.checked)"><label class="form-check-label fw-bold text-dark" for="autoStopConfigSwitch" style="cursor: pointer; font-size: 0.9rem;">Tắt QC Mua của Cấu hình đó nếu...</label></div><div class="d-flex align-items-center gap-2 mt-2 ms-5"><input type="number" class="form-control form-control-sm text-center fw-bold text-danger border-danger shadow-sm" style="width: 60px;" value="${autoStopAdsConfig.xValue}" oninput="updateAutoStopX(this.value)"><span class="text-muted fw-bold" style="font-size: 0.85rem;">đơn pending</span></div></li><li><hr class="dropdown-divider my-3"></li>
                        <li><div class="form-check form-switch m-0 d-flex align-items-center gap-2"><input class="form-check-input fs-5 m-0 border-danger" type="checkbox" id="autoStopGlobalSwitch" ${autoStopAdsConfig.globalLimit ? 'checked' : ''} onchange="toggleAutoStopGlobal(this.checked)"><label class="form-check-label fw-bold text-dark" for="autoStopGlobalSwitch" style="cursor: pointer; font-size: 0.9rem;">Tắt TOÀN BỘ QC Mua nếu Tổng đạt...</label></div><div class="d-flex align-items-center gap-2 mt-2 ms-5"><input type="number" class="form-control form-control-sm text-center fw-bold text-danger border-danger shadow-sm" style="width: 60px;" value="${autoStopAdsConfig.yValue}" oninput="updateAutoStopY(this.value)"><span class="text-muted fw-bold" style="font-size: 0.85rem;">đơn pending</span></div></li><li><hr class="dropdown-divider my-3"></li>
                        <li><div class="form-check form-switch m-0 d-flex align-items-center gap-2"><input class="form-check-input fs-5 m-0 border-success" type="checkbox" id="autoResumeSwitch" ${autoStopAdsConfig.autoResume ? 'checked' : ''} onchange="toggleAutoResume(this.checked)"><label class="form-check-label fw-bold text-dark" for="autoResumeSwitch" style="cursor: pointer; font-size: 0.9rem;">Tự động TẠO LẠI QC Mua khi hết tải</label></div></li>
                    </ul>
                </div>
                <div class="dropdown border-end border-secondary pe-2"><button class="btn btn-sm btn-outline-warning dropdown-toggle fw-bold text-dark shadow-sm" style="font-size: 0.8rem;" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside"><i class="bi bi-scissors"></i> Cắt Lãi (Đa cấp)</button>
                    <ul class="dropdown-menu shadow p-3 border-warning" style="width: 360px;">
                        <li><div class="form-check form-switch m-0 d-flex align-items-center gap-2 mb-2 border-bottom pb-2"><input class="form-check-input fs-5 m-0 border-warning" type="checkbox" id="autoReduceProfitSwitch" ${reduceConfig.enabled ? 'checked' : ''} onchange="toggleAutoReduceProfit(this.checked)"><label class="form-check-label fw-bold text-dark" for="autoReduceProfitSwitch" style="cursor: pointer; font-size: 0.9rem;">Bật tự động giảm giá bán (cắt lãi)</label></div><div class="mt-1 d-flex align-items-center"><label class="fw-bold text-dark" style="font-size: 0.85rem;">Số mốc giảm:</label><select class="form-select form-select-sm d-inline-block w-auto ms-2 fw-bold border-secondary shadow-sm" onchange="updateAutoReduceLevelsCount(this.value)"><option value="1" ${reduceConfig.levelsCount === 1 ? 'selected' : ''}>1 Mốc</option><option value="2" ${reduceConfig.levelsCount === 2 ? 'selected' : ''}>2 Mốc</option><option value="3" ${reduceConfig.levelsCount === 3 ? 'selected' : ''}>3 Mốc</option></select></div>${levelsHtml}${minProfitHtml}</li>
                    </ul>
                </div>
                <div>
                    <button class="btn btn-sm btn-outline-info fw-bold shadow-sm" onclick="openScheduleModal()"><i class="bi bi-clock-history"></i> Giờ Làm Việc</button>
                </div>
            </div>
        </div>
    </div>`;

    const allPendingOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
    let validGlobalPendingBuyOrders = allPendingOrders.filter(po => String(po.side) === '0' && !['40','80','50'].includes(String(po.status)));
    let isGlobalOverloaded = autoStopAdsConfig.globalLimit && validGlobalPendingBuyOrders.length >= autoStopAdsConfig.yValue;

    let matchedAdIds = new Set(); let matchedOrderIds = new Set();
    
    latestConfigs.forEach(cfg => {
        let matchedAds = globalAllAds.filter(ad => ad.status == 10 && String(ad.side) === '0' && (ad.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && (ad.mapped_payments_str ? ad.mapped_payments_str.split(',').some(p => cfg.payments_active.includes(p.trim())) : true));
        let matchedPending = allPendingOrders.filter(po => String(po.side) === '0' && (po.currencyId || '').toUpperCase() === cfg.fiat.toUpperCase() && cfg.payments_active.includes(po.payment_method_name));
        let paymentsHtml = cfg.payments_active.map(p => '<span class="badge payment-badge rounded-pill shadow-sm mb-1">' + p + '</span>').join(' '); const rawPtttStr = cfg.payments_active.join(',');
        let marketPrice = cfg.ref_price_str || 'N/A';
        let marginVal = parseFloat(cfg.margin || 0); let offsetStr = cfg.offset_str || "";
        let marginHtml = (marginVal > 0 && offsetStr !== "") ? `<span class="text-warning ms-1 fw-bold" style="font-size: 0.85rem;">(${offsetStr})</span>` : '';

        let validMatchedPendingBuy = matchedPending.filter(po => !['40','80','50'].includes(String(po.status)));
        let isConfigOverloaded = autoStopAdsConfig.perConfigLimit && validMatchedPendingBuy.length >= autoStopAdsConfig.xValue;

        let createAdBtnHtml = '';
        if (isGlobalOverloaded) createAdBtnHtml = `<button class="btn btn-sm btn-secondary fw-bold shadow-sm" disabled><i class="bi bi-rocket-takeoff"></i> Tạo QC Mua</button><div class="text-danger text-center fw-bold mt-1" style="font-size: 0.75rem; line-height: 1.2;"><i class="bi bi-shield-lock-fill"></i> Đang khóa:<br>Quá tải toàn cục</div>`;
        else if (isConfigOverloaded) createAdBtnHtml = `<button class="btn btn-sm btn-secondary fw-bold shadow-sm" disabled><i class="bi bi-rocket-takeoff"></i> Tạo QC Mua</button><div class="text-danger text-center fw-bold mt-1" style="font-size: 0.75rem; line-height: 1.2;"><i class="bi bi-shield-lock-fill"></i> Đang khóa:<br>Đạt giới hạn đơn</div>`;
        else createAdBtnHtml = `<button class="btn btn-sm btn-primary fw-bold shadow-sm" onclick="triggerCreateAd('${cfg.fiat}', '${rawPtttStr}')"><i class="bi bi-rocket-takeoff"></i> Tạo QC Mua</button>`;

        matchedAds.forEach(ad => matchedAdIds.add(String(ad.id)));
        matchedPending.forEach(po => { 
            matchedOrderIds.add(String(po.id)); 
            if(globalLinkedSellOrders[po.id]) globalLinkedSellOrders[po.id].forEach(spo => matchedOrderIds.add(String(spo.id))); 
            Object.values(globalArchivingSellOrders).forEach(spo => { if (spo.linked_buy_order_id === po.id) matchedOrderIds.add(String(spo.id)); });
            if(globalLinkedSellAds[po.id]) matchedAdIds.add(String(globalLinkedSellAds[po.id].itemId || globalLinkedSellAds[po.id].id)); 
        });

        // === Cột trái: PTTT → Giá Thị Trường (sát PTTT) → Nút Tạo QC + Cấu hình Limit ===
        html += `<div class="card market-card mb-4 border border-light shadow-sm"><div class="row g-0 h-100"><div class="col-lg-2 col-md-3 market-left p-3 border-end bg-light"><div class="text-primary fw-bold fs-5 mb-2">${cfg.fiat}/${cfg.coin||'USDT'}</div><div class="mb-2">${paymentsHtml}</div><div class="text-muted fw-semibold mt-1" style="font-size: 0.85rem;">Giá Thị Trường</div><div class="fw-bold text-success fs-5 mb-2">${marketPrice}${marginHtml}</div><div class="d-grid gap-2">${createAdBtnHtml}<button class="btn btn-sm btn-outline-secondary fw-bold shadow-sm mt-1" onclick="openAdConfig('${cfg.fiat}', '${rawPtttStr}', '${cfg.ref_price}')"><i class="bi bi-gear-fill"></i> Cấu hình Limit</button></div></div><div class="col-lg-10 col-md-9 market-right h-100 bg-white">`;

        if(matchedAds.length > 0) { html += '<div class="p-3 bg-white">'; matchedAds.forEach(ad => { html += generateAdRowHtml(ad, group, cfg); }); html += '</div>'; } 
        else { html += '<div class="p-4 text-center text-muted fst-italic">Chưa có QC Online khớp.</div>'; }

        if(matchedPending.length > 0) { html += '<div class="bg-light text-dark px-3 py-2 fw-bold border-top border-bottom shadow-sm" style="font-size: 0.85rem;"><i class="bi bi-list-check"></i> ĐƠN HÀNG PENDING MỚI NHẤT</div><div class="p-3 bg-white">'; matchedPending.forEach(po => { html += generateOrderRowHtml(po, cfg, !!(globalArchivingOrders[po.id] || globalArchivedOrders[po.id])); }); html += '</div>'; }
        html += '</div></div></div></div>';
    }); 

    const allSellOrders = [...Object.values(globalActiveSellOrders), ...Object.values(globalArchivingSellOrders)];
    let orphanAds = globalAllAds.filter(ad => ad.status == 10 && !matchedAdIds.has(String(ad.id)));
    let allCombinedOrders = [...allPendingOrders, ...allSellOrders];
    let orphanOrders = allCombinedOrders.filter(o => !matchedOrderIds.has(String(o.id)));

    html += '<div class="card market-card mb-4 border border-secondary shadow-sm" style="border-style: dashed !important;"><div class="card-header bg-secondary text-white fw-bold"><i class="bi bi-question-circle"></i> ĐƠN & QC KHÔNG KHỚP CẤU HÌNH (Lạc trôi)</div>';
    if (orphanAds.length === 0 && orphanOrders.length === 0) { html += '<div class="p-4 text-center text-muted fst-italic">Mọi thứ đều sạch sẽ, không có đơn hay QC nào đi lạc!</div>'; } 
    else {
        if(orphanAds.length > 0) { html += '<div class="p-3 bg-light">'; orphanAds.forEach(ad => { html += generateAdRowHtml(ad, group, {}); }); html += '</div>'; }
        if(orphanOrders.length > 0) { html += '<div class="p-3 border-top border-secondary">'; orphanOrders.forEach(po => { html += generateOrderRowHtml(po, { fiat: po.currencyId || '?', coin: po.tokenId || 'USDT', ref_price: 0 }, !!(globalArchivingOrders[po.id] || globalArchivingSellOrders[po.id])); }); html += '</div>'; }
    }
    html += '</div></div>';
    
    content.innerHTML = html; content.style.display = 'block'; 
    if(typeof syncOrderStateToBackend === 'function') syncOrderStateToBackend();
    if(typeof checkAndRunAutoUpdates === 'function') checkAndRunAutoUpdates();
}