import { clearDriveAccessToken, getDriveAccessToken } from './googleDriveAuth';
import { FullAppDataPayload } from './cloudSyncService';
import { ConsignmentReturn, CashCloseout, getSalePaymentSummary } from '../types';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_ACTIVITY_URL = 'https://driveactivity.googleapis.com/v2/activity:query';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const OPTIVENTE_BACKUP_FOLDER_NAME = 'OptiVente Pro - Sauvegardes';
export const OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME = 'Rapports Mensuels';

export class DriveAuthError extends Error {
  constructor(message = 'Session Google Drive expirée. Veuillez vous reconnecter.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  createdTime?: string;
  trashed?: boolean;
  parents?: string[];
  webViewLink?: string;
  iconLink?: string;
  description?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
}

export interface DriveAboutInfo {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
    usageInDrive?: string;
    usageInDriveTrash?: string;
  };
}

export interface DriveActivityItem {
  id: string;
  timestamp: string;
  actionLabel: string;
  targetTitle: string;
  targetName?: string;
  actorType: string;
}

export type DriveFilterMode =
  | 'all'
  | 'folders'
  | 'backups'
  | 'spreadsheets'
  | 'docs'
  | 'media'
  | 'trashed';

export interface OptiVenteBackupPayload {
  app: 'OptiVente Pro';
  version: string;
  exportedAt: string;
  companyName?: string;
  data: FullAppDataPayload;
}

function requireToken(): string {
  const token = getDriveAccessToken();
  if (!token) {
    throw new DriveAuthError();
  }
  return token;
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = requireToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError('Jeton Google Drive expiré ou révoqué. Veuillez vous reconnecter.');
  }
  if (!response.ok) {
    let errorDetail = `Erreur Google Drive (${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.error?.message) {
        errorDetail = errJson.error.message;
      }
    } catch {
      // Ignore parse error
    }
    throw new Error(errorDetail);
  }
  return response;
}

function escapeDriveQuery(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function getDriveAbout(): Promise<DriveAboutInfo> {
  const params = new URLSearchParams({
    fields: 'user(displayName,emailAddress,photoLink),storageQuota(limit,usage,usageInDrive,usageInDriveTrash)',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/about?${params.toString()}`);
  return res.json();
}

export async function listDriveFiles(options: {
  folderId?: string;
  searchQuery?: string;
  filterMode?: DriveFilterMode;
  pageToken?: string;
  pageSize?: number;
}): Promise<{ files: DriveFile[]; nextPageToken?: string }> {
  const {
    folderId = 'root',
    searchQuery = '',
    filterMode = 'all',
    pageToken,
    pageSize = 50,
  } = options;

  const clauses: string[] = [];

  if (filterMode === 'trashed') {
    clauses.push('trashed = true');
  } else {
    clauses.push('trashed = false');
  }

  const trimmedSearch = searchQuery.trim();
  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQuery(trimmedSearch)}'`);
  } else if (filterMode === 'all' || filterMode === 'folders') {
    clauses.push(`'${escapeDriveQuery(folderId)}' in parents`);
  }

  if (filterMode === 'folders') {
    clauses.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  } else if (filterMode === 'backups') {
    clauses.push(`(name contains 'optivente' or name contains 'OptiVente' or mimeType = 'application/json')`);
  } else if (filterMode === 'spreadsheets') {
    clauses.push(
      `(mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'text/csv' or mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')`
    );
  } else if (filterMode === 'docs') {
    clauses.push(
      `(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/pdf' or mimeType = 'text/plain')`
    );
  } else if (filterMode === 'media') {
    clauses.push(`(mimeType contains 'image/' or mimeType contains 'video/')`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(pageSize),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'nextPageToken,files(id,name,mimeType,size,modifiedTime,createdTime,trashed,parents,webViewLink,iconLink,description,owners(displayName,emailAddress))',
  });

  if (pageToken) {
    params.set('pageToken', pageToken);
  }

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`);
  return res.json();
}

export async function findOrCreateBackupFolder(): Promise<DriveFile> {
  const query = `name = '${escapeDriveQuery(OPTIVENTE_BACKUP_FOLDER_NAME)}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '1',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink)',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`);
  const data = (await res.json()) as { files?: DriveFile[] };
  if (data.files && data.files.length > 0) {
    return data.files[0];
  }
  return createDriveFolder(OPTIVENTE_BACKUP_FOLDER_NAME, 'root');
}

export async function findOrCreateFolderPath(segments: string[]): Promise<DriveFile> {
  let parentId = 'root';
  let currentFolder: DriveFile | null = null;

  for (const rawSegment of segments) {
    const name = rawSegment.trim();
    if (!name) continue;
    const clauses = [
      `name = '${escapeDriveQuery(name)}'`,
      `mimeType = '${DRIVE_FOLDER_MIME}'`,
      'trashed = false',
      `'${escapeDriveQuery(parentId)}' in parents`,
    ];
    const params = new URLSearchParams({
      q: clauses.join(' and '),
      pageSize: '1',
      fields: 'files(id,name,mimeType,modifiedTime,webViewLink,parents)',
    });
    const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`);
    const data = (await res.json()) as { files?: DriveFile[] };
    if (data.files && data.files.length > 0) {
      currentFolder = data.files[0];
    } else {
      currentFolder = await createDriveFolder(name, parentId);
    }
    parentId = currentFolder.id;
  }

  if (!currentFolder) {
    return findOrCreateBackupFolder();
  }
  return currentFolder;
}

export async function createDriveFolder(name: string, parentId = 'root'): Promise<DriveFile> {
  const metadata = {
    name: name.trim(),
    mimeType: DRIVE_FOLDER_MIME,
    ...(parentId && parentId !== 'root' ? { parents: [parentId] } : {}),
  };

  const res = await driveFetch(`${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink,parents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  return res.json();
}

export async function uploadDriveFile(params: {
  name: string;
  mimeType: string;
  content: Blob | string;
  parentId?: string;
  description?: string;
}): Promise<DriveFile> {
  const { name, mimeType, content, parentId, description } = params;

  const metadata: Record<string, unknown> = {
    name,
    mimeType,
    ...(description ? { description } : {}),
    ...(parentId && parentId !== 'root' ? { parents: [parentId] } : {}),
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  const fileBlob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  form.append('file', fileBlob);

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,description`,
    {
      method: 'POST',
      body: form,
    }
  );
  return res.json();
}

export async function updateDriveFileContent(params: {
  fileId: string;
  content: Blob | string;
  mimeType: string;
  newName?: string;
  description?: string;
}): Promise<DriveFile> {
  const { fileId, content, mimeType, newName, description } = params;

  const metadata: Record<string, unknown> = {
    ...(newName ? { name: newName } : {}),
    ...(description ? { description } : {}),
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  const fileBlob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  form.append('file', fileBlob);

  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,parents,description`,
    {
      method: 'PATCH',
      body: form,
    }
  );
  return res.json();
}

export async function renameDriveFile(fileId: string, newName: string): Promise<DriveFile> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,modifiedTime,webViewLink`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    }
  );
  return res.json();
}

export async function trashDriveFile(fileId: string): Promise<DriveFile> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
  return res.json();
}

export async function restoreDriveFile(fileId: string): Promise<DriveFile> {
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,trashed`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: false }),
    }
  );
  return res.json();
}

export async function deleteDriveFilePermanently(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

export async function downloadDriveFileText(file: DriveFile): Promise<string> {
  if (file.mimeType === 'application/vnd.google-apps.document') {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`
    );
    return res.text();
  }
  if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`
    );
    return res.text();
  }
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`);
  return res.text();
}

export async function downloadDriveFileToDevice(file: DriveFile): Promise<void> {
  let blob: Blob;
  let targetName = file.name;

  if (file.mimeType === 'application/vnd.google-apps.document') {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`
    );
    blob = await res.blob();
    if (!targetName.toLowerCase().endsWith('.pdf')) targetName = `${targetName}.pdf`;
  } else if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`
    );
    blob = await res.blob();
    if (!targetName.toLowerCase().endsWith('.csv')) targetName = `${targetName}.csv`;
  } else if (file.mimeType === 'application/vnd.google-apps.presentation') {
    const res = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`
    );
    blob = await res.blob();
    if (!targetName.toLowerCase().endsWith('.pdf')) targetName = `${targetName}.pdf`;
  } else {
    const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`);
    blob = await res.blob();
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = targetName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

interface RawDriveActivity {
  timestamp?: string;
  timeRange?: { endTime?: string };
  primaryActionDetail?: Record<string, unknown>;
  targets?: Array<{
    driveItem?: {
      name?: string;
      title?: string;
    };
  }>;
  actors?: Array<{
    user?: { knownUser?: { isCurrentUser?: boolean; personName?: string } };
  }>;
}

function getActionLabel(detail?: Record<string, unknown>): string {
  if (!detail) return 'Activité';
  if (detail.create) return 'Création';
  if (detail.edit) return 'Modification';
  if (detail.rename) return 'Renommage';
  if (detail.move) return 'Déplacement';
  if (detail.delete) return 'Suppression / Corbeille';
  if (detail.restore) return 'Restauration';
  if (detail.permissionChange) return 'Partage / Permissions';
  if (detail.comment) return 'Commentaire';
  return 'Mise à jour';
}

export async function fetchDriveActivity(pageSize = 20): Promise<DriveActivityItem[]> {
  const res = await driveFetch(DRIVE_ACTIVITY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pageSize }),
  });
  const json = (await res.json()) as { activities?: RawDriveActivity[] };
  const activities = json.activities || [];

  return activities.map((act, idx) => {
    const firstTarget = act.targets?.[0]?.driveItem;
    const isCurrentUser = act.actors?.[0]?.user?.knownUser?.isCurrentUser;
    return {
      id: `act-${idx}-${act.timestamp || Date.now()}`,
      timestamp: act.timestamp || act.timeRange?.endTime || '',
      actionLabel: getActionLabel(act.primaryActionDetail),
      targetTitle: firstTarget?.title || 'Élément Google Drive',
      targetName: firstTarget?.name,
      actorType: isCurrentUser ? 'Vous' : 'Collaborateur',
    };
  });
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildInventoryCsv(data: FullAppDataPayload): string {
  const headers = [
    'SKU',
    'Produit',
    'Catégorie',
    'Volume',
    'Alcool (%)',
    'Stock Actuel',
    'Seuil Alerte',
    "Prix d'Achat (HTG)",
    'Prix de Vente (HTG)',
    'Consigne',
    'Lot',
    'Date Expiration',
  ];
  const rows = data.products.map((p) =>
    [
      p.sku,
      p.name,
      p.category,
      p.volume,
      p.alcoholDegree,
      p.stock,
      p.customAlertThreshold || p.minStockAlert,
      p.costPrice,
      p.salePrice,
      p.isConsigne ? 'Oui' : 'Non',
      p.batchNumber || '',
      p.expirationDate || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
}

export function buildSalesCsv(data: FullAppDataPayload): string {
  const headers = [
    'N° Facture',
    'Date',
    'Client',
    'Établissement',
    'Commercial',
    'Articles',
    'Total HT (HTG)',
    'TVA (%)',
    'Total TTC (HTG)',
    'Marge Nette (HTG)',
    'Statut',
    'Paiement',
  ];
  const rows = data.sales.map((s) =>
    [
      s.invoiceNumber,
      s.date,
      s.customerName,
      s.customerCompany || '',
      s.sellerName,
      s.items.map((it) => `${it.quantity}x ${it.productName}`).join(' | '),
      s.totalHT,
      Math.round(s.taxRate * 100),
      s.totalTTC,
      s.netProfit,
      s.status,
      s.paymentMethod,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
}

export function buildExchangeCsv(data: FullAppDataPayload): string {
  const headers = [
    'N° Reçu',
    'Date',
    'Client',
    'Téléphone',
    'Opération',
    'Devise Source',
    'Montant Source',
    'Taux Appliqué',
    'Devise Cible',
    'Montant Converti',
    'Facture HTG',
    'Monnaie Rendue (HTG)',
    'Opérateur',
  ];
  const rows = data.exchangeTransactions.map((tx) =>
    [
      tx.receiptNumber || tx.id,
      tx.date,
      tx.clientOrBeneficiary || '',
      tx.clientPhone || '',
      tx.type,
      tx.fromCurrency,
      tx.amountFrom,
      tx.rateApplied,
      tx.toCurrency,
      tx.amountTo,
      tx.billAmountHTG ?? '',
      tx.changeReturnedHTG ?? '',
      tx.operator,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
}

export function buildConsignmentsCsv(returns: ConsignmentReturn[]): string {
  const headers = [
    'Date',
    'Client',
    'Établissement',
    'Fûts Retournés',
    'Caisses Retournées',
    'Caution Unitaire Fût (HTG)',
    'Caution Unitaire Caisse (HTG)',
    'Remboursement Total (HTG)',
    'État',
    'Observations',
    'Opérateur',
  ];
  const rows = returns.map((r) =>
    [
      r.date,
      r.customerName,
      r.customerCompany,
      r.kegsReturned,
      r.cratesReturned,
      r.depositUnitKeg,
      r.depositUnitCrate,
      r.refundAmount,
      r.condition === 'bon' ? 'Bon état' : 'Endommagé',
      r.notes || '',
      r.operator,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
}

export function buildCloseoutsCsv(closeouts: CashCloseout[]): string {
  const headers = [
    'Date',
    'Clôturé à',
    'Opérateur',
    'Nb Ventes',
    'Total Ventes (HTG)',
    'Ventes Espèces (HTG)',
    'Acomptes Partiels (HTG)',
    'Nb Changes',
    'Entrées Change (HTG)',
    'Sorties Change (HTG)',
    'Espèces Attendues (HTG)',
    'Espèces Comptées (HTG)',
    'Écart Caisse (HTG)',
    'Notes',
  ];
  const rows = closeouts.map((c) =>
    [
      c.date,
      c.closedAt,
      c.operator,
      c.salesCount,
      c.salesTotalHTG,
      c.salesCashHTG,
      c.partialPaymentsHTG,
      c.exchangeCount,
      c.exchangeInHTG,
      c.exchangeOutHTG,
      c.expectedCashHTG,
      c.countedCashHTG,
      c.varianceHTG,
      c.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
}

export function buildMonthlySummaryCsv(
  data: FullAppDataPayload,
  yearMonth: string,
  extra?: {
    consignmentReturns?: ConsignmentReturn[];
    cashCloseouts?: CashCloseout[];
  }
): string {
  const monthSales = data.sales.filter((s) => s.date.startsWith(yearMonth) && s.status !== 'cancelled');
  const monthExchange = data.exchangeTransactions.filter((t) => t.date.startsWith(yearMonth));
  const monthReturns = (extra?.consignmentReturns || []).filter((r) => r.date.startsWith(yearMonth));
  const monthCloseouts = (extra?.cashCloseouts || []).filter((c) => c.date.startsWith(yearMonth));

  const totalInvoiced = monthSales.reduce((sum, s) => sum + (s.totalTTC || 0), 0);
  const totalCollected = monthSales.reduce((sum, s) => sum + getSalePaymentSummary(s).paidAmount, 0);
  const totalRemaining = monthSales.reduce((sum, s) => sum + getSalePaymentSummary(s).remainingBalance, 0);
  const totalNetProfit = monthSales.reduce((sum, s) => sum + (s.netProfit || 0), 0);
  const totalRefunded = monthReturns.reduce((sum, r) => sum + (r.refundAmount || 0), 0);
  const lowStockCount = data.products.filter(
    (p) => p.stock <= (p.customAlertThreshold || p.minStockAlert)
  ).length;
  const totalVariance = monthCloseouts.reduce((sum, c) => sum + (c.varianceHTG || 0), 0);

  const headers = ['Indicateur', 'Valeur', 'Période'];
  const rows: Array<[string, string | number, string]> = [
    ['Entreprise', data.settings.companyName || 'OptiVente Pro', yearMonth],
    ['Factures émises (hors annulées)', monthSales.length, yearMonth],
    ['Total facturé TTC (HTG)', Math.round(totalInvoiced * 100) / 100, yearMonth],
    ['Total encaissé TTC (HTG)', Math.round(totalCollected * 100) / 100, yearMonth],
    ['Solde restant dû (HTG)', Math.round(totalRemaining * 100) / 100, yearMonth],
    ['Marge nette estimée (HTG)', Math.round(totalNetProfit * 100) / 100, yearMonth],
    ['Opérations de change', monthExchange.length, yearMonth],
    ['Retours de consignes', monthReturns.length, yearMonth],
    ['Cautions remboursées (HTG)', Math.round(totalRefunded * 100) / 100, yearMonth],
    ['Clôtures de caisse enregistrées', monthCloseouts.length, yearMonth],
    ['Cumul écarts de caisse (HTG)', Math.round(totalVariance * 100) / 100, yearMonth],
    ['Produits en stock critique / alerte', lowStockCount, yearMonth],
    ['Nombre total de références', data.products.length, yearMonth],
  ];

  return `\uFEFF${[
    headers.join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n')}`;
}

export async function exportMonthlyReportsToDrive(
  data: FullAppDataPayload,
  yearMonth: string,
  extra?: {
    consignmentReturns?: ConsignmentReturn[];
    cashCloseouts?: CashCloseout[];
  }
): Promise<{ folder: DriveFile; files: DriveFile[] }> {
  const folder = await findOrCreateFolderPath([
    OPTIVENTE_BACKUP_FOLDER_NAME,
    OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME,
    yearMonth,
  ]);

  const monthData: FullAppDataPayload = {
    ...data,
    sales: data.sales.filter((s) => s.date.startsWith(yearMonth)),
    exchangeTransactions: data.exchangeTransactions.filter((t) => t.date.startsWith(yearMonth)),
  };
  const monthReturns = (extra?.consignmentReturns || []).filter((r) => r.date.startsWith(yearMonth));
  const monthCloseouts = (extra?.cashCloseouts || []).filter((c) => c.date.startsWith(yearMonth));

  const uploads: Array<{ name: string; content: string; description: string }> = [
    {
      name: `optivente_ventes_${yearMonth}.csv`,
      content: buildSalesCsv(monthData),
      description: `Rapport mensuel ventes (${yearMonth})`,
    },
    {
      name: `optivente_stocks_${yearMonth}.csv`,
      content: buildInventoryCsv(data),
      description: `État des stocks (${yearMonth})`,
    },
    {
      name: `optivente_change_${yearMonth}.csv`,
      content: buildExchangeCsv(monthData),
      description: `Rapport mensuel bureau de change (${yearMonth})`,
    },
    {
      name: `optivente_consignes_${yearMonth}.csv`,
      content: buildConsignmentsCsv(monthReturns),
      description: `Retours de consignes (${yearMonth})`,
    },
    {
      name: `optivente_clotures_${yearMonth}.csv`,
      content: buildCloseoutsCsv(monthCloseouts),
      description: `Clôtures journalières de caisse (${yearMonth})`,
    },
    {
      name: `optivente_synthese_${yearMonth}.csv`,
      content: buildMonthlySummaryCsv(data, yearMonth, extra),
      description: `Synthèse mensuelle (${yearMonth})`,
    },
  ];

  const createdFiles: DriveFile[] = [];
  for (const item of uploads) {
    const file = await uploadDriveFile({
      name: item.name,
      mimeType: 'text/csv',
      content: item.content,
      parentId: folder.id,
      description: item.description,
    });
    createdFiles.push(file);
  }

  return { folder, files: createdFiles };
}

export function buildBackupPayload(data: FullAppDataPayload): OptiVenteBackupPayload {
  return {
    app: 'OptiVente Pro',
    version: '2.0',
    exportedAt: new Date().toISOString(),
    companyName: data.settings.companyName,
    data,
  };
}

export function parseBackupPayload(rawText: string): FullAppDataPayload {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const candidate = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed) as Partial<FullAppDataPayload>;

  if (
    !Array.isArray(candidate.products) ||
    !Array.isArray(candidate.sellers) ||
    !Array.isArray(candidate.customers) ||
    !Array.isArray(candidate.sales) ||
    !candidate.settings
  ) {
    throw new Error(
      'Ce fichier JSON ne correspond pas à une sauvegarde complète OptiVente Pro valide.'
    );
  }

  return {
    products: candidate.products,
    sellers: candidate.sellers,
    customers: candidate.customers,
    sales: candidate.sales,
    movements: Array.isArray(candidate.movements) ? candidate.movements : [],
    settings: candidate.settings,
    exchangeRates: candidate.exchangeRates || {
      usdToHtgBuy: 131.5,
      usdToHtgSell: 133,
      usdToHtgReference: 132,
      dopToHtgBuy: 2.15,
      dopToHtgSell: 2.25,
      dopToHtgReference: 2.2,
      lastUpdated: new Date().toISOString(),
    },
    exchangeTransactions: Array.isArray(candidate.exchangeTransactions)
      ? candidate.exchangeTransactions
      : [],
  };
}
