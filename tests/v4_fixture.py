"""Self-contained loopback pair. Test accounts never use the hotel's actual DB."""
from contextlib import contextmanager, ExitStack
import os,secrets,sys,threading,tempfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import accounts,server,kimi

@contextmanager
def fixture(cloud=False):
    old=(accounts.HOME,accounts.DB,kimi.enabled)
    with tempfile.TemporaryDirectory(prefix='bagong-demo-') as tmp, ExitStack() as stack:
        try:
            accounts.HOME=Path(tmp)
            accounts.DB=Path(tmp)/'test.sqlite3'
            kimi.enabled=cloud
            server.init_data()
            for _ in range(25):
                guest=server.ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
                try:
                    desk=server.ThreadingHTTPServer(('127.0.0.1',guest.server_port+1),server.Handler)
                    break
                except (OSError,OverflowError):guest.server_close()
            else:raise RuntimeError('No unused pair of ports')
            for http,staff in [(guest,False),(desk,True)]:
                http.desk=staff
                thread=threading.Thread(target=http.serve_forever,args=(.05,),daemon=True)
                thread.start()
                stack.callback(http.server_close)
                stack.callback(http.shutdown)
            yield guest.server_port,desk.server_port
        finally:
            stack.close()
            server.store.clear()
            accounts.HOME,accounts.DB,kimi.enabled=old

def enroll(desk):
    desk.locator('#staffName').fill('礼宾一号')
    desk.locator('#staffPassword').fill(secrets.token_urlsafe(16))
    desk.locator('#setupCode').fill(accounts.setup_code())
    desk.locator('#signIn').click()
    desk.locator('#deskTab').wait_for(state='visible',timeout=10000)
