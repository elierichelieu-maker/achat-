import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  HardDrive,
  Folder,
  FolderPlus,
  FileText,
  FileSpreadsheet,
  FileJson,
  Image as ImageIcon,
  File as FileIcon,
  Search,
  RefreshCw,
  Upload,
  Download,
  Trash2,
  RotateCcw,
  Pencil,
  Eye,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  X,
  LogOut,
  History,
  DatabaseBackup,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import {
  DriveAuthUser,
  initDriveAuth,
  googleDriveSignIn,
  getDriveAccessToken,
  clearDriveAccessToken,
  googleDriveLogout,
} from '../../services/googleDriveAuth';
import {
  DriveFile,
  DriveAboutInfo,
  DriveActivityItem,
  DriveFilterMode,
  DRIVE_FOLDER_MIME,
  OPTIVENTE_BACKUP_FOLDER_NAME,
  OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME,
  DriveAuthError,
  getDriveAbout,
  listDriveFiles,
  findOrCreateBackupFolder,
  createDriveFolder,
  uploadDriveFile,
  renameDriveFile,
  trashDriveFile,
  restoreDriveFile,
  deleteDriveFilePermanently,
  downloadDriveFileText,
  downloadDriveFileToDevice,
  fetchDriveActivity,
  buildInventoryCsv,
  buildSalesCsv,
  buildExchangeCsv,
  exportMonthlyReportsToDrive,
  buildBackupPayload,
  parseBackupPayload,
} from '../../services/googleDriveService';
import { FullAppDataPayload } from '../../services/cloudSyncService';
import { AppSettings, ConsignmentReturn, CashCloseout } from '../../types';

interface GoogleDriveWorkspaceProps {
  fullData: FullAppDataPayload;
  onImportBackupData: (data: FullAppDataPayload) => Promise<void>;
  onUpdateSettings?: (settings: AppSettings) => void;
  consignmentReturns?: ConsignmentReturn[];
  cashCloseouts?: CashCloseout[];
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

type ConfirmAction =
  | {
      type: 'backup-json';
      fileName: string;
      useAppFolder: boolean;
    }
  | {
      type: 'export-csv';
      kind: 'inventory' | 'sales' | 'exchange';
      fileName: string;
      csvContent: string;
    }
  | {
      type: 'export-monthly';
      yearMonth: string;
    }
  | {
      type: 'upload-local';
      file: File;
    }
  | {
      type: 'rename';
      file: DriveFile;
      newName: string;
    }
  | {
      type: 'trash';
      file: DriveFile;
    }
  | {
      type: 'restore-trash';
      file: DriveFile;
    }
  | {
      type: 'delete-permanent';
      file: DriveFile;
    }
  | {
      type: 'restore-backup';
      file: DriveFile;
      payload: FullAppDataPayload;
    };

function formatBytes(bytesInput?: string): string {
  if (!bytesInput) return '—';
  const bytes = Number(bytesInput);
  if (isNaN(bytes) || bytes <= 0) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getFileIcon(mimeType: string, name: string) {
  if (mimeType === DRIVE_FOLDER_MIME) {
    return <Folder className="w-4 h-4 text-amber-600 shrink-0" />;
  }
  if (mimeType === 'application/json' || name.toLowerCase().endsWith('.json')) {
    return <FileJson className="w-4 h-4 text-indigo-600 shrink-0" />;
  }
  if (
    mimeType === 'application/vnd.google-apps.spreadsheet' ||
    mimeType === 'text/csv' ||
    name.toLowerCase().endsWith('.csv')
  ) {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  if (mimeType.startsWith('image/') || mimeType.startsWith('video/')) {
    return <ImageIcon className="w-4 h-4 text-purple-600 shrink-0" />;
  }
  if (
    mimeType === 'application/vnd.google-apps.document' ||
    mimeType === 'application/pdf' ||
    mimeType.startsWith('text/')
  ) {
    return <FileText className="w-4 h-4 text-blue-600 shrink-0" />;
  }
  return <FileIcon className="w-4 h-4 text-slate-500 shrink-0" />;
}

function getFriendlyType(mimeType: string, name: string): string {
  if (mimeType === DRIVE_FOLDER_MIME) return 'Dossier';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheets';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/json' || name.toLowerCase().endsWith('.json')) return 'Sauvegarde JSON';
  if (mimeType === 'text/csv' || name.toLowerCase().endsWith('.csv')) return 'Tableau CSV';
  if (mimeType === 'application/pdf') return 'Document PDF';
  if (mimeType.startsWith('image/')) return 'Image';
  if (mimeType.startsWith('video/')) return 'Vidéo';
  return 'Fichier';
}

const OfficialGoogleSignInButton: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ onClick, disabled, label = 'Sign in with Google' }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button"
  >
    <div className="gsi-material-button-state"></div>
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="block w-full h-full">
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          ></path>
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          ></path>
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          ></path>
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          ></path>
          <path fill="none" d="M0 0h48v48H0z"></path>
        </svg>
      </div>
      <span className="gsi-material-button-contents">{label}</span>
      <span className="hidden">{label}</span>
    </div>
  </button>
);

export const GoogleDriveWorkspace: React.FC<GoogleDriveWorkspaceProps> = ({
  fullData,
  onImportBackupData,
  onUpdateSettings,
  consignmentReturns = [],
  cashCloseouts = [],
}) => {
  const [authUser, setAuthUser] = useState<DriveAuthUser | null>(null);
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [isAuthenticating, setIsAuthenticating] = useState<boolean>(false);

  const [aboutInfo, setAboutInfo] = useState<DriveAboutInfo | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [activities, setActivities] = useState<DriveActivityItem[]>([]);

  const [activeView, setActiveView] = useState<'files' | 'activity' | 'trash'>('files');
  const [filterMode, setFilterMode] = useState<DriveFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: 'root', name: 'Mon Drive' }]);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const [selectedExportMonth, setSelectedExportMonth] = useState<string>(currentYearMonth);

  const [pendingAction, setPendingAction] = useState<ConfirmAction | null>(null);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [renameModalFile, setRenameModalFile] = useState<DriveFile | null>(null);
  const [renameInputValue, setRenameInputValue] = useState<string>('');

  const [previewFile, setPreviewFile] = useState<DriveFile | null>(null);
  const [previewContent, setPreviewContent] = useState<string>('');
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1]?.id || 'root';
  const isAutoMonthlyEnabled = Boolean(fullData.settings.autoExportMonthlyReports);
  const lastMonthlyExport = fullData.settings.lastMonthlyDriveExport || '';
  const isMonthlyExportDue = isAutoMonthlyEnabled && lastMonthlyExport !== currentYearMonth;

  const handleApiError = useCallback((err: unknown, fallbackMessage: string) => {
    if (err instanceof DriveAuthError) {
      clearDriveAccessToken();
      setNeedsAuth(true);
      setErrorMessage(err.message);
      return;
    }
    const message = err instanceof Error ? err.message : fallbackMessage;
    setErrorMessage(message || fallbackMessage);
  }, []);

  const loadDriveFiles = useCallback(
    async (opts?: { append?: boolean; pageToken?: string; overrideFolderId?: string }) => {
      if (!getDriveAccessToken()) {
        setNeedsAuth(true);
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const effectiveFilter: DriveFilterMode = activeView === 'trash' ? 'trashed' : filterMode;
        const result = await listDriveFiles({
          folderId: opts?.overrideFolderId ?? currentFolderId,
          searchQuery,
          filterMode: effectiveFilter,
          pageToken: opts?.pageToken,
        });
        setFiles((prev) => (opts?.append ? [...prev, ...(result.files || [])] : result.files || []));
        setNextPageToken(result.nextPageToken);
      } catch (err) {
        handleApiError(err, 'Impossible de charger les fichiers Google Drive.');
      } finally {
        setIsLoading(false);
      }
    },
    [activeView, filterMode, currentFolderId, searchQuery, handleApiError]
  );

  const loadAboutAndActivity = useCallback(async () => {
    if (!getDriveAccessToken()) return;
    try {
      const info = await getDriveAbout();
      setAboutInfo(info);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setNeedsAuth(true);
      }
    }
  }, []);

  const loadActivityFeed = useCallback(async () => {
    if (!getDriveAccessToken()) {
      setNeedsAuth(true);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const items = await fetchDriveActivity(25);
      setActivities(items);
    } catch (err) {
      handleApiError(err, "Impossible de charger le journal d'activité Google Drive.");
    } finally {
      setIsLoading(false);
    }
  }, [handleApiError]);

  useEffect(() => {
    const unsubscribe = initDriveAuth((user, hasAccessToken) => {
      setAuthUser(user);
      setNeedsAuth(!user || !hasAccessToken);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!needsAuth && getDriveAccessToken()) {
      loadAboutAndActivity();
      if (activeView === 'activity') {
        loadActivityFeed();
      } else {
        loadDriveFiles();
      }
    }
  }, [needsAuth, activeView, filterMode, currentFolderId, loadAboutAndActivity, loadActivityFeed, loadDriveFiles]);

  const handleSignInClick = async () => {
    setIsAuthenticating(true);
    setErrorMessage(null);
    try {
      const { user } = await googleDriveSignIn();
      setAuthUser(user);
      setNeedsAuth(false);
      setSuccessMessage(`Connecté à Google Drive (${user.email || user.displayName || 'Compte Google'}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion Google annulée ou refusée.';
      setErrorMessage(msg);
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleDisconnect = async () => {
    await googleDriveLogout();
    setAuthUser(null);
    setAboutInfo(null);
    setFiles([]);
    setActivities([]);
    setNeedsAuth(true);
    setSuccessMessage('Session Google Drive déconnectée.');
  };

  const handleOpenFolder = (folder: DriveFile) => {
    setSearchQuery('');
    setFilterMode('all');
    setActiveView('files');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const handleRequestBackupJson = () => {
    const dateStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    setPendingAction({
      type: 'backup-json',
      fileName: `optivente_sauvegarde_${dateStamp}.json`,
      useAppFolder: currentFolderId === 'root',
    });
  };

  const handleRequestCsvExport = (kind: 'inventory' | 'sales' | 'exchange') => {
    const dateStr = new Date().toISOString().split('T')[0];
    if (kind === 'inventory') {
      setPendingAction({
        type: 'export-csv',
        kind,
        fileName: `optivente_stocks_${dateStr}.csv`,
        csvContent: buildInventoryCsv(fullData),
      });
    } else if (kind === 'sales') {
      setPendingAction({
        type: 'export-csv',
        kind,
        fileName: `optivente_ventes_${dateStr}.csv`,
        csvContent: buildSalesCsv(fullData),
      });
    } else {
      setPendingAction({
        type: 'export-csv',
        kind,
        fileName: `optivente_change_${dateStr}.csv`,
        csvContent: buildExchangeCsv(fullData),
      });
    }
  };

  const handleLocalFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingAction({ type: 'upload-local', file });
  };

  const handlePreviewFile = async (file: DriveFile) => {
    if (file.mimeType === DRIVE_FOLDER_MIME) {
      handleOpenFolder(file);
      return;
    }
    setPreviewFile(file);
    setPreviewContent('');
    setIsLoadingPreview(true);
    try {
      const canReadText =
        file.mimeType === 'application/json' ||
        file.mimeType === 'text/csv' ||
        file.mimeType.startsWith('text/') ||
        file.mimeType === 'application/vnd.google-apps.document' ||
        file.mimeType === 'application/vnd.google-apps.spreadsheet' ||
        file.name.toLowerCase().endsWith('.json') ||
        file.name.toLowerCase().endsWith('.csv');

      if (!canReadText) {
        setPreviewContent(
          `Aperçu texte non disponible pour ce type de fichier (${getFriendlyType(
            file.mimeType,
            file.name
          )}). Utilisez le bouton « Télécharger » ci-dessous.`
        );
      } else {
        const text = await downloadDriveFileText(file);
        setPreviewContent(text.slice(0, 120000));
      }
    } catch (err) {
      handleApiError(err, "Impossible d'afficher l'aperçu du fichier.");
      setPreviewFile(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleRequestRestoreBackup = async (file: DriveFile) => {
    setIsMutating(true);
    setErrorMessage(null);
    try {
      const text = await downloadDriveFileText(file);
      const parsedPayload = parseBackupPayload(text);
      setPendingAction({
        type: 'restore-backup',
        file,
        payload: parsedPayload,
      });
    } catch (err) {
      handleApiError(err, 'Ce fichier JSON ne peut pas être restauré dans OptiVente Pro.');
    } finally {
      setIsMutating(false);
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setIsMutating(true);
    setErrorMessage(null);

    try {
      if (action.type === 'backup-json') {
        const targetParentId = action.useAppFolder
          ? (await findOrCreateBackupFolder()).id
          : currentFolderId;
        const payload = buildBackupPayload(fullData);
        const created = await uploadDriveFile({
          name: action.fileName,
          mimeType: 'application/json',
          content: JSON.stringify(payload, null, 2),
          parentId: targetParentId,
          description: `Sauvegarde complète OptiVente Pro (${fullData.settings.companyName})`,
        });
        setSuccessMessage(`Sauvegarde « ${created.name} » enregistrée dans Google Drive.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'export-csv') {
        const created = await uploadDriveFile({
          name: action.fileName,
          mimeType: 'text/csv',
          content: action.csvContent,
          parentId: currentFolderId,
          description: `Export OptiVente Pro (${action.kind})`,
        });
        setSuccessMessage(`Export « ${created.name} » envoyé vers Google Drive.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'export-monthly') {
        const result = await exportMonthlyReportsToDrive(fullData, action.yearMonth, {
          consignmentReturns,
          cashCloseouts,
        });
        if (onUpdateSettings && (!lastMonthlyExport || action.yearMonth >= lastMonthlyExport)) {
          onUpdateSettings({
            ...fullData.settings,
            lastMonthlyDriveExport: action.yearMonth,
            updatedAt: new Date().toISOString(),
          });
        }
        setSuccessMessage(
          `${result.files.length} rapports CSV exportés dans « ${OPTIVENTE_BACKUP_FOLDER_NAME} / ${OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME} / ${action.yearMonth} ».`
        );
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'upload-local') {
        const created = await uploadDriveFile({
          name: action.file.name,
          mimeType: action.file.type || 'application/octet-stream',
          content: action.file,
          parentId: currentFolderId,
        });
        setSuccessMessage(`Fichier « ${created.name} » importé dans Google Drive.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'rename') {
        const updated = await renameDriveFile(action.file.id, action.newName);
        setSuccessMessage(`Élément renommé en « ${updated.name} ».`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'trash') {
        await trashDriveFile(action.file.id);
        setSuccessMessage(`« ${action.file.name} » déplacé vers la corbeille Google Drive.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'restore-trash') {
        await restoreDriveFile(action.file.id);
        setSuccessMessage(`« ${action.file.name} » restauré depuis la corbeille.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'delete-permanent') {
        await deleteDriveFilePermanently(action.file.id);
        setSuccessMessage(`« ${action.file.name} » supprimé définitivement.`);
        setPendingAction(null);
        await loadDriveFiles();
      } else if (action.type === 'restore-backup') {
        await onImportBackupData(action.payload);
        setSuccessMessage(
          `Données restaurées depuis « ${action.file.name} » et synchronisées avec le Cloud.`
        );
        setPendingAction(null);
        setPreviewFile(null);
      }
    } catch (err) {
      handleApiError(err, "L'opération Google Drive a échoué.");
      setPendingAction(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleCreateFolderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setIsMutating(true);
    setErrorMessage(null);
    try {
      const folder = await createDriveFolder(trimmed, currentFolderId);
      setSuccessMessage(`Dossier « ${folder.name} » créé dans Google Drive.`);
      setIsNewFolderOpen(false);
      setNewFolderName('');
      await loadDriveFiles();
    } catch (err) {
      handleApiError(err, 'Impossible de créer le dossier dans Google Drive.');
    } finally {
      setIsMutating(false);
    }
  };

  const handleRenameFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameModalFile) return;
    const trimmed = renameInputValue.trim();
    if (!trimmed || trimmed === renameModalFile.name) {
      setRenameModalFile(null);
      return;
    }
    const targetFile = renameModalFile;
    setRenameModalFile(null);
    setPendingAction({
      type: 'rename',
      file: targetFile,
      newName: trimmed,
    });
  };

  const storageUsage = Number(aboutInfo?.storageQuota?.usage || 0);
  const storageLimit = Number(aboutInfo?.storageQuota?.limit || 0);
  const storagePercent =
    storageLimit > 0 ? Math.min(100, Math.round((storageUsage / storageLimit) * 100)) : 0;

  // Vue de connexion officielle Google lorsque non connecté ou jeton expiré
  if (needsAuth) {
    return (
      <div className="space-y-6 max-w-4xl">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <HardDrive className="w-4 h-4 text-amber-600" />
                <span>Intégration Google Drive</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {authUser
                  ? 'Réautoriser votre session Google Drive'
                  : 'Connecter votre compte Google Drive'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {authUser
                  ? `Session détectée pour ${authUser.email || authUser.displayName}. Par mesure de sécurité, les jetons d'accès Google Drive restent uniquement en mémoire : cliquez ci-dessous pour réactiver l'accès Drive.`
                  : 'Sauvegardez automatiquement vos données OptiVente Pro, exportez vos rapports de ventes, stocks et bureau de change en CSV, et gérez vos dossiers Google Drive directement depuis l’application.'}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs text-slate-700">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5">
                  <DatabaseBackup className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-slate-900">Sauvegardes & Restauration</span>
                    <span className="text-[11px] text-slate-500">
                      Archive JSON complète avec restauration sécurisée
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-slate-900">Exports CSV / Tableurs</span>
                    <span className="text-[11px] text-slate-500">
                      Inventaire boissons, ventes & opérations de change
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5">
                  <Folder className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-slate-900">Explorateur Drive Complet</span>
                    <span className="text-[11px] text-slate-500">
                      Dossiers, recherche, import, aperçu & corbeille
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold block text-slate-900">Sécurité OAuth 2.0</span>
                    <span className="text-[11px] text-slate-500">
                      Jeton temporaire en mémoire sans stockage navigateur
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
              <OfficialGoogleSignInButton
                onClick={handleSignInClick}
                disabled={isAuthenticating}
                label={isAuthenticating ? 'Connexion en cours...' : 'Sign in with Google'}
              />
              {authUser && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="text-xs text-slate-500 hover:text-rose-600 flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Changer de compte Google</span>
                </button>
              )}
            </div>
          </div>

          {errorMessage && (
            <div className="mt-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* En-tête Compte Google Drive & Quota */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          {aboutInfo?.user?.photoLink || authUser?.photoURL ? (
            <img
              src={aboutInfo?.user?.photoLink || authUser?.photoURL || ''}
              alt={aboutInfo?.user?.displayName || authUser?.displayName || 'Google'}
              className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-amber-600" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {aboutInfo?.user?.displayName || authUser?.displayName || 'Google Drive'}
              </h2>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Drive connecté
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              {aboutInfo?.user?.emailAddress || authUser?.email || 'Compte Google autorisé'}
            </p>
            {storageLimit > 0 && (
              <div className="mt-1.5 flex items-center gap-2.5">
                <div className="w-36 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-amber-600 rounded-full transition-all ${
                      storagePercent >= 90
                        ? 'w-11/12'
                        : storagePercent >= 75
                        ? 'w-3/4'
                        : storagePercent >= 50
                        ? 'w-1/2'
                        : storagePercent >= 25
                        ? 'w-1/4'
                        : storagePercent > 0
                        ? 'w-1/12'
                        : 'w-0'
                    }`}
                  />
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {formatBytes(aboutInfo?.storageQuota?.usage)} / {formatBytes(aboutInfo?.storageQuota?.limit)} ({storagePercent}%)
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => (activeView === 'activity' ? loadActivityFeed() : loadDriveFiles())}
            disabled={isLoading}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50/60 hover:bg-rose-100/80 text-rose-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnecter</span>
          </button>
        </div>
      </div>

      {/* Bannières de retour utilisateur */}
      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 text-rose-600 hover:bg-rose-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="p-1 text-emerald-600 hover:bg-emerald-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Actions rapides OptiVente -> Google Drive */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Sauvegardes &amp; Exports vers Google Drive
            </h3>
            <p className="text-xs text-slate-500">
              Archivez les données complètes ou exportez vos tableaux CSV directement dans votre Drive.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRequestBackupJson}
            disabled={isMutating}
            className="min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <DatabaseBackup className="w-4 h-4 text-amber-400" />
            <span>Sauvegarde Complète (JSON)</span>
          </button>

          <button
            type="button"
            onClick={() => handleRequestCsvExport('inventory')}
            disabled={isMutating}
            className="min-h-[38px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Exporter Stocks (CSV)</span>
          </button>

          <button
            type="button"
            onClick={() => handleRequestCsvExport('sales')}
            disabled={isMutating}
            className="min-h-[38px] px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-blue-600" />
            <span>Exporter Ventes (CSV)</span>
          </button>

          <button
            type="button"
            onClick={() => handleRequestCsvExport('exchange')}
            disabled={isMutating}
            className="min-h-[38px] px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-amber-600" />
            <span>Exporter Change (CSV)</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isMutating}
            className="min-h-[38px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            <span>Importer un fichier</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleLocalFileSelected}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              setNewFolderName('');
              setIsNewFolderOpen(true);
            }}
            disabled={isMutating}
            className="min-h-[38px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <FolderPlus className="w-4 h-4 text-amber-600" />
            <span>Nouveau dossier</span>
          </button>
        </div>
      </div>

      {/* Export Mensuel Automatique vers dossiers organisés */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-600" />
              <span>Export Mensuel Automatique (CSV)</span>
            </h3>
            <p className="text-xs text-slate-500">
              Classe automatiquement 6 rapports (ventes, stocks, change, consignes, clôtures et synthèse) dans{' '}
              <strong>
                {OPTIVENTE_BACKUP_FOLDER_NAME} / {OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME} / {selectedExportMonth}
              </strong>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onUpdateSettings && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...fullData.settings,
                    autoExportMonthlyReports: !isAutoMonthlyEnabled,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  isAutoMonthlyEnabled
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Rappel mensuel : {isAutoMonthlyEnabled ? 'Activé' : 'Désactivé'}
              </button>
            )}

            <input
              type="month"
              value={selectedExportMonth}
              onChange={(e) => setSelectedExportMonth(e.target.value || currentYearMonth)}
              className="min-h-[36px] px-2.5 py-1 text-xs border border-slate-300 rounded-xl bg-white text-slate-900 focus:outline-none focus:border-amber-500"
              aria-label="Mois à exporter"
            />

            <button
              type="button"
              onClick={() => setPendingAction({ type: 'export-monthly', yearMonth: selectedExportMonth })}
              disabled={isMutating || !selectedExportMonth}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Exporter le mois</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
          <span>
            Dernier export mensuel :{' '}
            <strong className="text-slate-700">{lastMonthlyExport || 'Aucun'}</strong>
          </span>
          {isMonthlyExportDue && (
            <button
              type="button"
              onClick={() => setPendingAction({ type: 'export-monthly', yearMonth: currentYearMonth })}
              className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg font-semibold hover:bg-amber-100 cursor-pointer"
            >
              Le mois {currentYearMonth} n&apos;a pas encore été archivé — Exporter maintenant
            </button>
          )}
        </div>
      </div>

      {/* Explorateur de fichiers, Activité et Corbeille */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        {/* Barre d'onglets & recherche */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Sélecteur de vue */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 w-fit">
              <button
                type="button"
                onClick={() => setActiveView('files')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  activeView === 'files'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Folder className="w-3.5 h-3.5 text-amber-600" />
                <span>Mes Fichiers</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('activity')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  activeView === 'activity'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <History className="w-3.5 h-3.5 text-blue-600" />
                <span>Activité</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('trash')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                  activeView === 'trash'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>Corbeille</span>
              </button>
            </div>

            {/* Recherche */}
            {activeView !== 'activity' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadDriveFiles();
                }}
                className="flex items-center gap-2 w-full md:w-80"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher dans Google Drive..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl cursor-pointer shrink-0"
                >
                  Chercher
                </button>
              </form>
            )}
          </div>

          {/* Filtres et Fil d'Ariane */}
          {activeView === 'files' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
              {/* Fil d'Ariane */}
              <div className="flex items-center gap-1 flex-wrap text-xs">
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumbClick(idx)}
                      className={`px-2 py-1 rounded-md font-medium cursor-pointer transition ${
                        idx === breadcrumbs.length - 1
                          ? 'bg-amber-50 text-amber-900 font-semibold'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              {/* Filtres de type */}
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                {(
                  [
                    { id: 'all', label: 'Tous' },
                    { id: 'backups', label: 'Sauvegardes JSON' },
                    { id: 'spreadsheets', label: 'Tableurs / CSV' },
                    { id: 'docs', label: 'Docs & PDF' },
                    { id: 'folders', label: 'Dossiers' },
                    { id: 'media', label: 'Photos & Médias' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilterMode(item.id)}
                    className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition ${
                      filterMode === item.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Contenu principal : Liste des fichiers ou Journal d'activité */}
        {activeView === 'activity' ? (
          <div className="divide-y divide-slate-100">
            {isLoading && activities.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Chargement de l&apos;activité Google Drive...
              </div>
            ) : activities.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Aucune activité récente trouvée sur ce compte Google Drive.
              </div>
            ) : (
              activities.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <History className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.targetTitle}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.actionLabel} · Par {item.actorType}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono shrink-0">
                    {formatDateTime(item.timestamp)}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            {isLoading && files.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Chargement des fichiers Google Drive...
              </div>
            ) : files.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <HardDrive className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-700">
                  {activeView === 'trash'
                    ? 'La corbeille Google Drive est vide'
                    : 'Aucun fichier dans cette vue'}
                </p>
                <p className="text-xs text-slate-500">
                  Utilisez les boutons ci-dessus pour créer une sauvegarde OptiVente Pro ou importer un document.
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                  <tr>
                    <th className="py-2.5 px-4">Nom du fichier</th>
                    <th className="py-2.5 px-3 hidden sm:table-cell">Type</th>
                    <th className="py-2.5 px-3 hidden md:table-cell text-right">Taille</th>
                    <th className="py-2.5 px-3 hidden lg:table-cell">Modifié</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {files.map((file) => {
                    const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
                    const isJson =
                      file.mimeType === 'application/json' ||
                      file.name.toLowerCase().endsWith('.json');

                    return (
                      <tr key={file.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => handlePreviewFile(file)}
                            className="flex items-center gap-2.5 text-left min-w-0 w-full cursor-pointer group"
                          >
                            {getFileIcon(file.mimeType, file.name)}
                            <span className="font-semibold text-slate-900 group-hover:text-amber-700 truncate">
                              {file.name}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 hidden sm:table-cell whitespace-nowrap">
                          {getFriendlyType(file.mimeType, file.name)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-600 hidden md:table-cell tabular-nums whitespace-nowrap">
                          {isFolder ? '—' : formatBytes(file.size)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 hidden lg:table-cell whitespace-nowrap">
                          {formatDateTime(file.modifiedTime)}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {activeView !== 'trash' ? (
                              <>
                                {!isFolder && (
                                  <button
                                    type="button"
                                    onClick={() => handlePreviewFile(file)}
                                    title="Aperçu"
                                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                )}
                                {!isFolder && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      downloadDriveFileToDevice(file).catch((err) =>
                                        handleApiError(err, 'Échec du téléchargement.')
                                      )
                                    }
                                    title="Télécharger sur cet appareil"
                                    className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                )}
                                {isJson && (
                                  <button
                                    type="button"
                                    onClick={() => handleRequestRestoreBackup(file)}
                                    title="Restaurer cette sauvegarde dans OptiVente"
                                    className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span className="hidden xl:inline">Restaurer</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenameModalFile(file);
                                    setRenameInputValue(file.name);
                                  }}
                                  title="Renommer"
                                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingAction({ type: 'trash', file })}
                                  title="Mettre à la corbeille"
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPendingAction({ type: 'restore-trash', file })}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Restaurer</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({ type: 'delete-permanent', file })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Supprimer</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {nextPageToken && (
              <div className="p-3 border-t border-slate-100 text-center">
                <button
                  type="button"
                  onClick={() => loadDriveFiles({ append: true, pageToken: nextPageToken })}
                  disabled={isLoading}
                  className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Charger plus de fichiers
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modale Nouveau Dossier */}
      {isNewFolderOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateFolderSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-amber-600" />
                <span>Créer un dossier dans Google Drive</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsNewFolderOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nom du dossier
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Ex: Factures 2026"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsNewFolderOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isMutating || !newFolderName.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer disabled:opacity-50"
              >
                {isMutating ? 'Création...' : 'Créer le dossier'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Saisie Renommage */}
      {renameModalFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleRenameFormSubmit}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Pencil className="w-4 h-4 text-amber-600" />
                <span>Renommer l&apos;élément</span>
              </h3>
              <button
                type="button"
                onClick={() => setRenameModalFile(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nouveau nom
              </label>
              <input
                type="text"
                required
                autoFocus
                value={renameInputValue}
                onChange={(e) => setRenameInputValue(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameModalFile(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Continuer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modale Aperçu de Fichier */}
      {previewFile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {getFileIcon(previewFile.mimeType, previewFile.name)}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">{previewFile.name}</h3>
                  <p className="text-[11px] text-slate-500">
                    {getFriendlyType(previewFile.mimeType, previewFile.name)} ·{' '}
                    {formatBytes(previewFile.size)} · Modifié le{' '}
                    {formatDateTime(previewFile.modifiedTime)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 bg-slate-50">
              {isLoadingPreview ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Lecture du fichier depuis Google Drive...
                </div>
              ) : (
                <pre className="text-[11px] font-mono text-slate-800 whitespace-pre-wrap break-words bg-white p-4 rounded-xl border border-slate-200">
                  {previewContent}
                </pre>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadDriveFileToDevice(previewFile).catch((err) =>
                      handleApiError(err, 'Échec du téléchargement.')
                    )
                  }
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger</span>
                </button>
                {(previewFile.mimeType === 'application/json' ||
                  previewFile.name.toLowerCase().endsWith('.json')) && (
                  <button
                    type="button"
                    onClick={() => handleRequestRestoreBackup(previewFile)}
                    disabled={isMutating}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restaurer dans OptiVente Pro</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale de Confirmation Obligatoire avant toute écriture / suppression */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  pendingAction.type === 'delete-permanent' ||
                  pendingAction.type === 'trash' ||
                  pendingAction.type === 'restore-backup'
                    ? 'bg-rose-50 text-rose-600'
                    : 'bg-amber-50 text-amber-600'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">
                  {pendingAction.type === 'backup-json' && 'Confirmer la sauvegarde Google Drive'}
                  {pendingAction.type === 'export-csv' && "Confirmer l'export CSV vers Google Drive"}
                  {pendingAction.type === 'export-monthly' && "Confirmer l'archivage mensuel CSV"}
                  {pendingAction.type === 'upload-local' && "Confirmer l'importation sur Google Drive"}
                  {pendingAction.type === 'rename' && 'Confirmer le renommage'}
                  {pendingAction.type === 'trash' && 'Déplacer vers la corbeille ?'}
                  {pendingAction.type === 'restore-trash' && 'Restaurer ce fichier ?'}
                  {pendingAction.type === 'delete-permanent' && 'Suppression définitive'}
                  {pendingAction.type === 'restore-backup' && 'Restaurer cette sauvegarde ?'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {pendingAction.type === 'backup-json' &&
                    `Créer le fichier « ${pendingAction.fileName} » contenant ${fullData.products.length} produits, ${fullData.sales.length} ventes, ${fullData.customers.length} clients et ${fullData.exchangeTransactions.length} opérations de change.`}
                  {pendingAction.type === 'export-csv' &&
                    `Exporter et enregistrer le tableau « ${pendingAction.fileName} » dans votre dossier Google Drive actif.`}
                  {pendingAction.type === 'export-monthly' &&
                    `Exporter 6 rapports CSV (ventes, stocks, change, consignes, clôtures et synthèse) dans « ${OPTIVENTE_BACKUP_FOLDER_NAME} / ${OPTIVENTE_MONTHLY_REPORTS_FOLDER_NAME} / ${pendingAction.yearMonth} ».`}
                  {pendingAction.type === 'upload-local' &&
                    `Envoyer le fichier local « ${pendingAction.file.name} » (${formatBytes(
                      String(pendingAction.file.size)
                    )}) vers Google Drive.`}
                  {pendingAction.type === 'rename' &&
                    `Renommer « ${pendingAction.file.name} » en « ${pendingAction.newName} ».`}
                  {pendingAction.type === 'trash' &&
                    `L'élément « ${pendingAction.file.name} » sera déplacé vers la corbeille de votre Google Drive.`}
                  {pendingAction.type === 'restore-trash' &&
                    `L'élément « ${pendingAction.file.name} » sera restauré depuis la corbeille Google Drive.`}
                  {pendingAction.type === 'delete-permanent' &&
                    `Action irréversible : « ${pendingAction.file.name} » sera supprimé définitivement de Google Drive.`}
                  {pendingAction.type === 'restore-backup' &&
                    `Attention : cette action va remplacer les données actuelles (${fullData.products.length} produits, ${fullData.sales.length} ventes) par celles de « ${pendingAction.file.name} » (${pendingAction.payload.products.length} produits, ${pendingAction.payload.sales.length} ventes) et synchroniser le Cloud.`}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                disabled={isMutating}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={executePendingAction}
                disabled={isMutating}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl cursor-pointer disabled:opacity-50 ${
                  pendingAction.type === 'delete-permanent' ||
                  pendingAction.type === 'trash' ||
                  pendingAction.type === 'restore-backup'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {isMutating ? 'Exécution...' : 'Confirmer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
