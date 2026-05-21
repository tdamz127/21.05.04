from models import db, AccountUid
import time

def save_account_uid(email, uid):
    """Lưu (hoặc cập nhật) cặp email <-> uid của Bybit vào DB."""
    if not email or not uid:
        return
    try:
        uid_str = str(uid).strip()
        if not uid_str:
            return
        record = AccountUid.query.filter_by(email=email).first()
        if not record:
            db.session.add(AccountUid(email=email, uid=uid_str, updated_at=time.time()))
        else:
            if record.uid != uid_str:
                record.uid = uid_str
                record.updated_at = time.time()
        db.session.commit()
    except Exception:
        db.session.rollback()


def get_uid_map():
    """Trả về dict { email: uid } cho mọi tài khoản đã biết."""
    try:
        return {r.email: r.uid for r in AccountUid.query.all()}
    except Exception:
        return {}