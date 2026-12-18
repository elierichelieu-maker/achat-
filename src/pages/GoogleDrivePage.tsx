import React from 'react';
import { GoogleDriveWorkspace } from '../components/drive/GoogleDriveWorkspace';

/**
 * Page Google Drive : sauvegardes, exports CSV, exploration et restauration de fichiers Drive.
 */
export type GoogleDrivePageProps = React.ComponentProps<typeof GoogleDriveWorkspace>;

export const GoogleDrivePage: React.FC<GoogleDrivePageProps> = (props) => {
  return <GoogleDriveWorkspace {...props} />;
};
