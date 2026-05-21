from flask import Blueprint, request, jsonify
import requests
import time
import json
import random
from models import db, SystemConfig, AccountRole, AdConfig, OrderAssignment, LinkedSellAd, ConfirmedOrder, LinkedSellOrder, SavedOrder
from config import OLD_APP_URL, INTERNAL_SECRET_TOKEN, FIAT_PRICE_STATE
from utils import get_bybit_headers

dash_bp = Blueprint('dashboard', __name__)

@dash_bp.route('/api/get_buy_ads_dashboard', methods=['GET'])
def get_buy_ads_dashboard():
    group_name = request.args.get('group')
    if not group_name: return jsonify({"status": "error", "message": "Thiếu nhóm"}), 400
    try:
        configs, raw_ads, raw_pending_orders = [], [], []
        confirmed_db = ConfirmedOrder.query.all()
        confirmed_orders_dict = {str(c.order_id): True for c in confirmed_db}

        prices_data = []
        try:
            res_prices = requests.get(f"{OLD_APP_URL}/api/prices", timeout=10)
            if res_prices.status_code == 200:
                prices_data = res_prices.json().get('data', [])
        except: pass

        try:
            res1 = requests.get(f"{OLD_APP_URL}/api/get_market_config", timeout=10)
            if res1.status_code == 200: 
                configs = res1.json().get('data', [])
                local_ad_configs = AdConfig.query.filter_by(group_name=group_name).all()
                ad_cfg_map = {c.fiat.upper(): c for c in local_ad_configs}

                for c in configs: 
                    fiat = c.get('fiat', '').upper()
                    c_payments = set([str(x).strip().upper() for x in c.get('payments_active', [])])
                    
                    matched_price_raw = 0
                    matched_price_str = 'N/A'
                    fallback_raw = 0
                    fallback_str = 'N/A'
                    
                    for p in prices_data:
                        if p.get('currency', '').upper() == fiat:
                            p_payments = set([str(x).strip().upper() for x in p.get('payments', [])])
                            if fallback_str == 'N/A':
                                fallback_raw = float(p.get('buy_price_raw', 0))
                                fallback_str = str(p.get('buy_price', 'N/A'))
                            if not c_payments or not p_payments or (c_payments & p_payments):
                                matched_price_raw = float(p.get('buy_price_raw', 0))
                                matched_price_str = str(p.get('buy_price', 'N/A'))
                                break 
                    
                    if matched_price_str == 'N/A' and fallback_str != 'N/A':
                        matched_price_raw = fallback_raw
                        matched_price_str = fallback_str

                    local_cfg = ad_cfg_map.get(fiat)
                    margin_str = local_cfg.margin if local_cfg and local_cfg.margin else '0'
                    c['margin'] = margin_str
                    
                    try: margin_val = float(margin_str)
                    except: margin_val = 0
                        
                    offset = 0
                    decimals = 2
                    
                    if margin_val > 0:
                        if '.' in margin_str: decimals = len(margin_str.split('.')[1])
                        else: decimals = 0
                        
                        step = 10 ** -decimals
                        num_steps = int(round(margin_val / step))
                        
                        config_key = f"{fiat}_{','.join(sorted(list(c_payments)))}"
                        state = FIAT_PRICE_STATE.get(config_key)
                        if state and abs(state['base_price'] - matched_price_raw) < 1e-6 and state['margin'] == margin_str:
                            offset = state['offset']
                        else:
                            chosen_step = random.randint(-num_steps, num_steps)
                            offset = chosen_step * step
                            FIAT_PRICE_STATE[config_key] = {
                                'base_price': matched_price_raw,
                                'offset': offset,
                                'margin': margin_str
                            }
                        
                        new_price = matched_price_raw + offset
                        c['ref_price'] = new_price
                        c['ref_price_str'] = f"{new_price:.{max(2, decimals)}f}"
                        sign = "+" if offset >= 0 else ""
                        c['offset_str'] = f"{sign}{offset:.{max(2, decimals)}f}"
                    else:
                        c['ref_price'] = matched_price_raw
                        c['ref_price_str'] = matched_price_str
                        c['offset_str'] = ""
        except: pass
        
        buy_accounts = [acc.email for acc in AccountRole.query.filter_by(role='buy').all()]
        sell_accounts = [acc.email for acc in AccountRole.query.filter_by(role='sell').all()]
        
        try:
            res2 = requests.get(f"{OLD_APP_URL}/api/fetch_group_ads?group={group_name}", timeout=20)
            if res2.status_code == 200: raw_ads = res2.json().get('ads', [])
        except: pass
        try:
            res3 = requests.get(f"{OLD_APP_URL}/api/get_pending_orders?group={group_name}", timeout=10)
            if res3.status_code == 200: raw_pending_orders = res3.json().get('data', {}).get('items', [])
        except: pass

        sys_cfg = SystemConfig.query.first()
        proxies = None
        if sys_cfg and sys_cfg.proxy_ip and sys_cfg.proxy_port:
            p_url = f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}" if sys_cfg.proxy_user else f"http://{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"
            proxies = {"http": p_url, "https": p_url}

        headers_int = { 'X-Internal-Token': INTERNAL_SECRET_TOKEN }
        res_keys = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group_name}", headers=headers_int, timeout=10)
        all_accs = res_keys.json().get('accounts', []) if res_keys.status_code == 200 else []

        current_time = time.time()
        active_ids = []
        for po in raw_pending_orders:
            po_id = str(po['id'])
            active_ids.append(po_id)
            record = SavedOrder.query.filter_by(order_id=po_id).first()
            if not record:
                record = SavedOrder(order_id=po_id, account_email=po.get('account_name'), group_name=group_name)
                db.session.add(record)
            
            old_status = record.status
            new_status = str(po.get('status', '1'))
            record.order_data = json.dumps(po)
            record.status = new_status
            if old_status != new_status: record.updated_at = current_time
        db.session.commit()

        missing_orders = SavedOrder.query.filter_by(group_name=group_name).all()
        for mo in missing_orders:
            if mo.order_id not in active_ids and mo.status in ['1', '2', '10', '20', 'New', 'Pending', 'InProgress']:
                acc = next((a for a in all_accs if a.get('email') == mo.account_email), None)
                if acc and acc.get('api_key'):
                    try:
                        payload_str = json.dumps({"orderId": mo.order_id})
                        req_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], payload_str)
                        res_info = requests.post("https://api.bybit.com/v5/p2p/order/info", headers=req_headers, data=payload_str, proxies=proxies, timeout=5).json()
                        if str(res_info.get("retCode", res_info.get("ret_code"))) == "0":
                            result_data = res_info.get("result", {})
                            real_status = str(result_data.get("status", mo.status))
                            if mo.status != real_status:
                                mo.status = real_status
                                mo.updated_at = current_time
                            old_data = json.loads(mo.order_data) if mo.order_data else {}
                            old_data.update(result_data)
                            mo.order_data = json.dumps(old_data)
                    except: pass
        db.session.commit()

        all_sell_links_dict = {link.sell_order_id: link.buy_order_id for link in LinkedSellOrder.query.all()}
        all_db_orders = SavedOrder.query.filter_by(group_name=group_name).all()
        db_orders_parsed = []
        for d_ord in all_db_orders:
            parsed = json.loads(d_ord.order_data) if d_ord.order_data else {}
            parsed['db_status'] = d_ord.status
            parsed['updated_at'] = d_ord.updated_at
            if d_ord.order_id in all_sell_links_dict:
                parsed['linked_buy_order_id'] = all_sell_links_dict[d_ord.order_id]
            db_orders_parsed.append(parsed)

        buy_ads = [ad for ad in raw_ads if ad.get('account_email') in buy_accounts and str(ad.get('side')) == '0']
        pending_orders = [po for po in raw_pending_orders if po.get('account_name') in buy_accounts and str(po.get('side')) == '0']
        sell_pending_orders = [po for po in raw_pending_orders if po.get('account_name') in sell_accounts and str(po.get('side')) == '1']

        for spo in sell_pending_orders:
            spo_id = str(spo['id'])
            acc_email = spo.get('account_name')
            db_record = LinkedSellOrder.query.filter_by(sell_order_id=spo_id).first()
            if not db_record:
                acc = next((a for a in all_accs if a.get('email') == acc_email), None)
                if acc and acc.get('api_key'):
                    try:
                        payload_str = json.dumps({"orderId": spo_id})
                        req_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], payload_str)
                        res_info = requests.post("https://api.bybit.com/v5/p2p/order/info", headers=req_headers, data=payload_str, proxies=proxies, timeout=5).json()
                        if str(res_info.get("retCode", res_info.get("ret_code"))) == "0":
                            item_id = str(res_info.get("result", {}).get("itemId", ""))
                            linked_ad = LinkedSellAd.query.filter_by(ad_id=item_id).first()
                            if linked_ad:
                                new_link = LinkedSellOrder(buy_order_id=linked_ad.order_id, sell_order_id=spo_id, account_email=acc_email)
                                db.session.add(new_link)
                                db.session.commit()
                    except: pass

        linked_sell_orders_data = {}
        all_sell_links = LinkedSellOrder.query.all()
        for link in all_sell_links:
            matched_spo = next((spo for spo in sell_pending_orders if str(spo['id']) == link.sell_order_id), None)
            if matched_spo:
                if link.buy_order_id not in linked_sell_orders_data:
                    linked_sell_orders_data[link.buy_order_id] = []
                linked_sell_orders_data[link.buy_order_id].append(matched_spo)

        linked_ads_db = LinkedSellAd.query.all()
        linked_ads_data = {}
        for link in linked_ads_db:
            acc = next((a for a in all_accs if a.get('email') == link.account_email), None)
            if acc and acc.get('api_key'):
                try:
                    payload_str = json.dumps({"itemId": str(link.ad_id)})
                    req_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], payload_str)
                    res_p = requests.post("https://api.bybit.com/v5/p2p/item/info", headers=req_headers, data=payload_str, proxies=proxies, timeout=5).json()
                    if str(res_p.get("retCode", res_p.get("ret_code"))) == "0":
                        ad_info = res_p.get("result", {})
                        if ad_info:
                            ad_info['account_email'] = link.account_email
                            linked_ads_data[link.order_id] = ad_info
                except: pass
        
        return jsonify({
            "status": "success", "configs": configs, "all_ads": raw_ads, "all_pending_orders": raw_pending_orders,
            "buy_ads": buy_ads, "pending_orders": pending_orders,
            "confirmed_orders": confirmed_orders_dict, "linked_sell_ads": linked_ads_data,
            "linked_sell_orders": linked_sell_orders_data, "saved_orders_history": db_orders_parsed
        })
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500