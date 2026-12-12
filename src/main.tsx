import { createRoot } from "react-dom/client";
import "@fontsource-variable/lemonada";
import "@fontsource-variable/readex-pro";
import { App } from "./App";
import { installAlive } from "./alive";
import "./styles.css";
import "./alive.css";

createRoot(document.getElementById("root")!).render(<App />);
installAlive();
