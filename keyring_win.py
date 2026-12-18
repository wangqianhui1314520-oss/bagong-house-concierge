"""Store only the Markyin API token in Windows Credential Manager, for this user."""
import ctypes as ct, os, getpass
from ctypes import wintypes as w
TARGET='BagongHouse-SAIG32/llm.markyin.com'
class Cred(ct.Structure):
    _fields_=[('Flags',w.DWORD),('Type',w.DWORD),('TargetName',w.LPWSTR),('Comment',w.LPWSTR),
        ('LastWritten',w.FILETIME),('CredentialBlobSize',w.DWORD),('CredentialBlob',ct.c_void_p),
        ('Persist',w.DWORD),('AttributeCount',w.DWORD),('Attributes',ct.c_void_p),
        ('TargetAlias',w.LPWSTR),('UserName',w.LPWSTR)]
def read_key():
    val=os.getenv('BAGONG_MARKYIN_KEY','').strip()
    if val or os.name!='nt':return val
    lib=ct.windll.advapi32
    obj=ct.POINTER(Cred)()
    if not lib.CredReadW(TARGET,1,0,ct.byref(obj)):return ''
    try:
        c=obj.contents
        return ct.string_at(c.CredentialBlob,c.CredentialBlobSize).decode('utf-16-le').strip()
    finally:lib.CredFree(obj)
def save_key(text):
    if not text.isascii() or not 24<len(text)<1024 or any(c.isspace() for c in text):raise ValueError('invalid key format')
    raw=text.encode('utf-16-le')
    arr=ct.create_string_buffer(raw)
    cred=Cred(Type=1,TargetName=TARGET,UserName='BagongHouse',Persist=2,CredentialBlobSize=len(raw),CredentialBlob=ct.addressof(arr))
    if not ct.windll.advapi32.CredWriteW(ct.byref(cred),0):raise ct.WinError()
if __name__=='__main__':
    value=getpass.getpass('Markyin API key (hidden): ').strip()
    if value:
        save_key(value)
        print('Credentials saved.' if read_key()==value else 'Check environment override.')
