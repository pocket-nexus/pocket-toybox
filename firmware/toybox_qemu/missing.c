/* What QEMU's ESP32-S3 lacks and ESP-IDF waits for without a limit, already
 * before app_main: the "done" of the ADC (every reading here is half of the
 * range) and of the calibration of the PLL that feeds the USB interface. */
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

void __wrap_rtc_clk_bbpll_add_consumer(void);
void __wrap_rtc_clk_bbpll_add_consumer(void) {}
