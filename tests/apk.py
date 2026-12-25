"""Check actual DEX class definitions, not just plugin metadata or references."""
import struct
import sys
import zipfile

required = {b'Lcom/google/android/gms/auth/api/signin/GoogleSignInClient;',
            b'Lcom/google/android/gms/auth/api/signin/GoogleSignIn;',
            b'Lio/capawesome/capacitorjs/plugins/firebase/authentication/FirebaseAuthenticationPlugin;'}
with zipfile.ZipFile(sys.argv[1]) as apk:
    required_web = {'index.html','sports-hub.html','sports-hub.css','sports-hub.mjs',
                    'sports-switch.js','sports-switch.css','sports/tennis.mjs',
                    'sports/volleyball.mjs','sports/cricket.mjs'}
    absent = [name for name in required_web if 'assets/public/'+name not in apk.namelist()]
    if absent:
        sys.exit('Missing multi-sport APK web assets: '+str(absent))
    for filename in apk.namelist():
        if not filename.startswith('classes') or not filename.endswith('.dex'):
            continue
        dex = apk.read(filename)
        def uint(pos):
            return struct.unpack_from('<I',dex,pos)[0]
        strings,types,count,start = map(uint,(60,68,96,100))
        for i in range(count):
            type_id = uint(start + 32*i)
            string_id = uint(types + 4*type_id)
            pos = uint(strings + 4*string_id)
            while dex[pos] & 128:
                pos += 1
            required.discard(dex[pos+1:dex.index(b'\0',pos+1)])
if required:
    sys.exit('Missing Android classes: '+str(required))
print('Native Google sign-in classes present')
