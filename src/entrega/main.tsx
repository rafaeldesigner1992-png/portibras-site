import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PaginaEntrega } from "./PaginaEntrega";
import "../styles.css";

// Página independente do sistema: não carrega rotas, login nem telas internas.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PaginaEntrega />
  </StrictMode>
);
