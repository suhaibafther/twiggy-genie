import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
// Anek variable fonts (OFL-1.1) bundled by Vite from npm packages;
// subsets include latin, latin-ext, Tamil and Devanagari (rupee sign).
import "@fontsource-variable/anek-latin";
import "@fontsource-variable/anek-tamil";
import "@fontsource-variable/anek-devanagari";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element.");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
