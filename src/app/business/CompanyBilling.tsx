import { useEffect, useState } from "react";
import api, { apiErrorMessage } from "@/utils/api";

type Report = {
  month: string;
  closed: boolean;
  requests_created: number;
  requests_by_status: Record<string, number>;
  paid_verified_count: number;
  paid_total: string;
};
type Draft = {
  reference: string;
  company_name: string;
  issuer: { name: string; address: string; tax_id: string };
  paid_total: string;
  lines: { delivery_id: number; billing_date: string; vehicle: string; amount: string }[];
};

const statuses: Record<string, string> = {
  pending: "En attente",
  searching: "Recherche d’un livreur",
  operator_required: "Prise en charge opérateur",
  assigned: "Livreur affecté",
  picked_up: "En cours de livraison",
  delivered: "Livrée",
  delivered_by_driver: "Remise déclarée",
  confirmed_by_client: "Réception confirmée",
  failed: "Non aboutie",
  cancelled: "Annulée",
  no_driver: "Aucun livreur disponible",
};
const vehicles: Record<string, string> = { moto: "Moto", car: "Voiture", van: "Van", boat: "Bateau" };
const money = (value: string) => `${Number(value).toLocaleString("fr-FR")} FCFA`;

function currentMonth() {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    year: "numeric", month: "2-digit", timeZone: "Africa/Libreville",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
}

export default function CompanyBilling({ companyId }: { companyId: number }) {
  const [month, setMonth] = useState(currentMonth);
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<Report>();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const path = `/business/companies/${companyId}/billing/`;

  useEffect(() => {
    if (!month) return;
    const controller = new AbortController();
    const { signal } = controller;
    const config = { params: { month }, signal };
    Promise.all([
      api.get<Report>(path + "report/", config),
      api.get<Draft>(path + "draft/", {
        ...config,
        validateStatus: (status) => status === 200 || status === 404,
      }),
    ]).then(([reportResponse, draftResponse]) => {
      if (signal.aborted) return;
      setReport(reportResponse.data);
      setDraft(draftResponse.status === 200 ? draftResponse.data : undefined);
    }).catch((cause) => {
      if (!signal.aborted) setError(apiErrorMessage(cause));
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [month, path, attempt]);

  function selectMonth(value: string) {
    setMonth(value);
    setReport(undefined);
    setDraft(undefined);
    setError("");
    setLoading(!!value);
  }

  async function prepareDraft() {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post<Draft>(path + "draft/", undefined, { params: { month } });
      setDraft(data);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.get<Blob>(path + "export/", { params: { month }, responseType: "blob" });
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `be-business-${month}-brouillon.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 space-y-4 rounded-xl border p-4" aria-label="Facturation et reporting">
      <h4 className="font-semibold">Facturation et reporting</h4>
      <label>
        Mois
        <input type="month" value={month} max={currentMonth()} disabled={busy}
          onChange={(event) => selectMonth(event.target.value)} />
      </label>
      <button type="button" className="button-quiet" disabled={!month || busy || loading} onClick={() => {
        selectMonth(month);
        setAttempt(value => value + 1);
      }}>Actualiser</button>
      {loading && <p role="status">Chargement du rapport…</p>}
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div><dt>Demandes créées</dt><dd>{report.requests_created}</dd></div>
            <div><dt>Remises vérifiées et encaissées</dt><dd>{report.paid_verified_count}</dd></div>
            <div><dt>Montant encaissé</dt><dd>{money(report.paid_total)}</dd></div>
          </dl>
          {Object.keys(report.requests_by_status).length > 0 && (
            <ul>
              {Object.entries(report.requests_by_status).map(([status, count]) =>
                <li key={status}>{statuses[status] ?? status} · {count}</li>,
              )}
            </ul>
          )}
          {!draft && (report.closed ? (
            <button className="button-primary" disabled={busy || report.paid_verified_count === 0}
              onClick={() => void prepareDraft()}>
              Préparer le brouillon de facture
            </button>
          ) : <p>Le brouillon est disponible après la clôture du mois.</p>)}
        </>
      )}
      {draft && (
        <article className="space-y-2 border-t pt-3">
          <h5 className="font-semibold">Brouillon de facture · {draft.reference}</h5>
          <p>{draft.issuer.name} → {draft.company_name}</p>
          <p>Transport déjà encaissé · Total {money(draft.paid_total)}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th>Livraison</th><th>Date</th><th>Véhicule</th><th>Montant</th></tr></thead>
              <tbody>
                {draft.lines.map(line => (
                  <tr key={line.delivery_id}>
                    <td>#{line.delivery_id}</td>
                    <td>{line.billing_date}</td>
                    <td>{vehicles[line.vehicle] ?? "Autre"}</td>
                    <td>{money(line.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="button-quiet" disabled={busy} onClick={() => void download()}>Exporter le brouillon CSV</button>
        </article>
      )}
    </section>
  );
}
