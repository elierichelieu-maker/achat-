import React, { useMemo, useState } from 'react';
import { CashCloseout, ExchangeTransaction, Sale, getSalePaymentSummary } from '../../types';
import { formatHTG, formatUSD, formatDOP, formatDateTimeFR } from '../../utils/formatters';
import { Calculator, CheckCircle2, Lock, Printer, AlertTriangle } from 'lucide-react';

interface CashCloseoutPanelProps {
  sales: Sale[];
  exchangeTransactions: ExchangeTransaction[];
  closeouts: CashCloseout[];
  onSaveCloseout: (closeout: Omit<CashCloseout, 'id' | 'closedAt' | 'operator' | 'status'>) => void;
}

export const CashCloseoutPanel: React.FC<CashCloseoutPanelProps> = ({
  sales,
  exchangeTransactions,
  closeouts,
  onSaveCloseout,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [countedCashHTG, setCountedCashHTG] = useState<string>('');
  const [countedCashUSD, setCountedCashUSD] = useState<string>('0');
  const [countedCashDOP, setCountedCashDOP] = useState<string>('0');
  const [notes, setNotes] = useState<string>('');
  const [showConfirm, setShowConfirm] = useState(false);

  const dayMetrics = useMemo(() => {
    const daySales = sales.filter((s) => s.status !== 'cancelled' && s.date.startsWith(selectedDate));
    const dayExchange = exchangeTransactions.filter((tx) => tx.date.startsWith(selectedDate));

    let salesTotalHTG = 0;
    let salesCashHTG = 0;
    let salesCardHTG = 0;
    let salesTransferHTG = 0;
    let salesTraiteHTG = 0;

    daySales.forEach((s) => {
      const summary = getSalePaymentSummary(s);
      salesTotalHTG += summary.paidAmount;
      if (Array.isArray(s.payments) && s.payments.length > 0) {
        // Paiements enregistrés à la date sélectionnée
        return;
      }
      if (s.paymentMethod === 'especes') salesCashHTG += summary.paidAmount;
      else if (s.paymentMethod === 'carte') salesCardHTG += summary.paidAmount;
      else if (s.paymentMethod === 'virement') salesTransferHTG += summary.paidAmount;
      else if (s.paymentMethod === 'traite') salesTraiteHTG += summary.paidAmount;
    });

    // Ajoute tous les acomptes / paiements partiels encaissés ce jour-là (même sur d'anciennes factures)
    let partialPaymentsHTG = 0;
    sales.forEach((s) => {
      if (s.status === 'cancelled' || !Array.isArray(s.payments)) return;
      s.payments.forEach((p) => {
        if (p.date.startsWith(selectedDate)) {
          partialPaymentsHTG += p.amount;
          if (p.method === 'especes') salesCashHTG += p.amount;
          else if (p.method === 'carte') salesCardHTG += p.amount;
          else if (p.method === 'virement') salesTransferHTG += p.amount;
          else if (p.method === 'traite') salesTraiteHTG += p.amount;
        }
      });
    });

    let exchangeInHTG = 0;
    let exchangeOutHTG = 0;
    let exchangeInUSD = 0;
    let exchangeOutUSD = 0;
    let exchangeInDOP = 0;
    let exchangeOutDOP = 0;

    dayExchange.forEach((tx) => {
      if (tx.fromCurrency === 'HTG') exchangeInHTG += tx.amountFrom;
      if (tx.toCurrency === 'HTG') exchangeOutHTG += tx.amountTo;
      if (tx.fromCurrency === 'USD') exchangeInUSD += tx.amountFrom;
      if (tx.toCurrency === 'USD') exchangeOutUSD += tx.amountTo;
      if (tx.fromCurrency === 'DOP') exchangeInDOP += tx.amountFrom;
      if (tx.toCurrency === 'DOP') exchangeOutDOP += tx.amountTo;
    });

    const expectedCashHTG = Math.round((salesCashHTG + exchangeInHTG - exchangeOutHTG) * 100) / 100;

    return {
      salesCount: daySales.length,
      salesTotalHTG,
      salesCashHTG,
      salesCardHTG,
      salesTransferHTG,
      salesTraiteHTG,
      partialPaymentsHTG,
      exchangeCount: dayExchange.length,
      exchangeInHTG,
      exchangeOutHTG,
      exchangeInUSD,
      exchangeOutUSD,
      exchangeInDOP,
      exchangeOutDOP,
      expectedCashHTG,
    };
  }, [sales, exchangeTransactions, selectedDate]);

  const parsedCountedHTG = countedCashHTG === '' ? dayMetrics.expectedCashHTG : Number(countedCashHTG) || 0;
  const varianceHTG = Math.round((parsedCountedHTG - dayMetrics.expectedCashHTG) * 100) / 100;

  const alreadyClosedForDate = closeouts.find((c) => c.date === selectedDate);

  const handleConfirmCloseout = () => {
    onSaveCloseout({
      date: selectedDate,
      salesCount: dayMetrics.salesCount,
      salesTotalHTG: dayMetrics.salesTotalHTG,
      salesCashHTG: dayMetrics.salesCashHTG,
      salesCardHTG: dayMetrics.salesCardHTG,
      salesTransferHTG: dayMetrics.salesTransferHTG,
      salesTraiteHTG: dayMetrics.salesTraiteHTG,
      partialPaymentsHTG: dayMetrics.partialPaymentsHTG,
      exchangeCount: dayMetrics.exchangeCount,
      exchangeInHTG: dayMetrics.exchangeInHTG,
      exchangeOutHTG: dayMetrics.exchangeOutHTG,
      exchangeInUSD: dayMetrics.exchangeInUSD,
      exchangeOutUSD: dayMetrics.exchangeOutUSD,
      exchangeInDOP: dayMetrics.exchangeInDOP,
      exchangeOutDOP: dayMetrics.exchangeOutDOP,
      expectedCashHTG: dayMetrics.expectedCashHTG,
      countedCashHTG: parsedCountedHTG,
      countedCashUSD: Number(countedCashUSD) || 0,
      countedCashDOP: Number(countedCashDOP) || 0,
      varianceHTG,
      notes: notes.trim() || undefined,
    });
    setShowConfirm(false);
    setNotes('');
  };

  return (
    <div id="cash-closeout-panel" className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-600" />
              <span>Clôture de Caisse Journalière (Ventes &amp; Change)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rapprochement quotidien des espèces, paiements partiels et opérations de bureau de change.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setCountedCashHTG('');
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold"
            />
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer</span>
            </button>
          </div>
        </div>

        {alreadyClosedForDate && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Journée déjà clôturée le {formatDateTimeFR(alreadyClosedForDate.closedAt)} par{' '}
              <strong>{alreadyClosedForDate.operator}</strong> (écart :{' '}
              <strong className="tabular-nums">{formatHTG(alreadyClosedForDate.varianceHTG)}</strong>).
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-900 block">Encaissements Ventes ({dayMetrics.salesCount})</span>
            <div className="flex justify-between">
              <span className="text-slate-600">Espèces HTG</span>
              <span className="font-bold tabular-nums">{formatHTG(dayMetrics.salesCashHTG)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Carte / Virement</span>
              <span className="tabular-nums">{formatHTG(dayMetrics.salesCardHTG + dayMetrics.salesTransferHTG)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Traite</span>
              <span className="tabular-nums">{formatHTG(dayMetrics.salesTraiteHTG)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-1.5">
              <span className="text-slate-600">Dont acomptes du jour</span>
              <span className="font-semibold text-indigo-700 tabular-nums">{formatHTG(dayMetrics.partialPaymentsHTG)}</span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-900 block">Bureau de Change ({dayMetrics.exchangeCount})</span>
            <div className="flex justify-between">
              <span className="text-slate-600">HTG encaissés / sortis</span>
              <span className="tabular-nums">
                +{formatHTG(dayMetrics.exchangeInHTG)} / -{formatHTG(dayMetrics.exchangeOutHTG)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">USD nets</span>
              <span className="font-bold tabular-nums">
                {formatUSD(dayMetrics.exchangeInUSD - dayMetrics.exchangeOutUSD)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">DOP nets</span>
              <span className="font-bold tabular-nums">
                {formatDOP(dayMetrics.exchangeInDOP - dayMetrics.exchangeOutDOP)}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
            <span className="font-bold text-amber-950 block">Espèces Attendues en Caisse</span>
            <span className="text-2xl font-bold text-slate-900 tabular-nums block">
              {formatHTG(dayMetrics.expectedCashHTG)}
            </span>
            <span className="text-[11px] text-amber-900 block">
              Ventes espèces + entrées HTG change − sorties HTG change
            </span>
          </div>
        </div>

        {/* Saisie comptage physique */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Compté en caisse (HTG)</label>
            <input
              type="number"
              step="0.01"
              value={countedCashHTG}
              placeholder={String(dayMetrics.expectedCashHTG)}
              onChange={(e) => setCountedCashHTG(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl tabular-nums font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Compté (USD)</label>
            <input
              type="number"
              step="0.01"
              value={countedCashUSD}
              onChange={(e) => setCountedCashUSD(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Compté (DOP)</label>
            <input
              type="number"
              step="0.01"
              value={countedCashDOP}
              onChange={(e) => setCountedCashDOP(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl tabular-nums"
            />
          </div>
          <div className="flex flex-col justify-end">
            <div
              className={`p-2 rounded-xl border text-center text-xs font-bold tabular-nums ${
                Math.abs(varianceHTG) < 1
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : varianceHTG > 0
                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              Écart : {varianceHTG >= 0 ? '+' : ''}{formatHTG(varianceHTG)}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Remarque sur la clôture (explication d'écart, billet manquant...)"
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl"
          />
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4 text-amber-400" />
            <span>Clôturer la journée</span>
          </button>
        </div>
      </div>

      {/* Historique des clôtures */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
        <h4 className="text-sm font-bold text-slate-900">Historique des Clôtures ({closeouts.length})</h4>
        {closeouts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">Aucune clôture enregistrée pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Responsable</th>
                  <th className="py-2.5 px-3 text-right">Attendu HTG</th>
                  <th className="py-2.5 px-3 text-right">Compté HTG</th>
                  <th className="py-2.5 px-3 text-right">Écart HTG</th>
                  <th className="py-2.5 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closeouts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3 font-bold tabular-nums">{c.date}</td>
                    <td className="py-2.5 px-3">{c.operator}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{formatHTG(c.expectedCashHTG)}</td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums">{formatHTG(c.countedCashHTG)}</td>
                    <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${Math.abs(c.varianceHTG) < 1 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {c.varianceHTG >= 0 ? '+' : ''}{formatHTG(c.varianceHTG)}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{c.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">Confirmer la clôture du {selectedDate} ?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Attendu : <strong>{formatHTG(dayMetrics.expectedCashHTG)}</strong> · Compté :{' '}
                  <strong>{formatHTG(parsedCountedHTG)}</strong> · Écart :{' '}
                  <strong>{varianceHTG >= 0 ? '+' : ''}{formatHTG(varianceHTG)}</strong>.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmCloseout}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Valider la Clôture
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
