/* QEMU's ESP32-S3 has no ADC: its "done" never comes, and ESP-IDF waits for it
 * without a limit, already in a constructor before app_main. These two stand
 * in for the converter: every reading is half of the range. */
#include "hal/adc_hal_common.h"
#include "hal/adc_oneshot_hal.h"

uint32_t __wrap_adc_hal_self_calibration(adc_unit_t unit, adc_atten_t atten,
                                         bool internal_gnd);
bool __wrap_adc_oneshot_hal_convert(adc_oneshot_hal_ctx_t *hal, int *out_raw);

uint32_t __wrap_adc_hal_self_calibration(adc_unit_t unit, adc_atten_t atten,
                                         bool internal_gnd) {
  (void)unit;
  (void)atten;
  (void)internal_gnd;
  return 0;
}

bool __wrap_adc_oneshot_hal_convert(adc_oneshot_hal_ctx_t *hal, int *out_raw) {
  (void)hal;
  *out_raw = 2048;
  return true;
}
