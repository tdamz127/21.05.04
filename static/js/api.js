// ====== CÁC LỜI GỌI API LÊN BACKEND ======

function triggerCreateAd(fiat, ptttStr) { 
    const group = document.getElementById('groupSelect').value; 
    Toast.fire({ icon: 'info', title: `Đang tạo QC...` }); 
    addTerminalLog(`--- GỬI LỆNH TẠO QC MUA CHO THỊ TRƯỜNG ${fiat} ---`, "warn"); 
    fetch('/api/auto_create_ad', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ group, fiat, pttt_str: ptttStr }) 
    }).then(r => r.json()).then(d => { 
        if(d.logs) d.logs.forEach(l => { 
            let t = 'info'; if(l.toLowerCase().includes('lỗi')||l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; 
            addTerminalLog(l, t); 
        }); 
        if(d.status === 'success') { Toast.fire({ icon: 'success', title: d.message }); if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true); } 
        else showErrorToast(d.message); 
    }).catch(e => {
        showErrorToast("Lỗi mạng, vui lòng thử lại!");
        addTerminalLog(`Lỗi gọi API Tạo QC ${fiat}: ${e.message}`, "error");
    }); 
}

function triggerCancelAd(group, email, itemId) { 
    Toast.fire({ icon: 'info', title: `Đang gửi lệnh Xóa...` }); 
    addTerminalLog(`--- GỬI LỆNH XÓA QC (ID: ${itemId}) ---`, "warn"); 
    fetch('/api/cancel_ad', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ group, email, item_id: itemId }) 
    }).then(r => r.json()).then(d => {
        if(d.logs) d.logs.forEach(l => { 
            let t = 'info'; if(l.toLowerCase().includes('lỗi')||l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; 
            addTerminalLog(l, t); 
        });
        if(d.status === 'success') { Toast.fire({ icon: 'success', title: 'Đã xóa QC!' }); if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true); } 
        else showErrorToast(d.message); 
    }).catch(e => showErrorToast("Lỗi mạng, vui lòng thử lại!")); 
}

function triggerCreateSellAd(orderId, accountEmail, fiat, ptttName, amount, price, isAuto = false) { 
    const group = document.getElementById('groupSelect').value; 
    if(!isAuto) Toast.fire({ icon: 'info', title: 'Đang tạo QC Bán...' }); 
    addTerminalLog(`--- GỬI LỆNH TẠO QC BÁN TỪ ĐƠN ${orderId} ---`, "warn"); 
    
    creatingSellAds.add(String(orderId)); 

    fetch('/api/create_sell_ad_from_order', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ order_id: orderId, account_email: accountEmail, group, fiat, pttt_name: ptttName, fiat_amount: amount, price }) 
    }).then(r => r.json()).then(d => { 
        if(d.logs) d.logs.forEach(l => { 
            let t = 'info'; if(l.toLowerCase().includes('lỗi')||l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; 
            addTerminalLog(l, t); 
        }); 
        if (d.status === 'success') { 
            if(!isAuto) Toast.fire({ icon: 'success', title: 'Đã tạo QC Bán!' }); 
            if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true); 
        } else { 
            creatingSellAds.delete(String(orderId)); 
            if(!isAuto) showErrorToast('Lỗi: ' + d.message); 
        } 
    }).catch(e => { creatingSellAds.delete(String(orderId)); }); 
}

function assignOrderGroup(orderId, groupName, isSilent = false) { 
    let orderIdStr = String(orderId);
    fetch('/api/assign_group', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ order_id: orderIdStr, group_name: groupName }) 
    }).then(r => r.json()).then(d => { 
        if (d.status === 'success') { 
            globalAssignments[orderIdStr] = groupName; 
            if(!isSilent) Toast.fire({ icon: 'success', title: 'Đã gán nhóm!' }); 
            assigningOrders.delete(orderIdStr); 
            syncOrderStateToBackend(); 
            if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
        } else { 
            assigningOrders.delete(orderIdStr); 
            if(!isSilent) showErrorToast('Lỗi gán: ' + d.message); 
            else addTerminalLog(`[AUTO-ASSIGN] Lỗi gán đơn ${orderIdStr}: ${d.message}`, 'error');
        } 
    }).catch(e => {
        assigningOrders.delete(orderIdStr);
        if(!isSilent) showErrorToast('Lỗi mạng khi gán!'); 
        else addTerminalLog(`[AUTO-ASSIGN] Lỗi mạng khi gán đơn ${orderIdStr}: ${e.message}`, 'error');
    }); 
}

function syncOrderStateToBackend() { 
    const group = document.getElementById('groupSelect').value; if (!group) return; 
    const combined = [...Object.values(globalActiveOrders), ...Object.values(globalArchivingOrders), ...Object.values(globalActiveSellOrders), ...Object.values(globalArchivingSellOrders)].map(o => ({id: o.id, status: String(o.status), side: String(o.side)})); 
    fetch('/api/sync_front_state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, orders: combined }) }); 
}

function fetchOrderInfo(email, orderId, isSell = false) { 
    const group = document.getElementById('groupSelect').value; 
    fetch('/api/get_order_info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group, email, order_id: orderId }) }).then(r => r.json()).then(d => { 
        if(d.status === 'success' && d.data) { 
            if(!isSell && globalArchivingOrders[orderId]) globalArchivingOrders[orderId].status = d.data.status; 
            if(isSell && globalArchivingSellOrders[orderId]) globalArchivingSellOrders[orderId].status = d.data.status; 
            if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
            if(typeof processAutoCancelAdsForCancelledOrders === 'function') processAutoCancelAdsForCancelledOrders();
        } 
    }); 
}

function confirmOrder(orderId) { 
    fetch('/api/confirm_order', { 
        method: 'POST', headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify({ order_id: orderId, action: 'confirmed', note: 'Xác nhận qua UI' }) 
    }).then(r => r.json()).then(d => { 
        if(d.status === 'success') { 
            globalConfirmedOrders[orderId] = true; Toast.fire({ icon: 'success', title: 'Đã xác nhận' }); 
            if(typeof renderDashboardUI === 'function') renderDashboardUI(); 
            if(typeof processAutoCreateSellAds === 'function') processAutoCreateSellAds();
        } else { showErrorToast(d.message); }
    }); 
}

function unconfirmOrder(orderId) { 
    if (confirm("Gỡ xác nhận?")) { 
        fetch('/api/confirm_order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_id: orderId, action: 'unconfirmed' }) }).then(r => r.json()).then(d => { 
            if(d.status === 'success') { delete globalConfirmedOrders[orderId]; Toast.fire({ icon: 'info', title: 'Đã gỡ xác nhận' }); if(typeof renderDashboardUI === 'function') renderDashboardUI(); } 
        }); 
    } 
}

function turnOffAds(type) {
    const group = document.getElementById('groupSelect').value;
    if (!group) { showErrorToast("Chưa chọn nhóm!"); return; }

    let typeText = type === 'buy' ? 'MUA' : (type === 'sell' ? 'BÁN' : 'TẤT CẢ (MUA & BÁN)');
    let typeColor = type === 'buy' ? '#198754' : (type === 'sell' ? '#dc3545' : '#212529'); 

    Swal.fire({
        title: `TẮT QUẢNG CÁO ${typeText}?`,
        text: "Hành động này sẽ XÓA tất cả các Quảng Cáo hệ thống đang Online (Không bao gồm QC ngoài lề).",
        icon: 'warning', showCancelButton: true, confirmButtonColor: typeColor, cancelButtonColor: '#6c757d',
        confirmButtonText: 'Đồng ý, Tắt ngay!', cancelButtonText: 'Hủy bỏ'
    }).then((result) => {
        if (result.isConfirmed) {
            Toast.fire({ icon: 'info', title: `Đang tắt quảng cáo ${typeText}...` });
            addTerminalLog(`--- GỬI LỆNH TẮT HÀNG LOẠT QUẢNG CÁO [${typeText}] ---`, "warn");

            fetch('/api/turn_off_ads', {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: group, type: type })
            }).then(r => r.json()).then(d => {
                if(d.logs) d.logs.forEach(l => { 
                    let t = 'info'; if(l.toLowerCase().includes('lỗi')||l.toLowerCase().includes('thất bại')) t = 'error'; else if(l.toLowerCase().includes('thành công')) t = 'success'; addTerminalLog(l, t); 
                });
                if (d.status === 'success') { Toast.fire({ icon: 'success', title: `Đã tắt QC ${typeText} thành công!` }); if(typeof loadBuyAdsDashboard === 'function') loadBuyAdsDashboard(true); } 
                else { showErrorToast('Lỗi: ' + d.message); }
            }).catch(e => { showErrorToast('Lỗi mạng: ' + e.message); addTerminalLog(`Lỗi gọi API tắt QC: ${e.message}`, "error"); });
        }
    });
}