import { Link } from "@tanstack/react-router";
import { UserRound } from "lucide-react";
import logo from "@/assets/portibras-logo.png";

export function Navbar() {
  return (
    <header className="absolute top-0 left-0 right-0 z-40">
      <div className="mx-auto max-w-7xl px-6 py-5 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2">
          <img src={logo} alt="Portibras" className="h-10 w-auto" />
        </Link>
        <nav className="hidden md:flex items-center gap-8 text-sm text-white/80">
          <Link to="/" hash="diferenciais" className="hover:text-white transition">
            Diferenciais
          </Link>
          <Link to="/" hash="processo" className="hover:text-white transition">
            Processo
          </Link>
          <Link to="/diagnostico" className="hover:text-white transition">
            Diagnóstico
          </Link>
          <Link to="/" hash="contato" className="hover:text-white transition">
            Contato
          </Link>
        </nav>
        <Link
          to="/portal"
          className="inline-flex items-center gap-2 rounded-full bg-[#1a6b2f] px-4 py-2 text-sm font-semibold text-white shadow-lg ring-1 ring-white/25 transition hover:bg-[#218a3a]"
        >
          <UserRound className="h-4 w-4" aria-hidden />
          Área do Cliente
        </Link>
      </div>
    </header>
  );
}
