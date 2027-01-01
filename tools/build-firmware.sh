#!/bin/bash
# Compiles the probe firmware and puts the .bin files in site/firmware/.
# Needs arduino-cli with the esp32 core 3.1.x and the libraries named in FeedGuard.ino.
# ARDUINO_CLI, ARDUINO_SKETCHBOOK: where they are, if not the defaults.
set -e; cd "$(dirname "$0")/.."
CLI=${ARDUINO_CLI:-arduino-cli}; export ARDUINO_DIRECTORIES_USER=${ARDUINO_SKETCHBOOK:-$HOME/Arduino}
V=$(grep -oP '^#define FW_VERSION "\K[^"]+' firmware/FeedGuard/FeedGuard.ino); OUT=firmware/build
$CLI compile --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc,PartitionScheme=min_spiffs --warnings default ${CTAGS:+--build-property runtime.tools.ctags.path=$CTAGS} --output-dir $OUT firmware/FeedGuard "$@"
mkdir -p site/firmware; N=FeedGuard.ino
cp $OUT/$N.bin site/firmware/feedguard-$V.bin; cp $OUT/$N.bootloader.bin site/firmware/bootloader-$V.bin; cp $OUT/$N.partitions.bin site/firmware/partitions-$V.bin; cp $OUT/$N.merged.bin site/firmware/feedguard-$V-merged.bin
cp "$ARDUINO_DIRECTORIES_USER"/hardware/esp32/esp32/tools/partitions/boot_app0.bin site/firmware/ 2>/dev/null || cp $(find ~/.arduino15 -name boot_app0.bin | head -1) site/firmware/
python3 - "$V" <<'P'
import hashlib,json,os,sys,time
v=sys.argv[1]; d='site/firmware/'; h=lambda f:hashlib.sha256(open(d+f,'rb').read()).hexdigest(); b=f'feedguard-{v}.bin'
json.dump({"note":"Firmware shipped with the website. Builds uploaded in the admin portal take priority when newer.",
 "releases":[{"version":v,"model":"fg-c3","channel":"stable","size":os.path.getsize(d+b),"sha256":h(b),"file":"/firmware/"+b,"published":int(time.time()*1000),"notes":"First FeedGuard firmware."}],
 "usb_flash":{"version":v,"chip":"ESP32-C3","parts":[{"offset":o,"file":"/firmware/"+f,"sha256":h(f)} for o,f in [(0,f'bootloader-{v}.bin'),(0x8000,f'partitions-{v}.bin'),(0xe000,'boot_app0.bin'),(0x10000,b)]]}},open(d+'stable.json','w'),indent=1)
P
ls -l site/firmware
