/*  FeedGuard probe firmware: ESP32-C3 SuperMini + Sensirion SCD4x in a feed sack.
    ------------------------------------------------------------------------------
    The probe sleeps almost all the time. Every read_interval_s (15 min) it wakes, measures CO2,
    humidity and temperature, works out the sack's state (risk.h, no phone or internet needed),
    stores a row in flash, shows the light, sounds the buzzer if the sack has just turned red,
    and goes back to deep sleep. Every few hours, and at once when a sack turns amber or red, it
    syncs over Wi-Fi. Pressing the button wakes it for Bluetooth sync with the farmer's phone.

    Pins
      SCD4x     SDA GPIO6, SCL GPIO7 (I2C 0x62)
      Button    GPIO3 to GND. The BOOT button (GPIO9) does the same things, but only while the probe
                is awake: on the ESP32-C3 only GPIO0-5 can end a deep sleep (docs/DECISIONS.md).
      RGB LED   red GPIO4, green GPIO5, blue GPIO10, common cathode, 1 kOhm each
      Buzzer    GPIO0 through an NPN transistor (active buzzer)
      Battery   GPIO1, 100k/100k divider, 100 nF
    Button: press = status light + battery, Bluetooth on for 90 s, buzzer snoozed for 12 h.
            hold 2 s and let go = pairing (Bluetooth 2 min + Wi-Fi setup page 10 min).
            hold 6 s and let go = "moved to a new sack": learning starts again.

    Build: Arduino-ESP32 3.1.x, "ESP32C3 Dev Module", USB CDC On Boot: Enabled, Minimal SPIFFS (1.9MB APP
           with OTA/190KB SPIFFS). Libraries: NimBLE-Arduino 2.x, ArduinoJson 7, Sensirion I2C SCD4x. */
#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <Preferences.h>
#include <LittleFS.h>
#include <Update.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <SensirionI2cScd4x.h>
#include <sys/time.h>
#include "mbedtls/sha256.h"
#include "esp_mac.h"
#include "esp_sleep.h"
#include "driver/gpio.h"
#include "roots.h"
#include "risk.h"

#define FW_VERSION "1.0.0"
#define HW_MODEL   "fg-c3"
#define API_HOST   "feedguard-khetlabs.netlify.app"
#define PIN_SDA 6
#define PIN_SCL 7
#define PIN_BTN 3
#define PIN_BOOT 9
#define PIN_BAT 1
#define PIN_R 4
#define PIN_G 5
#define PIN_B 10
#define PIN_BUZ 0
#define PIN_LED 8        // on-board, active low

#define SVC_UUID  "5ac40001-fe3d-4a7e-8b1c-60a2d0c0fee1"
#define INFO_UUID "5ac40002-fe3d-4a7e-8b1c-60a2d0c0fee1"   // read (long) / notify: JSON status
#define CMD_UUID  "5ac40003-fe3d-4a7e-8b1c-60a2d0c0fee1"   // write: JSON command
#define RESP_UUID "5ac40004-fe3d-4a7e-8b1c-60a2d0c0fee1"   // notify: JSON replies
#define OTAC_UUID "5ac40005-fe3d-4a7e-8b1c-60a2d0c0fee1"   // write/notify: OTA control
#define OTAD_UUID "5ac40006-fe3d-4a7e-8b1c-60a2d0c0fee1"   // write-no-response: OTA data

/* ---------- settings (NVS; changed from the cloud or over Bluetooth) ---------- */
struct Config {
  uint32_t read_interval_s = 900, sync_interval_s = 14400, cfg_ver = 0;
  RiskCfg risk;
  float buzz_repeat_h = 6; uint8_t bat_low_pct = 15; bool led = true, buzzer = true;
} cfg;
Preferences prefs;

/* ---------- the log: 20-byte records in 8 segment files used as a ring (about 66 days at 15 min) ---------- */
struct __attribute__((packed)) Rec {
  uint32_t t, seq; uint16_t co2, rh10; int16_t temp10; uint8_t bat, state, flags, boot; uint16_t sum;
};
static_assert(sizeof(Rec) == 20, "record size");
#define F_UNSYNC 0x80            // clock not set yet: t is provisional and corrected on sync (never sent)
#define SEG_RECS 800
#define SEG_MAX  8

/* ---------- kept through deep sleep ---------- */
#define RTC_MAGIC 0xFEED0001
RTC_DATA_ATTR uint32_t rtcMagic, bootId, nextRead, nextSync, seqNext, sentSeq, snoozeUntil, lastBuzz, lastSync, provBase;
RTC_DATA_ATTR int32_t unsyncDelta;        // added to this boot's provisional times once the clock is known
RTC_DATA_ATTR bool timeOk, linkLost, everSynced, lowBat, scdSingle;
RTC_DATA_ATTR uint8_t alarmTries, pendFlags, lastBat = 255;
RTC_DATA_ATTR uint16_t lastCo2; RTC_DATA_ATTR float lastRh, lastTemp; RTC_DATA_ATTR bool lastOk;
RTC_DATA_ATTR RiskState risk;

char devId[13]; String devToken, fwLatest; bool syncWanted = false;
uint32_t pairUntil = 0, awakeUntil = 0, lastNewsack = 0;
SensirionI2cScd4x scd;
WebServer web(80); DNSServer dns; bool setupOn = false; uint32_t setupUntil = 0;
char claimCode[7] = ""; bool claimPending = false; String claimResult;
struct { bool on = false; String version, url, sha; uint32_t size = 0; } ota;
NimBLECharacteristic *chInfo, *chResp, *chOtaC; bool bleOn = false; volatile bool bleConnected = false, otaActive = false;
String pendingCmd; uint32_t otaSize = 0, otaGot = 0, otaLastAck = 0; String otaSha; mbedtls_sha256_context otaCtx; bool otaFailed = false;
uint32_t calEnd = 0;             // millis() when a fresh-air calibration finishes

/* ================= light, buzzer, button ================= */
void rgb(uint8_t r, uint8_t g, uint8_t b) { if (!cfg.led) r = g = b = 0; analogWrite(PIN_R, r); analogWrite(PIN_G, g); analogWrite(PIN_B, b); }
void showState(uint8_t st) {
  if (st == ST_LEARN) rgb(0, 0, 60); else if (st == ST_GREEN) rgb(0, 50, 0); else if (st == ST_AMBER) rgb(90, 45, 0); else rgb(120, 0, 0);
}
void beep(int n, int ms = 150) { if (!cfg.buzzer) return; for (int i = 0; i < n; i++) { digitalWrite(PIN_BUZ, HIGH); delay(ms); digitalWrite(PIN_BUZ, LOW); delay(120); } }
bool btnDown() { return digitalRead(PIN_BTN) == LOW || digitalRead(PIN_BOOT) == LOW; }

/* ================= clock ================= */
uint32_t nowT() { struct timeval tv; gettimeofday(&tv, nullptr); return (uint32_t)tv.tv_sec; }
void setT(uint32_t t) { struct timeval tv = {(time_t)t, 0}; settimeofday(&tv, nullptr); }
/* After a power cut the clock restarts just after the last stored row (provisional), so the risk logic
   always sees time moving forward. When the real time arrives, this boot's times move by the difference. */
void setClock(uint32_t epoch) {
  if (epoch < 1700000000UL) return;
  int32_t d = (int32_t)(epoch - nowT());
  if (!timeOk) {
    unsyncDelta = d;
    uint32_t* ts[] = {&risk.start_t, &risk.last_t, &risk.damp_t, &risk.high_t, &risk.clear_t, &risk.hist_t};
    for (auto p : ts) if (*p && *p >= provBase) *p += d;
    if (snoozeUntil) snoozeUntil += d;
    if (lastBuzz) lastBuzz += d;
    timeOk = true;
  }
  nextRead += d; nextSync += d; setT(epoch);
}

/* ================= battery ================= */
uint8_t batteryPct() {
  uint32_t mv = 0; for (int i = 0; i < 16; i++) mv += analogReadMilliVolts(PIN_BAT);
  float v = mv / 16 * 2 / 1000.0f; if (v < 0.5f) return 255;      // divider not fitted
  static const float V[] = {3.30f, 3.50f, 3.61f, 3.69f, 3.73f, 3.77f, 3.80f, 3.84f, 3.89f, 3.95f, 4.03f, 4.15f};
  static const float P[] = {0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100};
  if (v <= V[0]) return 0;
  for (int i = 1; i < 12; i++) if (v < V[i]) return (uint8_t)lroundf(P[i - 1] + (P[i] - P[i - 1]) * (v - V[i - 1]) / (V[i] - V[i - 1]));
  return 100;
}

/* ================= settings ================= */
void cfgToJson(JsonObject c) {
  const RiskCfg& r = cfg.risk;
  c["read_interval_s"] = cfg.read_interval_s; c["sync_interval_s"] = cfg.sync_interval_s; c["learn_h"] = r.learn_h; c["amber_rise_ppm"] = r.amber_rise_ppm;
  c["red_rise_ppm"] = r.red_rise_ppm; c["amber_rate_pph"] = r.amber_rate_pph; c["amber_abs_ppm"] = r.amber_abs_ppm; c["red_abs_ppm"] = r.red_abs_ppm; c["damp_rh"] = r.damp_rh;
  c["damp_temp_c"] = r.damp_temp_c; c["damp_h"] = r.damp_h; c["red_sustain_h"] = r.red_sustain_h; c["clear_h"] = r.clear_h; c["confirm"] = r.confirm;
  c["buzz_repeat_h"] = cfg.buzz_repeat_h; c["bat_low_pct"] = cfg.bat_low_pct; c["led"] = cfg.led; c["buzzer"] = cfg.buzzer;
}
void applyCfg(JsonVariantConst c) {
  RiskCfg& r = cfg.risk;
  auto num = [&](const char* k, double lo, double hi, auto& out) { if (c[k].is<double>()) out = constrain(c[k].as<double>(), lo, hi); };
  num("read_interval_s", 60, 3600, cfg.read_interval_s); num("sync_interval_s", 900, 86400, cfg.sync_interval_s); num("learn_h", 1, 96, r.learn_h);
  num("amber_rise_ppm", 50, 5000, r.amber_rise_ppm); num("red_rise_ppm", 100, 20000, r.red_rise_ppm); num("amber_rate_pph", 5, 2000, r.amber_rate_pph);
  num("amber_abs_ppm", 500, 20000, r.amber_abs_ppm); num("red_abs_ppm", 800, 40000, r.red_abs_ppm); num("damp_rh", 40, 99, r.damp_rh); num("damp_temp_c", 0, 50, r.damp_temp_c);
  num("damp_h", 0, 48, r.damp_h); num("red_sustain_h", 2, 240, r.red_sustain_h); num("clear_h", 0, 48, r.clear_h); num("confirm", 1, 8, r.confirm);
  num("buzz_repeat_h", 1, 48, cfg.buzz_repeat_h); num("bat_low_pct", 5, 50, cfg.bat_low_pct);
  if (c["led"].is<bool>()) cfg.led = c["led"]; if (c["buzzer"].is<bool>()) cfg.buzzer = c["buzzer"];
}
void saveCfg() { JsonDocument d; cfgToJson(d.to<JsonObject>()); String s; serializeJson(d, s); prefs.begin("fg", false); prefs.putString("cfg", s); prefs.putUInt("cv", cfg.cfg_ver); prefs.end(); }
void loadNvs() {
  prefs.begin("fg", true); String s = prefs.getString("cfg", ""); cfg.cfg_ver = prefs.getUInt("cv", 0); devToken = prefs.getString("tok", ""); lastNewsack = prefs.getUInt("ns", 0); prefs.end();
  JsonDocument d; if (s.length() && !deserializeJson(d, s)) applyCfg(d.as<JsonVariantConst>());
}
void saveSent(uint32_t s) { sentSeq = s; prefs.begin("fg", false); prefs.putUInt("sent", s); prefs.end(); }
void saveRisk() { prefs.begin("fg", false); prefs.putBytes("risk", &risk, sizeof risk); prefs.end(); }
int wifiCount() { prefs.begin("wifi", true); int n = 0; for (int i = 0; i < 4; i++) if (prefs.getString(("s" + String(i)).c_str(), "").length()) n++; prefs.end(); return n; }

/* ================= log ================= */
String segPath(uint32_t k) { return "/log" + String(k) + ".bin"; }
uint16_t recSum(const Rec& r) { uint16_t s = 0xFEED; const uint8_t* p = (const uint8_t*)&r; for (size_t i = 0; i < sizeof(Rec) - 2; i++) s = (uint16_t)((s << 3 | s >> 13) ^ p[i]); return s; }
void segRange(uint32_t& lo, uint32_t& hi) {
  lo = 0xFFFFFFFF; hi = 0; File d = LittleFS.open("/");
  for (File f = d.openNextFile(); f; f = d.openNextFile()) { unsigned k; if (sscanf(f.name(), "log%u.bin", &k) == 1) { if (k < lo) lo = k; if (k > hi) hi = k; } }
  if (lo == 0xFFFFFFFF) lo = hi = 0;
}
void addRec(Rec r) {
  r.seq = seqNext++; r.boot = bootId & 0xFF; r.sum = recSum(r);
  uint32_t k = r.seq / SEG_RECS; bool fresh = !LittleFS.exists(segPath(k));
  File f = LittleFS.open(segPath(k), "a"); if (f) { f.write((uint8_t*)&r, sizeof r); f.close(); }
  if (fresh) { uint32_t lo, hi; segRange(lo, hi); while (hi - lo >= SEG_MAX) LittleFS.remove(segPath(lo++)); }   // drop the oldest segment
}
bool recTime(const Rec& r, uint32_t& t) {
  if (!(r.flags & F_UNSYNC)) { t = r.t; return true; }
  if (timeOk && r.boot == (bootId & 0xFF)) { t = r.t + unsyncDelta; return true; }
  return false;                 // an earlier power-on that never learned the time
}
/* Calls fn(rec, time) for stored rows from a sequence number on; returns the next sequence number.
   Stops in front of rows whose time is still unknown but may become known in this power-on. */
template <typename Fn> uint32_t eachRec(uint32_t from, uint32_t maxRows, Fn fn) {
  uint32_t lo, hi, next = from, n = 0; segRange(lo, hi);
  for (uint32_t k = max(lo, from / SEG_RECS); k <= hi; k++) {
    File f = LittleFS.open(segPath(k), "r"); if (!f) continue;
    Rec r;
    while (f.read((uint8_t*)&r, sizeof r) == sizeof r) {
      if (r.seq < from || r.sum != recSum(r)) continue;     // a torn write fails the checksum and is skipped
      uint32_t t;
      if (recTime(r, t)) { fn(r, t); n++; } else if (!timeOk && r.boot == (bootId & 0xFF)) return next;
      next = r.seq + 1; if (n >= maxRows) return next;
    }
  }
  return next;
}
uint32_t findSeq() {             // after a power cut: one more than the newest stored row
  uint32_t lo, hi, s = 0; segRange(lo, hi); File f = LittleFS.open(segPath(hi), "r"); Rec r;
  while (f && f.read((uint8_t*)&r, sizeof r) == sizeof r) if (r.sum == recSum(r) && r.seq >= s) { s = r.seq + 1; provBase = r.t; }
  return s;
}
uint32_t rowCount() { uint32_t lo, hi, n = 0; segRange(lo, hi); for (uint32_t k = lo; k <= hi; k++) { File f = LittleFS.open(segPath(k), "r"); if (f) n += f.size() / sizeof(Rec); } return n; }

/* ================= sensor ================= */
void nap(uint32_t ms) {          // light sleep while the sensor works; a plain delay when a USB cable or radio needs the chip awake
  if (bleOn || setupOn || HWCDC::isPlugged()) { delay(ms); return; }
  esp_sleep_enable_timer_wakeup((uint64_t)ms * 1000); esp_light_sleep_start();
}
bool scdRaw(uint16_t cmd) { Wire.beginTransmission(0x62); Wire.write(cmd >> 8); Wire.write(cmd & 0xFF); return Wire.endTransmission() == 0; }
void scdBegin(bool cold) {
  Wire.begin(PIN_SDA, PIN_SCL, 100000); scd.begin(Wire, 0x62);
  if (!cold) return;
  scd.wakeUp(); scd.stopPeriodicMeasurement(); delay(500);
  SCD4xSensorVariant v; scdSingle = scd.getSensorVariant(v) == 0 && v != SCD4X_SENSOR_VARIANT_SCD40;   // single shot is an SCD41/SCD43 feature
  uint16_t asc = 0; scd.getAutomaticSelfCalibrationEnabled(asc);
  if (asc) { scd.setAutomaticSelfCalibrationEnabled(0); scd.persistSettings(); delay(800); }           // inside a sack it never sees fresh air
}
bool measure(uint16_t& co2, float& temp, float& rh) {
  bool good = false;
  for (int attempt = 0; attempt < 2 && !good; attempt++) {
    if (scdSingle) {             // SCD41: power up, throw the first shot away (datasheet), keep the second, power down
      scd.wakeUp(); for (int i = 0; i < 2; i++) { good = scdRaw(0x219d); nap(5000); uint16_t c; float t, h; if (scd.readMeasurement(c, t, h)) good = false; else { co2 = c; temp = t; rh = h; } }
      scd.powerDown();
    } else {                     // SCD40: normal measuring for three readings, then idle
      good = scdRaw(0x21b1); for (int i = 0; i < 3; i++) { nap(5100); uint16_t c; float t, h; if (scd.readMeasurement(c, t, h)) good = false; else { good = true; co2 = c; temp = t; rh = h; } }
      scd.stopPeriodicMeasurement();
    }
    if (good && (co2 < 250 || co2 > 40000)) good = false;
  }
  return good;
}

/* ================= one reading ================= */
void takeReading(uint8_t flags = 0) {
  uint16_t co2 = 0; float temp = 0, rh = 0; bool good = measure(co2, temp, rh);
  flags |= pendFlags; pendFlags = 0; if (!good) flags |= F_SENSOR;
  lastBat = batteryPct(); lowBat = lastBat != 255 && lastBat <= cfg.bat_low_pct + (lowBat ? 3 : 0);
  uint32_t t = nowT(); uint8_t before = risk.state;
  double rh1 = roundf(rh * 10) / 10.0, t1 = roundf(temp * 10) / 10.0;      // exactly what the server will see
  riskStep(risk, cfg.risk, t, good, co2, rh1, t1, flags);
  lastOk = good; if (good) { lastCo2 = co2; lastRh = rh; lastTemp = temp; }
  Rec r = {}; r.t = t; r.co2 = good ? co2 : 0; r.rh10 = (uint16_t)lroundf(rh * 10); r.temp10 = (int16_t)lroundf(temp * 10); r.bat = lastBat; r.state = risk.state; r.flags = (flags & 0x7F) | (timeOk ? 0 : F_UNSYNC);
  addRec(r); saveRisk();
  Serial.printf("row: co2 %u rh %.1f temp %.1f bat %u state %u why %u rise %.0f flags %u\n", co2, rh, temp, lastBat, risk.state, risk.why, risk.rise, flags);
  if (risk.state > before && risk.state >= ST_AMBER) { syncWanted = true; alarmTries = 4; }
  if (risk.state == ST_RED) {
    bool entered = before != ST_RED; if (entered) snoozeUntil = 0;
    if (entered || (t >= snoozeUntil && t - lastBuzz >= cfg.buzz_repeat_h * 3600)) { lastBuzz = t; beep(6, 250); }
  }
}
void markRow(uint8_t flag) { pendFlags |= flag; }     // goes out with the next reading
void newSack() { riskReset(risk, nowT()); snoozeUntil = 0; takeReading(F_NEWSACK); nextRead = nowT() + cfg.read_interval_s; }

/* ================= Wi-Fi ================= */
bool wifiConnect(uint32_t ms) {
  WiFi.mode(setupOn ? WIFI_AP_STA : WIFI_STA); prefs.begin("wifi", true); bool ok = false;
  for (int i = 0; i < 4 && !ok; i++) {
    String s = prefs.getString(("s" + String(i)).c_str(), ""), p = prefs.getString(("p" + String(i)).c_str(), ""); if (!s.length()) continue;
    WiFi.begin(s.c_str(), p.c_str()); uint32_t t0 = millis(); while (WiFi.status() != WL_CONNECTED && millis() - t0 < ms) delay(50);
    ok = WiFi.status() == WL_CONNECTED; if (!ok) WiFi.disconnect(false);
  }
  prefs.end(); return ok;
}
void wifiOff() { if (!setupOn) { WiFi.disconnect(true); WiFi.mode(WIFI_OFF); } }
void syncNtp() { configTime(0, 0, "pool.ntp.org", "time.google.com"); uint32_t old = nowT(), t0 = millis(); while (millis() - t0 < 5000) { uint32_t n = nowT(); if (n > 1700000000UL && (timeOk || n > old + 3)) { setT(old); setClock(n); return; } delay(50); } }
int post(const String& path, const String& body, String& resp, bool auth) {
  NetworkClientSecure tls; tls.setCACert(ROOT_CAS); HTTPClient http; http.setTimeout(15000);
  if (!http.begin(tls, String("https://") + API_HOST + path)) return -1;
  http.addHeader("content-type", "application/json"); if (auth) { http.addHeader("x-device-id", devId); http.addHeader("authorization", "Bearer " + devToken); }
  int code = http.POST(body); resp = http.getString(); http.end(); return code;
}
void ensureToken() {
  if (devToken.length()) return;
  uint8_t b[20]; esp_fill_random(b, sizeof b); char hex[41]; for (int i = 0; i < 20; i++) sprintf(hex + i * 2, "%02x", b[i]);
  devToken = hex; prefs.begin("fg", false); prefs.putString("tok", devToken); prefs.end();
}
String sendClaim() {             // "whoever types this code may own me", for phones without Bluetooth pairing
  ensureToken(); JsonDocument d; d["id"] = devId; d["token"] = devToken; d["code"] = claimCode; d["fw"] = FW_VERSION; d["hw"] = HW_MODEL;
  String body, resp; serializeJson(d, body); int code = post("/api/devices/claim", body, resp, false);
  claimResult = code == 200 ? "ready" : "server " + String(code); if (code == 200) claimPending = false; return claimResult;
}
void rowJson(JsonArray a, const Rec& r, uint32_t t) {
  a.add(t); if (!r.co2) { a.add(nullptr); a.add(nullptr); a.add(nullptr); } else { a.add(r.co2); a.add(r.rh10 / 10.0); a.add(r.temp10 / 10.0); }
  if (r.bat == 255) a.add(nullptr); else a.add(r.bat); a.add(r.state); a.add(r.flags & 0x7F);
}
String wifiOta();
void lost() { if (!linkLost) { linkLost = true; markRow(F_NOLINK); } }
String syncNow() {
  if (!devToken.length() && !claimPending) return "not paired";
  if (!wifiCount()) return "no Wi-Fi saved";
  if (!wifiConnect(12000)) { lost(); wifiOff(); return "Wi-Fi not found"; }
  if (!timeOk) syncNtp();        // TLS certificates need the real date
  if (claimPending) { sendClaim(); if (claimPending) { wifiOff(); return "claim: " + claimResult; } }
  String result = "ok"; uint32_t orderNewsack = 0;
  for (int round = 0; round < 10; round++) {
    JsonDocument d; d["fw"] = FW_VERSION; d["hw"] = HW_MODEL; d["rssi"] = WiFi.RSSI(); if (lastBat == 255) d["bat"] = nullptr; else d["bat"] = lastBat;
    JsonArray rows = d["rows"].to<JsonArray>();
    uint32_t upto = eachRec(sentSeq, 250, [&](const Rec& r, uint32_t t) { rowJson(rows.add<JsonArray>(), r, t); });
    size_t n = rows.size(); String body, resp; serializeJson(d, body); d.clear();
    int code = post("/api/ingest", body, resp, true);
    if (code != 200) { result = "server " + String(code) + (code == 403 ? " (pair again)" : ""); if (code < 0) lost(); break; }
    JsonDocument j; if (deserializeJson(j, resp)) { result = "bad reply"; break; }
    if (j["time"].is<uint32_t>()) setClock(j["time"]);
    if (j["cfg_ver"].is<uint32_t>() && j["cfg_ver"].as<uint32_t>() != cfg.cfg_ver) { applyCfg(j["config"]); cfg.cfg_ver = j["cfg_ver"]; saveCfg(); }
    fwLatest = j["fw_latest"] | ""; orderNewsack = j["newsack"] | 0;
    if (j["ota"].is<JsonObject>() && String((const char*)(j["ota"]["version"] | "")) != FW_VERSION) { ota.on = true; ota.version = j["ota"]["version"] | ""; ota.url = j["ota"]["url"] | ""; ota.sha = j["ota"]["sha256"] | ""; ota.size = j["ota"]["size"] | 0; ota.sha.toLowerCase(); }
    if (upto != sentSeq) saveSent(upto);                 // only after the server has said yes
    lastSync = nowT(); everSynced = true; if (linkLost) { linkLost = false; markRow(F_LINKUP); }
    if (n < 250) break;
  }
  if (result == "ok") alarmTries = 0;
  if (result == "ok" && ota.on && (lastBat == 255 || lastBat > 30)) result += ", update: " + wifiOta();
  wifiOff();
  if (orderNewsack && orderNewsack != lastNewsack) { lastNewsack = orderNewsack; prefs.begin("fg", false); prefs.putUInt("ns", orderNewsack); prefs.end(); newSack(); result += ", new sack"; }
  return result;
}
String wifiOta() {
  NetworkClientSecure tls; tls.setCACert(ROOT_CAS); HTTPClient http; http.setTimeout(20000); http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS); ota.on = false;
  http.begin(tls, ota.url.startsWith("http") ? ota.url : String("https://") + API_HOST + ota.url);
  int code = http.GET(); if (code != 200) { http.end(); return "download " + String(code); }
  int len = http.getSize(); if (len <= 0 || (ota.size && (uint32_t)len != ota.size) || ota.sha.length() != 64) { http.end(); return "bad size"; }
  if (!Update.begin(len, U_FLASH)) { http.end(); return Update.errorString(); }
  mbedtls_sha256_context c; mbedtls_sha256_init(&c); mbedtls_sha256_starts(&c, 0);
  NetworkClient* st = http.getStreamPtr(); static uint8_t buf[1024]; int got = 0; uint32_t t0 = millis();
  while (got < len && millis() - t0 < 180000) { int n = st->readBytes(buf, min((int)sizeof buf, len - got)); if (n <= 0) continue; if (Update.write(buf, n) != (size_t)n) { Update.abort(); http.end(); return "write failed"; } mbedtls_sha256_update(&c, buf, n); got += n; }
  http.end(); uint8_t h[32]; mbedtls_sha256_finish(&c, h); mbedtls_sha256_free(&c); char hex[65]; for (int i = 0; i < 32; i++) sprintf(hex + i * 2, "%02x", h[i]);
  if (got != len || ota.sha != hex) { Update.abort(); return "sha256 mismatch, not installed"; }
  if (!Update.end(true)) return Update.errorString();
  Serial.println("update installed, restarting into " + ota.version); delay(300); ESP.restart(); return "ok";
}

/* ---------- Wi-Fi setup page + pairing code ---------- */
const char SETUP_PAGE[] PROGMEM = R"HTML(<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>FeedGuard setup</title>
<style>body{font:17px -apple-system,Segoe UI,Roboto,sans-serif;background:#fff8e1;color:#241c0e;margin:0;padding:20px}.c{max-width:420px;margin:auto;background:#fff;border-radius:14px;padding:20px}
h1{font-size:22px;margin:0 0 4px}p{color:#5d5136;font-size:15px}.code{font-size:40px;font-weight:700;letter-spacing:8px;text-align:center;color:#a84c00;margin:10px 0}
label{display:block;font-weight:600;margin:14px 0 6px}input{width:100%;box-sizing:border-box;height:50px;border:1px solid #b9a877;border-radius:8px;padding:0 12px;font-size:17px}
button{width:100%;height:54px;margin-top:18px;border:0;border-radius:10px;background:#a84c00;color:#fff;font-size:17px;font-weight:600}</style></head>
<body><div class="c"><h1>FeedGuard setup</h1><p>Probe %ID%, firmware %FW%</p><p>Type this code in the FeedGuard app (Probes, Add a probe, Wi-Fi code):</p><div class="code">%CODE%</div>
<form method="post" action="/save"><label>Farm Wi-Fi or phone hotspot name</label><input name="ssid" required autocapitalize="off" autocorrect="off" value="%SSID%"><label>Password</label><input name="pass" type="password"><button>Save and connect</button></form>
<p><b>%STATUS%</b></p><p>The Wi-Fi must be 2.4 GHz (iPhone hotspot: turn on "Maximise Compatibility"). This page closes after 10 minutes.</p></div></body></html>)HTML";
String htmlEsc(String s) { s.replace("&", "&amp;"); s.replace("\"", "&quot;"); s.replace("<", "&lt;"); return s; }
void startSetup() {
  snprintf(claimCode, sizeof claimCode, "%06u", (unsigned)(esp_random() % 900000 + 100000)); claimPending = true; claimResult = ""; setupOn = true; setupUntil = millis() + 600000;
  String name = String("FeedGuard-") + String(devId).substring(8); name.toUpperCase(); name.replace("FEEDGUARD", "FeedGuard");
  WiFi.mode(WIFI_AP_STA); WiFi.softAP(name.c_str(), "feedguard"); dns.start(53, "*", WiFi.softAPIP());
  web.on("/", []() {
    String p = FPSTR(SETUP_PAGE); prefs.begin("wifi", true); String ss = prefs.getString("s0", ""); prefs.end();
    p.replace("%ID%", devId); p.replace("%FW%", FW_VERSION); p.replace("%CODE%", claimCode); p.replace("%SSID%", htmlEsc(ss));
    p.replace("%STATUS%", claimResult == "ready" ? "Connected. Now type the code in the app." : claimResult.length() ? "Status: " + claimResult : ""); web.send(200, "text/html", p); });
  web.on("/save", HTTP_POST, []() { prefs.begin("wifi", false); prefs.putString("s0", web.arg("ssid")); prefs.putString("p0", web.arg("pass")); prefs.end(); claimResult = "saved, connecting. Reload this page in 20 seconds."; web.sendHeader("Location", "/"); web.send(303); syncWanted = true; });
  web.on("/status", []() { web.send(200, "application/json", String("{\"id\":\"") + devId + "\",\"code\":\"" + claimCode + "\",\"status\":\"" + claimResult + "\"}"); });
  web.onNotFound([]() { web.sendHeader("Location", "http://192.168.4.1/"); web.send(302); });   // captive portal
  web.begin();
}
void stopSetup() { web.stop(); dns.stop(); WiFi.softAPdisconnect(true); setupOn = false; claimPending = false; WiFi.mode(WIFI_OFF); }

/* ================= Bluetooth ================= */
String infoJson(bool full) {
  JsonDocument d; if (!full) d["cmd"] = "info";
  d["id"] = devId; d["fw"] = FW_VERSION; if (lastBat == 255) d["bat"] = nullptr; else d["bat"] = lastBat; d["rows"] = rowCount(); d["unsent"] = seqNext - sentSeq; d["time_ok"] = timeOk; d["t"] = timeOk ? nowT() : 0;
  d["wifi"] = wifiCount(); d["paired"] = devToken.length() > 0; d["pair_mode"] = millis() < pairUntil; d["link"] = linkLost ? "lost" : everSynced ? "ok" : "never"; d["last_sync"] = lastSync;
  if (lastOk) { d["co2"] = lastCo2; d["rh"] = roundf(lastRh * 10) / 10; d["temp"] = roundf(lastTemp * 10) / 10; } d["state"] = risk.state;
  if (full) {
    d["hw"] = HW_MODEL; d["seq"] = seqNext; d["cfg_ver"] = cfg.cfg_ver; d["fw_latest"] = fwLatest; d["sensor"] = !lastOk ? "error" : scdSingle ? "SCD41" : "SCD40"; d["why"] = risk.why; d["rise"] = (int)risk.rise; d["baseline"] = (int)risk.mean;
    d["learn_until"] = risk.state == ST_LEARN ? risk.start_t + (uint32_t)(cfg.risk.learn_h * 3600) : 0; d["snoozed"] = nowT() < snoozeUntil; d["low_bat"] = lowBat; d["cal_s"] = calEnd ? (int32_t)(calEnd - millis()) / 1000 : 0;   // no settings here: a Bluetooth value holds 512 bytes at most (see "getconfig")
  }
  String s; serializeJson(d, s); return s;
}
void reply(const String& s) { if (!bleConnected) return; chResp->setValue(s); chResp->notify(); delay(8); }
void replyOk(const char* cmd, const String& extra = "") { reply(String("{\"ok\":true,\"cmd\":\"") + cmd + "\"" + (extra.length() ? "," + extra : "") + "}"); }
void replyErr(const char* cmd, const String& e) { reply(String("{\"ok\":false,\"cmd\":\"") + cmd + "\",\"error\":\"" + e + "\"}"); }
void otaSay(const String& s) { chOtaC->setValue(s); chOtaC->notify(); }
void otaFail(const String& e) { if (otaActive) Update.abort(); otaActive = false; otaFailed = true; otaSay("{\"ok\":false,\"error\":\"" + e + "\"}"); }
class ServerCB : public NimBLEServerCallbacks {
  void onConnect(NimBLEServer* s, NimBLEConnInfo& ci) override { bleConnected = true; s->updateConnParams(ci.getConnHandle(), 6, 12, 0, 400); }
  void onDisconnect(NimBLEServer*, NimBLEConnInfo&, int) override { bleConnected = false; if (otaActive) { Update.abort(); otaActive = false; } NimBLEDevice::startAdvertising(); }
};
class CmdCB : public NimBLECharacteristicCallbacks { void onWrite(NimBLECharacteristic* c, NimBLEConnInfo&) override { pendingCmd = c->getValue().c_str(); } };
class InfoCB : public NimBLECharacteristicCallbacks { void onRead(NimBLECharacteristic*, NimBLEConnInfo&) override {} };
class OtaCtrlCB : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c, NimBLEConnInfo& ci) override {
    JsonDocument d; if (deserializeJson(d, c->getValue().c_str())) return; String cmd = d["cmd"] | "";
    if (cmd == "begin") {
      if (!devToken.length()) { otaSay("{\"ok\":false,\"error\":\"pair the probe first\"}"); return; }
      otaSize = d["size"] | 0; otaSha = d["sha256"] | ""; otaSha.toLowerCase(); otaGot = otaLastAck = 0; otaFailed = false;
      if (otaSize < 50000 || otaSha.length() != 64) { otaFail("bad size or sha256"); return; }
      if (!Update.begin(otaSize, U_FLASH)) { otaFail(Update.errorString()); return; }
      mbedtls_sha256_init(&otaCtx); mbedtls_sha256_starts(&otaCtx, 0); otaActive = true;
      otaSay(String("{\"ok\":true,\"state\":\"ready\",\"mtu\":") + NimBLEDevice::getServer()->getPeerMTU(ci.getConnHandle()) + "}");
    } else if (cmd == "abort") { if (otaActive) Update.abort(); otaActive = false; otaSay("{\"ok\":true,\"state\":\"aborted\"}"); }
    else if (cmd == "end" && otaActive) {
      uint8_t h[32]; mbedtls_sha256_finish(&otaCtx, h); mbedtls_sha256_free(&otaCtx); char hex[65]; for (int i = 0; i < 32; i++) sprintf(hex + i * 2, "%02x", h[i]);
      if (otaGot != otaSize) { otaFail(String("got ") + otaGot + " of " + otaSize + " bytes"); return; }
      if (otaSha != hex) { otaFail("sha256 mismatch, not installed"); return; }
      if (!Update.end(true)) { otaFail(Update.errorString()); return; }
      otaActive = false; otaSay("{\"ok\":true,\"state\":\"done\",\"reboot\":true}"); pendingCmd = "{\"cmd\":\"reboot\"}";
    }
  }
};
class OtaDataCB : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c, NimBLEConnInfo&) override {
    if (!otaActive || otaFailed) return; NimBLEAttValue v = c->getValue(); size_t n = v.length();
    if (otaGot + n > otaSize) { otaFail("too much data"); return; }
    if (Update.write((uint8_t*)v.data(), n) != n) { otaFail(String("write: ") + Update.errorString()); return; }
    mbedtls_sha256_update(&otaCtx, v.data(), n); otaGot += n;
    if (otaGot - otaLastAck >= 4096 || otaGot == otaSize) { otaLastAck = otaGot; otaSay(String("{\"ok\":true,\"got\":") + otaGot + "}"); }   // flow control
  }
};
void bleStart() {
  if (bleOn) return; bleOn = true;
  String name = String("FeedGuard-") + String(devId).substring(8); name.toUpperCase(); name.replace("FEEDGUARD", "FeedGuard");
  NimBLEDevice::init(name.c_str()); NimBLEDevice::setMTU(517); NimBLEDevice::setPower(3);
  NimBLEServer* srv = NimBLEDevice::createServer(); srv->setCallbacks(new ServerCB()); NimBLEService* svc = srv->createService(SVC_UUID);
  chInfo = svc->createCharacteristic(INFO_UUID, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY, 512); chInfo->setValue(infoJson(true));
  svc->createCharacteristic(CMD_UUID, NIMBLE_PROPERTY::WRITE)->setCallbacks(new CmdCB()); chResp = svc->createCharacteristic(RESP_UUID, NIMBLE_PROPERTY::NOTIFY);
  chOtaC = svc->createCharacteristic(OTAC_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::NOTIFY); chOtaC->setCallbacks(new OtaCtrlCB());
  svc->createCharacteristic(OTAD_UUID, NIMBLE_PROPERTY::WRITE_NR | NIMBLE_PROPERTY::WRITE)->setCallbacks(new OtaDataCB()); svc->start();
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising(); adv->addServiceUUID(SVC_UUID); adv->setName(name.c_str()); adv->enableScanResponse(true); adv->setMinInterval(160); adv->setMaxInterval(320); adv->start();
}
void handleCmd(const String& s) {
  JsonDocument d; if (deserializeJson(d, s)) { replyErr("?", "bad json"); return; } String cmd = d["cmd"] | ""; const char* c = cmd.c_str();
  if (cmd == "info") { chInfo->setValue(infoJson(true)); reply(infoJson(false)); }
  else if (cmd == "time") { setClock(d["t"] | 0); replyOk(c); }
  else if (cmd == "pairinfo") {  // the token leaves the probe only in pairing mode, so nobody nearby can take over a probe
    if (millis() >= pairUntil) { replyErr(c, "Hold the button for 2 seconds, then try again"); return; }
    if (d["new"] == true) devToken = ""; ensureToken(); reply(String("{\"ok\":true,\"cmd\":\"pairinfo\",\"id\":\"") + devId + "\",\"token\":\"" + devToken + "\",\"fw\":\"" FW_VERSION "\",\"hw\":\"" HW_MODEL "\"}"); pairUntil = 0;
  }
  else if (cmd == "wifi") { int k = constrain((int)(d["slot"] | 0), 0, 3); prefs.begin("wifi", false); prefs.putString(("s" + String(k)).c_str(), (const char*)(d["ssid"] | "")); prefs.putString(("p" + String(k)).c_str(), (const char*)(d["pass"] | "")); prefs.end(); replyOk(c); }
  else if (cmd == "wifitest") { bool ok = wifiConnect(12000); String ip = ok ? WiFi.localIP().toString() : ""; if (ok) syncNtp(); wifiOff(); reply(String("{\"ok\":") + (ok ? "true" : "false") + ",\"cmd\":\"wifitest\",\"ip\":\"" + ip + "\"" + (ok ? "" : ",\"error\":\"Could not join the Wi-Fi\"") + "}"); }
  else if (cmd == "config") { applyCfg(d["config"]); if (d["cfg_ver"].is<uint32_t>()) cfg.cfg_ver = d["cfg_ver"]; saveCfg(); replyOk(c); }
  else if (cmd == "getconfig") {  // settings in pieces of 4, so each fits one packet
    JsonDocument all, part; cfgToJson(all.to<JsonObject>()); int n = 0; auto send = [&]() { String o; serializeJson(part, o); reply("{\"cmd\":\"cfg\",\"config\":" + o + "}"); part.clear(); n = 0; };
    for (JsonPair kv : all.as<JsonObject>()) { part[kv.key()] = kv.value(); if (++n == 4) send(); } if (n) send(); replyOk(c, "\"cfg_ver\":" + String(cfg.cfg_ver));
  }
  else if (cmd == "calibrate") { if (d["cancel"] == true) { calEnd = 0; scd.stopPeriodicMeasurement(); replyOk(c, "\"cancelled\":true"); return; } scd.wakeUp(); scd.stopPeriodicMeasurement(); delay(500); if (!scdRaw(0x21b1)) { replyErr(c, "sensor not found"); return; } calEnd = millis() + 300000; replyOk(c, "\"seconds\":300"); }
  else if (cmd == "newsack") { uint32_t o = d["t"] | 0; if (o) { lastNewsack = o; prefs.begin("fg", false); prefs.putUInt("ns", o); prefs.end(); } replyOk(c); newSack(); }
  else if (cmd == "snooze") { snoozeUntil = nowT() + (uint32_t)((d["hours"] | 12.0) * 3600); replyOk(c); }
  else if (cmd == "read") { if (calEnd) { replyErr(c, "calibrating"); return; } takeReading(); nextRead = nowT() + cfg.read_interval_s; replyOk(c); reply(infoJson(false)); }
  else if (cmd == "dump") {
    uint32_t from = d["from"].is<uint32_t>() ? d["from"].as<uint32_t>() : sentSeq, total = 0; String buf; int n = 0;
    auto flush = [&]() { if (n) { reply("{\"cmd\":\"rows\",\"rows\":[" + buf + "]}"); buf = ""; n = 0; } };
    uint32_t upto = eachRec(from, 20000, [&](const Rec& r, uint32_t t) { JsonDocument j; rowJson(j.to<JsonArray>(), r, t); String one; serializeJson(j, one); if (n) buf += ","; buf += one; n++; total++; if (n == 5) flush(); });
    flush(); replyOk(c, "\"done\":true,\"count\":" + String(total) + ",\"upto\":" + String(upto));
  }
  else if (cmd == "ack") { uint32_t u = d["upto"] | 0; if (u > sentSeq && u <= seqNext) { saveSent(u); lastSync = nowT(); } replyOk(c); }
  else if (cmd == "upload") { syncWanted = true; replyOk(c); }
  else if (cmd == "identify") { replyOk(c); for (int i = 0; i < 6; i++) { rgb(80, 80, 80); delay(150); rgb(0, 0, 0); delay(150); } beep(1); }
  else if (cmd == "clear") { if (String((const char*)(d["confirm"] | "")) != "ERASE") { replyErr(c, "send confirm:ERASE"); return; } uint32_t lo, hi; segRange(lo, hi); for (uint32_t k = lo; k <= hi; k++) LittleFS.remove(segPath(k)); saveSent(seqNext); prefs.begin("fg", false); prefs.putUInt("seq", seqNext); prefs.end(); replyOk(c); }
  else if (cmd == "forget") { devToken = ""; prefs.begin("fg", false); prefs.remove("tok"); prefs.end(); prefs.begin("wifi", false); prefs.clear(); prefs.end(); replyOk(c); }
  else if (cmd == "reboot") { replyOk(c); delay(300); ESP.restart(); }
  else replyErr(c, "unknown command");
}
void finishCalibration() {       // the sensor has now measured outdoor air for 5 minutes
  calEnd = 0; scd.stopPeriodicMeasurement(); delay(500); uint16_t corr = 0xFFFF; bool ok = scd.performForcedRecalibration(420, corr) == 0 && corr != 0xFFFF;
  if (ok) { scd.persistSettings(); delay(800); markRow(F_CAL); beep(2); } else beep(4, 80);
  Serial.printf("calibration %s, correction %d\n", ok ? "ok" : "failed", (int)corr - 0x8000);
  reply(String("{\"ok\":") + (ok ? "true" : "false") + ",\"cmd\":\"caldone\",\"ppm\":" + ((int)corr - 0x8000) + "}"); if (scdSingle) scd.powerDown();
}

/* ================= sleep ================= */
void holdPins(bool on) { for (int p : {PIN_R, PIN_G, PIN_B, PIN_BUZ}) { if (on) gpio_hold_en((gpio_num_t)p); else gpio_hold_dis((gpio_num_t)p); } if (on) gpio_deep_sleep_hold_en(); else gpio_deep_sleep_hold_dis(); }
void goSleep() {
  rgb(0, 0, 0); analogWriteResolution(PIN_R, 8);
  /* Amber and red stay lit in deep sleep: the pins are frozen at full level and the 1 kOhm resistors keep them dim (about 1 mA). Blue and green only blink. */
  bool r = cfg.led && !lowBat && risk.state >= ST_AMBER, g = cfg.led && !lowBat && risk.state == ST_AMBER;
  for (int p : {PIN_R, PIN_G, PIN_B, PIN_BUZ}) { ledcDetach(p); pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  digitalWrite(PIN_R, r); digitalWrite(PIN_G, g); digitalWrite(PIN_LED, HIGH); holdPins(true);
  uint32_t t = nowT(); int32_t s = (int32_t)(nextRead - t); if (s < 1) s = 1; if (s > 3600) s = 3600;
  if (risk.state == ST_LEARN && cfg.led && !lowBat && s > 30) s = 30;      // the slow blue blink while learning
  esp_deep_sleep_enable_gpio_wakeup(1ULL << PIN_BTN, ESP_GPIO_WAKEUP_GPIO_LOW); esp_sleep_enable_timer_wakeup((uint64_t)s * 1000000ULL);
  Serial.flush(); esp_deep_sleep_start();
}

void setup() {
  esp_sleep_wakeup_cause_t why = esp_sleep_get_wakeup_cause(); bool cold = rtcMagic != RTC_MAGIC, slept = why != ESP_SLEEP_WAKEUP_UNDEFINED && !cold;
  holdPins(false);
  if (slept && why == ESP_SLEEP_WAKEUP_TIMER && (int32_t)(nextRead - nowT()) > 2) {       // learning blink: 30 ms of light and straight back to sleep
    pinMode(PIN_B, OUTPUT); digitalWrite(PIN_B, HIGH); delay(30); digitalWrite(PIN_B, LOW); pinMode(PIN_BTN, INPUT_PULLUP); goSleep();
  }
  setCpuFrequencyMhz(80); Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT); digitalWrite(PIN_LED, HIGH); pinMode(PIN_BTN, INPUT_PULLUP); pinMode(PIN_BOOT, INPUT_PULLUP); pinMode(PIN_BUZ, OUTPUT); digitalWrite(PIN_BUZ, LOW); analogSetPinAttenuation(PIN_BAT, ADC_11db);
  uint8_t m[6]; esp_read_mac(m, ESP_MAC_WIFI_STA); snprintf(devId, sizeof devId, "%02x%02x%02x%02x%02x%02x", m[0], m[1], m[2], m[3], m[4], m[5]);
  loadNvs(); if (!LittleFS.begin(true)) Serial.println("LittleFS failed");
  if (!slept) {                  // power-on or reset: bring everything back from flash
    bool keepTime = !cold && timeOk && nowT() > 1700000000UL;            // a software restart keeps the clock
    prefs.begin("fg", false); bootId = prefs.getUInt("boots", 0) + 1; prefs.putUInt("boots", bootId); sentSeq = prefs.getUInt("sent", 0); uint32_t seqFloor = prefs.getUInt("seq", 0);
    memset(&risk, 0, sizeof risk); if (prefs.getBytesLength("risk") == sizeof risk) prefs.getBytes("risk", &risk, sizeof risk); prefs.end();
    provBase = 0; seqNext = max(findSeq(), max(seqFloor, sentSeq)); if (risk.last_t > provBase) provBase = risk.last_t; provBase += 60;
    timeOk = keepTime; unsyncDelta = 0; if (!timeOk) setT(provBase);
    snoozeUntil = lastBuzz = lastSync = 0; linkLost = everSynced = lowBat = lastOk = false; alarmTries = 0; lastBat = 255; pendFlags = F_BOOT; rtcMagic = RTC_MAGIC; nextRead = nowT(); nextSync = nowT() + 30;
    Serial.printf("FeedGuard %s id %s boot %u rows %u paired %d\n", FW_VERSION, devId, (unsigned)bootId, (unsigned)rowCount(), devToken.length() > 0);
  }
  scdBegin(!slept); bool pressed = why == ESP_SLEEP_WAKEUP_GPIO || !slept;
  if (pressed) { awakeUntil = millis() + 90000; if (risk.state == ST_RED && slept) snoozeUntil = nowT() + 12 * 3600; showState(risk.state); if (slept) markRow(F_BUTTON); bleStart(); }
}

void batteryBlink() { lastBat = batteryPct(); int n = lastBat == 255 ? 0 : lastBat > 60 ? 3 : lastBat > 25 ? 2 : 1; for (int i = 0; i < n; i++) { rgb(40, 40, 40); delay(160); rgb(0, 0, 0); delay(160); } }   // 3 full, 2 half, 1 low
void loop() {
  static uint32_t down = 0, statusOff = awakeUntil ? millis() + 3000 : 0, lastInfo = 0; uint32_t ms = millis();
  if (otaActive) { delay(2); return; }
  if (pendingCmd.length()) { String c = pendingCmd; pendingCmd = ""; handleCmd(c); awakeUntil = max(awakeUntil, millis() + 60000); }

  /* button: act when it is let go */
  if (btnDown()) { if (!down) down = ms; uint32_t held = ms - down; if (held > 6000) rgb(60, 60, 60); else if (held > 2000) rgb(0, 0, 120); awakeUntil = max(awakeUntil, ms + 30000); }
  else if (down) {
    uint32_t held = ms - down; down = 0;
    if (held > 6000) { beep(2); newSack(); showState(risk.state); statusOff = millis() + 3000; }
    else if (held > 2000) { bleStart(); pairUntil = ms + 120000; awakeUntil = ms + 600000; if (!setupOn) startSetup(); beep(1); syncWanted = wifiCount() > 0; rgb(0, 0, 60); statusOff = 0; }
    else if (held > 40) { if (risk.state == ST_RED) snoozeUntil = nowT() + 12 * 3600; showState(risk.state); statusOff = ms + 3000; awakeUntil = max(awakeUntil, ms + 90000); }
  }
  if (statusOff && ms > statusOff && !down) { statusOff = 0; batteryBlink(); rgb(0, 0, 0); }
  if (setupOn) { dns.processNextRequest(); web.handleClient(); if (ms > setupUntil) stopSetup(); }
  if (calEnd) { awakeUntil = max(awakeUntil, ms + 10000); if ((int32_t)(ms - calEnd) >= 0) finishCalibration(); }

  if (!calEnd && !down && (int32_t)(nowT() - nextRead) >= 0) {
    takeReading(); nextRead = nowT() + cfg.read_interval_s;
    if (!awakeUntil) { showState(risk.state); delay(lowBat ? 20 : 60); rgb(0, 0, 0); }
    if (lowBat) { delay(150); rgb(60, 0, 0); delay(40); rgb(0, 0, 0); }
    if (alarmTries && risk.state >= ST_AMBER) { syncWanted = true; }
  }
  bool due = (int32_t)(nowT() - nextSync) >= 0;
  if ((syncWanted || due) && !calEnd && !bleConnected) {
    bool asked = syncWanted && !alarmTries; syncWanted = false; if (due) nextSync = nowT() + cfg.sync_interval_s; if (alarmTries) alarmTries--;
    if (!lowBat || asked || setupOn) { String r = syncNow(); Serial.printf("upload: %s\n", r.c_str()); } else Serial.println("upload: skipped, battery low");
  }
  if (bleConnected) { awakeUntil = max(awakeUntil, ms + 15000); if (ms - lastInfo > 5000) { lastInfo = ms; chInfo->setValue(infoJson(true)); String s = infoJson(false); chInfo->notify((const uint8_t*)s.c_str(), s.length()); } }
  static uint32_t born = ms; if (ms - born > 1800000UL && !setupOn && !calEnd) { awakeUntil = 1; }        // a forgotten phone cannot keep the probe awake for more than 30 minutes
  if (!down && !setupOn && !calEnd && !syncWanted && ms > awakeUntil) goSleep();
  delay(5);
}
