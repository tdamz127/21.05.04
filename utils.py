import time
import hmac
import hashlib

def get_bybit_headers(api_key, api_secret, payload_str="{}"):
    ts = str(int(time.time() * 1000))
    sig = hmac.new(
        bytes(api_secret, "utf-8"), 
        (ts + api_key + "5000" + payload_str).encode("utf-8"), 
        hashlib.sha256
    ).hexdigest()
    return {
        'X-BAPI-API-KEY': api_key, 
        'X-BAPI-SIGN': sig, 
        'X-BAPI-TIMESTAMP': ts, 
        'X-BAPI-RECV-WINDOW': "5000", 
        'Content-Type': 'application/json'
    }