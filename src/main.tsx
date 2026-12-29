import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import Game from "./Game";

const root = ReactDOM.createRoot(document.getElementById("root")!);

if (import.meta.env.DEV && window.location.pathname.startsWith("/editor")) {
  import("./editor/Editor").then(({ Editor }) => {
    root.render(
      <React.StrictMode>
        <Editor />
      </React.StrictMode>
    );
  });
} else {
  root.render(
    <React.StrictMode>
      <Game />
    </React.StrictMode>
  );
}
