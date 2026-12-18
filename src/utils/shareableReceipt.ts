import { AppSettings, ExchangeTransaction, Sale, getSalePaymentSummary } from '../types';

export interface ShareableSalePayload {
  kind: 'sale';
  v: 1;
  companyName: string;
  companyAddress?: string;
  companyPhone?: string;
  companySiret?: string;
  invoiceNumber: string;
  date: string;
  customerName: string;
  customerCompany?: string;
  sellerName: string;
  status: Sale['status'];
  paymentMethod: Sale['paymentMethod'];
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  totalHT: number;
  taxRate: number;
  totalTTC: number;
  paidAmount: number;
  remainingBalance: number;
}

export interface ShareableExchangePayload {
  kind: 'exchange';
  v: 1;
  companyName: string;
  companyAddress?: string;
  companyPhone?: string;
  companySiret?: string;
  receiptNumber: string;
  date: string;
  clientName: string;
  clientPhone?: string;
  operator: string;
  type: ExchangeTransaction['type'];
  fromCurrency: ExchangeTransaction['fromCurrency'];
  toCurrency: ExchangeTransaction['toCurrency'];
  amountFrom: number;
  rateApplied: number;
  amountTo: number;
  billAmountHTG?: number;
  changeReturnedHTG?: number;
}

export type ShareableReceiptPayload = ShareableSalePayload | ShareableExchangePayload;

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64url: string): string {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function getAppBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return 'https://optivente-pro.app/';
}

export function buildShareableSaleReceiptUrl(sale: Sale, settings?: AppSettings): string {
  const summary = getSalePaymentSummary(sale);
  const payload: ShareableSalePayload = {
    kind: 'sale',
    v: 1,
    companyName: settings?.companyName || 'DistriBoissons Pro',
    companyAddress: settings?.companyAddress,
    companyPhone: settings?.contactPhone,
    companySiret: settings?.companySiret,
    invoiceNumber: sale.invoiceNumber,
    date: sale.date,
    customerName: sale.customerName,
    customerCompany: sale.customerCompany,
    sellerName: sale.sellerName,
    status: sale.status,
    paymentMethod: sale.paymentMethod,
    items: sale.items.slice(0, 60).map((it) => ({
      name: it.productName.slice(0, 120),
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
    })),
    totalHT: sale.totalHT,
    taxRate: sale.taxRate,
    totalTTC: sale.totalTTC,
    paidAmount: summary.paidAmount,
    remainingBalance: summary.remainingBalance,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  return `${getAppBaseUrl()}?recu=${encoded}`;
}

export function buildShareableExchangeReceiptUrl(
  tx: ExchangeTransaction,
  settings?: AppSettings
): string {
  const receiptNumber =
    tx.receiptNumber?.trim() ||
    `CHG-${new Date(tx.date).getFullYear()}-${tx.id.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`;
  const payload: ShareableExchangePayload = {
    kind: 'exchange',
    v: 1,
    companyName: settings?.companyName || 'DistriBoissons Pro',
    companyAddress: settings?.companyAddress,
    companyPhone: settings?.contactPhone,
    companySiret: settings?.companySiret,
    receiptNumber,
    date: tx.date,
    clientName: tx.clientOrBeneficiary || 'Client Comptoir',
    clientPhone: tx.clientPhone,
    operator: tx.operator,
    type: tx.type,
    fromCurrency: tx.fromCurrency,
    toCurrency: tx.toCurrency,
    amountFrom: tx.amountFrom,
    rateApplied: tx.rateApplied,
    amountTo: tx.amountTo,
    billAmountHTG: tx.billAmountHTG,
    changeReturnedHTG: tx.changeReturnedHTG,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  return `${getAppBaseUrl()}?recu=${encoded}`;
}

function isSafeString(val: unknown, maxLen = 300): val is string {
  return typeof val === 'string' && val.length <= maxLen;
}

function isFiniteNum(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

/**
 * Décode et valide strictement le paramètre ?recu=... d'un lien partagé au client.
 * N'accepte aucune donnée malformée ou HTML exécutable.
 */
export function decodeShareableReceiptParam(param: string | null): ShareableReceiptPayload | null {
  if (!param || param.length > 16000) return null;
  try {
    const raw = JSON.parse(fromBase64Url(param)) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    if (!isSafeString(raw.companyName, 160) || !isSafeString(raw.date, 64)) return null;

    if (raw.kind === 'sale') {
      if (
        !isSafeString(raw.invoiceNumber, 80) ||
        !isSafeString(raw.customerName, 160) ||
        !isSafeString(raw.sellerName, 160) ||
        !isFiniteNum(raw.totalHT) ||
        !isFiniteNum(raw.taxRate) ||
        !isFiniteNum(raw.totalTTC) ||
        !isFiniteNum(raw.paidAmount) ||
        !isFiniteNum(raw.remainingBalance) ||
        !Array.isArray(raw.items)
      ) {
        return null;
      }
      const validItems = raw.items
        .filter(
          (it): it is { name: string; quantity: number; unitPrice: number; totalPrice: number } =>
            Boolean(
              it &&
                typeof it === 'object' &&
                isSafeString((it as Record<string, unknown>).name, 160) &&
                isFiniteNum((it as Record<string, unknown>).quantity) &&
                isFiniteNum((it as Record<string, unknown>).unitPrice) &&
                isFiniteNum((it as Record<string, unknown>).totalPrice)
            )
        )
        .slice(0, 60);

      const allowedStatus: Sale['status'][] = ['completed', 'pending', 'cancelled'];
      const allowedMethod: Sale['paymentMethod'][] = ['carte', 'virement', 'especes', 'traite'];
      const status = allowedStatus.includes(raw.status as Sale['status'])
        ? (raw.status as Sale['status'])
        : 'pending';
      const paymentMethod = allowedMethod.includes(raw.paymentMethod as Sale['paymentMethod'])
        ? (raw.paymentMethod as Sale['paymentMethod'])
        : 'especes';

      return {
        kind: 'sale',
        v: 1,
        companyName: raw.companyName,
        companyAddress: isSafeString(raw.companyAddress, 300) ? raw.companyAddress : undefined,
        companyPhone: isSafeString(raw.companyPhone, 60) ? raw.companyPhone : undefined,
        companySiret: isSafeString(raw.companySiret, 80) ? raw.companySiret : undefined,
        invoiceNumber: raw.invoiceNumber,
        date: raw.date,
        customerName: raw.customerName,
        customerCompany: isSafeString(raw.customerCompany, 160) ? raw.customerCompany : undefined,
        sellerName: raw.sellerName,
        status,
        paymentMethod,
        items: validItems,
        totalHT: raw.totalHT,
        taxRate: raw.taxRate,
        totalTTC: raw.totalTTC,
        paidAmount: raw.paidAmount,
        remainingBalance: raw.remainingBalance,
      };
    }

    if (raw.kind === 'exchange') {
      const allowedCurrencies = ['USD', 'DOP', 'HTG'];
      const allowedTypes = ['USD_TO_HTG', 'HTG_TO_USD', 'DOP_TO_HTG', 'HTG_TO_DOP', 'USD_TO_DOP'];
      if (
        !isSafeString(raw.receiptNumber, 80) ||
        !isSafeString(raw.clientName, 160) ||
        !isSafeString(raw.operator, 160) ||
        !allowedTypes.includes(String(raw.type)) ||
        !allowedCurrencies.includes(String(raw.fromCurrency)) ||
        !allowedCurrencies.includes(String(raw.toCurrency)) ||
        !isFiniteNum(raw.amountFrom) ||
        !isFiniteNum(raw.rateApplied) ||
        !isFiniteNum(raw.amountTo)
      ) {
        return null;
      }

      return {
        kind: 'exchange',
        v: 1,
        companyName: raw.companyName,
        companyAddress: isSafeString(raw.companyAddress, 300) ? raw.companyAddress : undefined,
        companyPhone: isSafeString(raw.companyPhone, 60) ? raw.companyPhone : undefined,
        companySiret: isSafeString(raw.companySiret, 80) ? raw.companySiret : undefined,
        receiptNumber: raw.receiptNumber,
        date: raw.date,
        clientName: raw.clientName,
        clientPhone: isSafeString(raw.clientPhone, 60) ? raw.clientPhone : undefined,
        operator: raw.operator,
        type: raw.type as ExchangeTransaction['type'],
        fromCurrency: raw.fromCurrency as ExchangeTransaction['fromCurrency'],
        toCurrency: raw.toCurrency as ExchangeTransaction['toCurrency'],
        amountFrom: raw.amountFrom,
        rateApplied: raw.rateApplied,
        amountTo: raw.amountTo,
        billAmountHTG: isFiniteNum(raw.billAmountHTG) ? raw.billAmountHTG : undefined,
        changeReturnedHTG: isFiniteNum(raw.changeReturnedHTG) ? raw.changeReturnedHTG : undefined,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function normalizeWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 8) return `509${digits}`;
  return digits;
}

export function buildSaleWhatsAppUrl(
  sale: Sale,
  settings?: AppSettings,
  customerPhone?: string,
  shareUrl?: string
): string {
  const summary = getSalePaymentSummary(sale);
  const company = settings?.companyName || 'DistriBoissons Pro';
  const lines = [
    `*${company}*`,
    `Facture : *${sale.invoiceNumber}*`,
    `Date : ${new Date(sale.date).toLocaleDateString('fr-FR')}`,
    `Client : ${sale.customerName}${sale.customerCompany ? ` (${sale.customerCompany})` : ''}`,
    `---`,
    ...sale.items.slice(0, 12).map(
      (it) => `• ${it.quantity}× ${it.productName} : ${Math.round(it.totalPrice).toLocaleString('fr-FR')} HTG`
    ),
    `---`,
    `Total TTC : *${Math.round(sale.totalTTC).toLocaleString('fr-FR')} HTG*`,
    ...(summary.isPartiallyPaid
      ? [
          `Payé : ${Math.round(summary.paidAmount).toLocaleString('fr-FR')} HTG`,
          `Solde restant : *${Math.round(summary.remainingBalance).toLocaleString('fr-FR')} HTG*`,
        ]
      : summary.isFullyPaid
      ? [`Statut : PAYÉE`]
      : [`Statut : EN ATTENTE (${Math.round(summary.remainingBalance).toLocaleString('fr-FR')} HTG)`]),
    ...(shareUrl ? [`Reçu en ligne : ${shareUrl}`] : []),
  ];
  const digits = normalizeWhatsAppPhone(customerPhone);
  const base = digits ? `https://wa.me/${digits}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(lines.join('\n'))}`;
}
