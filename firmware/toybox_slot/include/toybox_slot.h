#pragma once
#include <stdint.h>

struct JSContext;

void toybox_on_guest_ready(void *context, struct JSContext *js);
uint32_t toybox_buttons(void *context);
