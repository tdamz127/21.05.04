from flask_sqlalchemy import SQLAlchemy
import time

db = SQLAlchemy()

class SystemConfig(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    core_group_name = db.Column(db.String(100), nullable=True)
    proxy_ip = db.Column(db.String(50), nullable=True)
    proxy_port = db.Column(db.String(10), nullable=True)
    proxy_user = db.Column(db.String(50), nullable=True)
    proxy_pass = db.Column(db.String(50), nullable=True)
    work_schedule = db.Column(db.Text, nullable=True)
    telegram_bot_token = db.Column(db.String(200), nullable=True)   # <- THÊM
    telegram_chat_id = db.Column(db.String(100), nullable=True)     # <- THÊM

class AccountRole(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(150), unique=True, nullable=False)
    role = db.Column(db.String(50), default='none')

class AdConfig(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    group_name = db.Column(db.String(100), nullable=False)
    fiat = db.Column(db.String(20), nullable=False)
    min_usdt = db.Column(db.String(50))
    max_usdt = db.Column(db.String(50))
    quantity = db.Column(db.String(50))
    margin = db.Column(db.String(50), default='0')
    payment_ids = db.Column(db.String(200)) 
    payment_period = db.Column(db.String(20))
    remark = db.Column(db.Text)
    trading_prefs = db.Column(db.Text)

class OrderAssignment(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.String(100), unique=True, nullable=False)
    assigned_group = db.Column(db.String(100), nullable=True)

class LinkedSellAd(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.String(100), unique=True, nullable=False)
    ad_id = db.Column(db.String(100), nullable=False)
    account_email = db.Column(db.String(150), nullable=False)

class ConfirmedOrder(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.String(100), unique=True, nullable=False)

class LinkedSellOrder(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    buy_order_id = db.Column(db.String(100), nullable=False)
    sell_order_id = db.Column(db.String(100), unique=True, nullable=False)
    account_email = db.Column(db.String(150), nullable=False)

class SavedOrder(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.String(100), unique=True, nullable=False)
    account_email = db.Column(db.String(150))
    group_name = db.Column(db.String(100))
    order_data = db.Column(db.Text) 
    status = db.Column(db.String(50), default='1')
    updated_at = db.Column(db.Float, default=time.time)

class AccountUid(db.Model):
    __tablename__ = 'account_uid'
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(150), unique=True, nullable=False)
    uid = db.Column(db.String(50), nullable=False)
    updated_at = db.Column(db.Float, default=time.time)