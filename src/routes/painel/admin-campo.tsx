import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { EditorDefeitos } from "@/components/painel/EditorDefeitos";

export const Route = createFileRoute("/painel/admin-campo")({ component: AdminCampoPage });

function AdminCampoPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-5">
      <Link to="/painel/admin" className="flex items-center gap-1 text-xs text-gray-500"><ArrowLeft className="h-3.5 w-3.5" />Administração</Link>
      <EditorDefeitos />
    </div>
  );
}
