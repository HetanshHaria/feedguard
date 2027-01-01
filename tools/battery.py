"""Battery life, worked out from datasheet currents. Run: python3 tools/battery.py
Nothing here is measured yet: replace the numbers after measuring a real probe."""
CELL, USABLE = 2600, 0.80                       # mAh of an ordinary 18650; the part used before the 15% warning
READS, SYNCS, PRESSES = 96, 6, 1                # a day: every 15 min, every 4 h, one button press
BOARD = 0.060                                   # mA asleep: ESP32-C3 0.005 + regulator and divider 0.055 (power LED REMOVED)
def day(s41, led=0.0, sync=True):
    sensor = 2 * 5 * 15 if s41 else 3 * 5.1 * 15   # mA·s per reading: about 15 mA while measuring
    awake = 1.2 * 25 + 10 * 0.4                    # boot, maths, flash write; light sleep while the sensor works
    p = {"readings": READS * (sensor + awake) / 3600, "asleep (board)": BOARD * 24, "asleep (sensor)": (0.0005 if s41 else 0.2) * 24,
         "Wi-Fi sync": SYNCS * 10 * 100 / 3600 if sync else 0, "button + Bluetooth": PRESSES * 90 * 35 / 3600, "light held on": led * 24}
    return p, sum(p.values())
for name, a in [("SCD41", dict(s41=True)), ("SCD41, no Wi-Fi", dict(s41=True, sync=False)), ("SCD40", dict(s41=False)), ("SCD41, red light on all the time", dict(s41=True, led=1.0)), ("SCD41, amber light on all the time", dict(s41=True, led=2.0))]:
    p, t = day(**a); d = CELL * USABLE / t
    print(f"{name}: {t:.1f} mAh a day, {d:.0f} days ({d / 30.4:.1f} months)"); print("   " + ", ".join(f"{k} {v:.2f}" for k, v in p.items()))
