import { mount } from "@pocketjs/framework/solid";
import { connectDrivers } from "@pocketjs/targets/drivers/runtime";
import App from "./App";

mount(() => {
  connectDrivers();
  return <App />;
});
