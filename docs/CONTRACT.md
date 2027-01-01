# FeedGuard 1.0: shared contract for all apps

Live site and API: https://feedguard-khetlabs.netlify.app (API under `/api`). Server: `netlify/functions-src/core.mjs`.
Brand (from the logo, `brand/feedguard-logo.png`): navy `#182D42` for buttons and links, deep green `#135235` for brand areas, amber `#E19319` for small accents, paper `#F7F8F4`. Font Inter / Segoe UI.
States are never colour alone: always colour + icon + word.

| state | word | colour | icon | advice |
|---|---|---|---|---|
| 0 | Learning | blue `#1565C0` | hourglass | The probe is learning this sack. It takes about 24 hours. |
| 1 | Fine | green `#2E7D32` | tick in a circle | This sack is fine. |
| 2 | Use first | amber `#F57F17` (text `#A84C00`) | triangle with ! | Feed this sack first, within 2–3 days, or spread it in the sun to dry. |
| 3 | Do not feed | red `#C62828` | octagon with a cross | Do not feed this to animals. Keep it away from the other sacks. |

## Reading row
`[unix_s, co2_ppm|null, rh_pct|null, temp_c|null, battery_pct|null, state, flags]`, every 15 minutes by default.
flags: 1 first after power-on, 2 probe moved to a new sack, 4 button pressed, 8 Wi-Fi lost, 16 Wi-Fi back, 32 calibration done, 64 sensor error (values are null).
The server works the state out again from the rows with the same logic (`risk.mjs` = `risk.h`). `why` bits: 1 CO₂ above normal, 2 CO₂ rising fast, 4 damp and warm air, 8 CO₂ very high, 16 high for a long time.

## Timings
Read every `read_interval_s` (900). Wi-Fi sync every `sync_interval_s` (14400) and at once on amber or red. Learning `learn_h` (24). Offline = nothing for 2 × sync interval + 1 h.
Apps refresh live screens every 60 s while visible.

## Settings (`config`)
read_interval_s, sync_interval_s, learn_h, amber_rise_ppm 250, red_rise_ppm 900, amber_rate_pph 40, amber_abs_ppm 1200, red_abs_ppm 2500, damp_rh 70, damp_temp_c 25, damp_h 2, red_sustain_h 36, clear_h 3, confirm 2, buzz_repeat_h 6, bat_low_pct 15, led, buzzer. Limits are starting guesses.

## Sign-in
`POST /auth/request {email}` → `{isNew}`; `POST /auth/verify {email, code, client, lang, role?:"dairy", profile?:{name,org,phone}}` → `{session, account}`. Then `Authorization: Bearer <session>`. 401 with `signin:true` = sign in again. Optional header `x-fg-client: <platform>/<version>`.
account = `{email,name,org,role,phone,village,geo,map_opt_in,settings:{alert_email,push,lang,quiet:{on,from,to}},kits,phones}`. Errors are always `{error:"text"}`.

## Farmer API (session)
- `GET /home` → `{sacks:[sack], devices:[device], unread, updated}`; sacks are open ones, already in "use first" order.
- `GET /me` → `{account, slots, paired, notice, org}`; `POST /me {name,org,phone,village,geo:[lat,lon]|null,map_opt_in,settings}`; `POST /push {token, platform, remove?}`; `POST /signout`; `POST /me/delete {confirm:"DELETE"}`; `POST /sessions/signout-others`.
- `POST /kit/activate {code}` → `{slots}`.
- `GET /sacks?status=open|used|discarded|all`; `POST /sacks {name,feed,supplier,batch,bought,opened,place,kg,farm,village,device?}`; feeds: pellets, cottonseed_cake, maize, groundnut_cake, mixed, chaff, other. Dates are `YYYY-MM-DD`.
- `GET /sacks/:id?days=7` → `{sack, rows, baseline:{slots:[8 × ppm, one per 3 UTC hours], amber, red}|null, limits, timeline:[newest first], share_text}`. Amber line = baseline + `amber`, red = baseline + `red`. `share_text` is the WhatsApp text (empty unless amber or red).
- `POST /sacks/:id {fields}`; `POST /sacks/:id/probe {device}` (probe moved here, learning restarts); `POST /sacks/:id/action {action: used|dried|discarded|moved|note, reason?, place?, text?}` (discarded needs a reason); `POST /sacks/:id/delete`.
- sack = `{id,name,feed,supplier,batch,bought,opened,place,kg,farm,village,status,closed,reason,created,state|null,state_since,why,rise,rate,last:row|null,learn_until,device:{id,name,battery,online,last_seen,offline_since}|null}`; `state` null = no probe yet.
- timeline kinds: created, probe{name}, state{from,state,why,co2}, alert{level,quiet}, used, dried, discarded{reason}, moved{text}, note{text}, visit{text,name}.
- `GET /devices`; `POST /devices/pair {device_id, token, name, fw, hw}` (after Bluetooth pairinfo); `POST /devices/pair-code {code, name}`; `GET|POST /devices/:id {name, channel}`; `POST /devices/:id/config {config}`; `GET /devices/:id/readings?from&to`; `POST /devices/:id/upload {rows, fw, bat}` → `{accepted, alerts, cfg_ver, config, newsack?, time}`; `POST /devices/:id/ota-wifi {cancel?}`; `POST /devices/:id/firmware-done {version}`; `POST /devices/:id/unpair`. `needs_activation:true` = enter the kit code first.
- device = `{id,name,fw,hw,battery,virtual,last_seen,online,offline_since,rssi,config,cfg_ver,rows,last,last_via,fw_pending,channel,sack,newsack_pending,low_battery}`.
- `GET /alerts` → `{alerts:[{id,t,kind:"state"|"visit",level:"amber"|"red"|"info",sack,name,text?,read}], unread}`; `POST /alerts/read`.
- Log: `GET /log?days=90&sack=&format=json|csv|pdf`; `POST /log/links {valid_days 7, days 90, sack?, label?}` → `{link,id,expires}`; `GET /log/links`; `POST /log/links/revoke {id}`.
- Sharing: `GET /shares` → `{shares:[{code,devices:"all"|[ids],label,created,joined:[{name,t}]}]}`; `POST /shares {devices, label, show_phone}` → `{code, link}`; `POST /shares/revoke {code}`.
- `GET /map` → `{areas:[{name,farms,green,amber,red,months:[{month,amber,red}],pos:[lat,lon]|null}], suppliers:[same without pos], min_farms, opted_in, village}`.
- `POST /translate {text, to, from?}` → `{text, translated}`.

## Dairy API (session of any person; read only)
`POST /dairy/join {code}` → `{farm}`; `GET /dairy/farms` → `{org, farms:[{code,farm,farmer,phone,village,counts:{learning,green,amber,red},worst,offline,updated}]}`; `GET /dairy/farms/:code` → `{farm:{…, sacks:[sack]}, visits:[{id,t,by,text,sack,sack_name}]}`; `GET /dairy/farms/:code/log?sack&days&format`; `POST /dairy/farms/:code/visit {text, sack?}`; `POST /dairy/farms/:code/leave`; `GET /dairy/map`.
Staff listed in a co-op by the admin share the co-op's joined farms.

## No account
`GET /log/<key>?format=` (key = `?k=` of the link; 410 with `expired` or `revoked`) → `{log:{farm,village,generated,days,note,sacks:[{…sack, readings, days:[{day,n,co2,co2_max,rh_max,t_max,state}], timeline}]}}`; `GET /health`; `GET /app/latest?platform=desktop|mac|android|ios|dairy_android|dairy_ios|web&v=` → `{latest,min,url,sha256,notes,notice,update,required}`; `GET /firmware/latest?channel&v`; `GET /firmware/file/:version`; `POST /support {name,email,topic,message}`; `POST /devices/claim {id,token,code,fw,hw}`.

## Probe API
`POST /ingest` with `X-Device-Id` and `Authorization: Bearer <device token>`, body `{fw,hw,bat,rssi,rows}` → `{accepted,time,cfg_ver,config,newsack?,sack,ota?,fw_latest,fw_update}`. `newsack` is a Unix time: if it is new to the probe, it restarts learning.
**Simulated probes** have ids starting `f00d` (12 hex digits). They need no kit, at most 4 per account, and never appear on the village map.

## Bluetooth
Service `5ac40001-fe3d-4a7e-8b1c-60a2d0c0fee1`; INFO …0002 (read/notify), CMD …0003 (write JSON), RESP …0004 (notify JSON), OTA_CTRL …0005, OTA_DATA …0006. Name `FeedGuard-XXXX`.
The probe sleeps: **press its button to turn Bluetooth on for 90 seconds**; hold 2 s for pairing (2 min, plus Wi-Fi `FeedGuard-XXXX`, password `feedguard`, page 192.168.4.1); hold 6 s = new sack.
Notifications are at most 244 bytes; INFO long read at most 512. Short info (RESP to `info`, INFO notify): `{cmd:"info",id,fw,bat,rows,unsent,time_ok,t,wifi,paired,pair_mode,link,last_sync,co2,rh,temp,state}`. INFO read adds `hw,seq,cfg_ver,fw_latest,sensor,why,rise,baseline,learn_until,snoozed,low_bat,cal_s`.
Commands: info; time{t}; pairinfo{new?}; wifi{ssid,pass,slot 0–3}; wifitest; getconfig (several `{cmd:"cfg",config:{…}}`, then `{ok,cmd:"getconfig",cfg_ver}`); config{config,cfg_ver}; calibrate{cancel?} (300 s outdoors, then `{cmd:"caldone",ok,ppm}`); newsack{t?}; snooze{hours 12}; read (measure now, then info); dump{from?} (`{cmd:"rows",rows:[5]}`…, then `{cmd:"dump",done,count,upto}`); ack{upto}; upload; identify; clear{confirm:"ERASE"}; forget; reboot. Replies are `{ok,cmd,…}` or `{ok:false,cmd,error}`.
**Phone sync:** dump → `POST /devices/:id/upload` → only when that succeeds `ack{upto}` → if the answer's `cfg_ver` differs from the probe's, `config{config,cfg_ver}` → if it has `newsack`, `newsack{t:newsack}`.
OTA: as BerryTwin: `{"cmd":"begin","size","sha256"}` → `{ok,state:"ready",mtu}`; data write-without-response; `{ok,got}` every 4 KB, stay ≤ 8 KB ahead; `{"cmd":"end"}` → `{ok,state:"done",reboot}`.
Serial 115200: `FeedGuard <fw> id <id> boot <n> rows <n> paired <0|1>`, `row: …`, `upload: <result>`.

## Languages
en, hi, bn, mr, te, ta, gu, ur, kn, or, ml, pa, as, in this order; default = the phone's or browser's language, else English; Urdu right to left. Keep "FeedGuard", "Wi-Fi", "Bluetooth", "CO₂", "APK" as they are. localStorage key `fg-lang`.
