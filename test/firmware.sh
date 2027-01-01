#!/bin/bash
# Firmware checks: the .bin files match stable.json, and the image is a valid ESP32-C3 app that fits its OTA slot.
cd "$(dirname "$0")/.."; python3 - <<'P'
import json,hashlib,os,sys
s=json.load(open('site/firmware/stable.json')); ok=True
def c(t,m):
    global ok; ok&=bool(t); print('✅' if t else '❌',m)
r=s['releases'][0]; b=open('site'+r['file'],'rb').read()
c(hashlib.sha256(b).hexdigest()==r['sha256'] and len(b)==r['size'],f"{r['file']} matches stable.json, {len(b)/1e6:.2f} MB")
c(b[0]==0xE9 and int.from_bytes(b[12:14],'little')==5,'ESP32-C3 app image'); c(len(b)<1966080,f'fits the OTA slot ({len(b)*100//1966080}%)')
for p in s['usb_flash']['parts']: c(hashlib.sha256(open('site'+p['file'],'rb').read()).hexdigest()==p['sha256'],p['file'])
v=open('firmware/FeedGuard/FeedGuard.ino').read().split('#define FW_VERSION "')[1].split('"')[0]; c(v==r['version'] and v.encode() in b,'version '+v)
sys.exit(not ok)
P
