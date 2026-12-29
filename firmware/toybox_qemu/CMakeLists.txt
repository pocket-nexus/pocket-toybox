# Only in the image of tools/firmware-qemu.ts (pocket.host.config.ts).
idf_component_register(SRCS "missing.c" PRIV_REQUIRES esp_hal_ana_conv esp_hw_support)
target_link_options(${COMPONENT_LIB} INTERFACE "-Wl,--wrap=adc_hal_self_calibration" "-Wl,--wrap=adc_oneshot_hal_convert"
  "-Wl,--wrap=rtc_clk_bbpll_add_consumer" "-Wl,-u,__wrap_adc_hal_self_calibration")
