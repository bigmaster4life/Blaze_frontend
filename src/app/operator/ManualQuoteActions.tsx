import { FormEvent, useEffect, useRef, useState } from "react";
import api, { apiErrorMessage } from "@/utils/api";
import type { DeliveryOperatorRequest } from "@/utils/operatorQueue";

type Driver = { id: number; full_name: string; city: string };

const quoteLabels = {
  sent: "Envoyé au client",
  accepted: "Accepté par le client",
  refused: "Refusé par le client",
};

export default function ManualQuoteActions({
  delivery,
  onRefresh,
}: {
  delivery: DeliveryOperatorRequest;
  onRefresh: () => Promise<void>;
}) {
  const { id, status, quote_status, quote_version } = delivery;
  const path = `/delivery/operator/queue/${id}/`;
  const ready = status === "operator_required" && quote_status === "accepted";
  const [amount, setAmount] = useState("");
  const [driverId, setDriverId] = useState("");
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [driverError, setDriverError] = useState("");
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [driverAttempt, setDriverAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setDriverError("");
    setLoadingDrivers(true);
    api.get<Driver[]>(path + "eligible-drivers/", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setDrivers(data);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setDriverError(apiErrorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDrivers(false);
      });
    return () => controller.abort();
  }, [ready, path, driverAttempt]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busyRef.current || status !== "operator_required") return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      if (ready) {
        await api.post(path + "assign_driver/", { driver_id: Number(driverId) });
      } else {
        await api.post(path + "send-quote/", {
          amount: Number(amount),
          version: quote_version ?? 0,
        });
        setAmount("");
      }
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      await onRefresh();
      if (ready) setDriverAttempt((attempt) => attempt + 1);
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3 border-t pt-4" aria-label="Devis de livraison">
      <h3 className="font-semibold">Devis de livraison</h3>
      <p>{quote_status ? quoteLabels[quote_status] : "Aucun devis transmis"}</p>
      {delivery.quote_amount != null && (
        <p>{delivery.quote_amount.toLocaleString("fr-FR")} FCFA</p>
      )}
      {delivery.quote_sent_at && (
        <p>Envoi le {new Date(delivery.quote_sent_at).toLocaleString("fr-FR")}</p>
      )}
      {delivery.quote_answered_at && (
        <p>Réponse le {new Date(delivery.quote_answered_at).toLocaleString("fr-FR")}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {status === "operator_required" && (
        <form className="flex flex-col gap-2" onSubmit={submit}>
          {ready ? (
            <>
              <label>
                Livreur disponible
                <select
                  value={driverId}
                  onChange={(event) => setDriverId(event.target.value)}
                  required
                  disabled={busy || loadingDrivers}
                >
                  <option value="">Sélectionner un livreur</option>
                  {drivers.map((driver) => (
                    <option key={driver.id} value={driver.id}>
                      {driver.full_name} · {driver.city}
                    </option>
                  ))}
                </select>
              </label>
              {driverError && <p role="alert">{driverError}</p>}
              {!loadingDrivers && !driverError && !drivers.length && <p>Aucun livreur disponible.</p>}
              <button type="button" className="button-quiet" disabled={loadingDrivers || busy} onClick={() => setDriverAttempt((attempt) => attempt + 1)}>
                Actualiser les livreurs
              </button>
              <button className="button-primary" disabled={busy || loadingDrivers || !drivers.some((driver) => String(driver.id) === driverId)}>
                Assigner le livreur
              </button>
            </>
          ) : (
            <>
              <label>
                Montant en FCFA
                <input
                  type="number"
                  min="1"
                  max="1000000"
                  step="1"
                  required
                  disabled={busy}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </label>
              <button className="button-primary" disabled={busy}>
                {quote_status === "sent" ? "Remplacer le devis" : "Envoyer le devis"}
              </button>
            </>
          )}
        </form>
      )}
    </section>
  );
}
