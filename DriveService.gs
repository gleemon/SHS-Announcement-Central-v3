/**
 * File: DriveService.gs
 * Version: v3.2.2
 * Revision date: 2026-10-09
 * Changes (v1.2.2):
 *   - uploadMedia renamed to uploadMedia_ (private): it can no longer be
 *     called directly from a browser, and it now requires a teacher.
 *   - Sharing changed from "anyone with the link" to "anyone in VBCPS with
 *     the link"; if district policy blocks that, the upload still succeeds
 *     (file stays private to the owner) instead of failing the post.
 *   - Stored URL is now the standard Drive file URL (/file/d/ID/view);
 *     the browser builds thumbnail/preview URLs from the file ID.
 */

// Version registry for showFileVersions() in Code.gs. Keep in sync with the header above.
var FILE_VERSIONS_ = FILE_VERSIONS_ || {};
FILE_VERSIONS_['DriveService.gs'] = { version: 'v3.2.2', date: '2026-10-09' };

/**
 * ============================================================
 * Announcements Central — Media Upload (Google Drive)
 * ============================================================
 */

function getOrCreateMediaFolder_() {
  const folders = DriveApp.getFoldersByName(MEDIA_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(MEDIA_FOLDER_NAME);
}

/**
 * Saves a base64-encoded file from the browser to the shared media folder.
 * Private (trailing underscore): only callable from other server code,
 * never via google.script.run.
 *
 * @param {string} base64Data  Raw base64 (no "data:...;base64," prefix)
 * @param {string} filename
 * @param {string} mimeType
 * @return {{url: string, fileId: string, mediaType: string}}
 */
function uploadMedia_(base64Data, filename, mimeType) {
  const role = getMyRole();
  if (!role.canSubmit) {
    throw new Error('Only teachers can upload media.');
  }

  if (!base64Data || !filename || !mimeType) {
    throw new Error('Missing file data. Please choose a file and try again.');
  }

  const isImage = mimeType.indexOf('image/') === 0;
  const isVideo = mimeType.indexOf('video/') === 0;
  if (!isImage && !isVideo) {
    throw new Error('Only image or video files can be attached.');
  }

  const approxBytes = Math.floor(base64Data.length * 0.75);
  if (approxBytes > MAX_UPLOAD_BYTES) {
    throw new Error(
      'That file is too large (max ' + Math.floor(MAX_UPLOAD_BYTES / (1024 * 1024)) + ' MB). ' +
      'Please use a smaller image/video or compress it first.'
    );
  }

  const bytes = Utilities.base64Decode(base64Data);
  const blob = Utilities.newBlob(bytes, mimeType, filename);

  const folder = getOrCreateMediaFolder_();
  const file = folder.createFile(blob);

  try {
    file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    // District sharing policy may block this. Keep the file (private to the
    // script owner) rather than failing the whole announcement.
    console.warn('Could not set domain sharing on media file ' + file.getId() + ': ' + err);
  }

  return {
    url: 'https://drive.google.com/file/d/' + file.getId() + '/view',
    fileId: file.getId(),
    mediaType: isImage ? 'image' : 'video'
  };
}
