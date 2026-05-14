import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ForumProvider } from "./hooks/useForum";
import "./styles/index.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ForumProvider>
      <App />
    </ForumProvider>
  </React.StrictMode>,
);
