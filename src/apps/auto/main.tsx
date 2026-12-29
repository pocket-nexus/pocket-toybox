import { mount } from "@pocketjs/framework/solid";
import { connectDrivers } from "@pocketjs/targets/drivers/runtime";
import App from "./App";

// This app works with whatever you plug in. Change it, or throw it out and write your own:
//
//   import { env, fan } from "./rig";
//   <Text class="text-2xl font-bold">{env.temperature().toFixed(1)} °C</Text>
//   fan.set(0.5);
//
mount(() => {
  connectDrivers();
  return <App />;
});
