/* FeedGuard risk logic: one sack's "breathing" -> learning / green / amber / red.
   Pure C++ with no Arduino calls, so the same file is unit-tested on a PC (test/risk_test.cpp).
   netlify/functions-src/risk.mjs is a line-for-line port; test/risk.mjs checks that both agree.
   Every threshold is a STARTING GUESS until tested with a damp sack against a dry one. */
#pragma once
#include <stdint.h>
#include <string.h>
#include <math.h>

enum { ST_LEARN = 0, ST_GREEN = 1, ST_AMBER = 2, ST_RED = 3 };
/* row flags (docs/CONTRACT.md) */
#define F_BOOT    1     // first row after power-on
#define F_NEWSACK 2     // probe moved to a new sack: learning restarts here
#define F_BUTTON  4     // button pressed
#define F_NOLINK  8     // Wi-Fi lost
#define F_LINKUP  16    // Wi-Fi back
#define F_CAL     32    // fresh-air calibration done
#define F_SENSOR  64    // sensor error: the reading is not usable
/* why the state is amber or red */
#define WHY_RISE 1
#define WHY_RATE 2
#define WHY_DAMP 4
#define WHY_ABS  8
#define WHY_LONG 16

struct RiskCfg {
  double learn_h = 24;         // learning time in a new sack
  double amber_rise_ppm = 250; // CO2 above this sack's own normal
  double red_rise_ppm = 900;
  double amber_rate_pph = 40;  // ppm per hour, over 6 hours
  double amber_abs_ppm = 1200; // absolute levels, whatever the sack's normal is
  double red_abs_ppm = 2500;
  double damp_rh = 70, damp_temp_c = 25, damp_h = 2;  // mould-favourable air for this long
  double red_sustain_h = 36;   // a clear CO2 rise lasting this long becomes red
  double clear_h = 3;          // amber needs this long back to normal before green
  int    confirm = 2;          // readings in a row before amber (red needs one more)
};

struct RiskState {
  uint32_t start_t, last_t;    // learning began / last reading used
  uint32_t damp_t, high_t, clear_t;
  double med[5]; uint8_t med_n, med_i;
  double lsum[8]; uint16_t ln[8];          // learning: sums per 3-hour slot of the day
  double qsum[2]; uint16_t qn[2];          // learning: first and last quarter
  double mean, var, anchor, cyc[8];        // baseline, spread, learned level, daily cycle
  double hist[7]; uint32_t hist_t; uint8_t hist_n;   // hourly rise above baseline
  double rise, rate;
  uint8_t state, why, amber_n, red_n;
};

static inline void riskReset(RiskState& s, uint32_t t) { memset(&s, 0, sizeof s); s.start_t = t; }
static inline double rkMax(double a, double b) { return a > b ? a : b; }
static inline double rkClamp(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }

/* Median of the last 5 readings: opening the sack or breathing on the probe lasts one or two
   readings and disappears here; real mould does not. Costs about 30 minutes of delay. */
static inline double rkMedian(RiskState& s, double v) {
  s.med[s.med_i] = v; s.med_i = (s.med_i + 1) % 5; if (s.med_n < 5) s.med_n++;
  double a[5]; int n = s.med_n;
  for (int i = 0; i < n; i++) { double x = s.med[i]; int j = i; while (j > 0 && a[j - 1] > x) { a[j] = a[j - 1]; j--; } a[j] = x; }
  return a[(n - 1) / 2];       // the lower middle while filling up
}

static inline void rkFinishLearning(RiskState& s) {
  double sum = 0; uint32_t n = 0;
  for (int i = 0; i < 8; i++) { sum += s.lsum[i]; n += s.ln[i]; }
  s.mean = n ? sum / n : 420;
  double q0 = s.qn[0] ? s.qsum[0] / s.qn[0] : s.mean, q1 = s.qn[1] ? s.qsum[1] / s.qn[1] : s.mean;
  if (q1 - q0 > 120) s.mean = q0;          // already rising while learning: do not learn mould as normal
  else for (int i = 0; i < 8; i++) s.cyc[i] = s.ln[i] >= 4 ? rkClamp(s.lsum[i] / s.ln[i] - s.mean, -100, 100) : 0;
  s.anchor = s.mean; s.var = 900;          // start with a spread of 30 ppm
}

/* Feed one row. Returns the state after it. */
static inline uint8_t riskStep(RiskState& s, const RiskCfg& c, uint32_t t, bool valid, double co2, double rh, double temp, uint8_t flags) {
  if (!s.start_t || (flags & F_NEWSACK)) riskReset(s, t);
  if (!valid || (flags & F_SENSOR) || t <= s.last_t) return s.state;
  double dt_h = s.last_t ? (t - s.last_t) / 3600.0 : 0.25; if (dt_h > 6) dt_h = 6;
  s.last_t = t;
  double v = rkMedian(s, co2);
  int slot = (int)((t % 86400) / 10800);
  double age_h = (t - s.start_t) / 3600.0;

  bool damp = false;
  if (rh >= c.damp_rh && temp >= c.damp_temp_c) { if (!s.damp_t) s.damp_t = t; damp = (t - s.damp_t) >= c.damp_h * 3600; }
  else if (rh < c.damp_rh - 3 || temp < c.damp_temp_c - 1) s.damp_t = 0;
  else damp = s.state == ST_AMBER && s.damp_t;

  if (s.state == ST_LEARN) {
    /* A sack can be bad on day one, so the absolute red level counts while learning too. */
    s.red_n = v >= c.red_abs_ppm && s.med_n >= 3 ? s.red_n + 1 : 0;
    if (s.red_n > c.confirm) { rkFinishLearning(s); s.state = ST_RED; s.why = WHY_ABS; return s.state; }
    s.lsum[slot] += v; s.ln[slot]++;
    if (age_h < c.learn_h / 4) { s.qsum[0] += v; s.qn[0]++; } else if (age_h >= c.learn_h * 3 / 4) { s.qsum[1] += v; s.qn[1]++; }
    if (age_h < c.learn_h) return s.state;
    rkFinishLearning(s); s.state = ST_GREEN;
  }

  double rise = v - (s.mean + s.cyc[slot]);
  s.rise = rise;
  if (!s.hist_n || t - s.hist_t >= 3600) {
    for (int i = 6; i > 0; i--) s.hist[i] = s.hist[i - 1];
    s.hist[0] = rise; s.hist_t = t; if (s.hist_n < 7) s.hist_n++;
    s.rate = s.hist_n == 7 ? (s.hist[0] - s.hist[6]) / 6 : 0;
  }
  double amber_at = rkMax(c.amber_rise_ppm, 4 * sqrt(s.var));
  double red_at = rkMax(c.red_rise_ppm, amber_at * 2);
  uint8_t why = 0;
  if (rise >= amber_at) why |= WHY_RISE;
  if (s.rate >= c.amber_rate_pph && rise >= amber_at / 2) why |= WHY_RATE;
  if (v >= c.amber_abs_ppm) why |= WHY_ABS;
  if (damp) why |= WHY_DAMP;

  /* sustained: well above normal for red_sustain_h */
  if (rise >= amber_at * 1.5) { if (!s.high_t) s.high_t = t; } else if (rise < amber_at) s.high_t = 0;
  bool sustained = s.high_t && (t - s.high_t) >= c.red_sustain_h * 3600;
  bool redNow = rise >= red_at || v >= c.red_abs_ppm || sustained;
  s.red_n = redNow ? (s.red_n < 250 ? s.red_n + 1 : 250) : 0;
  s.amber_n = why ? (s.amber_n < 250 ? s.amber_n + 1 : 250) : 0;

  if (s.state == ST_RED) return s.state;   // red stays until the sack is changed, dried or discarded
  if (s.red_n > c.confirm) { s.state = ST_RED; s.why = why | (sustained ? WHY_LONG : 0); return s.state; }
  if (s.state == ST_GREEN && s.amber_n >= c.confirm) { s.state = ST_AMBER; s.why = why; s.clear_t = 0; }
  else if (s.state == ST_AMBER) {
    if (why) s.why = why;
    bool calm = !why && rise < amber_at * 0.6;
    if (!calm) s.clear_t = 0; else if (!s.clear_t) s.clear_t = t;
    else if (t - s.clear_t >= c.clear_h * 3600) { s.state = ST_GREEN; s.why = 0; }
  }
  /* Learn slowly, only while calm, and never more than 100 ppm above the learned level:
     a slow mould rise must not become the new normal. */
  if (s.state == ST_GREEN && rise < amber_at * 0.5) {
    double a = dt_h / 120.0;               // about 5 days
    s.mean = rkClamp(s.mean + a * rise, 300, s.anchor + 100);
    s.cyc[slot] = rkClamp(s.cyc[slot] + 4 * a * rise, -100, 100);
    s.var = rkClamp(s.var + a * (rise * rise - s.var), 100, 10000);
  }
  return s.state;
}
