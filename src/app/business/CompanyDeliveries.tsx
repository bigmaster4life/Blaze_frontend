import { useCallback, useState } from "react";
import { usePollingTask } from "@/hooks/usePollingTask";
import api, { apiErrorMessage } from "@/utils/api";

type Delivery = {
  id: number;
  pickup_label: string;
  dropoff_label: string;
  vehicle_type: string;
  status: string;
  quote_status: string;
  quote_amount: number | null;
  quote_version: number;
  handover_verified_at: string | null;
};
const statuses: Record<string, string> = {
  pending: "En attente", operator_required: "Prise en charge opérateur",
  searching: "Recherche d’un livreur", assigned: "Livreur affecté",
  picked_up: "En cours de livraison", delivered: "Livrée",
  cancelled: "Annulée", failed: "Non aboutie", no_driver: "Aucun livreur disponible",
};

export default function CompanyDeliveries({ companyId }: { companyId: number }) {
  const [rows, setRows] = useState<Delivery[]>([]);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/delivery/requests/", { params: { business_company: companyId, page } });
      setRows(Array.isArray(data) ? data : data.results);
      setMore(Boolean(data.next));
      setError("");
    } catch (cause) {
      setRows([]);
      setMore(false);
      setError(apiErrorMessage(cause));
    }
  }, [companyId, page]);
  usePollingTask(load, true, 10000, String(page));
  return (
    <section className="mt-4 space-y-3">
      <h4>Livraisons de l’entreprise</h4>
      {error && <p role="alert">{error}</p>}
      {rows.map(row => <DeliveryCard key={row.id} delivery={row} refresh={load} />)}
      {page > 1 && <button className="button-quiet" onClick={() => setPage(page - 1)}>Précédent</button>}
      {more && <button className="button-quiet" onClick={() => setPage(page + 1)}>Suivant</button>}
    </section>
  );
}

function DeliveryCard({ delivery, refresh }: { delivery: Delivery; refresh: () => Promise<void> }) {
  const [code, setCode] = useState<{ code: string; expires_at: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/delivery/requests/${delivery.id}/`;
  async function action(decision?: "accepted" | "refused") {
    setBusy(true);
    setError("");
    setCode(undefined);
    try {
      if (decision) {
        await api.post(path + "answer-quote/", { decision, version: delivery.quote_version });
        await refresh();
      } else {
        const { data } = await api.post(path + "handover-code/");
        setCode(data);
      }
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="space-y-2 border-t pt-3">
      <p><strong>#{delivery.id}</strong> · {delivery.pickup_label} → {delivery.dropoff_label}</p>
      <p>{statuses[delivery.status] ?? delivery.status}</p>
      {delivery.status === "operator_required" && delivery.quote_status === "sent" && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Devis de {delivery.quote_amount?.toLocaleString("fr-FR")} FCFA</span>
          <button className="button-primary" disabled={busy} onClick={() => void action("accepted")}>Accepter</button>
          <button className="button-quiet" disabled={busy} onClick={() => void action("refused")}>Refuser</button>
        </div>
      )}
      {delivery.handover_verified_at && <p>Remise vérifiée le {new Date(delivery.handover_verified_at).toLocaleString("fr-FR")}</p>}
      {delivery.status === "picked_up" && (
        <>
          <button className="button-quiet" disabled={busy} onClick={() => void action()}>
            {code ? "Remplacer le code de remise" : "Générer un code de remise"}
          </button>
          {code && <p>Code à transmettre au destinataire. <strong>{code.code}</strong> · Valable jusqu’à {new Date(code.expires_at).toLocaleTimeString("fr-FR")}</p>}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
