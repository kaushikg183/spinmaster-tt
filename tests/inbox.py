"""Run against a local Firestore emulator on port 8499 with inbox.rules included."""
import base64, json, time, uuid
from urllib.request import Request, urlopen
from urllib.error import HTTPError

root = 'projects/demo-tt/databases/(default)/documents'
club = root + '/clubs/c_admin'
def token(uid):
    def part(data):
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')
    now = int(time.time())
    return part({'alg':'none'}) + '.' + part(dict(sub=uid,user_id=uid,iat=now,exp=now+3600,
        aud='demo-tt',iss='https://securetoken.google.com/demo-tt')) + '.'

def access(uid, path, data=None, allowed=True, delete=False):
    headers = {'Authorization':'Bearer '+(token(uid) if uid else 'owner'),'Content-Type':'application/json'}
    method = 'DELETE' if delete else 'GET'
    body = None
    if data:
        fields = {k:{'booleanValue' if isinstance(v,bool) else 'stringValue':v} for k,v in data.items()}
        write = {'update':{'name':path,'fields':fields}}
        if 'kind' in data:
            write['updateTransforms'] = [{'fieldPath':'at','setToServerValue':'REQUEST_TIME'}]
        body = json.dumps({'writes':[write]}).encode()
        method,path='POST',root+':commit'
    try:
        urlopen(Request('http://127.0.0.1:8499/v1/'+path,body,headers,method=method)).read()
        assert allowed, (uid,path)
    except HTTPError as e:
        assert not allowed and e.code == 403, (uid,e.read())

access(None,club,dict(ownerUid='admin'))
member = club+'/members/player'
access(None,member,dict(pid='p1',scorer=False))
path = club+'/resultInbox/'+str(uuid.uuid4())
data = dict(uid='player',pid='p1',kind='score',body='{}')
access('player',path,data,False)
access('player',member,dict(pid='p1',scorer=True),False)
access(None,member,dict(pid='p1',scorer=True))
access('player',path,dict(data,pid='p2'),False)
access('other',path,data,False)
access('player',path,data)
access('player',path,data,False)
access('player',path,allowed=False)
access('admin',path)
access('admin',path,delete=True)
access(None,member,dict(pid='p1',scorer=False))
access('player',path,dict(data,kind='dispute'))
access('admin',path,delete=True)
access('player',path,dict(data,kind='confirm'))
print('Inbox permissions passed')
