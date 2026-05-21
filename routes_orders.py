from flask import Blueprint, request, jsonify
import requests
import json
import math
import random
from models import db, SystemConfig, AccountRole, OrderAssignment, ConfirmedOrder, AdConfig, LinkedSellAd
from config import OLD_APP_URL, INTERNAL_SECRET_TOKEN, ACTIVE_ORDERS_REGISTRY
from utils import get_bybit_headers

orders_bp = Blueprint('orders', __name__)

@orders_bp.route('/api/get_order_info', methods=['POST'])
def get_order_info():
    data = request.json
    group, email, order_id = data.get('group'), data.get('email'), data.get('order_id')
    if not group or not email or not order_id: return jsonify({"status": "error", "message": "Thiếu thông tin gửi lên"}), 400

    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500

    target_acc = next((a for a in all_accounts if a.get('email') == email), None)
    if not target_acc or not target_acc.get('api_key'): return jsonify({"status": "error", "message": "Tài khoản không có API Key hợp lệ!"}), 400

    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip and sys_cfg.proxy_port else None

    try:
        payload_str = json.dumps({"orderId": str(order_id)})
        req_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], payload_str)
        res_bybit = requests.post("https://api.bybit.com/v5/p2p/order/info", headers=req_headers, data=payload_str, proxies=proxies, timeout=15).json()
        if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
            return jsonify({"status": "success", "data": res_bybit.get("result", {})})
        else:
            return jsonify({"status": "error", "message": res_bybit.get('retMsg', res_bybit.get('ret_msg'))})
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500

@orders_bp.route('/api/sync_front_state', methods=['POST'])
def sync_front_state():
    group = request.json.get('group')
    orders = request.json.get('orders', [])
    if not group: return jsonify({"status": "error", "message": "Missing group"}), 400
    
    current_ids = {str(o['id']) for o in orders}
    keys_to_delete = [oid for oid, odata in ACTIVE_ORDERS_REGISTRY.items() if odata.get('owner_group') == group and oid not in current_ids]
    for k in keys_to_delete: del ACTIVE_ORDERS_REGISTRY[k]
    for o in orders: ACTIVE_ORDERS_REGISTRY[str(o['id'])] = o
    return jsonify({"status": "success"})

@orders_bp.route('/api/export_orders', methods=['GET'])
def export_orders():
    try:
        confirmed_db = ConfirmedOrder.query.all()
        confirmed_orders_dict = {str(c.order_id): True for c in confirmed_db}
        export_data = []
        for oid, odata in ACTIVE_ORDERS_REGISTRY.items():
            export_data.append({
                "order_id": oid, 
                "owner_account": odata.get('owner_account'),
                "owner_group": odata.get('owner_group'), 
                "status": odata.get('status'), 
                "is_confirmed": confirmed_orders_dict.get(oid, False)
            })
        return jsonify({"status": "success", "total": len(export_data), "data": export_data})
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500

@orders_bp.route('/api/confirm_order', methods=['POST'])
def confirm_order():
    try:
        data = request.json
        order_id = str(data.get('order_id', '')).strip()
        action = data.get('action', 'confirmed')

        if not order_id:
            return jsonify({'status': 'error', 'message': 'Thiếu mã đơn hàng (order_id)'}), 400

        if action == 'confirmed':
            # Ưu tiên check registry (đơn đang active)
            order_data = ACTIVE_ORDERS_REGISTRY.get(order_id)
            
            # Nếu không có trong registry → fallback DB SavedOrder
            if not order_data:
                from models import SavedOrder
                saved = SavedOrder.query.filter_by(order_id=order_id).first()
                if not saved:
                    return jsonify({'status': 'error', 'message': f'Đơn {order_id} không tồn tại trong hệ thống!'}), 400
                try:
                    order_data = json.loads(saved.order_data) if saved.order_data else {}
                    order_data['status'] = saved.status
                except:
                    order_data = {'status': saved.status}

            # Chặn nếu đơn đã hủy/hoàn thành
            if str(order_data.get('status')) in ['40', '50', '80']:
                return jsonify({'status': 'error', 'message': f'Đơn {order_id} đã Hoàn thành hoặc Bị hủy, không thể xác nhận!'}), 400

            if not ConfirmedOrder.query.filter_by(order_id=order_id).first():
                db.session.add(ConfirmedOrder(order_id=order_id))
                db.session.commit()
                
        elif action == 'unconfirmed':
            ConfirmedOrder.query.filter_by(order_id=order_id).delete()
            db.session.commit()
            
        return jsonify({'status': 'success', 'message': f'Đã ghi nhận trạng thái {action} cho đơn {order_id}'})
    except Exception as e: 
        return jsonify({'status': 'error', 'message': str(e)}), 500

@orders_bp.route('/api/create_sell_ad_from_order', methods=['POST'])
def create_sell_ad_from_order():
    data = request.json
    order_id, group, fiat, pttt_name = data.get('order_id'), data.get('group'), data.get('fiat'), data.get('pttt_name', '').strip().upper()
    logs = []
    try: fiat_amount, price = float(data.get('fiat_amount', 0)), float(data.get('price', 0))
    except: return jsonify({"status": "error", "message": "Sai định dạng giá", "logs": logs}), 400

    raw_qty = fiat_amount / price
    quantity = math.ceil(raw_qty * 10000) / 10000.0
    ad_cfg = AdConfig.query.filter_by(group_name=group, fiat=fiat).first()
    sell_emails = [r.email for r in AccountRole.query.filter_by(role='sell').all()]

    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

    valid_accs = [a for a in all_accounts if a.get('email') in sell_emails and a.get('api_key')]
    if not valid_accs: return jsonify({"status": "error", "message": "Các ACC BÁN không có API Key", "logs": logs}), 400

    random.shuffle(valid_accs)
    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip and sys_cfg.proxy_port else None

    for acc in valid_accs:
        try:
            pay_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], "{}")
            res_pay = requests.post("https://api.bybit.com/v5/p2p/user/payment/list", headers=pay_headers, data="{}", proxies=proxies, timeout=15).json()
            if str(res_pay.get("retCode", res_pay.get("ret_code"))) != "0": continue
                
            matched_ids = [str(p["id"]) for p in res_pay.get("result", []) if str(p.get("id")) != "-1" and p.get("paymentConfigVo", {}).get("paymentName", "").strip().upper() == pttt_name]
            if not matched_ids: continue 

            raw_prefs = json.loads(ad_cfg.trading_prefs) if ad_cfg and ad_cfg.trading_prefs else {}
            bybit_prefs = {k: ("1" if str(v).lower() in ['true', '1', 'yes'] else "0") if k in ["hasUnPostAd", "isKyc", "isEmail", "isMobile", "hasRegisterTime", "hasOrderFinishNumberDay30", "hasCompleteRateDay30"] else v for k, v in raw_prefs.items()}

            payload = {
                "tokenId": "USDT", "currencyId": fiat.upper(), "side": "1", "priceType": "0", "premium": "",
                "price": "{:.4f}".format(price).rstrip('0').rstrip('.'), 
                "minAmount": "{:.2f}".format(fiat_amount).rstrip('0').rstrip('.'), 
                "maxAmount": "{:.2f}".format(fiat_amount).rstrip('0').rstrip('.'),
                "quantity": "{:.4f}".format(quantity).rstrip('0').rstrip('.'), 
                "paymentPeriod": "15", "itemType": "ORIGIN", "paymentIds": [random.choice(matched_ids)], 
                "remark": ad_cfg.remark or "" if ad_cfg else "", "tradingPreferenceSet": bybit_prefs
            }
            payload_str = json.dumps(payload)
            req_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], payload_str)
            res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/create", headers=req_headers, data=payload_str, proxies=proxies, timeout=15).json()
            
            if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
                item_id = res_bybit.get('result', {}).get('itemId', '')
                record = LinkedSellAd.query.filter_by(order_id=str(order_id)).first()
                if not record: db.session.add(LinkedSellAd(order_id=str(order_id), ad_id=item_id, account_email=acc['email']))
                else: record.ad_id, record.account_email = item_id, acc['email']
                db.session.commit()
                logs.append(f"Thành công! QC Bán ID: {item_id} ({acc['email']}) cho đơn {order_id}")
                return jsonify({"status": "success", "logs": logs})
        except Exception as e: continue

    logs.append(f"Thất bại: Không acc BÁN nào tạo được QC cho đơn {order_id} (PTTT: {pttt_name})")
    return jsonify({"status": "error", "message": f"Không có tài khoản BÁN đủ điều kiện.", "logs": logs}), 400