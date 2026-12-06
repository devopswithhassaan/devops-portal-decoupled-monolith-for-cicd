// Entry point for index.html
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Home from "./Home.jsx";
import "./style.css";

createRoot(document.getElementById("root")).render(<StrictMode><Home /></StrictMode>);
