import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { ACTIVE_ENTRY_FILE, ENTRY_MAP } from "virtual:active-game";
import {
  validateRuntimeMapFile,
  validateRuntimeRegistriesOnce,
} from "./validation/runtimeValidation";

validateRuntimeRegistriesOnce();
validateRuntimeMapFile(ACTIVE_ENTRY_FILE, ENTRY_MAP);

const root = ReactDOM.createRoot(document.getElementById("root")!);

if (import.meta.env.DEV && window.location.pathname.startsWith("/games")) {
  import("./games/GameManager").then(({ GameManager }) => {
    root.render(
      <React.StrictMode>
        <GameManager />
      </React.StrictMode>
    );
  });
} else if (
  import.meta.env.DEV &&
  window.location.pathname.startsWith("/quests")
) {
  import("./quests/QuestStudio").then(({ QuestStudio }) => {
    root.render(
      <React.StrictMode>
        <QuestStudio />
      </React.StrictMode>
    );
  });
} else if (
  import.meta.env.DEV &&
  window.location.pathname.startsWith("/designer")
) {
  import("./designer/Designer").then(({ Designer }) => {
    root.render(
      <React.StrictMode>
        <Designer />
      </React.StrictMode>
    );
  });
} else if (
  import.meta.env.DEV &&
  window.location.pathname.startsWith("/editor")
) {
  import("./editor/Editor").then(({ Editor }) => {
    root.render(
      <React.StrictMode>
        <Editor />
      </React.StrictMode>
    );
  });
} else {
  import("./Game").then(({ default: Game }) => {
    root.render(
      <React.StrictMode>
        <Game />
      </React.StrictMode>
    );
  });
}
