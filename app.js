
// Switch between application screens.
function showScreen(screenId) {

    // Clean up when leaving an unsuccessful unlock.
    if (
        activeVaultType === null &&
        screenId !== "unlockScreen" &&
        document.getElementById("unlockScreen").classList.contains("active")
    ) {
        if (vaultUnlockInProgress) {
            vaultSessionVersion++;
        }

        document.getElementById("unlockAnswer1").value = "";
        document.getElementById("unlockAnswer2").value = "";
        document.getElementById("unlockAnswer3").value = "";
    }

    // Clean up when leaving the backup restoration screen.
    if (
        screenId !== "restoreBackupScreen" &&
        document.getElementById("restoreBackupScreen")
            .classList.contains("active")
    ) {

        // Invalidate any unfinished restoration operation.
        if (backupRestoreInProgress) {

            backupRestoreVersion++;

            // Attempt to abort any active restoration transaction.
            if (activeRestoreTransaction !== null) {

                try {

                    activeRestoreTransaction.abort();

                } catch (error) {

                    // The transaction may have already finished.

                }
            }
        }

        // Clear sensitive restoration input fields.
        document.getElementById("restoreAnswer1").value = "";
        document.getElementById("restoreAnswer2").value = "";
        document.getElementById("restoreAnswer3").value = "";

        // Clear the selected backup file.
        document.getElementById("restoreBackupFile").value = "";
    }

    // Clean up when leaving the vault setup screen.
    if (
        screenId !== "setupScreen" &&
        document.getElementById("setupScreen")
            .classList.contains("active")
    ) {

        // Invalidate any unfinished setup operation.
        if (vaultSetupInProgress) {

            vaultSetupVersion++;

            // Attempt to abort any active setup transaction.
            if (activeSetupTransaction !== null) {

                try {

                    activeSetupTransaction.abort();

                } catch (error) {

                    // The transaction may have already finished.

                }
            }
        }

        // Clear sensitive setup input fields.
        clearAnswerFields();

    }

    // Clear abandoned credential form data.
    if (
        screenId !== "addCredentialScreen" &&
        document.getElementById("addCredentialScreen")
            .classList.contains("active")
    ) {
        clearCredentialForm();
    }

    // Mask revealed passwords when leaving the dashboard.
    if (
        screenId !== "vaultScreen" &&
        document.getElementById("vaultScreen")
            .classList.contains("active")
    ) {
        hideAllRevealedPasswords();
    }

    const screens = document.querySelectorAll(".screen");

    screens.forEach(function (screen) {
        screen.classList.remove("active");
    });

    document.getElementById(screenId).classList.add("active");

    clearAllMessages();
}

document.getElementById("setupVaultButton").addEventListener("click", function () {
    showScreen("setupScreen");
});

document.getElementById("unlockVaultButton").addEventListener("click", function () {
    showScreen("unlockScreen");
});

document.getElementById("restoreBackupButton").addEventListener("click", function () {
    showScreen("restoreBackupScreen");
});

document.getElementById("restoreVaultButton").addEventListener("click", function () {
    handleRestoreBackupSelection();
});

document.getElementById("cancelRestoreButton").addEventListener("click", function () {
    showScreen("welcomeScreen");
});

document.getElementById("backToWelcomeButton").addEventListener("click", function () {
    showScreen("welcomeScreen");
});

document.getElementById("backToWelcomeButton2").addEventListener("click", function () {
    showScreen("welcomeScreen");
});

document.getElementById("addNewCredentialButton").addEventListener("click", function () {
    openAddCredentialScreen();
});

document.getElementById("exportBackupButton").addEventListener("click", function () {
    exportEncryptedVaultBackup();
});

document.getElementById("importBackupButton").addEventListener("click", function () {

    const message = document.getElementById("backupMessage");

    message.style.color = "#d5ad55";

    message.textContent =
        "Backup restoration is only available on a device without an existing vault.";

});

document.getElementById("backupFileInput").addEventListener("change", function (event) {

    // Prevent outdated dashboard file selections from opening restoration.
    event.target.value = "";

});

document.getElementById("credentialSearch").addEventListener("input", function () {
    renderCredentialList();
});

document.getElementById("lockVaultButton").addEventListener("click", function () {
    lockVault();
});

document.getElementById("cancelCredentialButton").addEventListener("click", function () {

    // Prevent navigation from an inactive vault.
    if (activeVaultType !== "genuine") {
        return;
    }

    // Prevent cancellation while saving.
    if (credentialSaveInProgress) {

        document.getElementById(
            "credentialFormMessage"
        ).textContent = "Saving in progress. Please wait.";

        return;
    }

    showScreen("vaultScreen");
});


// Clear temporary messages.
function clearAllMessages() {

    const messageIds = [
        "setupMessage",
        "unlockMessage",
        "restoreBackupMessage",
        "credentialFormMessage",
        "backupMessage"
    ];

    messageIds.forEach(function (id) {

        const message = document.getElementById(id);

        if (message) {
            message.textContent = "";
        }

    });

}

// Clear sensitive credential form data.
function clearCredentialForm() {

    document.getElementById("credentialForm").reset();

    editingCredentialId = null;

    document.querySelector(
        '#credentialForm button[type="submit"]'
    ).textContent = "Save Credential";

    document.getElementById(
        "credentialFormMessage"
    ).textContent = "";

}

// Clear all answer fields.
function clearAnswerFields() {

    const fields = [
        "setupAnswer1",
        "setupAnswer2",
        "setupAnswer3",
        "unlockAnswer1",
        "unlockAnswer2",
        "unlockAnswer3"
    ];

    fields.forEach(function (id) {
        document.getElementById(id).value = "";
    });

}


// ==========================================
// STAGE 4.2: VAULT SESSION MANAGEMENT
// ==========================================

// Temporary session data. Never saved to IndexedDB.
let activeVaultEntries = [];
let activeVaultType = null;
let activeVaultAnswers = [];

let vaultSessionVersion = 0;
let vaultUnlockInProgress = false;
let credentialSaveInProgress = false;
let credentialDeleteInProgress = false;
let backupExportInProgress = false;
let backupRestoreInProgress = false;
let backupRestoreVersion = 0;
let activeRestoreTransaction = null;
let vaultSetupInProgress = false;
let vaultSetupVersion = 0;
let activeSetupTransaction = null;

// Check whether a setup operation is still valid.
function isVaultSetupCurrent(operationVersion) {

    return (
        vaultSetupInProgress &&
        operationVersion === vaultSetupVersion &&
        activeVaultType === null &&
        document.getElementById("setupScreen")
            .classList.contains("active")
    );

}

// Stop expired or cancelled setup operations.
function requireCurrentVaultSetup(operationVersion) {

    if (!isVaultSetupCurrent(operationVersion)) {

        throw new Error("Vault setup has expired.");

    }
}

// Check whether a restoration operation is still valid.
function isBackupRestoreCurrent(operationVersion) {

    return (
        backupRestoreInProgress &&
        operationVersion === backupRestoreVersion &&
        activeVaultType === null &&
        document.getElementById("restoreBackupScreen")
            .classList.contains("active")
    );

}

// Stop expired or cancelled restoration operations.
function requireCurrentBackupRestore(operationVersion) {

    if (!isBackupRestoreCurrent(operationVersion)) {

        throw new Error("Backup restoration has expired.");

    }
}

// Check whether an operation belongs to the current session.
function isVaultSessionCurrent(sessionVersion) {

    return (
        sessionVersion === vaultSessionVersion &&
        (activeVaultType === "genuine" ||
            activeVaultType === "decoy")
    );
}

// Stop operations belonging to an expired vault session.
function requireCurrentVaultSession(sessionVersion) {

    if (!isVaultSessionCurrent(sessionVersion)) {

        throw new Error("Vault session has expired.");

    }
}

let editingCredentialId = null;

// Automatic vault locking.
const AUTO_LOCK_TIME = 5 * 60 * 1000;

let autoLockTimer = null;
let autoLockEnabled = true;
let lastActivityAt = 0;

// Retrieve all genuine encrypted credential records.

function getAllEncryptedRecords(db) {
    return new Promise((resolve, reject) => {
        if (
            !db ||
            !db.objectStoreNames.contains("encryptedRecords")
        ) {
            reject(new Error("Invalid database or object store."));
            return;
        }

        try {
            const transaction = db.transaction(
                "encryptedRecords",
                "readonly"
            );

            const store = transaction.objectStore("encryptedRecords");
            const request = store.getAll();

            request.onsuccess = function () {
                resolve(request.result || []);
            };

            request.onerror = function () {
                reject(
                    request.error ||
                    new Error("Unable to retrieve credentials.")
                );
            };

            transaction.onabort = function () {
                reject(
                    transaction.error ||
                    new Error("Credential retrieval aborted.")
                );
            };
        } catch (error) {
            reject(error);
        }
    });
}




async function exportEncryptedVaultBackup() {

    // Record the session that initiated the backup export.
    const exportSessionVersion = vaultSessionVersion;

    // Prevent overlapping backup and credential operations.
    if (
        backupExportInProgress ||
        credentialSaveInProgress ||
        credentialDeleteInProgress
    ) {
        return;
    }

    let db = null;

    // Activate the backup export operation status.
    backupExportInProgress = true;

    try {

        // Only genuine vault sessions can export backups.
        if (
            activeVaultType !== "genuine" ||
            activeVaultAnswers.length !== 3
        ) {
            throw new Error("Genuine vault session required.");
        }

        // Open the vault database.
        db = await openVaultDatabase();

        // Confirm the original export session is still valid.
        requireCurrentVaultSession(exportSessionVersion);

        // Retrieve vault configuration.
        const config = await getVaultData(
            db,
            "vaultConfig",
            "primary"
        );

        // Confirm the session after retrieving the vault configuration.
        requireCurrentVaultSession(exportSessionVersion);

        if (!config || !config.verification) {
            throw new Error("Vault configuration is unavailable.");
        }

        // Retrieve all encrypted genuine credentials.
        const encryptedRecords = await getAllEncryptedRecords(db);

        // Confirm the session after retrieving encrypted credentials.
        requireCurrentVaultSession(exportSessionVersion);

        // Prepare the backup package.
        const backupData = {
            format: "PersonalCredentialVault-Backup",
            version: 1,
            exportedAt: new Date().toISOString(),
            vaultConfig: config,
            encryptedRecords: encryptedRecords
        };

        // Create authentication manifest.
        backupData.authentication =
            await createBackupAuthenticationManifest(
                backupData,
                activeVaultAnswers
            );

        // Confirm the session after backup authentication.
        requireCurrentVaultSession(exportSessionVersion);

        // Convert backup package into JSON.
        const backupJSON = JSON.stringify(
            backupData,
            null,
            2
        );

        // Create downloadable file.
        const blob = new Blob(
            [backupJSON],
            { type: "application/json" }
        );

        const downloadLink = document.createElement("a");

        const downloadURL = URL.createObjectURL(blob);

        try {

            downloadLink.href = downloadURL;

            downloadLink.download =
                "PersonalCredentialVault-Backup-" +
                new Date().toISOString().slice(0, 10) +
                ".json";

            // Final session validation before initiating the download.
            requireCurrentVaultSession(exportSessionVersion);

            document.body.appendChild(downloadLink);

            downloadLink.click();

        } finally {

            // Always remove the temporary download link.
            downloadLink.remove();

            // Always release the temporary download URL.
            URL.revokeObjectURL(downloadURL);

        }

        // Display notification only for the original active session.
        if (isVaultSessionCurrent(exportSessionVersion)) {

            alert(
                "Encrypted backup download initiated.\n\n" +
                "Please verify that the backup file has been saved."
            );

        }

    } catch (error) {

        // Ignore errors from expired export sessions.
        if (!isVaultSessionCurrent(exportSessionVersion)) {
            return;
        }

        console.error("Vault backup export error:", error);

        alert("Unable to export vault backup. Please try again.");

    } finally {

        // Release the backup export operation status.
        backupExportInProgress = false;

        if (db) {
            db.close();
        }

        // Check inactivity after any blocking notification.
        if (
            isVaultSessionCurrent(exportSessionVersion) &&
            autoLockEnabled &&
            lastActivityAt !== 0 &&
            Date.now() - lastActivityAt >= AUTO_LOCK_TIME
        ) {
            lockVault();
        }
    }
}




function validateVaultBackup(backup) {

    function isValidBase64(value) {
        if (
            typeof value !== "string" ||
            value.length === 0 ||
            value.length % 4 !== 0 ||
            !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
        ) {
            return false;
        }

        try {
            return btoa(atob(value)) === value;
        } catch (error) {
            return false;
        }
    }

    function validateEncryptedData(data) {

        if (
            !data ||
            typeof data !== "object" ||
            Array.isArray(data) ||
            data.version !== 1
        ) {
            throw new Error("Invalid encrypted data.");
        }

        if (
            !isValidBase64(data.salt) ||
            !isValidBase64(data.iv) ||
            !isValidBase64(data.ciphertext)
        ) {
            throw new Error("Invalid encrypted data encoding.");
        }

        if (
            base64ToBytes(data.salt).length !== 16 ||
            base64ToBytes(data.iv).length !== 12 ||
            base64ToBytes(data.ciphertext).length < 16
        ) {
            throw new Error("Invalid encryption parameters.");
        }
    }

    if (!backup || typeof backup !== "object" || Array.isArray(backup)) {
        throw new Error("Invalid backup file.");
    }

    if (
        backup.format !== "PersonalCredentialVault-Backup" ||
        backup.version !== 1
    ) {
        throw new Error("Unsupported backup format or version.");
    }

    if (
        typeof backup.exportedAt !== "string" ||
        !Number.isFinite(Date.parse(backup.exportedAt))
    ) {
        throw new Error("Invalid backup timestamp.");
    }

    if (
        !backup.vaultConfig ||
        typeof backup.vaultConfig !== "object" ||
        Array.isArray(backup.vaultConfig) ||
        backup.vaultConfig.id !== "primary" ||
        backup.vaultConfig.version !== 1 ||
        !backup.vaultConfig.verification
    ) {
        throw new Error("Invalid vault configuration.");
    }

    // Validate encrypted verification data.
    validateEncryptedData(backup.vaultConfig.verification);

    if (!Array.isArray(backup.encryptedRecords)) {
        throw new Error("Invalid credential records.");
    }

    const recordIds = new Set();

    for (const record of backup.encryptedRecords) {

        if (
            !record ||
            typeof record !== "object" ||
            Array.isArray(record) ||
            typeof record.id !== "string" ||
            !record.id.trim()
        ) {
            throw new Error("Invalid credential record.");
        }

        if (recordIds.has(record.id)) {
            throw new Error("Duplicate credential record.");
        }

        recordIds.add(record.id);

        if (!record.encryptedData) {
            throw new Error("Missing encrypted credential data.");
        }

        validateEncryptedData(record.encryptedData);
    }


    // Validate backup authentication manifest.
    if (
        !backup.authentication ||
        typeof backup.authentication !== "object" ||
        Array.isArray(backup.authentication) ||
        backup.authentication.version !== 1
    ) {
        throw new Error("Missing or invalid authentication manifest.");
    }

    if (
        !isValidBase64(backup.authentication.salt) ||
        !isValidBase64(backup.authentication.signature)
    ) {
        throw new Error("Invalid authentication encoding.");
    }

    if (
        base64ToBytes(backup.authentication.salt).length !== 16 ||
        base64ToBytes(backup.authentication.signature).length !== 32
    ) {
        throw new Error("Invalid authentication parameters.");
    }


    return true;
}



async function verifyBackupIntegrity(
    backup,
    answers,
    restoreOperationVersion
) {

    // Step 1: Authenticate the complete backup.
    await verifyBackupAuthenticationManifest(
        backup,
        answers
    );

    // Validate after authenticating the backup.
    requireCurrentBackupRestore(restoreOperationVersion);

    // Step 2: Verify the genuine vault marker.
    const isGenuineVault = await verifyVaultAnswers(
        backup.vaultConfig.verification,
        answers
    );

    // Validate after verifying the genuine vault.
    requireCurrentBackupRestore(restoreOperationVersion);

    if (!isGenuineVault) {
        throw new Error("Backup verification failed.");
    }

    // Step 3: Decrypt and verify every credential.
    for (const record of backup.encryptedRecords) {

        let credential = null;

        try {

            // Validate before decrypting each credential.
            requireCurrentBackupRestore(restoreOperationVersion);

            credential = await decryptCredential(
                record.encryptedData,
                answers
            );

            // Validate after decrypting each credential.
            requireCurrentBackupRestore(restoreOperationVersion);

            // Check decrypted credential structure.
            if (
                !credential ||
                typeof credential !== "object" ||
                Array.isArray(credential) ||
                typeof credential.title !== "string" ||
                typeof credential.username !== "string" ||
                typeof credential.password !== "string" ||
                typeof credential.notes !== "string"
            ) {
                throw new Error("Invalid credential data.");
            }

        } finally {

            // Clear temporary decrypted credential references.
            if (
                credential &&
                typeof credential === "object" &&
                !Array.isArray(credential)
            ) {
                credential.title = "";
                credential.username = "";
                credential.password = "";
                credential.notes = "";
            }

            credential = null;

        }
    }

    return true;
}



async function readAndValidateVaultBackup(file) {

    // Check that a file was selected.
    if (!file || file.size === 0) {
        throw new Error("No valid backup file selected.");
    }

    // Check file size (maximum 10 MB).
    if (file.size > 10 * 1024 * 1024) {
        throw new Error("Backup file is too large.");
    }

    // Read the file as text.
    const fileText = await file.text();

    // Convert JSON text into an object.
    let backup;

    try {
        backup = JSON.parse(fileText);
    } catch (error) {
        throw new Error("Backup file is not valid JSON.");
    }

    // Validate backup structure.
    validateVaultBackup(backup);

    return backup;
}




async function handleBackupFileSelection(event) {

    const fileInput = event.target;
    const file = fileInput.files[0];

    if (!file) {
        return;
    }

    // Clear the dashboard file selection.
    fileInput.value = "";

    // Open the dedicated restore screen.
    showScreen("restoreBackupScreen");

    const restoreFileInput =
        document.getElementById("restoreBackupFile");

    const message =
        document.getElementById("restoreBackupMessage");

    // Transfer the selected file to the restore screen.
    const dataTransfer = new DataTransfer();

    dataTransfer.items.add(file);

    restoreFileInput.files = dataTransfer.files;

    message.style.color = "#d5ad55";

    message.textContent =
        "Backup selected. Enter your original three secret answers to continue.";
}






async function restoreEncryptedVaultBackup(
    file,
    messageElement,
    answers,
    restoreOperationVersion
) {

    let db = null;

    const message =
        messageElement ||
        document.getElementById("backupMessage");

    if (
        !Array.isArray(answers) ||
        answers.length !== 3 ||
        answers.some(
            answer => typeof answer !== "string" || !answer.trim()
        )
    ) {
        message.textContent =
            "Unable to verify or restore this backup. Please check your answers and backup file.";
        return false;
    }

    try {

        message.style.color = "#d5ad55";
        message.textContent = "Checking backup file...";

        // Read and validate the backup.
        const backup = await readAndValidateVaultBackup(file);

        // Confirm the restoration operation is still valid.
        requireCurrentBackupRestore(restoreOperationVersion);

        // Verify the original three secret answers
        // and decrypt every credential before restoration.
        message.textContent = "Verifying encrypted backup...";

        await verifyBackupIntegrity(
            backup,
            answers,
            restoreOperationVersion
        );

        // Confirm the operation after backup authentication.
        requireCurrentBackupRestore(restoreOperationVersion);

        // Only open the database after integrity verification.
        db = await openVaultDatabase();

        // Confirm the restoration operation after database opening.
        requireCurrentBackupRestore(restoreOperationVersion);

        // Check whether a vault already exists.
        const existingConfig = await getVaultData(
            db,
            "vaultConfig",
            "primary"
        );

        // Validate after retrieving the existing configuration.
        requireCurrentBackupRestore(restoreOperationVersion);

        const existingDecoy = await getVaultData(
            db,
            "decoyRecords",
            "primary"
        );

        // Validate after retrieving existing decoy data.
        requireCurrentBackupRestore(restoreOperationVersion);

        const existingCredentials = await getAllEncryptedRecords(db);

        // Validate after retrieving existing encrypted credentials.
        requireCurrentBackupRestore(restoreOperationVersion);

        if (
            existingConfig ||
            existingDecoy ||
            existingCredentials.length > 0
        ) {
            throw new Error(
                "A vault already exists on this device."
            );
        }
        // Generate fresh fictional decoy credentials.
        const decoyEntries = generateDecoyCredentials();

        // Validate before initiating database restoration.
        requireCurrentBackupRestore(restoreOperationVersion);

        // Restore all vault data in one transaction.
        await restoreVaultDatabase(
            db,
            backup,
            decoyEntries,
            restoreOperationVersion
        );

        // Validate after database restoration.
        requireCurrentBackupRestore(restoreOperationVersion);

        message.style.color = "#70d69b";
        message.textContent =
            "Vault backup restored successfully. You can now unlock your vault.";

        return true;

    } catch (error) {

        // Ignore errors from expired restoration operations.
        if (!isBackupRestoreCurrent(restoreOperationVersion)) {
            return false;
        }

        console.error("Vault restoration error:", error);

        message.style.color = "#ff7777";

        if (
            error.message ===
            "A vault already exists on this device."
        ) {
            message.textContent =
                "A vault already exists on this device. Restoration was not performed.";
        } else {
            message.textContent =
                "Unable to verify or restore this backup. Please check your answers and backup file.";
        }

        return false;

    } finally {

        if (db) {
            db.close();
        }

    }
}

async function handleRestoreBackupSelection() {

    // Prevent overlapping setup, unlock and restoration operations.
    if (
        backupRestoreInProgress ||
        vaultSetupInProgress ||
        vaultUnlockInProgress ||
        activeVaultType !== null
    ) {
        return;
    }

    const fileInput = document.getElementById("restoreBackupFile");
    const message = document.getElementById("restoreBackupMessage");

    const answer1 = document.getElementById("restoreAnswer1");
    const answer2 = document.getElementById("restoreAnswer2");
    const answer3 = document.getElementById("restoreAnswer3");

    const answers = [
        answer1.value,
        answer2.value,
        answer3.value
    ];

    const clearRestoreAnswers = function (clearInputs = true) {

        if (clearInputs) {
            answer1.value = "";
            answer2.value = "";
            answer3.value = "";
        }

        // Best-effort clearing of temporary answer references.
        answers.fill("");
        answers.length = 0;

    };

    const file = fileInput.files[0];

    message.textContent = "";
    message.style.color = "#d5ad55";

    if (!file) {
        message.style.color = "#ff7777";
        message.textContent = "Please select a backup file.";
        clearRestoreAnswers();
        return;
    }

    if (answers.some(answer => !answer.trim())) {
        message.style.color = "#ff7777";
        message.textContent = "Please enter all three secret answers.";
        clearRestoreAnswers();
        return;
    }

    // Activate the restoration operation status.
    backupRestoreInProgress = true;

    // Record the version of this restoration operation.
    const restoreOperationVersion = ++backupRestoreVersion;

    try {

        message.textContent = "Checking backup file...";

        // Validate the backup.
        const backup = await readAndValidateVaultBackup(file);

        // Confirm the restoration operation is still valid.
        requireCurrentBackupRestore(restoreOperationVersion);

        const recordCount = backup.encryptedRecords.length;

        // Confirm restoration.
        const confirmed = confirm(
            "This backup contains " +
            recordCount +
            " encrypted credential record(s).\n\n" +
            "Your three secret answers will be used to verify the backup.\n\n" +
            "Restoring will create a vault on this device.\n\n" +
            "Continue?"
        );

        // Confirm the operation is still valid after confirmation.
        requireCurrentBackupRestore(restoreOperationVersion);

        if (!confirmed) {
            message.textContent = "Restoration cancelled.";
            return;
        }

        // Verify and restore the backup.
        const restored = await restoreEncryptedVaultBackup(
            file,
            message,
            answers,
            restoreOperationVersion
        );

        // Validate the operation after restoration.
        requireCurrentBackupRestore(restoreOperationVersion);

        if (!restored) {
            return;
        }

        // Return immediately without delayed navigation.
        fileInput.value = "";
        message.textContent = "";

        showScreen("welcomeScreen");

    } catch (error) {

        // Ignore errors from expired restoration operations.
        if (!isBackupRestoreCurrent(restoreOperationVersion)) {
            return;
        }

        console.error("Restore screen error:", error);

        message.style.color = "#ff7777";
        message.textContent =
            "Unable to verify or restore this backup. Please check your answers and backup file.";

    } finally {

        // Clear input fields only for the current restoration operation.
        clearRestoreAnswers(
            isBackupRestoreCurrent(restoreOperationVersion)
        );

        // Release the restoration operation status.
        backupRestoreInProgress = false;

    }
}

// Clipboard security settings.
const CLIPBOARD_CLEAR_TIME = 30 * 1000;
const CLIPBOARD_RETRY_LIMIT = 2 * 60 * 1000;

const CLIPBOARD_FOCUS_STABILIZATION_TIME = 10 * 1000;
const CLIPBOARD_VERIFICATION_INTERVAL = 5 * 1000;

let clipboardClearTimer = null;
let clipboardCopyVersion = 0;
let pendingClipboardPassword = null;
let clipboardLockVersion = 0;
let clipboardFocusVersion = 0;
let clipboardMatchVerification = null;

let clipboardFocusedSince = (
    document.visibilityState === "visible" &&
    document.hasFocus()
) ? performance.now() : null;
let clipboardCopyInProgress = false;
let clipboardClearInProgress = false;

async function getClipboardPermissionStatus() {

    try {

        if (
            !navigator.clipboard ||
            !navigator.permissions
        ) {
            return "unsupported";
        }

        const permission = await navigator.permissions.query({
            name: "clipboard-read"
        });

        return permission.state;

    } catch (error) {

        return "unsupported";

    }
}

async function updateClipboardProtectionStatus() {

    const status = document.getElementById(
        "clipboardProtectionStatus"
    );

    const button = document.getElementById(
        "enableClipboardProtectionButton"
    );

    if (!status || !button) {
        return;
    }

    const permission = await getClipboardPermissionStatus();

    button.hidden = true;

    if (permission === "granted") {

        status.style.color = "#70d69b";
        status.textContent = "Permission granted";

    } else if (permission === "prompt") {

        status.style.color = "#d5ad55";
        status.textContent = "Permission not granted";
        button.hidden = false;

    } else if (permission === "denied") {

        status.style.color = "#ff7777";
        status.textContent = "Blocked by browser settings";

    } else {

        status.style.color = "#aaaaaa";
        status.textContent = "Clipboard protection unavailable";

    }
}

async function requestClipboardProtection() {

    const button = document.getElementById(
        "enableClipboardProtectionButton"
    );

    if (
        !button ||
        button.disabled ||
        (activeVaultType !== "genuine" &&
            activeVaultType !== "decoy")
    ) {
        return;
    }

    button.disabled = true;

    try {

        // Request clipboard-reading permission.
        // Do not retain or display the clipboard contents.
        await navigator.clipboard.readText();

    } catch (error) {

        // Permission may be declined or restricted.
        // Normal vault functionality remains available.

    } finally {

        button.disabled = false;

        await updateClipboardProtectionStatus();

    }
}

document.getElementById(
    "enableClipboardProtectionButton"
).addEventListener(
    "click",
    requestClipboardProtection
);

// Display temporary clipboard diagnostic information.
function updateClipboardRetryDiagnostic(status) {

    const diagnostic = document.getElementById(
        "clipboardRetryDiagnostic"
    );

    if (diagnostic) {

        diagnostic.textContent =
            "Clipboard diagnostic: " + status;

    }

}

// Verify continuous and stable application focus.
function isClipboardFocusStable(focusVersion) {

    updateClipboardFocusState();

    return (
        clipboardFocusVersion === focusVersion &&
        clipboardFocusedSince !== null &&
        document.visibilityState === "visible" &&
        document.hasFocus() &&
        performance.now() - clipboardFocusedSince >=
        CLIPBOARD_FOCUS_STABILIZATION_TIME
    );

}

async function clearCopiedPassword(
    value,
    copyVersion,
    lockClearFocusVersion = null
) {

    // Prevent overlapping clipboard clearing operations.
    if (clipboardClearInProgress) {
        return "retry";
    }

    clipboardClearInProgress = true;

    updateClipboardFocusState();

    const focusVersion = clipboardFocusVersion;
    const lockVersion = clipboardLockVersion;

    const previousMatch = clipboardMatchVerification;

    clipboardMatchVerification = null;

    try {

        // Wait for continuous focus before reading the clipboard.
        if (!isClipboardFocusStable(focusVersion)) {

            updateClipboardRetryDiagnostic(
                "Waiting for stable focus"
            );

            return "retry";

        }

        // Ignore outdated copy operations.
        if (copyVersion !== clipboardCopyVersion) {
            updateClipboardRetryDiagnostic("Outdated copy");
            return "finished";
        }

        // Only access the clipboard while the app is active.
        if (
            document.visibilityState !== "visible" ||
            !document.hasFocus()
        ) {
            updateClipboardRetryDiagnostic("Waiting for focus");
            return "retry";
        }

        // Avoid requesting new clipboard permissions.
        const permission = await navigator.permissions.query({
            name: "clipboard-read"
        });

        if (permission.state !== "granted") {
            updateClipboardRetryDiagnostic("Permission unavailable");
            return "retry";
        }

        if (
            document.visibilityState !== "visible" ||
            !document.hasFocus()
        ) {
            updateClipboardRetryDiagnostic("Waiting for focus");
            return "retry";
        }

        // Recheck operation validity before reading.
        if (
            copyVersion !== clipboardCopyVersion ||
            lockVersion !== clipboardLockVersion
        ) {
            return "finished";
        }

        if (!isClipboardFocusStable(focusVersion)) {

            updateClipboardRetryDiagnostic(
                "Focus interrupted - retry required"
            );

            return "retry";

        }

        updateClipboardRetryDiagnostic("Reading clipboard");

        const currentValue = await navigator.clipboard.readText();

        // Reject outdated or interrupted clipboard operations.
        if (
            copyVersion !== clipboardCopyVersion ||
            lockVersion !== clipboardLockVersion
        ) {
            updateClipboardRetryDiagnostic("Operation invalidated");
            return "finished";
        }

        // Reject readings obtained during a focus interruption.
        if (!isClipboardFocusStable(focusVersion)) {

            updateClipboardRetryDiagnostic(
                "Focus interrupted - retry required"
            );

            return "retry";

        }

        // Preserve unrelated clipboard content.
        if (currentValue !== value) {
            updateClipboardRetryDiagnostic("Content differs - preserved");
            return "finished";
        }

        // Handle immediate clipboard verification during locking.
        if (lockClearFocusVersion !== null) {

            if (
                lockClearFocusVersion !== focusVersion ||
                copyVersion !== clipboardCopyVersion ||
                lockVersion !== clipboardLockVersion ||
                !isClipboardFocusStable(focusVersion)
            ) {

                updateClipboardRetryDiagnostic(
                    "Lock clearing skipped - safety check"
                );

                return "finished";

            }

            // Clear the verified password during locking.
            await navigator.clipboard.writeText("");

            updateClipboardRetryDiagnostic(
                "Cleared on lock after match"
            );

            return "finished";

        }

        // Verify that the pending clipboard operation is still valid.
        const pending = pendingClipboardPassword;

        if (
            pending === null ||
            pending.copyVersion !== copyVersion ||
            Date.now() >= pending.retryUntil
        ) {
            return "finished";
        }

        const now = performance.now();

        // Require two matching readings during the same focus period.
        if (
            previousMatch === null ||
            previousMatch.copyVersion !== copyVersion ||
            previousMatch.focusVersion !== focusVersion ||
            previousMatch.lockVersion !== lockVersion
        ) {

            clipboardMatchVerification = {
                copyVersion: copyVersion,
                focusVersion: focusVersion,
                lockVersion: lockVersion,
                matchedAt: now
            };

            updateClipboardRetryDiagnostic(
                "First match - awaiting verification"
            );

            return "retry";

        }

        // Enforce the minimum verification interval.
        if (
            now - previousMatch.matchedAt <
            CLIPBOARD_VERIFICATION_INTERVAL
        ) {

            clipboardMatchVerification = previousMatch;

            return "retry";

        }

        // Clear only after two matching clipboard readings.
        await navigator.clipboard.writeText("");

        updateClipboardRetryDiagnostic(
            "Cleared after double verification"
        );

        return "finished";

    } catch (error) {

        updateClipboardRetryDiagnostic("Access failed");

        return "retry";

    } finally {

        clipboardClearInProgress = false;

    }
}

async function clearPendingClipboardPassword(force = false) {

    // Cancel the existing clipboard timer.
    if (clipboardClearTimer !== null) {
        clearTimeout(clipboardClearTimer);
        clipboardClearTimer = null;
    }

    const pending = pendingClipboardPassword;

    if (pending === null) {
        return;
    }

    const now = Date.now();

    // Release expired clipboard references.
    if (now >= pending.retryUntil) {

        updateClipboardRetryDiagnostic("Retry expired");

        pendingClipboardPassword = null;
        return;
    }

    // Allow immediate lock clearing only during uninterrupted focus.
    if (force) {

        pendingClipboardPassword = null;
        clipboardMatchVerification = null;

        if (
            !clipboardCopyInProgress &&
            !clipboardClearInProgress &&
            pending.focusVersion !== null &&
            isClipboardFocusStable(pending.focusVersion)
        ) {

            await clearCopiedPassword(
                pending.value,
                pending.copyVersion,
                pending.focusVersion
            );

        } else {

            updateClipboardRetryDiagnostic(
                "Lock clearing skipped - safety check"
            );

        }

        return;
    }

    // Preserve the original 30-second clearing deadline.
    if (now < pending.clearAt) {

        clipboardClearTimer = setTimeout(
            clearPendingClipboardPassword,
            pending.clearAt - now
        );

        return;
    }

    // Schedule final reference cleanup at the retry deadline.
    clipboardClearTimer = setTimeout(
        clearPendingClipboardPassword,
        Math.min(5000, pending.retryUntil - now)
    );

    // Avoid overlapping clipboard operations.
    if (
        clipboardCopyInProgress ||
        clipboardClearInProgress
    ) {
        return;
    }

    const result = await clearCopiedPassword(
        pending.value,
        pending.copyVersion
    );

    // Do not modify a newer or invalidated clipboard reference.
    if (pendingClipboardPassword !== pending) {
        return;
    }

    // Release the reference when finished or expired.
    if (
        result === "finished" ||
        Date.now() >= pending.retryUntil
    ) {

        pendingClipboardPassword = null;

        if (clipboardClearTimer !== null) {
            clearTimeout(clipboardClearTimer);
            clipboardClearTimer = null;
        }
    }
}

// Copy credential information to the clipboard.
async function copyCredentialValue(value, button, isPassword = false) {

    // Prevent overlapping clipboard copy operations.
    if (
        clipboardCopyInProgress ||
        clipboardClearInProgress ||
        (activeVaultType !== "genuine" &&
            activeVaultType !== "decoy")
    ) {
        return;
    }

    clipboardCopyInProgress = true;

    // Record the current vault lock version.
    const lockVersion = clipboardLockVersion;

    try {

        // Record the focus period in which copying begins.
        updateClipboardFocusState();

        const copyFocusVersion =
            clipboardFocusedSince === null
                ? null
                : clipboardFocusVersion;

        await navigator.clipboard.writeText(value);

        clipboardMatchVerification = null;

        // Identify the successful clipboard copy operation.
        const copyVersion = ++clipboardCopyVersion;

        // Cancel any previous clipboard clearing timer.
        if (clipboardClearTimer !== null) {
            clearTimeout(clipboardClearTimer);
            clipboardClearTimer = null;
        }

        // Release the previous clipboard password reference.
        pendingClipboardPassword = null;

        // Check whether the vault was locked during copying.
        if (lockVersion !== clipboardLockVersion) {

            if (
                isPassword &&
                copyVersion === clipboardCopyVersion &&
                copyFocusVersion !== null &&
                isClipboardFocusStable(copyFocusVersion)
            ) {

                await clearCopiedPassword(
                    value,
                    copyVersion,
                    copyFocusVersion
                );

            } else {

                updateClipboardRetryDiagnostic(
                    "Late copy - clearing skipped"
                );

            }

            return;
        }

        // Schedule automatic clearing for copied passwords.
        if (
            isPassword &&
            copyVersion === clipboardCopyVersion
        ) {
            updateClipboardRetryDiagnostic("Password copied - timer started");

            const copiedAt = Date.now();

            pendingClipboardPassword = {
                value: value,
                copyVersion: copyVersion,
                focusVersion: copyFocusVersion,
                clearAt: copiedAt + CLIPBOARD_CLEAR_TIME,
                retryUntil: copiedAt + CLIPBOARD_RETRY_LIMIT
            };

            clipboardClearTimer = setTimeout(
                clearPendingClipboardPassword,
                CLIPBOARD_CLEAR_TIME
            );
        }

        const originalText = button.textContent;
        button.textContent = "Copied!";

        setTimeout(function () {
            button.textContent = originalText;
        }, 1500);

    } catch (error) {

        button.textContent = "Copy failed";

        console.error("Clipboard error:", error);

    } finally {

        clipboardCopyInProgress = false;

        // Complete any deferred clipboard clearing.
        if (
            pendingClipboardPassword !== null &&
            (
                clipboardClearTimer === null ||
                Date.now() >= pendingClipboardPassword.clearAt
            )
        ) {
            clearPendingClipboardPassword();
        }

    }
}

// Mask all revealed credential passwords.
function hideAllRevealedPasswords() {

    const passwordRows = document.querySelectorAll(
        "#credentialList .credential-password-row"
    );

    passwordRows.forEach(function (row) {

        const passwordDisplay = row.querySelector(
            ".password-display"
        );

        const revealButton = row.querySelector(
            ".password-reveal-button"
        );

        if (passwordDisplay && revealButton) {

            passwordDisplay.textContent = "••••••••••••";

            revealButton.textContent = "Show";

            revealButton.setAttribute(
                "aria-pressed",
                "false"
            );

        }

    });

}

// Mask revealed passwords when the application becomes hidden.
function hidePasswordsOnVisibilityChange() {

    if (document.visibilityState !== "visible") {

        hideAllRevealedPasswords();

    }
}

// Protect revealed passwords during application switching.
document.addEventListener(
    "visibilitychange",
    hidePasswordsOnVisibilityChange
);

window.addEventListener(
    "blur",
    hideAllRevealedPasswords
);

// Render credentials into the dashboard.
function renderCredentialList() {

    const list = document.getElementById("credentialList");
    const count = document.getElementById("vaultCount");
    const search = document.getElementById("credentialSearch");

    const searchTerm = search.value.trim().toLowerCase();

    list.innerHTML = "";

    const filteredEntries = activeVaultEntries.filter(entry => {
        return (
            (entry.title || "").toLowerCase().includes(searchTerm) ||
            (entry.username || "").toLowerCase().includes(searchTerm) ||
            (entry.notes || "").toLowerCase().includes(searchTerm)
        );
    });

    count.textContent =
        activeVaultEntries.length +
        (activeVaultEntries.length === 1
            ? " saved credential"
            : " saved credentials");

    if (filteredEntries.length === 0) {

        const empty = document.createElement("div");
        empty.className = "empty-state";

        const heading = document.createElement("strong");

        heading.textContent =
            activeVaultEntries.length === 0
                ? "Your vault is empty"
                : "No matching credentials";

        empty.appendChild(heading);

        const text = document.createElement("p");

        text.textContent =
            activeVaultEntries.length === 0
                ? "Your saved accounts will appear here."
                : "Try a different search term.";

        empty.appendChild(text);
        list.appendChild(empty);

        return;
    }

    filteredEntries.forEach(entry => {

        const card = document.createElement("div");
        card.className = "credential-card";

        // Account title.
        const title = document.createElement("h3");
        title.textContent = entry.title || "Untitled Account";

        // Username.
        const username = document.createElement("p");
        username.textContent =
            "Username: " + (entry.username || "");

        // Password display.
        const passwordRow = document.createElement("div");
        passwordRow.className = "credential-password-row";

        const passwordLabel = document.createElement("span");
        passwordLabel.textContent = "Password:";

        const passwordDisplay = document.createElement("span");
        passwordDisplay.className = "password-display";
        passwordDisplay.textContent = "••••••••••••";

        // Reveal / hide button.
        const revealButton = document.createElement("button");
        revealButton.type = "button";
        revealButton.className = "secondary password-reveal-button";
        revealButton.textContent = "Show";
        revealButton.setAttribute("aria-pressed", "false");

        revealButton.addEventListener("click", function () {

            const passwordVisible =
                revealButton.getAttribute("aria-pressed") !== "true";

            passwordDisplay.textContent = passwordVisible
                ? entry.password
                : "••••••••••••";

            revealButton.textContent = passwordVisible
                ? "Hide"
                : "Show";

            revealButton.setAttribute(
                "aria-pressed",
                String(passwordVisible)
            );

        });

        passwordRow.appendChild(passwordLabel);
        passwordRow.appendChild(passwordDisplay);
        passwordRow.appendChild(revealButton);

        // Credential action buttons.
        const actions = document.createElement("div");
        actions.className = "credential-actions";

        const copyUsernameButton = document.createElement("button");
        copyUsernameButton.type = "button";
        copyUsernameButton.className = "secondary";
        copyUsernameButton.textContent = "Copy Username";

        copyUsernameButton.addEventListener("click", function () {
            copyCredentialValue(
                entry.username,
                copyUsernameButton
            );
        });

        const copyPasswordButton = document.createElement("button");
        copyPasswordButton.type = "button";
        copyPasswordButton.className = "secondary";
        copyPasswordButton.textContent = "Copy Password";

        copyPasswordButton.addEventListener("click", function () {
            copyCredentialValue(
                entry.password,
                copyPasswordButton,
                true
            );
        });

        actions.appendChild(copyUsernameButton);
        actions.appendChild(copyPasswordButton);


        // Edit and Delete buttons (genuine vault only).
        if (activeVaultType === "genuine") {

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.className = "secondary";
            editButton.textContent = "Edit";

            editButton.addEventListener("click", function () {
                editCredential(entry.id);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "secondary";
            deleteButton.textContent = "Delete";

            deleteButton.addEventListener("click", function () {
                deleteCredential(entry.id);
            });

            actions.appendChild(editButton);
            actions.appendChild(deleteButton);
        }


        // Notes.
        card.appendChild(title);
        card.appendChild(username);
        card.appendChild(passwordRow);

        if (entry.notes) {

            const notes = document.createElement("p");
            notes.textContent = "Notes: " + entry.notes;

            card.appendChild(notes);
        }

        card.appendChild(actions);

        list.appendChild(card);

    });

}


function stopAutoLockTimer() {

    if (autoLockTimer !== null) {
        clearTimeout(autoLockTimer);
        autoLockTimer = null;
    }
}

function lockIfInactive() {

    if (
        !autoLockEnabled ||
        (activeVaultType !== "genuine" &&
            activeVaultType !== "decoy")
    ) {
        stopAutoLockTimer();
        return;
    }

    const elapsed = Date.now() - lastActivityAt;
    const remaining = AUTO_LOCK_TIME - elapsed;

    if (remaining <= 0) {
        lockVault();
        return;
    }

    autoLockTimer = setTimeout(
        lockIfInactive,
        remaining
    );
}

function resetAutoLockTimer() {

    stopAutoLockTimer();

    // Only run the timer while the genuine or decoy vault is open.
    if (
        !autoLockEnabled ||
        (activeVaultType !== "genuine" &&
            activeVaultType !== "decoy")
    ) {
        return;
    }

    // Lock the vault if the inactivity period has already expired.
    if (
        lastActivityAt !== 0 &&
        Date.now() - lastActivityAt >= AUTO_LOCK_TIME
    ) {
        lockVault();
        return;
    }

    lastActivityAt = Date.now();

    autoLockTimer = setTimeout(
        lockIfInactive,
        AUTO_LOCK_TIME
    );
}

function checkAutoLockOnReturn() {

    if (
        document.visibilityState !== "visible" ||
        !autoLockEnabled ||
        (activeVaultType !== "genuine" &&
            activeVaultType !== "decoy") ||
        lastActivityAt === 0
    ) {
        return;
    }

    stopAutoLockTimer();

    lockIfInactive();
}



// Reset inactivity timer when the user interacts with the app.
document.addEventListener("pointerdown", resetAutoLockTimer);
document.addEventListener("keydown", resetAutoLockTimer);
document.addEventListener("touchstart", resetAutoLockTimer);
document.addEventListener("scroll", resetAutoLockTimer);

// Check elapsed inactivity when returning to the app.
document.addEventListener("visibilitychange", checkAutoLockOnReturn);
window.addEventListener("focus", checkAutoLockOnReturn);
window.addEventListener("pageshow", checkAutoLockOnReturn);

// Lock the vault when leaving the current page.
window.addEventListener("pagehide", function () {

    lockVault();

});

// Invalidate clipboard focus state when leaving the app.
function invalidateClipboardFocus() {

    if (clipboardFocusedSince !== null) {

        clipboardFocusVersion++;

        clipboardFocusedSince = null;

        clipboardMatchVerification = null;

    }

}

// Track continuous application focus.
function updateClipboardFocusState() {

    if (
        document.visibilityState === "visible" &&
        document.hasFocus()
    ) {

        if (clipboardFocusedSince === null) {

            clipboardFocusedSince = performance.now();

        }

    } else {

        invalidateClipboardFocus();

    }

}

// Monitor application focus and visibility.
window.addEventListener(
    "blur",
    invalidateClipboardFocus
);

window.addEventListener(
    "focus",
    updateClipboardFocusState
);

document.addEventListener(
    "visibilitychange",
    updateClipboardFocusState
);

// Refresh clipboard protection when returning to the app.
function refreshClipboardProtectionOnReturn() {

    if (
        document.visibilityState === "visible" &&
        (activeVaultType === "genuine" ||
            activeVaultType === "decoy")
    ) {

        updateClipboardProtectionStatus();

        // Retry pending clipboard clearing when focused.
        if (
            document.hasFocus() &&
            pendingClipboardPassword !== null
        ) {
            clearPendingClipboardPassword();
        }

    }
}

document.addEventListener(
    "visibilitychange",
    refreshClipboardProtectionOnReturn
);

window.addEventListener(
    "focus",
    refreshClipboardProtectionOnReturn
);


// Lock the vault and clear temporary session data.

function lockVault() {

    // Invalidate unfinished operations from the previous session.
    vaultSessionVersion++;

    stopAutoLockTimer();

    lastActivityAt = 0;

    // Invalidate clipboard operations from the previous session.
    clipboardLockVersion++;
    clipboardMatchVerification = null;

    // Attempt immediate clearing without retaining retry data.
    clearPendingClipboardPassword(true);

    // Clear sensitive credential fields (best effort).
    for (const entry of activeVaultEntries) {
        entry.title = "";
        entry.username = "";
        entry.password = "";
        entry.notes = "";
    }

    // Release decrypted credential references.
    activeVaultEntries.length = 0;
    activeVaultEntries = [];

    // Reset vault session type.
    activeVaultType = null;

    // Clear temporary secret answers (best effort).
    activeVaultAnswers.fill("");
    activeVaultAnswers.length = 0;
    activeVaultAnswers = [];

    // Reset editing state.
    editingCredentialId = null;

    // Clear sensitive credential form data.
    clearCredentialForm();

    // Clear dashboard search and credential display.
    document.getElementById("credentialSearch").value = "";

    document.getElementById("credentialList").innerHTML = "";

    document.getElementById("vaultCount").textContent =
        "0 saved credentials";

    // Clear secret answer input fields.
    clearAnswerFields();

    // Return to welcome screen.
    showScreen("welcomeScreen");
}


// Prevent adding credentials while the decoy vault is displayed.

function openAddCredentialScreen() {
    // Prevent opening another form during credential operations.
    if (
        credentialSaveInProgress ||
        credentialDeleteInProgress ||
        backupExportInProgress
    ) {
        return;
    }

    if (activeVaultType !== "genuine") {
        document.getElementById("unlockMessage").textContent = "";

        alert("This vault session is read-only.");

        return;
    }

    // Start in Add mode with a clean form.
    clearCredentialForm();

    showScreen("addCredentialScreen");
}


function editCredential(credentialId) {
    // Prevent editing during credential or backup operations.
    if (
        credentialSaveInProgress ||
        credentialDeleteInProgress ||
        backupExportInProgress
    ) {
        return;
    }

    // Only genuine vault sessions can edit credentials.
    if (activeVaultType !== "genuine") {
        alert("This vault session is read-only.");
        return;
    }

    // Find the selected credential.
    const entry = activeVaultEntries.find(
        item => item.id === credentialId
    );

    if (!entry) {
        alert("Credential not found.");
        return;
    }

    // Remember which credential is being edited.
    editingCredentialId = entry.id;

    // Fill the form with existing information.
    document.getElementById("credentialTitle").value =
        entry.title || "";

    document.getElementById("credentialUsername").value =
        entry.username || "";

    document.getElementById("credentialPassword").value =
        entry.password || "";

    document.getElementById("credentialNotes").value =
        entry.notes || "";

    document.getElementById(
        "credentialFormMessage"
    ).textContent = "";

    // Change the submit button.
    document.querySelector(
        '#credentialForm button[type="submit"]'
    ).textContent = "Update Credential";

    // Open the form.
    showScreen("addCredentialScreen");
}


async function deleteCredential(credentialId) {

    // Record the session that initiated this deletion.
    const deleteSessionVersion = vaultSessionVersion;

    // Only genuine vault sessions can delete credentials.
    if (activeVaultType !== "genuine") {
        alert("This vault session is read-only.");
        return;
    }

    // Prevent overlapping credential operations.
    if (
        credentialDeleteInProgress ||
        credentialSaveInProgress ||
        backupExportInProgress
    ) {
        return;
    }

    const entry = activeVaultEntries.find(
        item => item.id === credentialId
    );

    if (!entry) {
        alert("Credential not found.");
        return;
    }

    // Ask for confirmation.
    const confirmed = confirm(
        'Delete "' + entry.title + '" permanently?'
    );

    // Ensure the original session is still active.
    if (!isVaultSessionCurrent(deleteSessionVersion)) {
        return;
    }

    // Check inactivity in case the confirmation delayed auto-lock.
    if (
        autoLockEnabled &&
        lastActivityAt !== 0 &&
        Date.now() - lastActivityAt >= AUTO_LOCK_TIME
    ) {
        lockVault();
        return;
    }

    if (!confirmed) {
        return;
    }

    let db = null;

    // Activate the deletion operation status.
    credentialDeleteInProgress = true;

    try {

        db = await openVaultDatabase();

        // Confirm the original vault session is still valid.
        requireCurrentVaultSession(deleteSessionVersion);

        // Delete the encrypted record from IndexedDB.
        await deleteEncryptedRecord(db, credentialId);

        // Prevent an expired deletion from modifying the active session.
        requireCurrentVaultSession(deleteSessionVersion);

        // Clear sensitive fields from the deleted credential.
        entry.title = "";
        entry.username = "";
        entry.password = "";
        entry.notes = "";

        // Remove it from the current session.
        activeVaultEntries = activeVaultEntries.filter(
            item => item.id !== credentialId
        );

        // Refresh the dashboard.
        renderCredentialList();

    } catch (error) {

        // Ignore errors from expired vault sessions.
        if (!isVaultSessionCurrent(deleteSessionVersion)) {
            return;
        }

        console.error("Credential deletion error:", error);

        alert("Unable to delete this credential. Please try again.");

    } finally {

        // Release the deletion operation status.
        credentialDeleteInProgress = false;

        if (db) {
            db.close();
        }
    }
}


// ==========================================
// STAGE 4.1: REAL VAULT SETUP
// ==========================================

document.getElementById("setupForm").addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        // Prevent overlapping setup and restoration operations.
        if (
            vaultSetupInProgress ||
            backupRestoreInProgress ||
            vaultUnlockInProgress ||
            activeVaultType !== null
        ) {
            return;
        }

        vaultSetupInProgress = true;

        // Record the version of this setup operation.
        const setupOperationVersion = ++vaultSetupVersion;

        const message = document.getElementById("setupMessage");

        const answers = [
            document.getElementById("setupAnswer1").value,
            document.getElementById("setupAnswer2").value,
            document.getElementById("setupAnswer3").value
        ];

        let db = null;


        message.style.color = "#d5ad55";
        message.textContent = "Creating your secure vault...";

        try {

            // 1. Validate all three answers.
            if (answers.some(answer => !answer.trim())) {
                throw new Error("Please enter all three answers.");
            }

            // 2. Normalize answers for duplicate checking.
            const normalizedAnswers = answers.map(
                answer => answer.trim().normalize("NFC")
            );

            const uniqueAnswerCount =
                new Set(normalizedAnswers).size;

            // Clear temporary normalized answer references.
            normalizedAnswers.fill("");
            normalizedAnswers.length = 0;

            if (uniqueAnswerCount !== 3) {
                throw new Error(
                    "Please use three different answers."
                );
            }

            // 3. Open the IndexedDB database.
            db = await openVaultDatabase();

            // Confirm the setup operation is still valid.
            requireCurrentVaultSetup(setupOperationVersion);

            // 4. Check whether a genuine vault already exists.
            const existingConfig = await getVaultData(
                db,
                "vaultConfig",
                "primary"
            );

            // Validate after retrieving the configuration.
            requireCurrentVaultSetup(setupOperationVersion);

            const existingDecoy = await getVaultData(
                db,
                "decoyRecords",
                "primary"
            );

            // Validate after retrieving decoy data.
            requireCurrentVaultSetup(setupOperationVersion);

            if (existingConfig || existingDecoy) {
                throw new Error(
                    "A vault already exists. New setup is not allowed."
                );
            }

            // 5. Create an encrypted verification marker.
            const verification = await createVaultVerification(
                answers
            );

            // Validate the setup operation after encryption.
            requireCurrentVaultSetup(setupOperationVersion);

            // 6. Prepare the genuine vault configuration.
            const vaultConfig = {
                id: "primary",
                version: 1,
                verification: verification,
                createdAt: new Date().toISOString()
            };

            // 7. Generate fictional decoy credentials.
            const decoyEntries = generateDecoyCredentials();

            const decoyRecord = {
                id: "primary",
                entries: decoyEntries
            };
            // 8. Validate before initiating vault creation.
            requireCurrentVaultSetup(setupOperationVersion);

            // 9. Save configuration and decoy data atomically.
            await createVaultDatabase(
                db,
                vaultConfig,
                decoyRecord,
                setupOperationVersion
            );

            // Validate after the database transaction.
            requireCurrentVaultSetup(setupOperationVersion);

            // 10. Complete setup without delayed navigation.
            if (
                document.getElementById("setupScreen")
                    .classList.contains("active")
            ) {

                clearAnswerFields();

                showScreen("welcomeScreen");

            }

        } catch (error) {

            // Ignore errors from expired setup operations.
            if (!isVaultSetupCurrent(setupOperationVersion)) {
                return;
            }

            message.style.color = "#ff7777";
            message.textContent = error.message;

            console.error("Vault setup error:", error);

        } finally {

            // Close the database connection.
            if (db) {
                db.close();
            }


            // Clear input fields only for the current setup operation.
            if (isVaultSetupCurrent(setupOperationVersion)) {
                clearAnswerFields();
            }

            // Best-effort clearing of answer references.
            answers.fill("");
            answers.length = 0;

            // Release the vault setup operation status.
            vaultSetupInProgress = false;
        }

    }
);




// ==========================================
// STAGE 4.2: REAL VAULT UNLOCK
// ==========================================

document.getElementById("unlockForm").addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        // Prevent overlapping unlock, setup and restoration operations.
        if (
            vaultUnlockInProgress ||
            vaultSetupInProgress ||
            backupRestoreInProgress ||
            activeVaultType !== null
        ) {
            return;
        }

        vaultUnlockInProgress = true;

        // Assign a unique version to this unlock attempt.
        const unlockVersion = ++vaultSessionVersion;

        const message = document.getElementById("unlockMessage");

        const answers = [
            document.getElementById("unlockAnswer1").value,
            document.getElementById("unlockAnswer2").value,
            document.getElementById("unlockAnswer3").value
        ];

        let db = null;

        message.style.color = "#d5ad55";
        message.textContent = "Opening vault...";

        try {

            // 1. Validate answers.
            if (answers.some(answer => !answer.trim())) {
                throw new Error("Please enter all three answers.");
            }

            // 2. Open the local database.
            db = await openVaultDatabase();

            // 3. Retrieve the genuine vault configuration.
            const config = await getVaultData(
                db,
                "vaultConfig",
                "primary"
            );

            if (!config || !config.verification) {
                throw new Error(
                    "No vault has been initialized on this device."
                );
            }

            // 4. Retrieve the decoy data separately.
            const decoyRecord = await getVaultData(
                db,
                "decoyRecords",
                "primary"
            );

            if (
                !decoyRecord ||
                !Array.isArray(decoyRecord.entries)
            ) {
                throw new Error("Vault data is unavailable.");
            }

            // 5. Determine which vault to display.
            let genuineVaultOpened = false;

            try {
                genuineVaultOpened = await verifyVaultAnswers(
                    config.verification,
                    answers
                );
            } catch (verificationError) {
                genuineVaultOpened = false;
            }

            // Stop if the unlock attempt is no longer valid.
            if (unlockVersion !== vaultSessionVersion) {
                return;
            }

            // 6. Correct answers: decrypt genuine credentials.
            if (genuineVaultOpened) {

                const encryptedRecords =
                    await getAllEncryptedRecords(db);

                // Stop if the unlock attempt has expired.
                if (unlockVersion !== vaultSessionVersion) {
                    return;
                }

                const genuineEntries = [];

                for (const record of encryptedRecords) {

                    if (!record || !record.encryptedData) {
                        throw new Error("Unable to open vault data.");
                    }

                    try {
                        const credential = await decryptCredential(
                            record.encryptedData,
                            answers
                        );

                        // Stop if the unlock attempt has expired during decryption.
                        if (unlockVersion !== vaultSessionVersion) {

                            credential.title = "";
                            credential.username = "";
                            credential.password = "";
                            credential.notes = "";

                            // Clear any credentials already decrypted.
                            for (const entry of genuineEntries) {
                                entry.title = "";
                                entry.username = "";
                                entry.password = "";
                                entry.notes = "";
                            }

                            genuineEntries.length = 0;

                            return;
                        }


                        genuineEntries.push({
                            id: record.id,
                            title: credential.title || "",
                            username: credential.username || "",
                            password: credential.password || "",
                            notes: credential.notes || "",
                            createdAt: credential.createdAt || null,
                            updatedAt: credential.updatedAt || null
                        });



                    } catch (recordError) {

                        console.error(
                            "A credential could not be decrypted.",
                            recordError
                        );

                        // Do not silently open an incomplete genuine vault.
                        throw new Error(
                            "Unable to open the vault data. Please check your backup or try again."
                        );
                    }

                }

                // Final validation before activating the genuine vault.
                if (unlockVersion !== vaultSessionVersion) {

                    for (const entry of genuineEntries) {
                        entry.title = "";
                        entry.username = "";
                        entry.password = "";
                        entry.notes = "";
                    }

                    genuineEntries.length = 0;

                    return;
                }

                activeVaultEntries = genuineEntries;
                activeVaultType = "genuine";
                activeVaultAnswers = [...answers];

            } else {

                // Final validation before activating the decoy vault.
                if (unlockVersion !== vaultSessionVersion) {
                    return;
                }

                // 7. Other answers: display fictional decoy data.
                activeVaultEntries = decoyRecord.entries.map(entry => ({
                    id: entry.id,
                    title: entry.title || "",
                    username: entry.username || "",
                    password: entry.password || "",
                    notes: entry.notes || ""
                }));

                activeVaultType = "decoy";
                activeVaultAnswers = [];
            }

            // 8. Clear the answer inputs.
            clearAnswerFields();

            // 9. Render the selected vault.
            document.getElementById("credentialSearch").value = "";

            renderCredentialList();

            // 10. Show generic feedback.
            message.style.color = "#70d69b";
            message.textContent = "Vault opened.";

            showScreen("vaultScreen");

            resetAutoLockTimer();

            updateClipboardProtectionStatus();


        } catch (error) {

            // Ignore errors from cancelled unlock attempts.
            if (unlockVersion !== vaultSessionVersion) {
                return;
            }

            // Clear any partially loaded session data.
            activeVaultEntries = [];
            activeVaultType = null;

            activeVaultAnswers.fill("");
            activeVaultAnswers = [];

            editingCredentialId = null;

            // Display a generic error.
            message.style.color = "#ff7777";
            message.textContent =
                "Unable to open the vault. Please try again.";

            console.error("Vault unlock error:", error);


        } finally {

            // Close the database connection.
            if (db) {
                db.close();
            }

            // Clear input fields only if this unlock attempt is still current.
            if (unlockVersion === vaultSessionVersion) {
                clearAnswerFields();
            }

            // Always clear temporary answer references.
            answers.fill("");
            answers.length = 0;

            // Release the unlock operation status.
            vaultUnlockInProgress = false;
        }

    }
);


// ==========================================
// STAGE 4.3: SECURE CREDENTIAL SAVING
// ==========================================


document.getElementById("credentialForm").addEventListener(
    "submit",
    async function (event) {

        event.preventDefault();

        // Prevent simultaneous saving operations.
        if (
            credentialSaveInProgress ||
            credentialDeleteInProgress ||
            backupExportInProgress ||
            activeVaultType !== "genuine"
        ) {
            return;
        }

        // Record the session that initiated this save operation.
        const saveSessionVersion = vaultSessionVersion;

        // Preserve the original credential being edited.
        const saveEditingCredentialId = editingCredentialId;

        const message = document.getElementById(
            "credentialFormMessage"
        );

        let title = document.getElementById(
            "credentialTitle"
        ).value.trim();

        let username = document.getElementById(
            "credentialUsername"
        ).value.trim();

        let password = document.getElementById(
            "credentialPassword"
        ).value;

        let notes = document.getElementById(
            "credentialNotes"
        ).value.trim();

        let db = null;
        let credential = null;

        message.style.color = "#d5ad55";
        message.textContent = "Encrypting and saving...";

        credentialSaveInProgress = true;

        try {

            // Prevent form changes while saving.
            for (const control of document.getElementById("credentialForm").elements) {
                control.disabled = true;
            }

            // Only the genuine vault can save credentials.
            if (activeVaultType !== "genuine") {
                throw new Error(
                    "Credential saving is unavailable."
                );
            }

            // Check the active session answers.
            if (
                !Array.isArray(activeVaultAnswers) ||
                activeVaultAnswers.length !== 3 ||
                activeVaultAnswers.some(answer => !answer)
            ) {
                throw new Error(
                    "Please lock and unlock your vault again."
                );
            }

            // Validate required fields.
            if (!title || !username || !password) {
                throw new Error(
                    "Please complete the required fields."
                );
            }

            // Find the original credential if editing.
            const existingEntry = saveEditingCredentialId
                ? activeVaultEntries.find(
                    entry => entry.id === saveEditingCredentialId
                )
                : null;

            if (saveEditingCredentialId && !existingEntry) {
                throw new Error(
                    "The credential being edited could not be found."
                );
            }

            // Prepare the updated credential.
            const now = new Date().toISOString();

            credential = {
                title: title,
                username: username,
                password: password,
                notes: notes,

                createdAt: existingEntry
                    ? existingEntry.createdAt
                    : now,

                updatedAt: existingEntry
                    ? now
                    : null
            };

            // Encrypt using fresh salt and IV.
            const encryptedData = await encryptCredential(
                credential,
                activeVaultAnswers
            );

            // Stop saving if the original vault session has expired.
            requireCurrentVaultSession(saveSessionVersion);

            // Keep the existing ID when editing.
            // Generate a new ID only when adding.
            const record = {
                id: saveEditingCredentialId || crypto.randomUUID(),
                encryptedData: encryptedData
            };


            // Open the database.
            db = await openVaultDatabase();

            // Confirm the vault session is still valid.
            requireCurrentVaultSession(saveSessionVersion);

            // Verify that the original record still exists when editing.
            if (saveEditingCredentialId) {

                const storedRecord = await getEncryptedRecord(
                    db,
                    saveEditingCredentialId
                );

                if (!storedRecord) {
                    throw new Error(
                        "This credential no longer exists. Please return to the vault and try again."
                    );
                }
            }

            // Final session validation before writing to the database.
            requireCurrentVaultSession(saveSessionVersion);

            // Save the encrypted record.
            await saveEncryptedRecord(db, record);

            // Prevent an expired operation from updating the active session.
            requireCurrentVaultSession(saveSessionVersion);


            if (saveEditingCredentialId) {

                // Update the existing session entry.
                const entryIndex = activeVaultEntries.findIndex(
                    entry => entry.id === saveEditingCredentialId
                );

                // Prevent updates to an invalid credential index.
                if (entryIndex === -1) {
                    throw new Error(
                        "Credential saved. Please lock and reopen the vault to refresh the credential list."
                    );
                }

                activeVaultEntries[entryIndex] = {
                    id: record.id,
                    title: credential.title,
                    username: credential.username,
                    password: credential.password,
                    notes: credential.notes,
                    createdAt: credential.createdAt,
                    updatedAt: credential.updatedAt
                };

                message.style.color = "#70d69b";
                message.textContent =
                    "Credential updated securely.";

            } else {

                // Add a new credential to the session.
                activeVaultEntries.push({
                    id: record.id,
                    title: credential.title,
                    username: credential.username,
                    password: credential.password,
                    notes: credential.notes,
                    createdAt: credential.createdAt,
                    updatedAt: credential.updatedAt
                });

                message.style.color = "#70d69b";
                message.textContent =
                    "Credential saved securely.";
            }

            // Clear sensitive credential form data after saving.
            clearCredentialForm();

            // Refresh the dashboard.
            renderCredentialList();

            // Return immediately to the dashboard if the session is still valid.
            if (isVaultSessionCurrent(saveSessionVersion)) {

                message.textContent = "";
                showScreen("vaultScreen");

            }

        } catch (error) {

            // Ignore errors from expired vault sessions.
            if (!isVaultSessionCurrent(saveSessionVersion)) {
                return;
            }

            message.style.color = "#ff7777";
            message.textContent = error.message;

            console.error(
                "Credential saving error:",
                error
            );

        } finally {

            // Release the saving operation status.
            credentialSaveInProgress = false;

            // Restore form controls after saving.
            for (const control of document.getElementById("credentialForm").elements) {
                control.disabled = false;
            }

            if (db) {
                db.close();
            }

            // Clear the password field only for the current session.
            if (isVaultSessionCurrent(saveSessionVersion)) {
                document.getElementById(
                    "credentialPassword"
                ).value = "";
            }

            // Release temporary credential input references.
            title = "";
            username = "";
            password = "";
            notes = "";

            // Clear the temporary credential object (best effort).
            if (credential !== null) {

                credential.title = "";
                credential.username = "";
                credential.password = "";
                credential.notes = "";

                credential = null;
            }
        }

    }
);


async function checkEncryptionSupport() {

    const status = document.getElementById("cryptoStatus");

    status.style.color = "#d5ad55";
    status.textContent = "Checking browser encryption support...";

    try {

        // Check whether the browser is using a secure context.
        if (!window.isSecureContext) {
            throw new Error(
                "This page is not running in a secure context."
            );
        }

        // Check Web Crypto API availability.
        if (!window.crypto || !window.crypto.subtle) {
            throw new Error(
                "Web Crypto API is not available."
            );
        }

        // Check secure random number generation.
        const randomBytes = window.crypto.getRandomValues(
            new Uint8Array(16)
        );

        if (randomBytes.length !== 16) {
            throw new Error(
                "Secure random number generation failed."
            );
        }

        // Test AES-256-GCM key generation.
        const aesKey = await crypto.subtle.generateKey(
            {
                name: "AES-GCM",
                length: 256
            },
            false,
            ["encrypt", "decrypt"]
        );

        // Test encryption and decryption.
        const testMessage = "Vault encryption test";

        const encoder = new TextEncoder();
        const decoder = new TextDecoder();

        const testData = encoder.encode(testMessage);

        const iv = crypto.getRandomValues(
            new Uint8Array(12)
        );

        const encrypted = await crypto.subtle.encrypt(
            {
                name: "AES-GCM",
                iv: iv
            },
            aesKey,
            testData
        );

        const decrypted = await crypto.subtle.decrypt(
            {
                name: "AES-GCM",
                iv: iv
            },
            aesKey,
            encrypted
        );

        const decryptedMessage = decoder.decode(decrypted);

        if (decryptedMessage !== testMessage) {
            throw new Error(
                "Encryption verification failed."
            );
        }

        // Test PBKDF2 key derivation support.
        const testPassword = encoder.encode("Test password only");

        const passwordKey = await crypto.subtle.importKey(
            "raw",
            testPassword,
            "PBKDF2",
            false,
            ["deriveKey"]
        );

        const testSalt = crypto.getRandomValues(
            new Uint8Array(16)
        );

        const derivedKey = await crypto.subtle.deriveKey(
            {
                name: "PBKDF2",
                salt: testSalt,
                iterations: 600000,
                hash: "SHA-256"
            },
            passwordKey,
            {
                name: "AES-GCM",
                length: 256
            },
            false,
            ["encrypt", "decrypt"]
        );

        if (!derivedKey) {
            throw new Error(
                "PBKDF2 key derivation failed."
            );
        }

        status.style.color = "#80d69b";

        status.textContent =
            "SUCCESS: Web Crypto API, AES-256-GCM, " +
            "PBKDF2-SHA256 and secure random generation are working.";

    } catch (error) {

        status.style.color = "#ff7777";

        status.textContent =
            "Encryption test failed: " + error.message;

        console.error(error);

    }

}


// Combine three answers in an unambiguous format.
function combineSecretAnswers(answers) {

    if (!Array.isArray(answers) || answers.length !== 3) {
        throw new Error("Exactly three answers are required.");
    }

    const normalizedAnswers = answers.map(function (answer) {
        if (typeof answer !== "string") {
            throw new Error("All answers must be text.");
        }

        return answer.trim().normalize("NFC");
    });

    if (normalizedAnswers.some(answer => answer.length === 0)) {
        throw new Error("All three answers are required.");
    }

    if (new Set(normalizedAnswers).size !== 3) {
        throw new Error("All three answers must be different.");
    }

    // JSON encoding keeps the three answers unambiguous.
    return JSON.stringify([
        "PersonalCredentialVault",
        "MasterKeyVersion1",
        ...normalizedAnswers
    ]);
}


// Derive a non-extractable AES-256 key.
async function deriveMasterKey(answers, salt) {

    if (!(salt instanceof Uint8Array) || salt.length !== 16) {
        throw new Error("Salt must be exactly 16 bytes.");
    }

    const encoder = new TextEncoder();

    const secretBytes = encoder.encode(
        combineSecretAnswers(answers)
    );

    let passwordKey;

    try {

        passwordKey = await crypto.subtle.importKey(
            "raw",
            secretBytes,
            "PBKDF2",
            false,
            ["deriveKey"]
        );

    } finally {

        // Clear the temporary byte buffer in every outcome.
        secretBytes.fill(0);

    }

    const masterKey = await crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: salt,
            iterations: 600000,
            hash: "SHA-256"
        },
        passwordKey,
        {
            name: "AES-GCM",
            length: 256
        },
        false,
        ["encrypt", "decrypt"]
    );

    return masterKey;
}


async function deriveBackupAuthenticationKey(answers, salt) {

    if (
        !(salt instanceof Uint8Array) ||
        salt.length !== 16
    ) {
        throw new Error("Authentication salt must be 16 bytes.");
    }

    const encoder = new TextEncoder();

    const secretBytes = encoder.encode(
        combineSecretAnswers(answers)
    );

    try {

        const passwordKey = await crypto.subtle.importKey(
            "raw",
            secretBytes,
            "PBKDF2",
            false,
            ["deriveKey"]
        );

        // Clear secret bytes immediately after key import.
        secretBytes.fill(0);

        const authenticationKey = await crypto.subtle.deriveKey(
            {
                name: "PBKDF2",
                salt: salt,
                iterations: 600000,
                hash: "SHA-256"
            },
            passwordKey,
            {
                name: "HMAC",
                hash: "SHA-256",
                length: 256
            },
            false,
            ["sign", "verify"]
        );

        return authenticationKey;

    } finally {

        secretBytes.fill(0);

    }
}


function createBackupAuthenticationPayload(backup) {

    return JSON.stringify({
        format: backup.format,
        version: backup.version,
        exportedAt: backup.exportedAt,
        vaultConfig: backup.vaultConfig,
        encryptedRecords: backup.encryptedRecords
    });

}


async function createBackupAuthenticationManifest(
    backup,
    answers
) {

    // Generate a fresh random authentication salt.
    const salt = crypto.getRandomValues(
        new Uint8Array(16)
    );

    // Derive the separate authentication key.
    const authenticationKey =
        await deriveBackupAuthenticationKey(
            answers,
            salt
        );

    // Prepare the complete backup contents.
    const encoder = new TextEncoder();

    const payload = encoder.encode(
        createBackupAuthenticationPayload(backup)
    );

    try {

        // Generate HMAC-SHA-256 signature.
        const signature = await crypto.subtle.sign(
            "HMAC",
            authenticationKey,
            payload
        );

        return {
            version: 1,
            salt: bytesToBase64(salt),
            signature: bytesToBase64(
                new Uint8Array(signature)
            )
        };

    } finally {

        // Clear temporary payload bytes.
        payload.fill(0);

    }
}


async function verifyBackupAuthenticationManifest(
    backup,
    answers
) {

    const manifest = backup.authentication;

    // Check manifest structure.
    if (
        !manifest ||
        manifest.version !== 1 ||
        typeof manifest.salt !== "string" ||
        typeof manifest.signature !== "string"
    ) {
        throw new Error("Invalid backup authentication manifest.");
    }

    // Decode authentication salt and signature.
    const salt = base64ToBytes(manifest.salt);
    const signature = base64ToBytes(manifest.signature);

    if (
        salt.length !== 16 ||
        signature.length !== 32
    ) {
        throw new Error("Invalid backup authentication data.");
    }

    // Derive the authentication key.
    const authenticationKey =
        await deriveBackupAuthenticationKey(
            answers,
            salt
        );

    // Recreate the original backup payload.
    const encoder = new TextEncoder();

    const payload = encoder.encode(
        createBackupAuthenticationPayload(backup)
    );

    try {

        // Verify the HMAC signature.
        const isValid = await crypto.subtle.verify(
            "HMAC",
            authenticationKey,
            signature,
            payload
        );

        if (!isValid) {
            throw new Error("Backup authentication failed.");
        }

        return true;

    } finally {

        payload.fill(0);

    }
}




// ==========================================
// STAGE 3.3: AES-256-GCM ENCRYPTION
// ==========================================

const VAULT_ENCRYPTION_VERSION = 1;
const VAULT_ENCRYPTION_AAD = "PersonalCredentialVault-Credential-v1";

// Convert binary data into Base64 for storage or display.
function bytesToBase64(bytes) {
    let binary = "";

    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }

    return btoa(binary);
}


// Strictly validate Base64 before converting it into binary data.
function base64ToBytes(base64) {

    if (
        typeof base64 !== "string" ||
        base64.length === 0 ||
        base64.length % 4 !== 0 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)
    ) {
        throw new Error("Invalid Base64 data.");
    }

    let binary;

    try {
        binary = atob(base64);

        // Reject non-canonical Base64 representations.
        if (btoa(binary) !== base64) {
            throw new Error("Invalid Base64 encoding.");
        }
    } catch (error) {
        throw new Error("Invalid Base64 data.");
    }

    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
}


// Encrypt one credential record.
async function encryptCredential(credential, answers) {
    // Every encrypted record gets its own random salt and IV.
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));

    // Derive the AES-256 key from the three secret answers.
    const masterKey = await deriveMasterKey(answers, salt);

    const encoder = new TextEncoder();
    const plaintext = encoder.encode(JSON.stringify(credential));
    const additionalData = encoder.encode(VAULT_ENCRYPTION_AAD);

    try {
        const encryptedData = await crypto.subtle.encrypt(
            {
                name: "AES-GCM",
                iv: iv,
                additionalData: additionalData,
                tagLength: 128
            },
            masterKey,
            plaintext
        );

        return {
            version: VAULT_ENCRYPTION_VERSION,
            salt: bytesToBase64(salt),
            iv: bytesToBase64(iv),
            ciphertext: bytesToBase64(new Uint8Array(encryptedData))
        };
    } finally {
        // Best-effort clearing of temporary plaintext bytes.
        plaintext.fill(0);
    }
}

// Decrypt one credential record.
async function decryptCredential(encryptedRecord, answers) {
    if (
        !encryptedRecord ||
        encryptedRecord.version !== VAULT_ENCRYPTION_VERSION ||
        typeof encryptedRecord.salt !== "string" ||
        typeof encryptedRecord.iv !== "string" ||
        typeof encryptedRecord.ciphertext !== "string"
    ) {
        throw new Error("Invalid encrypted record.");
    }

    const salt = base64ToBytes(encryptedRecord.salt);
    const iv = base64ToBytes(encryptedRecord.iv);
    const ciphertext = base64ToBytes(encryptedRecord.ciphertext);

    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16) {
        throw new Error("Invalid encrypted record data.");
    }

    const masterKey = await deriveMasterKey(answers, salt);
    const additionalData = new TextEncoder().encode(VAULT_ENCRYPTION_AAD);

    // AES-GCM automatically verifies the authentication tag.
    // Incorrect answers or modified ciphertext will cause this to fail.
    const decryptedData = await crypto.subtle.decrypt(
        {
            name: "AES-GCM",
            iv: iv,
            additionalData: additionalData,
            tagLength: 128
        },
        masterKey,
        ciphertext
    );

    const plaintext = new Uint8Array(decryptedData);

    try {
        const decodedText = new TextDecoder().decode(plaintext);
        return JSON.parse(decodedText);
    } finally {
        plaintext.fill(0);
    }
}



// ==========================================
// STAGE 3.4: INDEXEDDB ENCRYPTED STORAGE
// ==========================================

const VAULT_DATABASE_NAME = "PersonalCredentialVaultDB";
const VAULT_DATABASE_VERSION = 2;
const VAULT_STORE_NAME = "encryptedRecords";

// Open or create the local database.
function openVaultDatabase() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error("IndexedDB is not supported."));
            return;
        }

        const request = indexedDB.open(
            VAULT_DATABASE_NAME,
            VAULT_DATABASE_VERSION
        );

        request.onupgradeneeded = function (event) {
            const db = event.target.result;

            if (!db.objectStoreNames.contains("encryptedRecords")) {
                db.createObjectStore("encryptedRecords", {
                    keyPath: "id"
                });
            }

            if (!db.objectStoreNames.contains("vaultConfig")) {
                db.createObjectStore("vaultConfig", {
                    keyPath: "id"
                });
            }

            if (!db.objectStoreNames.contains("decoyRecords")) {
                db.createObjectStore("decoyRecords", {
                    keyPath: "id"
                });
            }
        };

        request.onsuccess = function () {
            const db = request.result;

            db.onversionchange = function () {
                db.close();
            };

            db.onclose = function () {
                console.warn("Vault database connection closed unexpectedly.");
            };

            resolve(db);
        };

        request.onerror = function () {
            reject(request.error || new Error("Unable to open database."));
        };

        request.onblocked = function () {
            reject(new Error(
                "Database upgrade blocked. Close other application tabs and retry."
            ));
        };
    });
}

// Save an encrypted record.
function saveEncryptedRecord(db, record) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            VAULT_STORE_NAME,
            "readwrite"
        );

        const store = transaction.objectStore(VAULT_STORE_NAME);

        store.put(record);

        transaction.oncomplete = function () {
            resolve(true);
        };

        transaction.onerror = function () {
            reject(transaction.error || new Error("Unable to save record."));
        };

        transaction.onabort = function () {
            reject(transaction.error || new Error("Save operation aborted."));
        };
    });
}

// Retrieve an encrypted record by its ID.
function getEncryptedRecord(db, recordId) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            VAULT_STORE_NAME,
            "readonly"
        );

        const store = transaction.objectStore(VAULT_STORE_NAME);
        const request = store.get(recordId);

        request.onsuccess = function () {
            resolve(request.result || null);
        };

        request.onerror = function () {
            reject(request.error || new Error("Unable to retrieve record."));
        };
    });
}

// Delete an encrypted record.
function deleteEncryptedRecord(db, recordId) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            VAULT_STORE_NAME,
            "readwrite"
        );

        const store = transaction.objectStore(VAULT_STORE_NAME);
        store.delete(recordId);

        transaction.oncomplete = function () {
            resolve(true);
        };

        transaction.onerror = function () {
            reject(transaction.error || new Error("Unable to delete record."));
        };

        transaction.onabort = function () {
            reject(transaction.error || new Error("Delete operation aborted."));
        };
    });
}



// ==========================================
// STAGE 3.5: VAULT INITIALIZATION
// ==========================================

// Save a record into a specified object store.

function saveVaultData(db, storeName, record) {
    return new Promise((resolve, reject) => {
        if (!db || !db.objectStoreNames.contains(storeName)) {
            reject(new Error("Invalid database or object store."));
            return;
        }

        if (!record || typeof record !== "object" || !record.id) {
            reject(new Error("Invalid record."));
            return;
        }

        let transaction;

        try {
            transaction = db.transaction(storeName, "readwrite");
            const store = transaction.objectStore(storeName);

            store.put(record);

            transaction.oncomplete = () => resolve(true);

            transaction.onerror = () => {
                reject(transaction.error || new Error("Unable to save data."));
            };

            transaction.onabort = () => {
                reject(transaction.error || new Error("Save operation aborted."));
            };
        } catch (error) {
            reject(error);
        }
    });
}

// Create a new vault using one atomic transaction.

function createVaultDatabase(
    db,
    vaultConfig,
    decoyRecord,
    setupOperationVersion
) {

    return new Promise((resolve, reject) => {

        requireCurrentVaultSetup(setupOperationVersion);

        const transaction = db.transaction(
            ["vaultConfig", "encryptedRecords", "decoyRecords"],
            "readwrite"
        );

        activeSetupTransaction = transaction;

        let failureReason = null;

        transaction.oncomplete = function () {

            if (activeSetupTransaction === transaction) {
                activeSetupTransaction = null;
            }

            resolve(true);
        };

        transaction.onabort = function () {

            if (activeSetupTransaction === transaction) {
                activeSetupTransaction = null;
            }

            reject(
                failureReason ||
                transaction.error ||
                new Error("Vault setup was aborted.")
            );
        };

        const configStore =
            transaction.objectStore("vaultConfig");

        const credentialStore =
            transaction.objectStore("encryptedRecords");

        const decoyStore =
            transaction.objectStore("decoyRecords");

        const requests = [
            configStore.count(),
            credentialStore.count(),
            decoyStore.count()
        ];

        let completedChecks = 0;

        for (const request of requests) {

            request.onsuccess = function () {

                completedChecks++;

                if (completedChecks !== requests.length) {
                    return;
                }

                try {

                    requireCurrentVaultSetup(
                        setupOperationVersion
                    );

                    // Refuse setup if any vault data exists.
                    if (
                        requests.some(item => item.result > 0)
                    ) {
                        throw new Error(
                            "A vault already exists on this device."
                        );
                    }

                    // Save both records in the same transaction.
                    configStore.add(vaultConfig);
                    decoyStore.add(decoyRecord);

                } catch (error) {

                    failureReason = error;
                    transaction.abort();

                }
            };
        }
    });
}


function restoreVaultDatabase(
    db,
    backup,
    decoyEntries,
    restoreOperationVersion
) {

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            ["vaultConfig", "encryptedRecords", "decoyRecords"],
            "readwrite"
        );

        // Track the active restoration transaction.
        activeRestoreTransaction = transaction;

        const configStore = transaction.objectStore("vaultConfig");
        const credentialStore = transaction.objectStore("encryptedRecords");
        const decoyStore = transaction.objectStore("decoyRecords");

        let configResult;
        let decoyResult;
        let credentialResults;

        let completedChecks = 0;
        let failureReason = null;

        function checkDatabaseIsEmpty() {

            completedChecks++;

            if (completedChecks !== 3) {
                return;
            }

            // Abort the transaction if restoration has been cancelled.
            if (!isBackupRestoreCurrent(restoreOperationVersion)) {

                failureReason =
                    new Error("Backup restoration has expired.");

                transaction.abort();

                return;
            }

            // Refuse restoration if any vault data already exists.
            if (
                configResult > 0 ||
                decoyResult > 0 ||
                credentialResults > 0
            ) {

                failureReason = new Error(
                    "A vault already exists on this device."
                );

                transaction.abort();

                return;
            }

            try {

                // Restore the original encrypted vault configuration.
                configStore.put(backup.vaultConfig);

                // Restore all encrypted genuine credentials.
                for (const record of backup.encryptedRecords) {
                    credentialStore.put(record);
                }

                // Create fresh fictional decoy credentials.
                decoyStore.put({
                    id: "primary",
                    entries: decoyEntries
                });

            } catch (error) {

                // Preserve the error and abort the entire transaction.
                failureReason = error;

                transaction.abort();

            }
        }

        // Count all records in all three stores.
        const configRequest = configStore.count();
        const decoyRequest = decoyStore.count();
        const credentialRequest = credentialStore.count();

        configRequest.onsuccess = function () {
            configResult = configRequest.result;
            checkDatabaseIsEmpty();
        };

        decoyRequest.onsuccess = function () {
            decoyResult = decoyRequest.result;
            checkDatabaseIsEmpty();
        };

        credentialRequest.onsuccess = function () {
            credentialResults = credentialRequest.result;
            checkDatabaseIsEmpty();
        };

        transaction.oncomplete = function () {

            if (activeRestoreTransaction === transaction) {
                activeRestoreTransaction = null;
            }

            resolve(true);
        };



        transaction.onabort = function () {

            if (activeRestoreTransaction === transaction) {
                activeRestoreTransaction = null;
            }

            reject(
                failureReason ||
                transaction.error ||
                new Error("Vault restoration was aborted.")
            );
        };

    });
}



// Retrieve a record from a specified object store.

function getVaultData(db, storeName, recordId) {
    return new Promise((resolve, reject) => {
        if (!db || !db.objectStoreNames.contains(storeName)) {
            reject(new Error("Invalid database or object store."));
            return;
        }

        if (typeof recordId !== "string" || !recordId.trim()) {
            reject(new Error("Invalid record ID."));
            return;
        }

        try {
            const transaction = db.transaction(storeName, "readonly");
            const store = transaction.objectStore(storeName);
            const request = store.get(recordId);

            request.onsuccess = () => {
                resolve(request.result || null);
            };

            request.onerror = () => {
                reject(request.error || new Error("Unable to retrieve data."));
            };

            transaction.onabort = () => {
                reject(transaction.error || new Error("Read operation aborted."));
            };
        } catch (error) {
            reject(error);
        }
    });
}


// Delete a record from a specified object store.

function deleteVaultData(db, storeName, recordId) {
    return new Promise((resolve, reject) => {
        if (!db || !db.objectStoreNames.contains(storeName)) {
            reject(new Error("Invalid database or object store."));
            return;
        }

        if (typeof recordId !== "string" || !recordId.trim()) {
            reject(new Error("Invalid record ID."));
            return;
        }

        try {
            const transaction = db.transaction(storeName, "readwrite");
            const store = transaction.objectStore(storeName);

            store.delete(recordId);

            transaction.oncomplete = () => resolve(true);

            transaction.onerror = () => {
                reject(transaction.error || new Error("Unable to delete data."));
            };

            transaction.onabort = () => {
                reject(transaction.error || new Error("Delete operation aborted."));
            };
        } catch (error) {
            reject(error);
        }
    });
}


// Generate a random fictional password.
function generateDecoyPassword() {
    const characters =
        "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";

    const randomBytes = crypto.getRandomValues(new Uint8Array(20));

    let password = "";

    for (const byte of randomBytes) {
        password += characters[byte % characters.length];
    }

    randomBytes.fill(0);

    return password;
}

// Generate fictional decoy credentials automatically.
function generateDecoyCredentials() {
    const accounts = [
        {
            title: "Email Account",
            username: "alex.morgan@mail.example"
        },
        {
            title: "Shopping Account",
            username: "jordan.shop@store.example"
        },
        {
            title: "Streaming Account",
            username: "taylor.media@stream.example"
        },
        {
            title: "Wi-Fi Account",
            username: "HomeNetwork"
        }
    ];

    return accounts.map(account => ({
        id: crypto.randomUUID(),
        title: account.title,
        username: account.username,
        password: generateDecoyPassword(),
        notes: "Automatically generated fictional sample."
    }));
}

// Create the encrypted verification marker.
async function createVaultVerification(answers) {
    const marker = {
        purpose: "PersonalCredentialVaultVerification",
        version: 1,
        message: "Genuine vault verification"
    };

    return await encryptCredential(marker, answers);
}

// Verify the answers by decrypting the verification marker.
async function verifyVaultAnswers(verification, answers) {
    const marker = await decryptCredential(verification, answers);

    return (
        marker.purpose === "PersonalCredentialVaultVerification" &&
        marker.version === 1 &&
        marker.message === "Genuine vault verification"
    );
}


// Register the service worker for offline support.
if ("serviceWorker" in navigator) {

    window.addEventListener("load", function () {

        navigator.serviceWorker.register("./service-worker.js")
            .then(function (registration) {

                console.log(
                    "Service Worker registered successfully:",
                    registration.scope
                );

            })
            .catch(function (error) {

                console.error(
                    "Service Worker registration failed:",
                    error
                );

            });

    });

}

// Request the cache name from the controlling service worker.
function requestActiveCacheName() {

    return new Promise(function (resolve) {

        if (
            !("serviceWorker" in navigator) ||
            !navigator.serviceWorker.controller
        ) {
            resolve(null);
            return;
        }

        const controller = navigator.serviceWorker.controller;

        const channel = new MessageChannel();

        const timeout = setTimeout(function () {
            finish(null);
        }, 3000);

        function finish(cacheName) {

            clearTimeout(timeout);

            channel.port1.close();
            channel.port2.close();

            resolve(cacheName);

        }

        channel.port1.onmessage = function (event) {

            const data = event.data;

            if (
                data &&
                data.type === "CACHE_VERSION" &&
                typeof data.cacheName === "string" &&
                navigator.serviceWorker.controller === controller
            ) {

                finish(data.cacheName);

            } else {

                finish(null);

            }

        };

        channel.port1.onmessageerror = function () {
            finish(null);
        };

        try {

            controller.postMessage(
                { type: "GET_CACHE_VERSION" },
                [channel.port2]
            );

        } catch (error) {

            finish(null);

        }

    });

}

// Retrieve and display application diagnostics.
async function updateAppInformation() {

    const appVersionStatus =
        document.getElementById("appVersionStatus");

    const cacheVersionStatus =
        document.getElementById("cacheVersionStatus");

    const serviceWorkerStatus =
        document.getElementById("serviceWorkerStatus");

    const offlineCacheStatus =
        document.getElementById("offlineCacheStatus");

    appVersionStatus.textContent = "0.5";
    cacheVersionStatus.textContent = "Checking...";
    serviceWorkerStatus.textContent = "Checking...";
    offlineCacheStatus.textContent = "Checking...";

    try {

        if (!("serviceWorker" in navigator)) {

            serviceWorkerStatus.textContent = "Unsupported";
            cacheVersionStatus.textContent = "Unknown";
            offlineCacheStatus.textContent = "Unknown";

            return;
        }

        const controller = navigator.serviceWorker.controller;

        if (!controller) {

            serviceWorkerStatus.textContent = "Not controlling";
            cacheVersionStatus.textContent = "Unknown";
            offlineCacheStatus.textContent = "Unknown";

            return;
        }

        serviceWorkerStatus.textContent = "Active";

        const cacheName = await requestActiveCacheName();

        if (!cacheName) {

            cacheVersionStatus.textContent = "Unknown";
            offlineCacheStatus.textContent = "Unverified";

            return;
        }

        cacheVersionStatus.textContent = cacheName.replace(
            "personal-credential-vault-",
            ""
        );

        // Verify the required offline application files.
        const requiredFiles = [
            "./",
            "./index.html",
            "./app.js",
            "./styles.css",
            "./manifest.json",
            "./icon-192.png",
            "./icon-512.png"
        ];

        const cachedFiles = await Promise.all(
            requiredFiles.map(function (file) {

                return caches.match(
                    new URL(file, document.baseURI).href,
                    { cacheName: cacheName }
                );

            })
        );

        if (navigator.serviceWorker.controller !== controller) {

            serviceWorkerStatus.textContent = "Changed";
            cacheVersionStatus.textContent = "Refresh required";
            offlineCacheStatus.textContent = "Unverified";

            return;
        }

        const offlineReady = cachedFiles.every(
            response => response && response.ok
        );

        offlineCacheStatus.textContent = offlineReady
            ? "Available"
            : "Incomplete";

    } catch (error) {

        cacheVersionStatus.textContent = "Unknown";
        offlineCacheStatus.textContent = "Unverified";

    }

}

// Connect the application information refresh button.
document.getElementById("refreshAppInfoButton")
    .addEventListener("click", updateAppInformation);

// Refresh diagnostics when the controlling service worker changes.
if ("serviceWorker" in navigator) {

    navigator.serviceWorker.addEventListener(
        "controllerchange",
        updateAppInformation
    );

}

// Display application information when the page loads.
updateAppInformation();