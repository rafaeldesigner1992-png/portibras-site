import { createFileRoute } from "@tanstack/react-router";
import { MeuDia } from "@/components/painel/MeuDia";

export const Route = createFileRoute("/painel/meu-dia")({ component: MeuDia });
