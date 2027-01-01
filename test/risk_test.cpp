// Reads rows "t co2 rh temp flags" on stdin, prints the state after each. Built by test/risk.mjs.
#include <stdio.h>
#include "../firmware/FeedGuard/risk.h"
int main() { RiskState s; memset(&s, 0, sizeof s); RiskCfg c; unsigned t; double co2, rh, tc; int f;
  while (scanf("%u %lf %lf %lf %d", &t, &co2, &rh, &tc, &f) == 5) { riskStep(s, c, t, co2 > 0, co2, rh, tc, f); printf("%d %.6f\n", s.state, s.rise); } }
