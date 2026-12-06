import hashlib, hmac, http.server, os, struct, subprocess, threading, time
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from urllib.parse import unquote, urlparse

MAX = 32 * 1024 * 1024
deadline = int(os.environ['BACKUP_DEADLINE'])
token = os.environ['BACKUP_TOKEN']
db = urlparse(os.environ['DATABASE_URL'])
assert len(token) >= 43 and db.hostname and '.' not in db.hostname
magic = b'MARAS-BACKUP-1\n'
recipient = serialization.load_pem_public_key(os.environ['BACKUP_PUBLIC_KEY'].encode())
assert isinstance(recipient, rsa.RSAPublicKey) and recipient.key_size >= 3072

def export():
    db_env = {'PATH': os.environ['PATH'], 'PGDATABASE': unquote(db.path.lstrip('/')), 'PGHOST': db.hostname,
              'PGPORT': str(db.port or 5432), 'PGUSER': unquote(db.username or ''),
              'PGPASSWORD': unquote(db.password or ''), 'PGCONNECT_TIMEOUT': '8',
              'PGOPTIONS': '-c default_transaction_read_only=on -c statement_timeout=120000'}
    proc = subprocess.Popen(['pg_dump','--format=custom','--no-password','--lock-wait-timeout=5s'],
                            env=db_env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    stop = threading.Timer(150, lambda: proc.kill() if proc.poll() is None else None)
    stop.daemon = True
    stop.start()
    try:
        with proc.stdout:
            plain = proc.stdout.read(MAX + 1)
        if len(plain) > MAX or proc.wait(timeout=5) or not plain.startswith(b'PGDMP'):
            raise ValueError('export failed')
        key = AESGCM.generate_key(bit_length=256)
        wrapped = recipient.encrypt(key, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),
                                                      algorithm=hashes.SHA256(), label=magic))
        nonce = os.urandom(12)
        header = magic + struct.pack('>H', len(wrapped)) + wrapped + nonce
        return header + AESGCM(key).encrypt(nonce, plain, header)
    finally:
        stop.cancel()
        if proc.poll() is None:
            proc.kill()
            proc.wait()

lock = threading.Lock()
attempted = False

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        global attempted
        if self.path == '/':
            self.send_response(204)
            self.end_headers()
            return
        if self.path != '/backup' or time.time() > deadline or not hmac.compare_digest(
            self.headers.get('Authorization', '').encode(), ('Bearer ' + token).encode()
        ):
            self.send_error(404)
            return
        with lock:
            if attempted:
                self.send_error(410)
                return
            attempted = True
        try:
            data = export()
        except (OSError, ValueError, subprocess.SubprocessError):
            self.send_error(502)
            return
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type','application/octet-stream')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Archive-SHA256',hashlib.sha256(data).hexdigest())
        self.end_headers()
        self.wfile.write(data)

if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','10000'))),Handler).serve_forever()
