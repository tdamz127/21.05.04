from flask import Blueprint, request, jsonify
import requests
import json
import random
from models import db, SystemConfig, AccountRole, AdConfig, LinkedSellAd
from config import OLD_APP_URL, INTERNAL_SECRET_TOKEN, FIAT_PRICE_STATE
from utils import get_bybit_headers

ads_bp = Blueprint('ads', __name__)

@ads_bp.route('/api/get_ad_config', methods=['GET'])
def get_ad_config():
    group, fiat = request.args.get('group'), request.args.get('fiat')
    record = AdConfig.query.filter_by(group_name=group, fiat=fiat).first()
    if record: return jsonify({"status": "success", "data": {"minUsdt": record.min_usdt, "maxUsdt": record.max_usdt, "quantity": record.quantity, "margin": record.margin, "remark": record.remark, "tradingPreferenceSet": json.loads(record.trading_prefs) if record.trading_prefs else {}}})
    return jsonify({"status": "empty", "data": {}})

@ads_bp.route('/api/save_ad_config', methods=['POST'])
def save_ad_config():
    data = request.json
    try:
        record = AdConfig.query.filter_by(group_name=data.get('group'), fiat=data.get('fiat')).first()
        if not record:
            record = AdConfig(group_name=data.get('group'), fiat=data.get('fiat'))
            db.session.add(record)
        record.min_usdt = data.get('minUsdt')
        record.max_usdt = data.get('maxUsdt')
        record.quantity = data.get('quantity')
        record.margin = data.get('margin', '0')
        record.payment_period = '30'
        record.remark = data.get('remark')
        record.trading_prefs = json.dumps(data.get('tradingPreferenceSet', {}))
        db.session.commit()
        return jsonify({"status": "success", "message": "Đã lưu cấu hình Quảng cáo!"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500

@ads_bp.route('/api/get_ad_info', methods=['POST'])
def get_ad_info():
    data = request.json
    group, email, item_id = data.get('group'), data.get('email'), data.get('item_id')
    if not group or not email or not item_id: return jsonify({"status": "error", "message": "Thiếu thông tin gửi lên"}), 400
    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500

    target_acc = next((a for a in all_accounts if a.get('email') == email), None)
    if not target_acc or not target_acc.get('api_key'): return jsonify({"status": "error", "message": "Tài khoản không có API Key!"}), 400

    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip else None

    try:
        payload_str = json.dumps({"itemId": str(item_id)})
        req_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], payload_str)
        res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/info", headers=req_headers, data=payload_str, proxies=proxies, timeout=15).json()
        if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
            return jsonify({"status": "success", "data": res_bybit.get("result", {})})
        else:
            return jsonify({"status": "error", "message": res_bybit.get('retMsg', res_bybit.get('ret_msg'))})
    except Exception as e: return jsonify({"status": "error", "message": str(e)}), 500

@ads_bp.route('/api/cancel_ad', methods=['POST'])
def cancel_ad():
    data = request.json
    group, email, item_id = data.get('group'), data.get('email'), data.get('item_id')
    logs = []
    if not group or not email or not item_id: return jsonify({"status": "error", "message": "Thiếu thông tin", "logs": logs}), 400

    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

    target_acc = next((a for a in all_accounts if a.get('email') == email), None)
    if not target_acc or not target_acc.get('api_key'): return jsonify({"status": "error", "message": "API Key ko hợp lệ", "logs": logs}), 400

    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip else None

    try:
        payload_str = json.dumps({"itemId": str(item_id)})
        req_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], payload_str)
        logs.append(f"Đang gửi lệnh Xóa...")
        res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/cancel", headers=req_headers, data=payload_str, proxies=proxies, timeout=15).json()
        
        if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
            LinkedSellAd.query.filter_by(ad_id=str(item_id)).delete()
            db.session.commit()
            logs.append(f"Thành công: Đã xóa hoàn toàn QC {item_id}.")
            return jsonify({"status": "success", "message": "Đã xóa", "logs": logs})
        else:
            err_msg = res_bybit.get('retMsg', res_bybit.get('ret_msg'))
            logs.append(f"Thất bại: {err_msg}")
            return jsonify({"status": "error", "message": err_msg, "logs": logs})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

@ads_bp.route('/api/auto_create_ad', methods=['POST'])
def auto_create_ad():
    data = request.json
    group, fiat, pttt_str = data.get('group'), data.get('fiat'), data.get('pttt_str', '')
    logs = []
    ad_cfg = AdConfig.query.filter_by(group_name=group, fiat=fiat).first()
    if not ad_cfg:
        return jsonify({"status": "error", "message": f"Chưa có Cấu hình QC.", "logs": logs}), 400

    min_usdt, max_usdt, qty = float(ad_cfg.min_usdt or 0), float(ad_cfg.max_usdt or 0), float(ad_cfg.quantity or 0)
    buy_emails = [r.email for r in AccountRole.query.filter_by(role='buy').all()]
    allowed_payment_names = [p.strip().upper() for p in pttt_str.split(',') if p.strip()]
    required_count = len(allowed_payment_names)

    if not buy_emails:
        logs.append("❌ Không có tài khoản nào được gán role MUA.")
        return jsonify({"status": "error", "message": "Không có tài khoản MUA!", "logs": logs}), 400

    if required_count == 0:
        logs.append("❌ Cấu hình không có PTTT nào.")
        return jsonify({"status": "error", "message": "Cấu hình không có PTTT!", "logs": logs}), 400

    buy_price_str = "0"
    buy_price_raw = 0
    try:
        res_prices = requests.get(f"{OLD_APP_URL}/api/prices", timeout=10)
        for p in res_prices.json().get('data', []):
            if p.get('currency', '').upper() == fiat.upper():
                p_payments = set([pay.strip().upper() for pay in p.get('payments', [])])
                if (not set(allowed_payment_names) and not p_payments) or (set(allowed_payment_names) & p_payments):
                    buy_price_str = str(p.get('buy_price', '0')).replace(',', '')
                    buy_price_raw = float(p.get('buy_price_raw', 0))
                    break
    except Exception as e:
        logs.append(f"⚠️ Lỗi khi kéo giá từ app cũ: {e}")

    if buy_price_raw <= 0:
        logs.append(f"❌ Không lấy được giá cho {fiat} với PTTT [{pttt_str}].")
        return jsonify({"status": "error", "message": "Ko kéo được giá!", "logs": logs}), 400

    margin_str = str(ad_cfg.margin or '0')
    try:
        margin_val = float(margin_str)
    except:
        margin_val = 0

    if margin_val > 0:
        decimals = len(margin_str.split('.')[1]) if '.' in margin_str else 0
        step = 10 ** -decimals
        num_steps = int(round(margin_val / step))

        # ĐỒNG BỘ CACHE KEY VỚI routes_dashboard.py
        config_key = f"{fiat.upper()}_{','.join(sorted(allowed_payment_names))}"
        state = FIAT_PRICE_STATE.get(config_key)
        if state and abs(state['base_price'] - buy_price_raw) < 1e-6 and state['margin'] == margin_str:
            rand_offset = state['offset']
        else:
            rand_offset = random.randint(-num_steps, num_steps) * step
            FIAT_PRICE_STATE[config_key] = {'base_price': buy_price_raw, 'offset': rand_offset, 'margin': margin_str}
        buy_price_raw += rand_offset
        buy_price_str = f"{buy_price_raw:.{max(2, decimals)}f}"

    fiat_min, fiat_max = min_usdt * buy_price_raw, max_usdt * buy_price_raw

    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}",
                           headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e:
        return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

    valid_accs = [a for a in all_accounts if a.get('email') in buy_emails and a.get('api_key')]
    if not valid_accs:
        logs.append("❌ Không tìm thấy tài khoản MUA nào có API Key hợp lệ trong nhóm.")
        return jsonify({"status": "error", "message": "Ko có acc MUA hợp lệ!", "logs": logs}), 400

    random.shuffle(valid_accs)

    sys_cfg = SystemConfig.query.first()
    proxies = {
        "http":  f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}",
        "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"
    } if sys_cfg and sys_cfg.proxy_ip else None

    is_success, success_msg = False, ""
    last_errors = []  # Tổng hợp lỗi để báo về UI khi thất bại

    for acc in valid_accs:
        email = acc.get('email', '?')
        try:
            # 1) Lấy danh sách PTTT của acc
            try:
                pay_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], "{}")
                res_pay = requests.post("https://api.bybit.com/v5/p2p/user/payment/list",
                                        headers=pay_headers, data="{}",
                                        proxies=proxies, timeout=15).json()
            except Exception as e:
                err = f"[{email}] ⚠️ Lỗi gọi payment/list: {e}"
                logs.append(err); last_errors.append(err)
                continue

            ret_code = str(res_pay.get("retCode", res_pay.get("ret_code", "?")))
            if ret_code != "0":
                err_msg = res_pay.get("retMsg", res_pay.get("ret_msg", "Lỗi không rõ"))
                err = f"[{email}] ⚠️ payment/list lỗi (retCode={ret_code}): {err_msg}"
                logs.append(err); last_errors.append(err)
                continue

            fetched_payments = res_pay.get("result", []) or []
            valid_pids = []
            available_names = []
            for p in fetched_payments:
                if str(p.get("id")) == "-1":
                    continue
                pname = p.get("paymentConfigVo", {}).get("paymentName", "").strip()
                if pname:
                    available_names.append(pname)
                if pname.upper() in allowed_payment_names:
                    valid_pids.append(str(p["id"]))

            # >>> YÊU CẦU ACC PHẢI CÓ ĐỦ TẤT CẢ PTTT TRONG CẤU HÌNH <<<
            available_upper = [n.upper() for n in available_names]
            missing = [n for n in allowed_payment_names if n not in available_upper]
            if missing or len(valid_pids) < required_count:
                err = f"[{email}] ❌ Acc thiếu PTTT [{', '.join(missing) or 'không rõ'}]"
                logs.append(err); last_errors.append(err)
                continue

            # 2) Build payload và gọi item/create
            raw_prefs = json.loads(ad_cfg.trading_prefs) if ad_cfg and ad_cfg.trading_prefs else {}
            bybit_prefs = {
                k: (("1" if str(v).lower() in ['true', '1', 'yes'] else "0")
                    if k in ["hasUnPostAd", "isKyc", "isEmail", "isMobile",
                             "hasRegisterTime", "hasOrderFinishNumberDay30",
                             "hasCompleteRateDay30", "hasNationalLimit"]
                    else str(v))
                for k, v in raw_prefs.items()
            }

            payload = {
                "tokenId": "USDT", "currencyId": fiat.upper(), "side": "0",
                "priceType": "0", "premium": "",
                "price": buy_price_str,
                "minAmount": "{:.2f}".format(fiat_min).rstrip('0').rstrip('.'),
                "maxAmount": "{:.2f}".format(fiat_max).rstrip('0').rstrip('.'),
                "quantity": str(qty),
                "paymentPeriod": "30", "itemType": "ORIGIN",
                "paymentIds": valid_pids,
                "remark": ad_cfg.remark or "",
                "tradingPreferenceSet": bybit_prefs
            }
            payload_str = json.dumps(payload)

            try:
                req_headers = get_bybit_headers(acc['api_key'], acc['api_secret'], payload_str)
                res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/create",
                                          headers=req_headers, data=payload_str,
                                          proxies=proxies, timeout=15).json()
            except Exception as e:
                err = f"[{email}] ⚠️ Lỗi gọi item/create: {e}"
                logs.append(err); last_errors.append(err)
                continue

            ret_code = str(res_bybit.get("retCode", res_bybit.get("ret_code", "?")))
            if ret_code == "0":
                ads_id = res_bybit.get('result', {}).get('itemId', '')
                success_msg = f"Thành công! Ads ID: {ads_id} ({email}) - Gắn đủ {len(valid_pids)} PTTT."
                logs.append(success_msg)
                is_success = True
                break
            else:
                err_msg = res_bybit.get('retMsg', res_bybit.get('ret_msg', 'Lỗi không rõ'))
                err = f"[{email}] ❌ Bybit từ chối tạo QC (retCode={ret_code}): {err_msg}"
                logs.append(err); last_errors.append(err)
                continue

        except Exception as e:
            err = f"[{email}] ⚠️ Exception: {e}"
            logs.append(err); last_errors.append(err)
            continue

    if is_success:
        return jsonify({"status": "success", "message": success_msg, "logs": logs})

    summary = last_errors[-1] if last_errors else "Tạo QC thất bại (không rõ lý do)."
    logs.append(f"❌ Đã thử hết {len(valid_accs)} tài khoản nhưng không acc nào có ĐỦ {required_count} PTTT yêu cầu.")
    return jsonify({"status": "error", "message": summary, "logs": logs}), 400

    summary = last_errors[-1] if last_errors else "Tạo QC thất bại (không rõ lý do)."
    logs.append(f"❌ Đã thử hết {len(valid_accs)} tài khoản nhưng đều thất bại.")
    return jsonify({"status": "error", "message": summary, "logs": logs}), 400

@ads_bp.route('/api/update_ad', methods=['POST'])
def update_ad():
    data = request.json
    group, email, item_id, pttt_str = data.get('group'), data.get('email'), data.get('id'), data.get('pttt_str', '')  
    logs = []

    try:
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res.json().get('accounts', []) if res.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

    target_acc = next((a for a in all_accounts if a.get('email') == email), None)
    if not target_acc or not target_acc.get('api_key'): return jsonify({"status": "error", "message": "API Key ko hợp lệ", "logs": logs}), 400

    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip else None

    allowed_payment_names = [p.strip().upper() for p in pttt_str.split(',') if p.strip()]
    valid_pids = []
    
    if allowed_payment_names:
        try:
            pay_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], "{}")
            res_pay = requests.post("https://api.bybit.com/v5/p2p/user/payment/list", headers=pay_headers, data="{}", proxies=proxies, timeout=15).json()
            if str(res_pay.get("retCode", res_pay.get("ret_code"))) == "0":
                for p in res_pay.get("result", []):
                    if str(p.get("id")) != "-1" and p.get("paymentConfigVo", {}).get("paymentName", "").strip().upper() in allowed_payment_names:
                        valid_pids.append(str(p["id"]))
        except: pass

        final_payment_ids = valid_pids if valid_pids else data.get('paymentIds', [])
    raw_prefs = data.get('tradingPreferenceSet', {})
    bybit_prefs = {k: ("1" if str(v).lower() in ['true', '1', 'yes'] else "0") if k in ["hasUnPostAd", "isKyc", "isEmail", "isMobile", "hasRegisterTime", "hasOrderFinishNumberDay30", "hasCompleteRateDay30", "hasNationalLimit"] else str(v) for k, v in raw_prefs.items()}

    payload = {
        "id": str(item_id), "priceType": "0", "premium": "", "price": str(data.get('price', '')),
        "minAmount": str(data.get('minAmount', '')), "maxAmount": str(data.get('maxAmount', '')),
        "quantity": str(data.get('quantity', '')), "paymentPeriod": str(data.get('paymentPeriod', '15')),
        "remark": str(data.get('remark', '')), "actionType": "MODIFY", "paymentIds": final_payment_ids,
        "tradingPreferenceSet": bybit_prefs
    }

    try:
        payload_str = json.dumps(payload)
        req_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], payload_str)
        res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/update", headers=req_headers, data=payload_str, proxies=proxies, timeout=15).json()
        
        if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
            return jsonify({"status": "success", "message": "Đã cập nhật", "logs": logs})
        else:
            return jsonify({"status": "error", "message": res_bybit.get('retMsg', res_bybit.get('ret_msg')), "logs": logs})
    except Exception as e: return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

@ads_bp.route('/api/turn_off_ads', methods=['POST'])
def turn_off_ads():
    data = request.json
    group, ad_type = data.get('group'), data.get('type', 'all') 
    logs = []
    if not group: return jsonify({"status": "error", "message": "Thiếu thông tin nhóm", "logs": logs}), 400

    try:
        res_keys = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group}", headers={'X-Internal-Token': INTERNAL_SECRET_TOKEN}, timeout=10)
        all_accounts = res_keys.json().get('accounts', []) if res_keys.status_code == 200 else []
        res_ads = requests.get(f"{OLD_APP_URL}/api/fetch_group_ads?group={group}", timeout=20)
        all_ads = res_ads.json().get('ads', []) if res_ads.status_code == 200 else []
    except Exception as e: return jsonify({"status": "error", "message": str(e), "logs": logs}), 500

    buy_accounts = [acc.email for acc in AccountRole.query.filter_by(role='buy').all()]
    sell_accounts = [acc.email for acc in AccountRole.query.filter_by(role='sell').all()]

    sys_cfg = SystemConfig.query.first()
    proxies = {"http": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}", "https": f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"} if sys_cfg and sys_cfg.proxy_ip else None

    success_count, fail_count = 0, 0
    target_ads = []
    for ad in all_ads:
        if str(ad.get('status', '0')) != "10": continue
        email, side = ad.get('account_email'), str(ad.get('side')) 
        if side == '0' and email in buy_accounts and ad_type != 'sell': target_ads.append(ad)
        elif side == '1' and email in sell_accounts and ad_type != 'buy': target_ads.append(ad)

    for ad in target_ads:
        email, item_id = ad.get('account_email'), str(ad.get('id'))
        target_acc = next((a for a in all_accounts if a.get('email') == email), None)
        if not target_acc or not target_acc.get('api_key'):
            fail_count += 1
            continue
            
        try:
            payload_str = json.dumps({"itemId": item_id})
            req_headers = get_bybit_headers(target_acc['api_key'], target_acc['api_secret'], payload_str)
            res_bybit = requests.post("https://api.bybit.com/v5/p2p/item/cancel", headers=req_headers, data=payload_str, proxies=proxies, timeout=10).json()
            
            if str(res_bybit.get("retCode", res_bybit.get("ret_code"))) == "0":
                LinkedSellAd.query.filter_by(ad_id=item_id).delete()
                db.session.commit()
                success_count += 1
            else: fail_count += 1
        except Exception as e: fail_count += 1

    return jsonify({"status": "success", "message": f"Tắt {success_count} QC thành công", "logs": logs})