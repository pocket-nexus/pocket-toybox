# Only in the image of tools/firmware-qemu.ts (pocket.host.config.ts).
idf_component_register(SRCS "adc.c" PRIV_REQUIRES esp_hal_ana_conv)
target_link_options(${COMPONENT_LIB} INTERFACE "-Wl,--wrap=adc_hal_self_calibration" "-Wl,--wrap=adc_oneshot_hal_convert" "-Wl,-u,__wrap_adc_hal_self_calibration")
