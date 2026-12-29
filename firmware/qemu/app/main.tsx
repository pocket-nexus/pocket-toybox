import { mount } from "@pocketjs/framework/solid";
import { onFrame } from "@pocketjs/framework/solid/lifecycle";
import { pumpBus } from "@pocketjs/targets/drivers/bus";
import App from "./App";
import { tryPorts } from "./ports";

mount(() => {
  let frame = 0;
  onFrame(() => { frame++; pumpBus(); });
  void tryPorts(() => frame);
  return <App />;
});
