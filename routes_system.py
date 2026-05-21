import json
import requests
from flask import Blueprint, render_template, request, jsonify
import os
import glob
import sqlite3
from models import db, SystemConfig, AccountRole, AccountUid
from config import OLD_APP_URL, INTERNAL_SECRET_TOKEN
from utils import get_bybit_headers
from utils_uid import save_account_uid

sys_bp = Blueprint('system', __name__)


def _build_proxies():
    """Tạo dict proxy từ SystemConfig (nếu có), để gọi Bybit."""
    sys_cfg = SystemConfig.query.first()
    if not sys_cfg or not sys_cfg.proxy_ip or not sys_cfg.proxy_port:
        return None
    if sys_cfg.proxy_user:
        p_url = f"http://{sys_cfg.proxy_user}:{sys_cfg.proxy_pass}@{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"
    else:
        p_url = f"http://{sys_cfg.proxy_ip}:{sys_cfg.proxy_port}"
    return {"http": p_url, "https": p_url}


def _fetch_uid_from_bybit(api_key, api_secret, proxies):
    """Gọi Bybit /v5/p2p/user/personal/info để lấy userId. Trả về string hoặc None."""
    try:
        payload_str = "{}"
        req_headers = get_bybit_headers(api_key, api_secret, payload_str)
        rb = requests.post(
            "https://api.bybit.com/v5/p2p/user/personal/info",
            headers=req_headers,
            data=payload_str,
            proxies=proxies,
            timeout=10
        ).json()
        if str(rb.get("retCode", rb.get("ret_code"))) == "0":
            return rb.get("result", {}).get("userId")
    except Exception:
        return None
    return None


def _backfill_missing_uids(accounts):
    """
    Nhận list account từ app cũ (đã có api_key/api_secret).
    Với mọi acc CHƯA có UID trong DB -> gọi Bybit lấy UID rồi lưu.
    Trả về dict uid_map { email: uid } cập nhật.
    """
    uid_map = {r.email: r.uid for r in AccountUid.query.all()}
    proxies = _build_proxies()

    for acc in accounts:
        email = acc.get('email')
        if not email or uid_map.get(email):
            continue  # đã có UID rồi -> skip

        api_key = acc.get('api_key')
        api_secret = acc.get('api_secret')
        if not api_key or not api_secret:
            continue  # acc thiếu key -> không lấy được

        uid = _fetch_uid_from_bybit(api_key, api_secret, proxies)
        if uid:
            save_account_uid(email, uid)
            uid_map[email] = str(uid)

    return uid_map


@sys_bp.route('/')
def index():
    config = SystemConfig.query.first()
    app_name = os.environ.get('APP_NAME', 'HỆ THỐNG')
    return render_template('index.html', core_group=config.core_group_name, app_name=app_name)


@sys_bp.route('/api/get_groups', methods=['GET'])
def get_groups():
    try:
        res = requests.get(f"{OLD_APP_URL}/api/get_bb_sp_groups", timeout=10)
        if res.status_code == 200:
            return jsonify(res.json())
        return jsonify({"status": "error", "message": "App cũ trả về lỗi HTTP"}), 500
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500


@sys_bp.route('/api/get_accounts', methods=['GET'])
def get_accounts():
    group_name = request.args.get('group')
    if not group_name:
        return jsonify({"status": "error", "message": "Thiếu tên nhóm"}), 400
    try:
        headers = {'X-Internal-Token': INTERNAL_SECRET_TOKEN}
        res = requests.get(f"{OLD_APP_URL}/api/internal/get_keys?group={group_name}", headers=headers, timeout=10)
        if res.status_code != 200:
            return jsonify({"status": "error", "message": "App cũ trả về lỗi HTTP"}), 500

        accounts = res.json().get('accounts', [])

        # >>> Rà & tự bổ sung UID còn thiếu (gọi Bybit personal/info)
        uid_map = _backfill_missing_uids(accounts)

        accounts_data = []
        for acc in accounts:
            email = acc.get('email')
            api_key = acc.get('api_key', '')
            masked_api = f"{api_key[:5]}***{api_key[-5:]}" if api_key and len(api_key) >= 10 else ("***" if api_key else "")
            record = AccountRole.query.filter_by(email=email).first()
            accounts_data.append({
                "email": email,
                "masked_api": masked_api,
                "role": record.role if record else 'none',
                "uid": uid_map.get(email, "")
            })
        return jsonify({"status": "success", "accounts": accounts_data})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500


@sys_bp.route('/api/save_config', methods=['POST'])
def save_config():
    data = request.json
    try:
        config = SystemConfig.query.first()
        config.core_group_name = data.get('core_group')
        for acc in data.get('accounts', []):
            record = AccountRole.query.filter_by(email=acc['email']).first()
            if not record:
                db.session.add(AccountRole(email=acc['email'], role=acc['role']))
            else:
                record.role = acc['role']
        db.session.commit()
        return jsonify({"status": "success", "message": "Đã lưu cấu hình thành công!"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500


@sys_bp.route('/api/get_proxy', methods=['GET'])
def get_proxy():
    config = SystemConfig.query.first()
    return jsonify({"status": "success", "proxy": {
        "ip": config.proxy_ip or "",
        "port": config.proxy_port or "",
        "user": config.proxy_user or "",
        "pass": config.proxy_pass or ""
    }})


@sys_bp.route('/api/save_proxy', methods=['POST'])
def save_proxy():
    try:
        config = SystemConfig.query.first()
        config.proxy_ip = request.json.get('ip')
        config.proxy_port = request.json.get('port')
        config.proxy_user = request.json.get('user')
        config.proxy_pass = request.json.get('pass')
        db.session.commit()
        return jsonify({"status": "success", "message": "Đã lưu Proxy!"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500


@sys_bp.route('/api/get_schedule', methods=['GET'])
def get_schedule():
    config = SystemConfig.query.first()
    return jsonify({
        "status": "success",
        "schedule": json.loads(config.work_schedule) if config and config.work_schedule else {"enabled": False, "days": {}}
    })


@sys_bp.route('/api/save_schedule', methods=['POST'])
def save_schedule():
    try:
        config = SystemConfig.query.first()
        config.work_schedule = json.dumps(request.json.get('schedule', {}))
        db.session.commit()
        return jsonify({"status": "success"})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@sys_bp.route('/api/get_telegram', methods=['GET'])
def get_telegram():
    config = SystemConfig.query.first()
    return jsonify({
        "status": "success",
        "telegram": {
            "bot_token": config.telegram_bot_token or "",
            "chat_id": config.telegram_chat_id or ""
        }
    })


@sys_bp.route('/api/save_telegram', methods=['POST'])
def save_telegram():
    try:
        config = SystemConfig.query.first()
        config.telegram_bot_token = (request.json.get('bot_token') or "").strip()
        config.telegram_chat_id = (request.json.get('chat_id') or "").strip()
        db.session.commit()
        return jsonify({"status": "success", "message": "Đã lưu cấu hình Telegram!"})
    except Exception as e:
        db.session.rollback()
        return jsonify({"status": "error", "message": str(e)}), 500


@sys_bp.route('/api/test_telegram', methods=['POST'])
def test_telegram():
    """Gửi 1 tin nhắn test trực tiếp từ server (để xác nhận token/chat_id đúng)."""
    try:
        config = SystemConfig.query.first()
        token = (config.telegram_bot_token or "").strip()
        chat_id = (config.telegram_chat_id or "").strip()
        if not token or not chat_id:
            return jsonify({"status": "error", "message": "Chưa cấu hình bot_token và chat_id!"}), 400
        app_name = os.environ.get('APP_NAME', 'HỆ THỐNG')
        msg = f"✅ <b>[{app_name}]</b> Test Telegram thành công!\n⏰ {__import__('datetime').datetime.now().strftime('%Y-%m-%d %H:%M:%S')}"
        url = f"https://api.telegram.org/bot{token}/sendMessage"
        r = requests.post(url, json={"chat_id": chat_id, "text": msg, "parse_mode": "HTML"}, timeout=10)
        rj = r.json()
        if rj.get("ok"):
            return jsonify({"status": "success", "message": "Đã gửi test, kiểm tra Telegram!"})
        return jsonify({"status": "error", "message": rj.get("description", "Telegram trả lỗi")}), 400
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500

@sys_bp.route('/api/export_all_accounts', methods=['GET'])
def export_all_accounts():
    """
    Quét tất cả file *.sqlite (cả thư mục project lẫn instance/),
    lấy danh sách tài khoản đang được gán role 'buy' hoặc 'sell'.
    """
    try:
        base_dir = os.path.dirname(os.path.abspath(__file__))

        # Tìm mọi file .sqlite trong base_dir và các thư mục con (instance/, ...)
        db_files = []
        for root, _, files in os.walk(base_dir):
            for f in files:
                if f.endswith(".sqlite") or f.endswith(".db"):
                    db_files.append(os.path.join(root, f))
        db_files = sorted(set(db_files))

        merged = {}
        scanned = []
        for db_path in db_files:
            db_filename = os.path.basename(db_path)
            try:
                conn = sqlite3.connect(db_path)
                conn.row_factory = sqlite3.Row
                cur = conn.cursor()

                # Bỏ qua file sqlite không phải DB của app (không có bảng account_role)
                tbls = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
                if "account_role" not in tbls:
                    conn.close()
                    continue

                scanned.append(db_path)

                app_group = ""
                try:
                    row = cur.execute("SELECT core_group_name FROM system_config LIMIT 1").fetchone()
                    if row and row["core_group_name"]:
                        app_group = row["core_group_name"]
                except Exception:
                    pass

                uid_map = {}
                if "account_uid" in tbls:
                    try:
                        for r in cur.execute("SELECT email, uid FROM account_uid").fetchall():
                            uid_map[r["email"]] = r["uid"]
                    except Exception:
                        pass

                try:
                    rows = cur.execute(
                        "SELECT email, role FROM account_role WHERE role IN ('buy', 'sell')"
                    ).fetchall()
                except Exception:
                    rows = []

                for r in rows:
                    email = r["email"]
                    role = r["role"]
                    if not email:
                        continue
                    if email not in merged:
                        merged[email] = {
                            "email": email,
                            "uid": uid_map.get(email, ""),
                            "roles": []
                        }
                    merged[email]["roles"].append({
                        "app_group": app_group,
                        "db_file": db_filename,
                        "role": role
                    })
                    if not merged[email]["uid"] and uid_map.get(email):
                        merged[email]["uid"] = uid_map.get(email)

                conn.close()
            except Exception:
                continue

        data = list(merged.values())
        return jsonify({
            "status": "success",
            "total": len(data),
            "scanned_db_files": scanned,   # giúp debug
            "data": data
        })
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500