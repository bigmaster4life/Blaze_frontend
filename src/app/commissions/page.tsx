'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import api from '@/utils/api';
import { useAuth } from '@/contexts/AuthContext';

type Service = 'ride' | 'delivery';
type Partner = { user_id: number; full_name: string; phone: string };
type Debt = { id: number; service_reference: number; balance: string };
type Entry = {
  id: number; kind: 'cash' | 'credit'; amount: string; reference: string; recorded_at: string;
  reversed: boolean; note: string; reversal?: { reason: string };
  lines: { allocation_id: number; amount: string }[];
};
type Week = { starts_on: string; closes_on: string; cash_due: string; balance: string };
type Statement = {
  balance: string; cash_due: string; remitted: string; credits: string; commission: string;
  net: string; gross: string; closed_weeks_balance: string; cash_pending_verification: string;
  unallocated_ride_payments: number;
  current_week: Week; previous_week: Week; open_allocations: Debt[]; recent_entries: Entry[];
};

const xaf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XAF', maximumFractionDigits: 2 });
const regionalDate = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Libreville' });
const money = (value: string) => xaf.format(Number(value));
const date = (value: string) => regionalDate.format(new Date(value));
const input = 'rounded border border-slate-300 bg-white p-2 text-slate-900';
const button = 'rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50';

function message(cause: unknown) {
  if (isAxiosError(cause)) {
    const data: unknown = cause.response?.data;
    if (data && typeof data === 'object') {
      for (const value of Object.values(data)) {
        if (typeof value === 'string') return value;
        if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
      }
    }
  }
  return 'Opération indisponible. Vérifiez la connexion et réessayez.';
}

export default function CommissionsPage() {
  const { user } = useAuth();
  const allowed = !!user && (user.is_superuser || (user.is_staff && user.user_type === 'manager_staff'));
  const [service, setService] = useState<Service>('ride');
  const [query, setQuery] = useState('');
  const [partners, setPartners] = useState<Partner[]>([]);
  const [partner, setPartner] = useState<number | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [kind, setKind] = useState<'cash' | 'credit'>('cash');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [allocation, setAllocation] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const base = `/commissions/${service}/partners/`;
  const endpoint = partner ? `${base}${partner}/` : null;

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get<Partner[]>(base, { params: { q: query }, signal: controller.signal })
        .then(({ data }) => { if (!controller.signal.aborted) setPartners(data); })
        .catch(cause => { if (!controller.signal.aborted) setError(message(cause)); });
    }, 160);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [allowed, base, query]);

  useEffect(() => {
    if (!allowed || !endpoint) return;
    setLoading(true);
    const controller = new AbortController();
    api.get<Statement>(endpoint, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setStatement(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(message(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [allowed, endpoint]);

  function clearEntry() {
    setReference(''); setAmount(''); setNote(''); setAllocation(''); setConfirmed(false);
  }

  function selectPartner(id: number | null) {
    setPartner(id); setStatement(null); setNotice(''); setError(''); setLoading(false); clearEntry();
  }

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!endpoint || working.current || !confirmed) return;
    working.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(endpoint, {
        kind, reference, amount, note, confirmed,
        ...(kind === 'credit' ? { allocation_id: Number(allocation) } : {}),
      });
      clearEntry();
      setNotice('Écriture enregistrée.');
      const { data } = await api.get<Statement>(endpoint);
      setStatement(data);
    } catch (cause) {
      setError(message(cause));
    } finally {
      working.current = false; setBusy(false);
    }
  }

  async function reverse(entry: Entry) {
    if (!endpoint || working.current) return;
    const reason = window.prompt('Motif de l’annulation de cette écriture');
    if (!reason?.trim()) return;
    working.current = true;
    setBusy(true); setError(''); setNotice('');
    try {
      await api.post(`${endpoint}entries/${entry.id}/reverse/`, { reason: reason.trim() });
      setNotice('Contre-écriture enregistrée.');
      const { data } = await api.get<Statement>(endpoint);
      setStatement(data);
    } catch (cause) {
      setError(message(cause));
    } finally {
      working.current = false; setBusy(false);
    }
  }

  if (!allowed) return <p className="p-6">Espace réservé aux gestionnaires BLAZE habilités.</p>;
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 text-slate-900 md:p-7">
      <h1 className="text-2xl font-semibold">Commissions et reversements</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1">Service
          <select className={input} value={service} disabled={busy} onChange={event => {
            setService(event.target.value as Service); setQuery(''); setPartners([]); selectPartner(null);
          }}>
            <option value="ride">Be Ride</option>
            <option value="delivery">Be Delivery</option>
          </select>
        </label>
        <label className="grid gap-1">Rechercher par nom ou téléphone
          <input className={input} value={query} onChange={event => setQuery(event.target.value)} disabled={busy} />
        </label>
        <label className="grid gap-1">Partenaire
          <select className={input} value={partner ?? ''} disabled={busy}
            onChange={event => selectPartner(event.target.value ? Number(event.target.value) : null)}>
            <option value="">Choisir un partenaire</option>
            {partner && !partners.some(p => p.user_id === partner) && <option value={partner}>Partenaire sélectionné</option>}
            {partners.map(p => <option key={p.user_id} value={p.user_id}>{p.full_name} · {p.phone}</option>)}
          </select>
        </label>
      </div>
      {loading && <p role="status">Chargement du relevé…</p>}
      {notice && <p role="status" className="rounded bg-emerald-50 p-3">{notice}</p>}
      {error && <p role="alert" className="rounded bg-rose-50 p-3">{error}</p>}
      {statement && <>
        <section className="space-y-3 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Solde à reverser · {money(statement.balance)}</h2>
          <p>Semaines closes · {money(statement.closed_weeks_balance)}</p>
          <p>Dernière clôture, le {date(statement.previous_week.closes_on)} · {money(statement.previous_week.balance)} restant sur {money(statement.previous_week.cash_due)}</p>
          <p>Semaine en cours, clôture le {date(statement.current_week.closes_on)} · {money(statement.current_week.balance)} restant sur {money(statement.current_week.cash_due)}</p>
          <dl className="grid gap-2 sm:grid-cols-3">
            {[
              ['Brut enregistré', statement.gross], ['Net enregistré', statement.net],
              ['Commission enregistrée', statement.commission], ['Commissions espèces enregistrées', statement.cash_due],
              ['Reversements reçus', statement.remitted], ['Avoirs de commission', statement.credits],
            ].map(([label, value]) => <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd>{money(value)}</dd></div>)}
          </dl>
          {Number(statement.cash_pending_verification) > 0 && (
            <p>Anciennes commissions espèces à vérifier, exclues du solde · {money(statement.cash_pending_verification)}</p>
          )}
          {statement.unallocated_ride_payments > 0 && (
            <p>Paiements Ride historiques sans répartition enregistrée · {statement.unallocated_ride_payments}</p>
          )}
        </section>

        <form onSubmit={record} className="grid gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Enregistrer une opération</h2>
          <label className="grid gap-1">Type
            <select className={input} value={kind} disabled={busy}
              onChange={event => { setKind(event.target.value as 'cash' | 'credit'); setConfirmed(false); }}>
              <option value="cash">Reversement reçu</option>
              <option value="credit">Avoir sur commission à recouvrer</option>
            </select>
          </label>
          <label className="grid gap-1">Référence
            <input className={input} required maxLength={120} value={reference} onChange={event => setReference(event.target.value)} disabled={busy} />
          </label>
          <label className="grid gap-1">Montant (FCFA)
            <input className={input} type="number" required min="0.01" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} disabled={busy} />
          </label>
          {kind === 'credit' && <label className="grid gap-1">Écriture à corriger
            <select className={input} required value={allocation} onChange={event => setAllocation(event.target.value)} disabled={busy}>
              <option value="">Sélectionner une commission</option>
              {statement.open_allocations.map(debt => <option key={debt.id} value={debt.id}>
                Prestation #{debt.service_reference} · {money(debt.balance)}
              </option>)}
            </select>
          </label>}
          <label className="grid gap-1 sm:col-span-2">{kind === 'credit' ? 'Motif de l’avoir' : 'Note (facultative)'}
            <textarea className={input} required={kind === 'credit'} maxLength={300} value={note} onChange={event => setNote(event.target.value)} disabled={busy} />
          </label>
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} disabled={busy} />
            {kind === 'cash' ? 'Je confirme que BLAZE a reçu le montant.' : 'Je confirme avoir vérifié le justificatif de l’avoir.'}
          </label>
          <button className={button} disabled={busy || !confirmed}>Enregistrer l’écriture</button>
        </form>

        <section className="space-y-3 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Dernières opérations</h2>
          {!statement.recent_entries.length && <p>Aucune opération enregistrée.</p>}
          <ul className="divide-y">
            {statement.recent_entries.map(entry => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p>{entry.kind === 'cash' ? 'Reversement' : 'Avoir'} · {money(entry.amount)} · {entry.reference}</p>
                  <p className="text-sm text-slate-600">{date(entry.recorded_at)} · {entry.lines.length} écriture(s) rapprochée(s)</p>
                  {entry.note && <p className="text-sm">{entry.note}</p>}
                  {entry.reversed && <p className="text-sm">Écriture annulée · {entry.reversal?.reason}</p>}
                </div>
                {!entry.reversed && <button type="button" disabled={busy} onClick={() => reverse(entry)}
                  className="rounded border border-slate-300 px-3 py-2 disabled:opacity-50">Annuler l’écriture</button>}
              </li>
            ))}
          </ul>
        </section>
      </>}
    </main>
  );
}
