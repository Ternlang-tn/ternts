#!/bin/sh
# Makes tls.json, the certificates of tests/tls-*.js: throwaway pairs, of no use for anything else. Needs OpenSSL 3.4 or later.
set -e; O=${OPENSSL:-openssl}; HERE=$(cd "$(dirname "$0")" && pwd); D=$(mktemp -d); cd "$D"
FROM=20200101000000Z; TO=21200101000000Z
key() { case $2 in ec) $O ecparam -name prime256v1 -genkey -noout | $O pkcs8 -topk8 -nocrypt -out $1.key;; *) $O genrsa -out $1.key $2 2>/dev/null;; esac; }
# make NAME KEY SUBJECT ISSUER(- for itself) EXTENSIONS [from] [to] [digest]
make() {
  key $1 $2; printf "$5" > $1.ext; $O req -new -key $1.key -subj "$3" -out $1.csr
  if [ "$4" = - ]; then set -- "$1" "$2" "$3" "-key $1.key" "$5" "$6" "$7" "$8"; else set -- "$1" "$2" "$3" "-CA $4.crt -CAkey $4.key" "$5" "$6" "$7" "$8"; fi
  $O x509 -req -in $1.csr $4 -set_serial 0x$(printf %s $1 | shasum | cut -c1-14) -not_before ${6:-$FROM} -not_after ${7:-$TO} -${8:-sha256} -extfile $1.ext -out $1.crt 2>/dev/null
}
CA='basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n'
SRV='basicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n'
make ca 2048 "/CN=Test Root" - "$CA"; make ca2 2048 "/CN=Other Root" - "$CA"
make mid 2048 "/O=Tests/CN=Test Middle" ca "$CA"
make narrow ec "/CN=Narrow Middle" ca "${CA}nameConstraints=critical,permitted;DNS:ok.test\n"
make good ec "/C=DE/O=Tests/CN=good.test" mid "${SRV}subjectAltName=DNS:good.test,DNS:*.wild.test,DNS:w*.part.test,IP:127.0.0.1,IP:::1\n"
make rsa 2048 "/CN=rsa.test" ca "${SRV}subjectAltName=DNS:rsa.test\n"
make name ec "/CN=cn.test" ca "$SRV"
make expired ec "/CN=good.test" ca "${SRV}subjectAltName=DNS:good.test\n" 20010101000000Z 20020101000000Z
make early ec "/CN=good.test" ca "${SRV}subjectAltName=DNS:good.test\n" 21000101000000Z 21200101000000Z
make self ec "/CN=good.test" - "subjectAltName=DNS:good.test\n"
make stranger ec "/CN=good.test" ca2 "${SRV}subjectAltName=DNS:good.test\n"
make revoked ec "/CN=good.test" ca "${SRV}subjectAltName=DNS:good.test\n"
make weak 1024 "/CN=good.test" ca "${SRV}subjectAltName=DNS:good.test\n"
make sha1 2048 "/CN=good.test" ca "${SRV}subjectAltName=DNS:good.test\n" "" "" sha1
make bynoca ec "/CN=good.test" rsa "${SRV}subjectAltName=DNS:good.test\n"
make purpose ec "/CN=good.test" ca "basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\nsubjectAltName=DNS:good.test\n"
make outside ec "/CN=good.test" narrow "${SRV}subjectAltName=DNS:good.test\n"
make client ec "/O=Tests/CN=alice" ca "basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n"
make client2 ec "/CN=mallory" ca2 "basicConstraints=CA:FALSE\nextendedKeyUsage=clientAuth\n"
printf '[a]\ndatabase=index\ncrlnumber=number\ndefault_md=sha256\n' > crl.cnf; echo 01 > number
printf "R\t21200101000000Z\t210101000000Z\t$(printf %s revoked | shasum | cut -c1-14 | tr a-f A-F)\tunknown\t/CN=good.test\n" > index
crl() { $O ca -gencrl -config crl.cnf -name a -cert $1.crt -keyfile $1.key -crl_lastupdate $FROM -crl_nextupdate $TO -out $1.crl 2>/dev/null; }
crl ca; : > index; crl mid
$O pkcs12 -export -inkey good.key -in good.crt -certfile mid.crt -passout pass:secret -out good.p12
$O pkcs8 -topk8 -in good.key -passout pass:secret -out good.locked
python3 -I - "$HERE/tls.json" <<'P'
import base64, glob, json, sys
r = {}
for f in sorted(glob.glob('*.crt') + glob.glob('*.key') + glob.glob('*.crl') + ['good.locked']): r[f] = open(f).read()
r['good.p12'] = base64.b64encode(open('good.p12', 'rb').read()).decode()
open(sys.argv[1], 'w').write(json.dumps(r, indent=0) + '\n')
P
rm -rf "$D"
