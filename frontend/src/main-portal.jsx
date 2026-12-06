// Entry point for portal.html
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Portal from "./Portal.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(<StrictMode><Portal /></StrictMode>);
