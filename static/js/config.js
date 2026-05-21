function loadProxy() { 
    fetch('/api/get_proxy')
    .then(r => r.json())
    .then(d => { 
        if (d.status === 'success' && d.proxy) { 
            // Gán dữ liệu vào các ô input khi người dùng Mở Khóa (sửa)
            if(document.getElementById('proxyIp')) document.getElementById('proxyIp').value = d.proxy.ip || '';
            if(document.getElementById('proxyPort')) document.getElementById('proxyPort').value = d.proxy.port || '';
            if(document.getElementById('proxyUser')) document.getElementById('proxyUser').value = d.proxy.user || '';
            if(document.getElementById('proxyPass')) document.getElementById('proxyPass').value = d.proxy.pass || '';
            
            // Cập nhật text hiển thị tĩnh ra giao diện Dashboard
            if(document.getElementById('proxyDisplayText')) {
                document.getElementById('proxyDisplayText').innerText = d.proxy.ip ? `${d.proxy.ip}:${d.proxy.port}` : 'Chưa cấu hình';
            }
        } else {
            if(document.getElementById('proxyDisplayText')) document.getElementById('proxyDisplayText').innerText = 'Chưa cấu hình';
        }
    })
    .catch(err => {
        console.error("Lỗi tải Proxy: ", err);
        if(document.getElementById('proxyDisplayText')) document.getElementById('proxyDisplayText').innerText = 'Lỗi kết nối API';
    }); 
}

function saveProxy() { 
    const data = { 
        ip: document.getElementById('proxyIp').value.trim(), 
        port: document.getElementById('proxyPort').value.trim(), 
        user: document.getElementById('proxyUser').value.trim(), 
        pass: document.getElementById('proxyPass').value.trim() 
    }; 
    fetch('/api/save_proxy', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) })
        .then(r => r.json())
        .then(d => { 
            if(d.status === 'success') {
                Toast.fire({icon:'success', title:'Đã lưu Proxy'}); 
                loadProxy(); // Tải lại giao diện sau khi lưu
            } else {
                showErrorToast(d.message); 
            }
        }); 
}

function fetchGroups() {
    fetch('/api/get_groups').then(res => res.json()).then(data => {
        const select = document.getElementById('groupSelect'); 
        if(!select) return;
        select.innerHTML = '<option value="">-- Chọn --</option>';
        if (data.status === 'success' && data.groups) {
            globalAllGroups = data.groups; 
            data.groups.forEach(g => select.innerHTML += `<option value="${g}" ${g === currentCoreGroup ? 'selected' : ''}>${g.toUpperCase()}</option>`);
            
            if (currentCoreGroup) { 
                select.disabled = true; document.getElementById('btnLoadAccounts').disabled = true; 
                document.getElementById('btnEditConfig').style.display = 'block'; isEditMode = false; 
                
                if(document.getElementById('proxyDisplayArea')) document.getElementById('proxyDisplayArea').classList.replace('d-none', 'd-flex'); 
                if(document.getElementById('proxyEditArea')) document.getElementById('proxyEditArea').classList.replace('d-flex', 'd-none');
                
                loadProxy(); 
                loadAccounts(); 
                if(document.getElementById('buyAdsCard')) document.getElementById('buyAdsCard').style.display = 'block'; 
                if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard();
                
            } else { 
                select.disabled = false; document.getElementById('btnLoadAccounts').disabled = false; 
                document.getElementById('btnEditConfig').style.display = 'none'; isEditMode = true; 
                
                if(document.getElementById('proxyDisplayArea')) document.getElementById('proxyDisplayArea').classList.replace('d-flex', 'd-none'); 
                if(document.getElementById('proxyEditArea')) document.getElementById('proxyEditArea').classList.replace('d-none', 'd-flex');
                
                loadProxy(); 
            }
        } else { select.innerHTML = '<option value="">Lỗi kết nối</option>'; }
    });
}

function enableEdit() { 
    isEditMode = true; document.getElementById('groupSelect').disabled = false; 
    document.getElementById('btnLoadAccounts').disabled = false; 
    document.getElementById('btnEditConfig').style.display = 'none'; 
    document.getElementById('accountsArea').style.display = 'block'; 
    
    if(document.getElementById('proxyDisplayArea')) document.getElementById('proxyDisplayArea').classList.replace('d-flex', 'd-none'); 
    if(document.getElementById('proxyEditArea')) document.getElementById('proxyEditArea').classList.replace('d-none', 'd-flex');
    
    renderAccounts(); 
    if (currentAccountsList.length > 0 && document.getElementById('saveActionArea')) {
        document.getElementById('saveActionArea').style.display = 'block';
    }
}

function handleGroupChange() { 
    document.getElementById('accountsArea').innerHTML = `<div class="text-muted small fst-italic ms-4">Bấm tải lại.</div>`; 
    document.getElementById('accCount').innerText = '0'; currentAccountsList = []; 
    
    if(document.getElementById('saveActionArea')) document.getElementById('saveActionArea').style.display = 'none'; 
    if(document.getElementById('buyAdsCard')) document.getElementById('buyAdsCard').style.display = 'none'; 
    if(document.getElementById('dashboardAdsContent')) document.getElementById('dashboardAdsContent').innerHTML = '<div class="text-center py-4 text-muted small">Bấm "Làm mới Bảng"</div>';
    
    globalActiveOrders = {}; globalArchivingOrders = {}; globalActiveSellOrders = {}; globalArchivingSellOrders = {}; 
    if (autoRefreshTimer) clearInterval(autoRefreshTimer); 
    if(document.getElementById('updateTimeText')) document.getElementById('updateTimeText').innerHTML = '';
}

function loadAccounts() {
    const group = document.getElementById('groupSelect').value; if (!group) return; 
    document.getElementById('btnLoadAccounts').disabled = true; 
    document.getElementById('accountsArea').style.display = 'none'; 
    document.getElementById('loadingArea').style.display = 'block';
    
    fetch(`/api/get_accounts?group=${group}`).then(r => r.json()).then(data => {
        document.getElementById('loadingArea').style.display = 'none'; 
        if(isEditMode) document.getElementById('btnLoadAccounts').disabled = false;
        
        if (data.status === 'success' && data.accounts) { 
            currentAccountsList = data.accounts; renderAccounts(); 
            document.getElementById('accountsArea').style.display = 'block'; 
            if (isEditMode && currentAccountsList.length>0) {
                Toast.fire({ icon: 'success', title: 'Tải thành công!' }); 
                if(document.getElementById('saveActionArea')) document.getElementById('saveActionArea').style.display = 'block';
            }
        }
    });
}

function renderAccounts() {
    const accArea = document.getElementById('accountsArea'); 
    document.getElementById('accCount').innerText = `${currentAccountsList.length}`; 
    if (currentAccountsList.length === 0) { accArea.innerHTML = '<div class="text-warning small fst-italic ms-4">Không có account nào.</div>'; return; }
    
    let html = '<div class="row g-2">'; 
    currentAccountsList.forEach((acc, i) => { 
        let apiText = acc.masked_api 
            ? (isEditMode ? `<span class="text-success ms-2" style="font-size: 0.8rem;">(API: ${acc.masked_api})</span>` : '') 
            : '<span class="text-danger ms-2" style="font-size: 0.8rem;">(Thiếu API)</span>';

        // === HIỂN THỊ UID NGAY SAU TÊN TÀI KHOẢN ===
        let uidText = acc.uid 
            ? `<span class="badge bg-info text-dark ms-1" style="font-size: 0.7rem;" title="UID Bybit">UID: ${acc.uid}</span>` 
            : `<span class="text-muted ms-1 fst-italic" style="font-size: 0.7rem;" title="Chưa có UID. UID sẽ tự lưu khi gọi API Bybit lần đầu (xem Ads/Đơn).">UID: --</span>`;

        let disabledStr = isEditMode ? '' : 'disabled';
        html += `<div class="col-sm-6 col-md-4">
            <div class="border rounded p-2 bg-white shadow-sm d-flex align-items-center justify-content-between">
                <div class="text-truncate fw-semibold" style="font-size: 0.85rem;" title="${acc.email}">
                    <i class="bi bi-person-circle text-primary me-2"></i>${acc.email.split('@')[0]} ${uidText} ${apiText}
                </div>
                <select class="form-select form-select-sm w-auto fw-bold account-role-select ${getRoleClass(acc.role)}" id="role_${i}" ${disabledStr} onchange="updateRoleClass(this)">
                    <option value="buy" ${acc.role==='buy'?'selected':''}>MUA</option>
                    <option value="sell" ${acc.role==='sell'?'selected':''}>BÁN</option>
                    <option value="none" ${acc.role==='none'?'selected':''}>ẨN</option>
                </select>
            </div>
        </div>`;
    });
    html += '</div>';
    accArea.innerHTML = html;
}

function getRoleClass(role) { return role==='buy'?'role-buy':(role==='sell'?'role-sell':'role-none'); }
function updateRoleClass(el) { el.classList.remove('role-buy','role-sell','role-none'); el.classList.add(getRoleClass(el.value)); }

function saveConfiguration() {
    const group = document.getElementById('groupSelect').value; 
    const btn = document.getElementById('btnSaveConfig'); 
    if(btn) { btn.innerHTML = 'Đang lưu...'; btn.disabled = true; }
    let payload = currentAccountsList.map((a, i) => ({ email: a.email, masked_api: a.masked_api, role: document.getElementById('role_'+i).value }));
    
    fetch('/api/save_config', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ core_group: group, accounts: payload }) 
    }).then(r => r.json()).then(data => {
        if(btn) { btn.innerHTML = '<i class="bi bi-floppy-fill me-1"></i> LƯU CẤU HÌNH'; btn.disabled = false; }
        if (data.status === 'success') { 
            Toast.fire({ icon: 'success', title: 'Đã lưu cấu hình' }); 
            isEditMode = false; document.getElementById('groupSelect').disabled = true; 
            document.getElementById('btnLoadAccounts').disabled = true; 
            document.getElementById('btnEditConfig').style.display = 'block'; 
            
            if(document.getElementById('saveActionArea')) document.getElementById('saveActionArea').style.display = 'none';
            if(document.getElementById('proxyDisplayArea')) document.getElementById('proxyDisplayArea').classList.replace('d-none', 'd-flex'); 
            if(document.getElementById('proxyEditArea')) document.getElementById('proxyEditArea').classList.replace('d-flex', 'd-none');
            
            if(document.getElementById('buyAdsCard')) document.getElementById('buyAdsCard').style.display = 'block'; 
            
            loadProxy(); 
            loadAccounts(); 
            if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard();
        } else { showErrorToast(data.message); }
    });
}

function calculateFiatLimits() { 
    const minUsdt = parseFloat(document.getElementById('cfgMinUsdt').value) || 0;
    const maxUsdt = parseFloat(document.getElementById('cfgMaxUsdt').value) || 0; 
    if (document.getElementById('cfgMin')) document.getElementById('cfgMin').value = (currentRefPrice > 0 && minUsdt > 0) ? +(minUsdt * currentRefPrice).toFixed(2) : ''; 
    if (document.getElementById('cfgMax')) document.getElementById('cfgMax').value = (currentRefPrice > 0 && maxUsdt > 0) ? +(maxUsdt * currentRefPrice).toFixed(2) : ''; 
}

function openAdConfig(fiat, ptttStr, refPrice) {
    const group = document.getElementById('groupSelect').value; currentRefPrice = parseFloat(refPrice) || 0; 
    if(document.getElementById('dispFiat')) document.getElementById('dispFiat').innerText = fiat; 
    if(document.getElementById('cfgFiat')) document.getElementById('cfgFiat').value = fiat; 
    if(document.getElementById('dispPttt')) document.getElementById('dispPttt').innerText = ptttStr; 
    if(document.getElementById('dispRefPrice')) document.getElementById('dispRefPrice').innerText = currentRefPrice > 0 ? currentRefPrice.toLocaleString('en-US') : 'N/A';
    
    fetch(`/api/get_ad_config?group=${group}&fiat=${fiat}`).then(r => r.json()).then(d => {
        let data = d.status === 'success' ? d.data : {};
        if(document.getElementById('cfgMinUsdt')) document.getElementById('cfgMinUsdt').value = data.minUsdt || '';
        if(document.getElementById('cfgMaxUsdt')) document.getElementById('cfgMaxUsdt').value = data.maxUsdt || '';
        if(document.getElementById('cfgQty')) document.getElementById('cfgQty').value = data.quantity || '';
        if(document.getElementById('cfgQuantity')) document.getElementById('cfgQuantity').value = data.quantity || '';
        if(document.getElementById('cfgMargin')) document.getElementById('cfgMargin').value = data.margin || '0';
        if(document.getElementById('cfgRemark')) document.getElementById('cfgRemark').value = data.remark || '';
        
        const tp = data.tradingPreferenceSet || {}; 
        if(document.getElementById('tpKyc')) document.getElementById('tpKyc').checked = String(tp.isKyc) === "1"; 
        if(document.getElementById('tpEmail')) document.getElementById('tpEmail').checked = String(tp.isEmail) === "1"; 
        if(document.getElementById('tpMobile')) document.getElementById('tpMobile').checked = String(tp.isMobile) === "1"; 
        if(document.getElementById('tpUnpost')) document.getElementById('tpUnpost').checked = String(tp.hasUnPostAd) === "1"; 
        if(document.getElementById('tpReg')) document.getElementById('tpReg').checked = String(tp.hasRegisterTime) === "1"; 
        if(document.getElementById('tpRegDay')) { document.getElementById('tpRegDay').disabled = String(tp.hasRegisterTime) !== "1"; document.getElementById('tpRegDay').value = tp.registerTimeThreshold || "0"; }
        if(document.getElementById('tpOrder')) document.getElementById('tpOrder').checked = String(tp.hasOrderFinishNumberDay30) === "1"; 
        if(document.getElementById('tpOrderNum')) { document.getElementById('tpOrderNum').disabled = String(tp.hasOrderFinishNumberDay30) !== "1"; document.getElementById('tpOrderNum').value = tp.orderFinishNumberDay30 || "0"; }
        if(document.getElementById('tpRate')) document.getElementById('tpRate').checked = String(tp.hasCompleteRateDay30) === "1"; 
        if(document.getElementById('tpRateNum')) { document.getElementById('tpRateNum').disabled = String(tp.hasCompleteRateDay30) !== "1"; document.getElementById('tpRateNum').value = tp.completeRateDay30 || "0"; }
        
        calculateFiatLimits(); 
        const modalEl = document.getElementById('configAdModal');
        if(modalEl) { const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl); modal.show(); }
    }).catch(err => {
        console.error(err); const modalEl = document.getElementById('configAdModal');
        if(modalEl) { const modal = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl); modal.show(); }
    });
}

function submitAdConfig() {
    const qtyVal = document.getElementById('cfgQty') ? document.getElementById('cfgQty').value : (document.getElementById('cfgQuantity') ? document.getElementById('cfgQuantity').value : '');
    const p = { 
        group: document.getElementById('groupSelect').value, 
        fiat: document.getElementById('cfgFiat').value, 
        minUsdt: document.getElementById('cfgMinUsdt').value, 
        maxUsdt: document.getElementById('cfgMaxUsdt').value, 
        quantity: qtyVal, 
        margin: document.getElementById('cfgMargin') ? document.getElementById('cfgMargin').value : '0',
        paymentPeriod: "30", 
        remark: document.getElementById('cfgRemark').value, 
        tradingPreferenceSet: { 
            isKyc: document.getElementById('tpKyc') && document.getElementById('tpKyc').checked ? "1" : "0", 
            isEmail: document.getElementById('tpEmail') && document.getElementById('tpEmail').checked ? "1" : "0", 
            isMobile: document.getElementById('tpMobile') && document.getElementById('tpMobile').checked ? "1" : "0", 
            hasUnPostAd: document.getElementById('tpUnpost') && document.getElementById('tpUnpost').checked ? "1" : "0", 
            hasRegisterTime: document.getElementById('tpReg') && document.getElementById('tpReg').checked ? "1" : "0", 
            registerTimeThreshold: document.getElementById('tpRegDay') ? document.getElementById('tpRegDay').value : "0", 
            hasOrderFinishNumberDay30: document.getElementById('tpOrder') && document.getElementById('tpOrder').checked ? "1" : "0", 
            orderFinishNumberDay30: document.getElementById('tpOrderNum') ? document.getElementById('tpOrderNum').value : "0", 
            hasCompleteRateDay30: document.getElementById('tpRate') && document.getElementById('tpRate').checked ? "1" : "0", 
            completeRateDay30: document.getElementById('tpRateNum') ? document.getElementById('tpRateNum').value : "0" 
        } 
    };
    
    fetch('/api/save_ad_config', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) 
    }).then(r => r.json()).then(d => { 
        if(d.status === 'success'){ 
            Toast.fire({ icon: 'success', title: 'Đã lưu' }); 
            bootstrap.Modal.getInstance(document.getElementById('configAdModal')).hide(); 
        } else {
            showErrorToast(d.message); 
        }
    });
}