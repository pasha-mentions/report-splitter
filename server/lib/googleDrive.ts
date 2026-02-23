import { google } from 'googleapis';
import { Readable } from 'stream';

let connectionSettings: any;

async function getAccessToken() {
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }
  
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME
  const xReplitToken = process.env.REPL_IDENTITY 
    ? 'repl ' + process.env.REPL_IDENTITY 
    : process.env.WEB_REPL_RENEWAL 
    ? 'depl ' + process.env.WEB_REPL_RENEWAL 
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=google-drive',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  const accessToken = connectionSettings?.settings?.access_token || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!connectionSettings || !accessToken) {
    throw new Error('Google Drive not connected');
  }
  return accessToken;
}

// WARNING: Never cache this client.
// Access tokens expire, so a new client must be created each time.
// Always call this function again to get a fresh client.
export async function getUncachableGoogleDriveClient() {
  const accessToken = await getAccessToken();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({
    access_token: accessToken
  });

  return google.drive({ version: 'v3', auth: oauth2Client });
}

// ID основної папки де зберігаються папки артистів
const MAIN_FOLDER_ID = '1lDIYBM5X1hrxnb35xJUNWHb5fLwu7TSa';

/**
 * Знайти папку артиста за іменем у головній папці
 */
export async function findArtistFolder(artistName: string): Promise<string | null> {
  try {
    const drive = await getUncachableGoogleDriveClient();
    
    const response = await drive.files.list({
      q: `name='${artistName.replace(/'/g, "\\'")}' and '${MAIN_FOLDER_ID}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: 'files(id, name)',
      spaces: 'drive',
    });

    if (response.data.files && response.data.files.length > 0) {
      return response.data.files[0].id || null;
    }

    return null;
  } catch (error) {
    console.error(`Error finding folder for ${artistName}:`, error);
    return null;
  }
}

/**
 * Створити нову папку артиста у головній папці
 */
export async function createArtistFolder(artistName: string): Promise<string> {
  const drive = await getUncachableGoogleDriveClient();
  
  const fileMetadata = {
    name: artistName,
    mimeType: 'application/vnd.google-apps.folder',
    parents: [MAIN_FOLDER_ID],
  };

  const response = await drive.files.create({
    requestBody: fileMetadata,
    fields: 'id',
  });

  if (!response.data.id) {
    throw new Error(`Failed to create folder for ${artistName}`);
  }

  return response.data.id;
}

/**
 * Знайти або створити папку артиста
 */
export async function getOrCreateArtistFolder(artistName: string): Promise<string> {
  // Спочатку спробувати знайти існуючу папку
  const existingFolderId = await findArtistFolder(artistName);
  
  if (existingFolderId) {
    return existingFolderId;
  }

  // Якщо не знайдено - створити нову
  return await createArtistFolder(artistName);
}

/**
 * Завантажити файл у папку артиста
 */
export async function uploadFileToFolder(
  folderId: string,
  fileName: string,
  fileBuffer: Buffer,
  mimeType: string = 'application/vnd.ms-excel'
): Promise<{ fileId: string; webViewLink: string }> {
  const drive = await getUncachableGoogleDriveClient();
  
  const fileMetadata = {
    name: fileName,
    parents: [folderId],
  };

  const media = {
    mimeType: mimeType,
    body: Readable.from(fileBuffer),
  };

  const response = await drive.files.create({
    requestBody: fileMetadata,
    media: media,
    fields: 'id, webViewLink',
  });

  if (!response.data.id || !response.data.webViewLink) {
    throw new Error(`Failed to upload file ${fileName}`);
  }

  return {
    fileId: response.data.id,
    webViewLink: response.data.webViewLink,
  };
}

/**
 * Отримати посилання на папку
 */
export async function getFolderLink(folderId: string): Promise<string> {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

/**
 * Знайти папку original_reports для зберігання оригінальних XLSX файлів
 */
export async function findOriginalReportsFolder(): Promise<string | null> {
  try {
    const drive = await getUncachableGoogleDriveClient();
    
    const response = await drive.files.list({
      q: `name='original_reports' and '${MAIN_FOLDER_ID}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: 'files(id, name)',
      spaces: 'drive',
    });

    if (response.data.files && response.data.files.length > 0) {
      return response.data.files[0].id || null;
    }

    return null;
  } catch (error) {
    console.error('Error finding original_reports folder:', error);
    return null;
  }
}

/**
 * Створити папку original_reports для зберігання оригінальних XLSX файлів
 */
export async function createOriginalReportsFolder(): Promise<string> {
  const drive = await getUncachableGoogleDriveClient();
  
  const fileMetadata = {
    name: 'original_reports',
    mimeType: 'application/vnd.google-apps.folder',
    parents: [MAIN_FOLDER_ID],
  };

  const response = await drive.files.create({
    requestBody: fileMetadata,
    fields: 'id',
  });

  if (!response.data.id) {
    throw new Error('Failed to create original_reports folder');
  }

  return response.data.id;
}

/**
 * Знайти або створити папку original_reports
 */
export async function getOrCreateOriginalReportsFolder(): Promise<string> {
  const existingFolderId = await findOriginalReportsFolder();
  
  if (existingFolderId) {
    return existingFolderId;
  }

  return await createOriginalReportsFolder();
}

/**
 * Видалити файл з Google Drive
 */
export async function deleteFile(fileId: string): Promise<void> {
  try {
    const drive = await getUncachableGoogleDriveClient();
    
    await drive.files.delete({
      fileId: fileId,
    });
    
    console.log(`Deleted file ${fileId} from Google Drive`);
  } catch (error) {
    console.error(`Error deleting file ${fileId}:`, error);
    throw error;
  }
}

/**
 * Видалити кілька файлів з Google Drive
 */
export async function deleteMultipleFiles(fileIds: string[]): Promise<void> {
  const drive = await getUncachableGoogleDriveClient();
  
  const deletePromises = fileIds.map(async (fileId) => {
    try {
      await drive.files.delete({
        fileId: fileId,
      });
      console.log(`Deleted file ${fileId}`);
    } catch (error) {
      console.error(`Error deleting file ${fileId}:`, error);
      throw error;
    }
  });

  await Promise.all(deletePromises);
}

/**
 * Завантажити файл з Google Drive
 */
export async function downloadFile(fileId: string): Promise<Buffer> {
  try {
    const drive = await getUncachableGoogleDriveClient();
    
    const response = await drive.files.get(
      {
        fileId: fileId,
        alt: 'media',
      },
      { responseType: 'arraybuffer' }
    );

    return Buffer.from(response.data as ArrayBuffer);
  } catch (error) {
    console.error(`Error downloading file ${fileId}:`, error);
    throw error;
  }
}
