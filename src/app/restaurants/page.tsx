"use client";
import styles from "./restaurants.module.css";
import { useCallback, useEffect, useState } from "react";
import api, { apiErrorMessage } from "@/utils/api";
import { useAuth } from "@/contexts/AuthContext";
type Restaurant = { id: number; name: string };
type Order = {
  id: number;
  restaurant: number;
  cash_remitted_at: string | null;
  restaurant_name: string;
  food_total: number;
  state: string;
  funding: string;
  settlement_terms: string;
  restaurant_paid_at: string | null;
  collected_at: string | null;
  collected_total: number | null;
  collected_blaze_due: string | null;
  version: number;
  lines: { name: string; quantity: number; unit_price: number }[];
  delivery: {
    id: number;
    status: string;
    delivery_fee: number;
    contact_name: string;
    contact_phone: string;
    dropoff_label: string;
  };
  events: {
    id: number;
    action: string;
    actor_id: number;
    created_at: string;
    details: Record<string, unknown>;
  }[];
};
const money = (amount: number | string) =>
  `${Number(amount).toLocaleString("fr-FR")} FCFA`;
export default function RestaurantsPage() {
  const { user } = useAuth();
  const allowed =
    !!user &&
    (user.is_superuser ||
      (user.is_staff && user.user_type === "manager_staff"));
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [tab, setTab] = useState("orders");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [historyRestaurants, queue] = await Promise.all([
        api.get("/delivery/operator/restaurant-orders/restaurants/"),
        api.get("/delivery/operator/restaurant-orders/"),
      ]);
      setRestaurants(historyRestaurants.data);
      setOrders(Array.isArray(queue.data) ? queue.data : queue.data.results);
      setNext(queue.data.next ?? null);
    } catch (e) {
      setError(apiErrorMessage(e, "Chargement impossible."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (allowed) void load();
    else setLoading(false);
  }, [allowed, load]);
  const mutate = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await action();
      await load();
      setSuccess("Modification enregistrée.");
      setRevision((value) => value + 1);
    } catch (e) {
      setError(
        apiErrorMessage(e, "Enregistrement impossible. Rechargez et réessayez.")
      );
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!allowed || busy || tab !== "orders") return;
    const timer = window.setInterval(() => {
      if (
        document.hidden ||
        document.activeElement?.matches("input,select,textarea")
      )
        return;
      api
        .get("/delivery/operator/restaurant-orders/")
        .then(({ data }) => {
          const fresh: Order[] = Array.isArray(data) ? data : data.results;
          // Preserve older pages and unmodified card forms while refreshing the first page.
          setOrders((previous) => [
            ...fresh,
            ...previous.filter(
              (order) => !fresh.some((row) => row.id === order.id)
            ),
          ]);
        })
        .catch(() =>
          setError(
            "Actualisation automatique interrompue. Utilisez Actualiser."
          )
        );
    }, 15000);
    return () => window.clearInterval(timer);
  }, [allowed, busy, tab]);
  if (!allowed)
    return (
      <div className="page-wrap">
        <h1>Historique des commandes de repas</h1>
        <p>Accès réservé aux gestionnaires habilités.</p>
      </div>
    );
  return (
    <main
      className={`page-wrap ${styles.workspace}`}
      style={{ maxWidth: 1200, margin: "auto", padding: 28 }}
    >
      <h1>Historique des commandes de repas</h1>
      <p>
        Consultez les commandes passées via Be et traitez les livraisons et règlements encore en cours.
      </p>
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "20px 0" }}
      >
        <button
          className={tab === "orders" ? "button-primary" : "button-quiet"}
          onClick={() => setTab("orders")}
        >
          Commandes opérateur
        </button>
        <button
          className={tab === "balances" ? "button-primary" : "button-quiet"}
          onClick={() => setTab("balances")}
        >
          Règlements et reversements
        </button>
        <button disabled={busy} onClick={() => void load()}>
          Actualiser
        </button>
      </div>
      {error && (
        <p role="alert" style={{ color: "#b42318" }}>
          {error}
        </p>
      )}
      {success && <p role="status">{success}</p>}
      {loading && <p>Chargement…</p>}
      {tab === "balances" ? (
        <Balances
          restaurants={restaurants}
          revision={revision}
          busy={busy}
          mutate={mutate}
        />
      ) : (
        <>
          <section style={panel}>
            <h2>Commandes historiques</h2>
            <p>
              Le livreur transporte les repas et collecte le total à la remise.
              Il n’avance pas leur prix. La commission de 22 % porte uniquement
              sur la livraison.
            </p>
            <p>
              La liste s’actualise toutes les 15 secondes lorsque vous ne
              saisissez pas un formulaire.
            </p>
          </section>
          {!loading && !orders.length && <p>Aucune commande restaurant.</p>}
          {orders.map((order) => (
            <OrderCard
              key={`${order.id}-${order.version}`}
              order={order}
              busy={busy}
              mutate={mutate}
            />
          ))}
          {next && (
            <button
              disabled={busy}
              onClick={() => {
                setBusy(true);
                api
                  .get("/delivery/operator/restaurant-orders/", {
                    params: {
                      page: new URL(
                        next,
                        window.location.origin
                      ).searchParams.get("page"),
                    },
                  })
                  .then(({ data }) => {
                    setOrders((old) => [...old, ...data.results]);
                    setNext(data.next);
                  })
                  .catch((e) => setError(apiErrorMessage(e)))
                  .finally(() => setBusy(false));
              }}
            >
              Voir plus
            </button>
          )}
        </>
      )}
    </main>
  );
}
const statusLabel = (state: string) =>
  ({
    pending: "À commander",
    confirmed: "Commandée",
    ready: "Prête",
    operator_required: "En attente de Be",
    searching: "Recherche du livreur",
    no_driver: "Aucun livreur disponible",
    assigned: "Livreur affecté",
    picked_up: "En livraison",
    delivered: "Livrée",
    delivered_by_driver: "Remise déclarée",
    confirmed_by_client: "Réception confirmée",
    cancelled: "Annulée",
    failed: "Échec",
  }[state] ?? state);
type Mutation = (action: () => Promise<unknown>) => Promise<void>;
function OrderCard({
  order,
  busy,
  mutate,
}: {
  order: Order;
  busy: boolean;
  mutate: Mutation;
}) {
  const [reference, setReference] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [funding, setFunding] = useState("paid");
  const [confirmed, setConfirmed] = useState(false);
  const [received, setReceived] = useState(false);
  const [reason, setReason] = useState("");
  const advance = (row: Order, action: string) =>
    void mutate(() =>
      api.post(`/delivery/operator/restaurant-orders/${row.id}/advance/`, {
        action,
        reason,
        version: row.version,
        reference,
        funding,
        paid: confirmed,
        payment_reference: paymentReference,
        received,
        amount: row.collected_blaze_due,
      })
    );
  return (
    <section style={panel}>
      <h2>
        #{order.delivery.id} · {order.restaurant_name}
      </h2>
      <p>
        Restaurant : {statusLabel(order.state)} · Livraison :{" "}
        {statusLabel(order.delivery.status)}
      </p>
      <p>
        {order.delivery.contact_name} · {order.delivery.contact_phone} ·{" "}
        {order.delivery.dropoff_label}
      </p>
      <ul>
        {order.lines.map((line, i) => (
          <li key={i}>
            {line.quantity} × {line.name} —{" "}
            {money(line.quantity * line.unit_price)}
          </li>
        ))}
      </ul>
      <p>
        Repas {money(order.food_total)} + livraison{" "}
        {money(order.delivery.delivery_fee)} ={" "}
        <strong>
          {money(
            Number(order.food_total) + Number(order.delivery.delivery_fee)
          )}
        </strong>
      </p>
      <p>
        Restaurant :{" "}
        {order.restaurant_paid_at
          ? "Règlement enregistré"
          : order.funding === "contract_due"
          ? `À régler — ${order.settlement_terms}`
          : "À traiter"}
        . Client :{" "}
        {order.collected_at
          ? `Cash reçu par le livreur : ${money(order.collected_total ?? 0)}`
          : "Non encaissé"}
        .
      </p>
      {order.collected_blaze_due != null && (
        <p>
          À reverser par le livreur à Blaze : {money(order.collected_blaze_due)}{" "}
          (repas + commission livraison ; ce montant n’est pas un gain du
          livreur).
        </p>
      )}
      {order.cash_remitted_at && (
        <p>
          Reversement reçu par Blaze le{" "}
          {new Date(order.cash_remitted_at).toLocaleDateString("fr-FR")}.
        </p>
      )}
      {(order.state === "pending" ||
        (order.funding === "contract_due" && !order.restaurant_paid_at) ||
        (order.collected_at && !order.cash_remitted_at)) && (
        <fieldset
          disabled={busy}
          style={{ border: "1px solid #dce4df", padding: 18, marginBottom: 18 }}
        >
          <legend>
            Opération pour la commande #{order.delivery.id} uniquement
          </legend>
          <div style={grid}>
            {order.state === "pending" && (
              <>
                <label>
                  Référence restaurant
                  <input
                    value={reference}
                    maxLength={100}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </label>
                <label>
                  Règlement restaurant
                  <select
                    value={funding}
                    onChange={(e) => setFunding(e.target.value)}
                  >
                    <option value="paid">Déjà payé par Be</option>
                    <option value="contract_due">
                      Selon le contrat périodique
                    </option>
                  </select>
                </label>
              </>
            )}
            <label>
              Référence du paiement / reversement
              <input
                value={paymentReference}
                maxLength={160}
                onChange={(e) => setPaymentReference(e.target.value)}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              Le paiement au restaurant a réellement été effectué.
            </label>
            {order.collected_at && !order.cash_remitted_at && (
              <label>
                <input
                  type="checkbox"
                  checked={received}
                  onChange={(e) => setReceived(e.target.checked)}
                />{" "}
                Blaze a réellement reçu {money(order.collected_blaze_due ?? 0)}{" "}
                du livreur.
              </label>
            )}
          </div>
        </fieldset>
      )}
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {order.state === "pending" &&
          order.delivery.status === "operator_required" && (
            <button
              disabled={
                busy ||
                !reference ||
                (funding === "paid" && (!confirmed || !paymentReference))
              }
              onClick={() => advance(order, "confirm")}
            >
              Confirmer la commande au restaurant
            </button>
          )}
        {order.state === "confirmed" &&
          order.delivery.status === "operator_required" && (
            <button disabled={busy} onClick={() => advance(order, "ready")}>
              Commande prête : chercher un livreur
            </button>
          )}
        {order.state === "ready" && order.delivery.status === "no_driver" && (
          <button
            disabled={busy}
            onClick={() => advance(order, "retry_dispatch")}
          >
            Relancer la recherche
          </button>
        )}
        {order.funding === "contract_due" && !order.restaurant_paid_at && (
          <button
            disabled={busy || !confirmed || !paymentReference}
            onClick={() => advance(order, "settle_restaurant")}
          >
            Enregistrer le règlement au restaurant
          </button>
        )}
      </div>
      {order.collected_at &&
        !order.cash_remitted_at &&
        Number(order.collected_blaze_due) > 0 && (
          <button
            disabled={busy || !received || !paymentReference.trim()}
            onClick={() => advance(order, "record_remittance")}
          >
            Enregistrer le reversement reçu par Blaze
          </button>
        )}
      {order.state === "pending" &&
        order.delivery.status === "operator_required" && (
          <details style={{ marginTop: 16 }}>
            <summary>Le restaurant ne peut pas honorer cette commande</summary>
            <label>
              Motif
              <textarea
                value={reason}
                maxLength={500}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
              disabled={busy || !reason.trim()}
              onClick={() => advance(order, "reject")}
            >
              Confirmer le refus et informer le client
            </button>
          </details>
        )}
      <details>
        <summary>Journal des opérations</summary>
        {order.events.map((event) => (
          <p key={event.id}>
            {new Date(event.created_at).toLocaleString("fr-FR")} ·{" "}
            {event.action} · opérateur #{event.actor_id} ·{" "}
            {JSON.stringify(event.details)}
          </p>
        ))}
      </details>
    </section>
  );
}

type BalanceData = {
  restaurants: {
    restaurant_id: number;
    restaurant_name: string;
    amount: number;
    count: number;
  }[];
  couriers: {
    request__assigned_driver_id: number;
    request__assigned_driver__full_name: string;
    amount: string;
    count: number;
  }[];
};
function Balances({
  restaurants,
  revision,
  busy,
  mutate,
}: {
  restaurants: Restaurant[];
  revision: number;
  busy: boolean;
  mutate: Mutation;
}) {
  const [balances, setBalances] = useState<BalanceData>({
    restaurants: [],
    couriers: [],
  });
  const [restaurant, setRestaurant] = useState("");
  const [rows, setRows] = useState<Order[]>([]);
  const [ids, setIds] = useState<number[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paid, setPaid] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let alive = true;
    setError("");
    api
      .get("/delivery/operator/restaurant-orders/balances/")
      .then(({ data }) => {
        if (alive) setBalances(data);
      })
      .catch((e) => {
        if (alive) setError(apiErrorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [revision]);
  useEffect(() => {
    let alive = true;
    setRows([]);
    setIds([]);
    setPaid(false);
    setPaymentReference("");
    setNext(null);
    setKey(crypto.randomUUID());
    if (!restaurant) return;
    api
      .get("/delivery/operator/restaurant-orders/", {
        params: { restaurant, unsettled: "1" },
      })
      .then(({ data }) => {
        if (alive) {
          setRows(Array.isArray(data) ? data : data.results);
          setNext(data.next ?? null);
        }
      })
      .catch((e) => {
        if (alive) setError(apiErrorMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [restaurant, revision]);
  const selected = rows.filter((row) => ids.includes(row.id));
  const total = selected.reduce((sum, row) => sum + row.food_total, 0);
  return (
    <>
      <section style={panel}>
        <h2>Soldes à rapprocher</h2>
        <p>
          Les montants affichés correspondent aux opérations enregistrées. Le
          livreur conserve sa part des frais de livraison et reverse à Blaze les
          repas et la commission.
        </p>
        {error && <p role="alert">{error}</p>}
        <h3>Restaurants à payer selon contrat</h3>
        {balances.restaurants.length ? (
          balances.restaurants.map((row) => (
            <p key={row.restaurant_id}>
              {row.restaurant_name} : <strong>{money(row.amount)}</strong> ·{" "}
              {row.count} commandes
            </p>
          ))
        ) : (
          <p>Aucun règlement restaurant en attente.</p>
        )}
        <h3>Cash à recevoir des livreurs</h3>
        {balances.couriers.length ? (
          balances.couriers.map((row) => (
            <p key={row.request__assigned_driver_id}>
              {row.request__assigned_driver__full_name} (#
              {row.request__assigned_driver_id}) :{" "}
              <strong>{money(row.amount)}</strong> · {row.count} commandes
            </p>
          ))
        ) : (
          <p>Aucun reversement en attente.</p>
        )}
      </section>
      <section style={panel}>
        <h2>Enregistrer un règlement groupé au restaurant</h2>
        <p>
          Sélectionnez les commandes couvertes par le paiement déjà effectué.
          Aucun transfert bancaire n’est exécuté par cet écran.
        </p>
        <label>
          Restaurant
          <select
            value={restaurant}
            onChange={(e) => setRestaurant(e.target.value)}
          >
            <option value="">Choisir…</option>
            {restaurants.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        {rows.map((row) => (
          <label key={row.id} style={{ display: "block", padding: 12 }}>
            <input
              type="checkbox"
              checked={ids.includes(row.id)}
              disabled={busy || (!ids.includes(row.id) && ids.length >= 100)}
              onChange={(e) =>
                setIds((old) =>
                  e.target.checked
                    ? [...old, row.id]
                    : old.filter((id) => id !== row.id)
                )
              }
            />{" "}
            Livraison #{row.delivery.id} · {row.restaurant_name} ·{" "}
            {money(row.food_total)} · {row.settlement_terms}
          </label>
        ))}
        {next && (
          <button
            disabled={busy}
            onClick={() => {
              api
                .get("/delivery/operator/restaurant-orders/", {
                  params: {
                    restaurant,
                    unsettled: "1",
                    page: new URL(
                      next,
                      window.location.origin
                    ).searchParams.get("page"),
                  },
                })
                .then(({ data }) => {
                  setRows((old) => [...old, ...data.results]);
                  setNext(data.next);
                })
                .catch((e) => setError(apiErrorMessage(e)));
            }}
          >
            Charger les commandes suivantes
          </button>
        )}
        <p>
          {ids.length} commandes sélectionnées · Total{" "}
          <strong>{money(total)}</strong>
        </p>
        <label>
          Référence du paiement effectué
          <input
            value={paymentReference}
            maxLength={160}
            onChange={(e) => setPaymentReference(e.target.value)}
          />
        </label>
        <label style={{ display: "block", margin: "16px 0" }}>
          <input
            type="checkbox"
            checked={paid}
            onChange={(e) => setPaid(e.target.checked)}
          />{" "}
          Je confirme le règlement de {money(total)} à ce restaurant.
        </label>
        <button
          disabled={busy || !ids.length || !paid || !paymentReference.trim()}
          onClick={() =>
            void mutate(() =>
              api.post("/delivery/operator/restaurant-orders/settle-batch/", {
                restaurant: Number(restaurant),
                orders: selected.map((row) => ({
                  id: row.id,
                  version: row.version,
                })),
                idempotency_key: key,
                payment_reference: paymentReference,
                paid,
              })
            )
          }
        >
          Enregistrer ce règlement groupé
        </button>
      </section>
    </>
  );
}
const panel = {
  padding: 24,
  border: "1px solid #ddd",
  borderRadius: 18,
  background: "#fff",
  marginBottom: 24,
};
const grid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
  gap: 18,
};
