import { createFileRoute } from "@tanstack/react-router";
import { Navbar } from "@/components/portibras/Navbar";
import { Hero } from "@/components/portibras/Hero";
import { Differentials } from "@/components/portibras/Differentials";
import { Trust } from "@/components/portibras/Trust";
import { Process } from "@/components/portibras/Process";
import { FinalCTA } from "@/components/portibras/FinalCTA";
import { Footer } from "@/components/portibras/Footer";
import { WhatsAppFloat } from "@/components/portibras/WhatsAppFloat";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      {
        title:
          "Porta Corta-Fogo RJ | R Fire & Portibras — Desde 2015",
      },
      {
        name: "description",
        content:
          "Manutenção, instalação e fornecimento de portas corta-fogo no Rio de Janeiro. Laudos técnicos fotográficos, conformidade ABNT NBR 11742 e AVCB. R Fire & Portibras — desde 2015. Orçamento gratuito.",
      },
      {
        name: "keywords",
        content:
          "porta corta-fogo rio de janeiro, manutenção porta corta-fogo rj, instalação porta corta-fogo, laudo técnico ABNT NBR 11742, AVCB bombeiros, porta corta-fogo condomínio, r fire portibras",
      },
      { property: "og:title", content: "R Fire & Portibras | Porta Corta-Fogo RJ" },
      {
        property: "og:description",
        content:
          "Manutenção, instalação e laudos técnicos de portas corta-fogo no RJ. Desde 2015. Atendimento a condomínios e edificações comerciais em todo o estado do RJ.",
      },
      { property: "og:image", content: "https://www.portibras.com.br/logo-portibras.png" },
      { property: "og:url", content: "https://www.portibras.com.br/" },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:site_name", content: "R Fire & Portibras" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "R Fire & Portibras | Porta Corta-Fogo RJ" },
      {
        name: "twitter:description",
        content:
          "Manutenção, instalação e laudos técnicos de portas corta-fogo no RJ. Desde 2015.",
      },
    ],
    links: [{ rel: "canonical", href: "https://www.portibras.com.br/" }],
  }),
});

function Index() {
  return (
    <main className="min-h-[100dvh] bg-background">
      <Navbar />
      <Hero />
      <Differentials />
      <Trust />
      <Process />
      
      <FinalCTA />
      <Footer />
      <WhatsAppFloat />
    </main>
  );
}
