"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import CompanyBilling from "./CompanyBilling";
import CompanyDeliveries from "./CompanyDeliveries";
import { useAuth } from "@/contexts/AuthContext";
import api, { apiErrorMessage } from "@/utils/api";

type Role = "admin" | "member";
type Company = { id: number; name: string; role: Role };
type Member = { id: number; email: string; role: Role; active: boolean };

const path = "/business/companies/";
const roleLabel: Record<Role, string> = { admin: "Administrateur", member: "Membre" };

export default function BusinessPage() {
  const { user } = useAuth();
  if (!user) return null;
  const canCreate = !!(user.is_superuser || (user.is_staff && user.user_type === "manager_staff"));
  return <BusinessWorkspace key={user.id} canCreate={canCreate} />;
}

function BusinessWorkspace({ canCreate }: { canCreate: boolean }) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedId, setSelectedId] = useState<number>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const [creating, setCreating] = useState(false);
  const company = companies.find(({ id }) => id === selectedId) ?? companies[0];

  const loadCompanies = useCallback(async (signal?: AbortSignal) => {
    try {
      const { data } = await api.get<Company[]>(path, { signal });
      if (!signal?.aborted) setCompanies(data);
    } catch (cause) {
      if (!signal?.aborted) setError(apiErrorMessage(cause));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCompanies(controller.signal);
    return () => controller.abort();
  }, [loadCompanies]);

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setCreating(true);
    setError("");
    setResult("");
    try {
      const { data } = await api.post<{ id: number; name: string }>(path, {
        name: fields.get("name"),
        administrator_email: fields.get("email"),
      });
      form.reset();
      setSelectedId(data.id);
      setResult(`${data.name} a été créée et l’administrateur a été désigné.`);
      await loadCompanies();
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setCreating(false);
    }
  }

  return (
    <main className="page-wrap space-y-6">
      <h1>Be Business</h1>
      {error && <p role="alert">{error}</p>}
      {result && <p role="status">{result}</p>}
      {canCreate && (
        <section className="rounded-xl border bg-white p-5">
          <h2>Créer une entreprise</h2>
          <form onSubmit={createCompany} className="flex flex-col gap-3">
            <label>Nom de l’entreprise <input name="name" required maxLength={160} /></label>
            <label>Adresse vérifiée du premier administrateur <input name="email" type="email" required /></label>
            <button className="button-primary self-start" disabled={creating}>Créer l’entreprise</button>
          </form>
        </section>
      )}
      <section className="rounded-xl border bg-white p-5">
        <h2>Mes entreprises</h2>
        {loading && <p role="status">Chargement…</p>}
        {!loading && !error && !company && <p>Aucune adhésion active.</p>}
        {company && (
          <>
            {companies.length > 1 && (
              <label>
                Entreprise
                <select value={company.id} onChange={(event) => setSelectedId(Number(event.target.value))}>
                  {companies.map(({id, name}) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <h3>{company.name}</h3>
            <p>{roleLabel[company.role]}</p>
            <CompanyDeliveries key={company.id} companyId={company.id} />
            {company.role === "admin" && (
              <>
                <CompanyBilling key={`billing-${company.id}`} companyId={company.id} />
                <Members key={company.id} companyId={company.id} onChange={loadCompanies} />
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Members({ companyId, onChange }: { companyId: number; onChange: () => Promise<void> }) {
  const membersPath = `${path}${companyId}/members/`;
  const [rows, setRows] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { data } = await api.get<Member[]>(membersPath, { signal });
      if (!signal?.aborted) setRows(data);
    } catch (cause) {
      if (!signal?.aborted) {
        setRows([]);
        setError(apiErrorMessage(cause));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [membersPath]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function mutate(operation: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      await Promise.all([load(), onChange()]);
    } catch (cause) {
      setError(apiErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 space-y-3">
      <h4>Membres de l’entreprise</h4>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">Chargement des membres…</p>}
      <form className="flex flex-wrap gap-3" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void mutate(async () => {
          await api.post(membersPath, { email: fields.get("email"), role: fields.get("role") });
          form.reset();
        });
      }}>
        <label>Adresse vérifiée du compte Be <input name="email" type="email" required /></label>
        <label>Rôle <select name="role"><option value="member">Membre</option><option value="admin">Administrateur</option></select></label>
        <button className="button-primary" disabled={busy || loading}>Ajouter le membre</button>
      </form>
      <ul className="space-y-2">
        {rows.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center gap-3 border-t pt-2">
            <span>{member.email}</span>
            <label>
              Rôle
              <select
                disabled={busy}
                value={member.role}
                onChange={(event) => {
                  const role = event.target.value;
                  void mutate(() => api.patch(`${membersPath}${member.id}/`, { role }));
                }}
              >
                <option value="member">Membre</option>
                <option value="admin">Administrateur</option>
              </select>
            </label>
            <span>{member.active ? "Actif" : "Accès révoqué"}</span>
            <button className="button-quiet" disabled={busy} onClick={() =>
              void mutate(() => api.patch(`${membersPath}${member.id}/`, { active: !member.active }))
            }>
              {member.active ? "Révoquer l’accès" : "Rétablir l’accès"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
