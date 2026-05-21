function calcInlineUsdt() {
    const price = parseFloat(document.getElementById('inlineEditPrice')?.value) || 0;
    const min = parseFloat(document.getElementById('inlineEditMin')?.value) || 0;
    const max = parseFloat(document.getElementById('inlineEditMax')?.value) || 0;
    
    if (price > 0) {
        if (document.getElementById('inlineEditMinUsdt')) {
            const minUsdt = (min / price).toLocaleString('en-US', {maximumFractionDigits: 2});
            document.getElementById('inlineEditMinUsdt').innerText = `(~ ${minUsdt} USDT)`;
        }
        if (document.getElementById('inlineEditMaxUsdt')) {
            const maxUsdt = (max / price).toLocaleString('en-US', {maximumFractionDigits: 2});
            document.getElementById('inlineEditMaxUsdt').innerText = `(~ ${maxUsdt} USDT)`;
        }
        
        let requiredQty = 0;
        if (max > 0) {
            requiredQty = max / price;
            requiredQty = Math.ceil(requiredQty * 10000) / 10000; 
            const qtyInput = document.getElementById('inlineEditQuantity');
            if (qtyInput) qtyInput.value = requiredQty;
        }

        const buyQtyStr = document.getElementById('inlineEditBuyQty')?.value;
        const diffDisplay = document.getElementById('inlineEditDiffU');
        if (buyQtyStr && diffDisplay) {
            let bQ = parseFloat(buyQtyStr);
            if (bQ > 0) {
                let currentSellQty = parseFloat(document.getElementById('inlineEditQuantity')?.value || 0);
                let diffU = (bQ - currentSellQty).toFixed(2);
                let sign = diffU >= 0 ? '+' : '';
                let diffHtml = diffU >= 0 ? `<span class="text-success fw-bold">${sign}${diffU} U</span>` : `<span class="text-danger fw-bold">${diffU} U</span>`;
                diffDisplay.innerHTML = `Chênh lệch: ${diffHtml}`;
                diffDisplay.classList.remove('d-none');
            }
        }
    }
}

function toggleEditMode(isEdit) {
    document.querySelectorAll('.view-el').forEach(el => el.classList.toggle('d-none', isEdit));
    document.querySelectorAll('.edit-el').forEach(el => el.classList.toggle('d-none', !isEdit));
    document.getElementById('btnSwitchToEdit').classList.toggle('d-none', isEdit);
    document.getElementById('editActionButtons').classList.toggle('d-none', !isEdit);
    if(isEdit) calcInlineUsdt();
}

function submitInlineEditAd() {
    const pIdsStr = document.getElementById('inlineEditPaymentIds').value;
    const paymentIds = pIdsStr ? pIdsStr.split(',').filter(id => id.trim() !== "") : [];
    const ptttStr = document.getElementById('inlineEditPtttStr').value;

    let targetPriceNum = Number(document.getElementById('inlineEditPrice').value);
    let maxFiat = Number(document.getElementById('inlineEditMax').value);
    let qtyVal = Number(document.getElementById('inlineEditQuantity').value);

    if (targetPriceNum > 0 && maxFiat > 0) {
        let requiredQty = maxFiat / targetPriceNum;
        requiredQty = Math.ceil(requiredQty * 10000) / 10000;
        if (qtyVal < requiredQty) qtyVal = requiredQty; 
    }

    const payload = {
        group: document.getElementById('inlineEditGroup').value,
        email: document.getElementById('inlineEditEmail').value,
        id: document.getElementById('inlineEditAdId').value,
        price: targetPriceNum.toString(),
        quantity: qtyVal.toString(),
        minAmount: document.getElementById('inlineEditMin').value,
        maxAmount: document.getElementById('inlineEditMax').value,
        remark: document.getElementById('inlineEditRemark').value,
        paymentPeriod: document.getElementById('inlineEditPaymentPeriod').value,
        pttt_str: ptttStr,
        paymentIds: paymentIds,
        tradingPreferenceSet: {
            isKyc: document.getElementById('inlineEditIsKyc').value,
            isEmail: document.getElementById('inlineEditIsEmail').value,
            isMobile: document.getElementById('inlineEditIsMobile').value,
            hasUnPostAd: document.getElementById('inlineEditUnpost').checked ? "1" : "0",
            hasRegisterTime: document.getElementById('inlineEditReg').checked ? "1" : "0",
            registerTimeThreshold: document.getElementById('inlineEditRegDay').value,
            hasOrderFinishNumberDay30: document.getElementById('inlineEditOrder').checked ? "1" : "0",
            orderFinishNumberDay30: document.getElementById('inlineEditOrderNum').value,
            hasCompleteRateDay30: document.getElementById('inlineEditRate').checked ? "1" : "0",
            completeRateDay30: document.getElementById('inlineEditRateNum').value
        }
    };

    Toast.fire({ icon: 'info', title: 'Đang gửi lệnh cập nhật...' });
    addTerminalLog(`--- ĐANG GỬI LỆNH SỬA QC ID: ${payload.id} ---`, "warn");
    
    fetch('/api/update_ad', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }).then(r => r.json()).then(d => {
        if(d.logs && Array.isArray(d.logs)) {
            d.logs.forEach(l => { 
                let t = 'info'; if(l.toLowerCase().includes('lỗi') || l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; 
                addTerminalLog(l, t); 
            });
        }
        if(d.status === 'success') {
            Toast.fire({ icon: 'success', title: 'Đã cập nhật Quảng Cáo thành công!' });
            bootstrap.Modal.getInstance(document.getElementById('adDetailsModal')).hide();
            if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true);
        } else {
            showErrorToast('Sửa thất bại: Xem Terminal Log');
        }
    }).catch(e => {
        showErrorToast('Lỗi mạng: ' + e.message);
        addTerminalLog(`Lỗi mạng khi gọi API Update: ${e.message}`, "error");
    });
}

function showAdDetails(group, email, itemId) {
    const contentDiv = document.getElementById('adDetailsContent'); 
    const modalTitle = document.querySelector('#adDetailsModal .modal-title');
    if(modalTitle) modalTitle.innerHTML = '<i class="bi bi-card-text"></i> Chi tiết quảng cáo';

    contentDiv.innerHTML = `<div class="p-4 text-center"><div class="spinner-border text-success"></div><div class="mt-2 text-muted">Đang lấy dữ liệu...</div></div>`; 
    new bootstrap.Modal(document.getElementById('adDetailsModal')).show();
    
    fetch('/api/get_ad_info', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, email, item_id: itemId }) 
    }).then(r => r.json()).then(d => {
        if(d.status === 'success') {
            const data = d.data; const tp = data.tradingPreferenceSet || {}; 
            const coin = data.tokenId || 'USDT'; const fiat = data.currencyId || '???';
            const pPrice = Number(data.price || 0); const pQty = Number(data.quantity || data.lastQuantity || 0);
            const pMin = Number(data.minAmount || 0); const pMax = Number(data.maxAmount || 0);
            const pAvail = Number(data.lastQuantity || 0); const pFrozen = Number(data.frozenQuantity || 0);

            let buyQty = 0;
            for (let pid in globalLinkedSellAds) {
                let a = globalLinkedSellAds[pid];
                if (String(a.itemId || a.id) === String(itemId)) {
                    const allPendingOrders = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders)];
                    let po = allPendingOrders.find(o => String(o.id) === String(pid));
                    if (po) buyQty = parseFloat(po.current_usdt || po.quantity || 0);
                    break;
                }
            }

            let viewDiffHtml = '';
            if (buyQty > 0) {
                let dU = (buyQty - pQty).toFixed(2);
                let colorClass = dU >= 0 ? 'text-success' : 'text-danger';
                let sign = dU >= 0 ? '+' : '';
                viewDiffHtml = `<div class="view-el mt-1 fw-semibold" style="font-size:0.85rem">Chênh lệch: <span class="${colorClass} fw-bold">${sign}${dU} U</span></div>`;
            }

            let statusHtml = data.status === 10 ? '<span class="badge bg-success">Online</span>' : (data.status === 20 ? '<span class="badge bg-secondary">Offline</span>' : (data.status === 30 ? '<span class="badge bg-primary">Completed</span>' : `<span class="badge bg-dark">${data.status}</span>`));
            const updateTime = data.updateDate ? new Date(parseInt(data.updateDate)).toLocaleString('vi-VN') : 'Không rõ';

            let paymentsHtml = data.paymentTerms && data.paymentTerms.length > 0 ? '<div class="table-responsive"><table class="table table-sm table-bordered mb-0"><thead class="table-light"><tr><th>ID</th><th>PTTT</th></tr></thead><tbody>' + data.paymentTerms.map(p => `<tr><td>${p.paymentType}</td><td>${p.paymentConfig ? p.paymentConfig.paymentName : p.paymentType}</td></tr>`).join('') + '</tbody></table></div>' : '<span class="text-muted">Không có PTTT nào</span>';
            
            const reqKyc = String(tp.isKyc) === "1" ? '<span class="fw-bold text-success">Bắt buộc</span>' : 'Không';
            const reqEmail = String(tp.isEmail) === "1" ? '<span class="fw-bold text-success">Bắt buộc</span>' : 'Không';
            const reqMobile = String(tp.isMobile) === "1" ? '<span class="fw-bold text-success">Bắt buộc</span>' : 'Không';
            const reqRegTime = String(tp.hasRegisterTime) === "1" ? `<span class="fw-bold text-warning text-dark">>= ${tp.registerTimeThreshold} ngày</span>` : 'Không';
            const reqOrder30d = String(tp.hasOrderFinishNumberDay30) === "1" ? `<span class="fw-bold text-warning text-dark">>= ${tp.orderFinishNumberDay30} đơn</span>` : 'Không';
            const reqRate30d = String(tp.hasCompleteRateDay30) === "1" ? `<span class="fw-bold text-warning text-dark">>= ${tp.completeRateDay30}%</span>` : 'Không';
            const reqUnpost = String(tp.hasUnPostAd) === "1" ? '<span class="fw-bold text-warning text-dark">Có</span>' : 'Không';

            const ptttStr = data.paymentTerms ? data.paymentTerms.map(p => p.paymentConfig ? p.paymentConfig.paymentName : p.paymentType).join(', ') : "";
            const pIds = data.paymentTerms ? data.paymentTerms.map(p => String(p.paymentType)).filter(id => id && id !== "undefined" && id !== "null" && id !== "-1") : [];
            const pIdsStr = pIds.join(',');

            const paymentPeriod = data.paymentPeriod || 15;
            const isKyc = String(tp.isKyc) === "1" ? "1" : "0";
            const isEmail = String(tp.isEmail) === "1" ? "1" : "0";
            const isMobile = String(tp.isMobile) === "1" ? "1" : "0";

            contentDiv.innerHTML = `
            <div class="p-3 bg-white text-dark">
                <input type="hidden" id="inlineEditAdId" value="${data.id}">
                <input type="hidden" id="inlineEditEmail" value="${email}">
                <input type="hidden" id="inlineEditGroup" value="${group}">
                <input type="hidden" id="inlineEditPtttStr" value="${ptttStr}">
                <input type="hidden" id="inlineEditPaymentIds" value="${pIdsStr}">
                <input type="hidden" id="inlineEditPaymentPeriod" value="${paymentPeriod}">
                <input type="hidden" id="inlineEditIsKyc" value="${isKyc}">
                <input type="hidden" id="inlineEditIsEmail" value="${isEmail}">
                <input type="hidden" id="inlineEditIsMobile" value="${isMobile}">
                <input type="hidden" id="inlineEditBuyQty" value="${buyQty}">

                <div class="d-flex justify-content-between align-items-center border-bottom pb-2 mt-2 mb-3">
                    <h6 class="fw-bold text-primary mb-0"><i class="bi bi-info-circle"></i> 1. THÔNG TIN CƠ BẢN</h6>
                    <button id="btnSwitchToEdit" class="btn btn-sm btn-warning fw-bold shadow-sm" onclick="toggleEditMode(true)"><i class="bi bi-pencil-square"></i> SỬA QUẢNG CÁO NÀY</button>
                    <div id="editActionButtons" class="d-none">
                        <button class="btn btn-sm btn-secondary fw-bold shadow-sm me-2" onclick="toggleEditMode(false)">HỦY</button>
                        <button class="btn btn-sm btn-success fw-bold shadow-sm" onclick="submitInlineEditAd()"><i class="bi bi-floppy"></i> LƯU THAY ĐỔI</button>
                    </div>
                </div>
                
                <div class="row g-2 mb-3" style="font-size: 0.95rem;">
                    <div class="col-md-3 mb-1"><strong>Ads ID:</strong> <span class="text-secondary">${data.id}</span></div>
                    <div class="col-md-3 mb-1 text-truncate" title="UID gốc Bybit: ${data.userId}"><strong>Mã TK:</strong> <span class="text-primary fw-bold">${email.split('@')[0].toLowerCase()}</span></div>
                    <div class="col-md-3 mb-1"><strong>Trạng thái:</strong> ${statusHtml}</div>
                    <div class="col-md-3 mb-1"><strong>Cập nhật:</strong> <span class="text-muted" style="font-size: 0.85rem;">${updateTime}</span></div>

                    <div class="col-md-3 mt-1"><strong>Loại QC:</strong> ${String(data.side)==='0'?'<span class="badge bg-success">MUA</span>':'<span class="badge bg-danger">BÁN</span>'}</div>
                    <div class="col-md-3 mt-1"><strong>T.gian GD:</strong> <span class="fw-semibold">${paymentPeriod} phút</span></div>
                    <div class="col-md-3 mt-1"><strong>Khả dụng:</strong> <span class="text-success fw-bold">${pAvail.toLocaleString('en-US')}</span> <span class="text-muted" style="font-size: 0.85rem;">USDT</span></div>
                    <div class="col-md-3 mt-1"><strong>Đóng băng:</strong> <span class="text-warning text-dark fw-bold">${pFrozen.toLocaleString('en-US')}</span> <span class="text-muted" style="font-size: 0.85rem;">USDT</span></div>
                </div>

                <div class="row g-2 mb-4 p-3 bg-light border rounded shadow-sm" style="font-size: 0.95rem;">
                    <div class="col-md-3">
                        <strong class="text-danger">Giá (${fiat}/${coin}):</strong><br>
                        <span class="view-el text-danger fw-bold fs-5 mt-1 d-inline-block">${pPrice.toLocaleString('en-US')}</span>
                        <input type="number" step="0.0001" id="inlineEditPrice" class="edit-el form-control form-control-sm text-danger fw-bold border-danger d-none mt-1" value="${pPrice}" oninput="calcInlineUsdt()">
                    </div>
                    <div class="col-md-3">
                        <strong class="text-success">Số lượng (${coin}):</strong><br>
                        <span class="view-el text-dark fw-bold mt-1 d-inline-block">${pQty.toLocaleString('en-US')}</span>
                        ${viewDiffHtml}
                        <input type="number" step="0.01" id="inlineEditQuantity" class="edit-el form-control form-control-sm text-success fw-bold border-success d-none mt-1" value="${pQty}" oninput="calcInlineUsdt()">
                        <div id="inlineEditDiffU" class="edit-el mt-1 fw-semibold d-none" style="font-size: 0.85rem;"></div>
                    </div>
                    <div class="col-md-3">
                        <strong class="text-primary">Min ${fiat}:</strong><br>
                        <span class="view-el text-dark fw-bold mt-1 d-inline-block">${pMin.toLocaleString('en-US')}</span>
                        <input type="number" step="0.01" id="inlineEditMin" class="edit-el form-control form-control-sm border-primary d-none mt-1" value="${pMin}" oninput="calcInlineUsdt()">
                        <div id="inlineEditMinUsdt" class="edit-el text-muted mt-1 fw-bold d-none" style="font-size: 0.8rem;"></div>
                    </div>
                    <div class="col-md-3">
                        <strong class="text-primary">Max ${fiat}:</strong><br>
                        <span class="view-el text-dark fw-bold mt-1 d-inline-block">${pMax.toLocaleString('en-US')}</span>
                        <input type="number" step="0.01" id="inlineEditMax" class="edit-el form-control form-control-sm border-primary d-none mt-1" value="${pMax}" oninput="calcInlineUsdt()">
                        <div id="inlineEditMaxUsdt" class="edit-el text-muted mt-1 fw-bold d-none" style="font-size: 0.8rem;"></div>
                    </div>
                </div>

                <h6 class="fw-bold border-bottom pb-2 text-secondary"><i class="bi bi-shield-check"></i> 2. ĐIỀU KIỆN GIAO DỊCH</h6>
                
                <div class="view-el d-flex flex-wrap gap-2 mb-4 mt-2" style="font-size: 0.9rem;">
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">KYC:</span> ${reqKyc}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Liên kết Email:</span> ${reqEmail}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Liên kết SĐT:</span> ${reqMobile}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Đối tác phải là nhà quảng cáo:</span> ${reqUnpost}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Đăng ký tài khoản:</span> ${reqRegTime}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Hoàn thành 30 ngày:</span> ${reqOrder30d}</div>
                    <div class="border rounded px-2 py-1 bg-light shadow-sm"><span class="text-muted me-1">Tỉ lệ hoàn thành 30 ngày:</span> ${reqRate30d}</div>
                </div>

                <div class="edit-el row g-2 mb-4 mt-2 align-items-center d-none" style="font-size: 0.9rem;">
                    <div class="col-md-4 mt-2"><div class="form-check form-switch"><input class="form-check-input bg-secondary border-secondary" type="checkbox" ${isKyc==="1"?"checked":""} disabled><label class="form-check-label">KYC Bắt buộc</label></div></div>
                    <div class="col-md-4 mt-2"><div class="form-check form-switch"><input class="form-check-input bg-secondary border-secondary" type="checkbox" ${isEmail==="1"?"checked":""} disabled><label class="form-check-label">LK Email</label></div></div>
                    <div class="col-md-4 mt-2"><div class="form-check form-switch"><input class="form-check-input bg-secondary border-secondary" type="checkbox" ${isMobile==="1"?"checked":""} disabled><label class="form-check-label">LK SĐT</label></div></div>

                    <div class="col-md-6 mt-3"><div class="form-check form-switch"><input class="form-check-input border-warning" type="checkbox" id="inlineEditUnpost" ${String(tp.hasUnPostAd) === "1" ? "checked" : ""}><label class="form-check-label fw-bold">Đối tác là NQC</label></div></div>
                    <div class="col-md-6 mt-3 d-flex align-items-center gap-2"><div class="form-check form-switch"><input class="form-check-input border-warning" type="checkbox" id="inlineEditReg" ${String(tp.hasRegisterTime) === "1" ? "checked" : ""} onchange="document.getElementById('inlineEditRegDay').disabled = !this.checked"><label class="form-check-label fw-bold">Đăng ký TK &ge;</label></div>
                        <select class="form-select form-select-sm border-warning fw-bold text-dark w-auto" id="inlineEditRegDay" ${String(tp.hasRegisterTime) !== "1" ? "disabled" : ""}><option value="7" ${tp.registerTimeThreshold==="7"?"selected":""}>7 ngày</option><option value="15" ${tp.registerTimeThreshold==="15"?"selected":""}>15 ngày</option><option value="30" ${tp.registerTimeThreshold==="30"?"selected":""}>30 ngày</option></select>
                    </div>
                    <div class="col-md-6 mt-2 d-flex align-items-center gap-2"><div class="form-check form-switch"><input class="form-check-input border-warning" type="checkbox" id="inlineEditOrder" ${String(tp.hasOrderFinishNumberDay30) === "1" ? "checked" : ""} onchange="document.getElementById('inlineEditOrderNum').disabled = !this.checked"><label class="form-check-label fw-bold">Hoàn thành &ge;</label></div>
                        <select class="form-select form-select-sm border-warning fw-bold text-dark w-auto" id="inlineEditOrderNum" ${String(tp.hasOrderFinishNumberDay30) !== "1" ? "disabled" : ""}><option value="10" ${tp.orderFinishNumberDay30==="10"?"selected":""}>10 đơn</option><option value="50" ${tp.orderFinishNumberDay30==="50"?"selected":""}>50 đơn</option></select>
                    </div>
                    <div class="col-md-6 mt-2 d-flex align-items-center gap-2"><div class="form-check form-switch"><input class="form-check-input border-warning" type="checkbox" id="inlineEditRate" ${String(tp.hasCompleteRateDay30) === "1" ? "checked" : ""} onchange="document.getElementById('inlineEditRateNum').disabled = !this.checked"><label class="form-check-label fw-bold">Tỉ lệ hoàn thành &ge;</label></div>
                        <select class="form-select form-select-sm border-warning fw-bold text-dark w-auto" id="inlineEditRateNum" ${String(tp.hasCompleteRateDay30) !== "1" ? "disabled" : ""}><option value="80" ${tp.completeRateDay30==="80"?"selected":""}>80%</option><option value="90" ${tp.completeRateDay30==="90"?"selected":""}>90%</option></select>
                    </div>
                </div>

                <h6 class="fw-bold border-bottom pb-2 text-success"><i class="bi bi-credit-card"></i> 3. PHƯƠNG THỨC THANH TOÁN</h6>
                <div class="mb-4 mt-2">${paymentsHtml}</div>
                
                <h6 class="fw-bold border-bottom pb-2 text-warning text-dark"><i class="bi bi-chat-text"></i> 4. GHI CHÚ</h6>
                <div class="view-el bg-light border rounded p-3 text-dark mb-2 mt-2" style="font-size: 0.95rem; white-space: pre-wrap;">${data.remark||'Không có ghi chú'}</div>
                <div class="edit-el mb-3 mt-2 d-none">
                    <textarea class="form-control border-warning" id="inlineEditRemark" rows="3">${data.remark||''}</textarea>
                </div>
            </div>`;
            calcInlineUsdt();
        } else {
            contentDiv.innerHTML = `<div class="p-4 text-center"><div class="text-danger fw-bold">Lỗi: ${d.message}</div></div>`;
        }
    });
}