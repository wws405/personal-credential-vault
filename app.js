
// Switch between application screens.
function showScreen(screenId) {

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
    document.getElementById("backupFileInput").click();
});

document.getElementById("backupFileInput").addEventListener("change", function (event) {
    handleBackupFileSelection(event);
});

document.getElementById("credentialSearch").addEventListener("input", function () {
    renderCredentialList();
});

document.getElementById("lockVaultButton").addEventListener("click", function () {
    lockVault();
});

document.getElementById("cancelCredentialButton").addEventListener("click", function () {
    showScreen("vaultScreen");
});


// Clear temporary messages.
function clearAllMessages() {

    document.getElementById("setupMessage").textContent = "";
    document.getElementById("unlockMessage").textContent = "";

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

    let db = null;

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

        // Retrieve vault configuration.
        const config = await getVaultData(
            db,
            "vaultConfig",
            "primary"
        );

        if (!config || !config.verification) {
            throw new Error("Vault configuration is unavailable.");
        }

        // Retrieve all encrypted genuine credentials.
        const encryptedRecords = await getAllEncryptedRecords(db);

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

        const downloadURL = URL.createObjectURL(blob);

        const downloadLink = document.createElement("a");

        downloadLink.href = downloadURL;

        downloadLink.download =
            "PersonalCredentialVault-Backup-" +
            new Date().toISOString().slice(0, 10) +
            ".json";

        document.body.appendChild(downloadLink);

        downloadLink.click();

        document.body.removeChild(downloadLink);

        URL.revokeObjectURL(downloadURL);

        alert("Authenticated encrypted vault backup exported successfully.");

    } catch (error) {

        console.error("Vault backup export error:", error);

        alert("Unable to export vault backup. Please try again.");

    } finally {

        if (db) {
            db.close();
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



async function verifyBackupIntegrity(backup, answers) {

    // Step 1: Authenticate the complete backup.
    await verifyBackupAuthenticationManifest(
        backup,
        answers
    );

    // Step 2: Verify the genuine vault marker.
    const isGenuineVault = await verifyVaultAnswers(
        backup.vaultConfig.verification,
        answers
    );

    if (!isGenuineVault) {
        throw new Error("Backup verification failed.");
    }

    // Step 3: Decrypt and verify every credential.
    for (const record of backup.encryptedRecords) {

        const credential = await decryptCredential(
            record.encryptedData,
            answers
        );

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
    answers
) {

    let db = null;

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

    const message =
        messageElement ||
        document.getElementById("backupMessage");

    try {

        message.style.color = "#d5ad55";
        message.textContent = "Checking backup file...";

        // Read and validate the backup.
        const backup = await readAndValidateVaultBackup(file);

        // Verify the original three secret answers
        // and decrypt every credential before restoration.
        message.textContent = "Verifying encrypted backup...";

        await verifyBackupIntegrity(backup, answers);

        // Only open the database after integrity verification.
        db = await openVaultDatabase();

        // Check whether a vault already exists.
        const existingConfig = await getVaultData(
            db,
            "vaultConfig",
            "primary"
        );

        const existingDecoy = await getVaultData(
            db,
            "decoyRecords",
            "primary"
        );

        const existingCredentials = await getAllEncryptedRecords(db);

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

        // Restore all vault data in one transaction.
        await restoreVaultDatabase(
            db,
            backup,
            decoyEntries
        );

        message.style.color = "#70d69b";
        message.textContent =
            "Vault backup restored successfully. You can now unlock your vault.";

        return true;

    } catch (error) {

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

    const clearRestoreAnswers = function () {
        answer1.value = "";
        answer2.value = "";
        answer3.value = "";
        answers.fill("");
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

    try {

        message.textContent = "Checking backup file...";

        // Validate the backup.
        const backup = await readAndValidateVaultBackup(file);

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

        if (!confirmed) {
            message.textContent = "Restoration cancelled.";
            return;
        }

        // Verify and restore the backup.
        const restored = await restoreEncryptedVaultBackup(
            file,
            message,
            answers
        );

        if (!restored) {
            return;
        }

        message.textContent =
            "Vault restored successfully. Returning to Welcome screen...";

        setTimeout(function () {
            fileInput.value = "";
            message.textContent = "";
            showScreen("welcomeScreen");
        }, 1800);

    } catch (error) {

        console.error("Restore screen error:", error);

        message.style.color = "#ff7777";
        message.textContent =
            "Unable to verify or restore this backup. Please check your answers and backup file.";

    } finally {

        clearRestoreAnswers();

    }
}

// Clipboard security settings.
const CLIPBOARD_CLEAR_TIME = 30 * 1000;

let clipboardClearTimer = null;
let clipboardCopyVersion = 0;
let pendingClipboardPassword = null;
let clipboardLockVersion = 0;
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

async function clearCopiedPassword(value, copyVersion) {

    // Prevent overlapping clipboard clearing operations.
    if (clipboardClearInProgress) {
        return;
    }

    clipboardClearInProgress = true;

    try {

        // Ignore outdated copy operations.
        if (copyVersion !== clipboardCopyVersion) {
            return;
        }

        // Only attempt clipboard access while the app is active.
        if (
            document.visibilityState !== "visible" ||
            !document.hasFocus()
        ) {
            return;
        }

        // Avoid requesting new clipboard permissions.
        const permission = await navigator.permissions.query({
            name: "clipboard-read"
        });

        if (permission.state !== "granted") {
            return;
        }

        const currentValue = await navigator.clipboard.readText();

        // Check that the clipboard still contains the copied password.
        if (
            copyVersion === clipboardCopyVersion &&
            currentValue === value &&
            document.visibilityState === "visible" &&
            document.hasFocus()
        ) {
            await navigator.clipboard.writeText("");
        }

    } catch (error) {

        // Clipboard access may be restricted by the browser.
        // Leave clipboard contents unchanged.

    } finally {

        clipboardClearInProgress = false;

    }
}

function clearPendingClipboardPassword() {

    // Cancel the existing clipboard timer.
    if (clipboardClearTimer !== null) {
        clearTimeout(clipboardClearTimer);
        clipboardClearTimer = null;
    }

    // Defer clearing until the current copy operation finishes.
    if (clipboardCopyInProgress) {
        return;
    }

    // Retrieve and release the stored password reference.
    const pending = pendingClipboardPassword;
    pendingClipboardPassword = null;

    if (pending === null) {
        return;
    }

    // Attempt to clear the copied password.
    clearCopiedPassword(
        pending.value,
        pending.copyVersion
    );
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

        await navigator.clipboard.writeText(value);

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
                copyVersion === clipboardCopyVersion
            ) {
                clearCopiedPassword(value, copyVersion);
            }

            return;
        }

        // Schedule automatic clearing for copied passwords.
        if (
            isPassword &&
            copyVersion === clipboardCopyVersion
        ) {
            pendingClipboardPassword = {
                value: value,
                copyVersion: copyVersion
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
            clipboardClearTimer === null
        ) {
            clearPendingClipboardPassword();
        }

    }
}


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
        revealButton.className = "secondary";
        revealButton.textContent = "Show";

        let passwordVisible = false;

        revealButton.addEventListener("click", function () {

            passwordVisible = !passwordVisible;

            passwordDisplay.textContent = passwordVisible
                ? entry.password
                : "••••••••••••";

            revealButton.textContent = passwordVisible
                ? "Hide"
                : "Show";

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

// Refresh clipboard permission status when returning to the app.
function refreshClipboardProtectionOnReturn() {

    if (
        document.visibilityState === "visible" &&
        (activeVaultType === "genuine" ||
            activeVaultType === "decoy")
    ) {
        updateClipboardProtectionStatus();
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

    stopAutoLockTimer();

    lastActivityAt = 0;

    // Invalidate clipboard operations from the previous session.
    clipboardLockVersion++;

    // Attempt to clear any pending copied password.
    clearPendingClipboardPassword();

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

    // Clear the credential form.
    const credentialForm = document.getElementById(
        "credentialForm"
    );

    if (credentialForm) {
        credentialForm.reset();
    }

    // Reset the Save button text.
    const submitButton = document.querySelector(
        '#credentialForm button[type="submit"]'
    );

    if (submitButton) {
        submitButton.textContent = "Save Credential";
    }

    // Clear form messages.
    const formMessage = document.getElementById(
        "credentialFormMessage"
    );

    if (formMessage) {
        formMessage.textContent = "";
    }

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

    if (activeVaultType !== "genuine") {
        document.getElementById("unlockMessage").textContent = "";

        alert("This vault session is read-only.");

        return;
    }

    // Start in Add mode.
    editingCredentialId = null;

    document.getElementById("credentialForm").reset();

    document.getElementById(
        "credentialFormMessage"
    ).textContent = "";

    document.querySelector(
        '#credentialForm button[type="submit"]'
    ).textContent = "Save Credential";

    showScreen("addCredentialScreen");
}


function editCredential(credentialId) {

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

    // Only genuine vault sessions can delete credentials.
    if (activeVaultType !== "genuine") {
        alert("This vault session is read-only.");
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

    if (!confirmed) {
        return;
    }

    let db = null;

    try {

        db = await openVaultDatabase();

        // Delete the encrypted record from IndexedDB.
        await deleteEncryptedRecord(db, credentialId);

        // Remove it from the current session.
        activeVaultEntries = activeVaultEntries.filter(
            item => item.id !== credentialId
        );

        // Refresh the dashboard.
        renderCredentialList();

    } catch (error) {

        console.error("Credential deletion error:", error);

        alert("Unable to delete this credential. Please try again.");

    } finally {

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

        const message = document.getElementById("setupMessage");

        const answers = [
            document.getElementById("setupAnswer1").value,
            document.getElementById("setupAnswer2").value,
            document.getElementById("setupAnswer3").value
        ];

        let db = null;
        let configSaved = false;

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

            if (
                new Set(normalizedAnswers).size !== 3
            ) {
                throw new Error(
                    "Please use three different answers."
                );
            }

            // 3. Open the IndexedDB database.
            db = await openVaultDatabase();

            // 4. Check whether a genuine vault already exists.
            const existingConfig = await getVaultData(
                db,
                "vaultConfig",
                "primary"
            );

            const existingDecoy = await getVaultData(
                db,
                "decoyRecords",
                "primary"
            );

            if (existingConfig || existingDecoy) {
                throw new Error(
                    "A vault already exists. New setup is not allowed."
                );
            }

            // 5. Create an encrypted verification marker.
            const verification = await createVaultVerification(
                answers
            );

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

            // 8. Save genuine vault configuration.
            await saveVaultData(
                db,
                "vaultConfig",
                vaultConfig
            );

            configSaved = true;

            // 9. Save decoy data in its separate store.
            await saveVaultData(
                db,
                "decoyRecords",
                decoyRecord
            );

            // 10. Clear answer fields.
            clearAnswerFields();

            message.style.color = "#70d69b";
            message.textContent =
                "Your vault has been created successfully. " +
                "Your three answers are required to unlock it.";
            setTimeout(function () {
                showScreen("welcomeScreen");
            }, 2000);

        } catch (error) {

            // If decoy storage fails after configuration storage,
            // remove the incomplete configuration.
            if (db && configSaved) {
                try {
                    await deleteVaultData(
                        db,
                        "vaultConfig",
                        "primary"
                    );
                } catch (cleanupError) {
                    console.error(
                        "Vault setup cleanup error:",
                        cleanupError
                    );
                }
            }

            message.style.color = "#ff7777";
            message.textContent = error.message;

            console.error("Vault setup error:", error);

        } finally {

            // Close the database connection.
            if (db) {
                db.close();
            }


            // Best-effort clearing of answer references.
            answers.fill("");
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

            // 6. Correct answers: decrypt genuine credentials.
            if (genuineVaultOpened) {

                const encryptedRecords =
                    await getAllEncryptedRecords(db);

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

                activeVaultEntries = genuineEntries;
                activeVaultType = "genuine";
                activeVaultAnswers = [...answers];

            } else {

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

            // Clear secret answer input fields in every outcome.
            clearAnswerFields();

            // Best-effort clearing of answer references.
            answers.fill("");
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

        const message = document.getElementById(
            "credentialFormMessage"
        );

        const title = document.getElementById(
            "credentialTitle"
        ).value.trim();

        const username = document.getElementById(
            "credentialUsername"
        ).value.trim();

        let password = document.getElementById(
            "credentialPassword"
        ).value;

        const notes = document.getElementById(
            "credentialNotes"
        ).value.trim();

        let db = null;

        message.style.color = "#d5ad55";
        message.textContent = "Encrypting and saving...";

        try {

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
            const existingEntry = editingCredentialId
                ? activeVaultEntries.find(
                    entry => entry.id === editingCredentialId
                )
                : null;

            if (editingCredentialId && !existingEntry) {
                throw new Error(
                    "The credential being edited could not be found."
                );
            }

            // Prepare the updated credential.
            const now = new Date().toISOString();

            const credential = {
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

            // Keep the existing ID when editing.
            // Generate a new ID only when adding.
            const record = {
                id: editingCredentialId || crypto.randomUUID(),
                encryptedData: encryptedData
            };


            // Open the database.
            db = await openVaultDatabase();

            // Verify that the original record still exists when editing.
            if (editingCredentialId) {

                const storedRecord = await getEncryptedRecord(
                    db,
                    editingCredentialId
                );

                if (!storedRecord) {
                    throw new Error(
                        "This credential no longer exists. Please return to the vault and try again."
                    );
                }
            }

            // Save the encrypted record.
            await saveEncryptedRecord(db, record);


            if (editingCredentialId) {

                // Update the existing session entry.
                const entryIndex = activeVaultEntries.findIndex(
                    entry => entry.id === editingCredentialId
                );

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

            // Reset editing mode.
            editingCredentialId = null;

            // Reset the form.
            document.getElementById(
                "credentialForm"
            ).reset();

            document.querySelector(
                '#credentialForm button[type="submit"]'
            ).textContent = "Save Credential";

            // Refresh the dashboard.
            renderCredentialList();

            // Return to the dashboard.
            setTimeout(function () {
                message.textContent = "";
                showScreen("vaultScreen");
            }, 800);

        } catch (error) {

            message.style.color = "#ff7777";
            message.textContent = error.message;

            console.error(
                "Credential saving error:",
                error
            );

        } finally {

            if (db) {
                db.close();
            }

            // Clear the password field.
            document.getElementById(
                "credentialPassword"
            ).value = "";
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




function restoreVaultDatabase(db, backup, decoyEntries) {

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            ["vaultConfig", "encryptedRecords", "decoyRecords"],
            "readwrite"
        );

        const configStore = transaction.objectStore("vaultConfig");
        const credentialStore = transaction.objectStore("encryptedRecords");
        const decoyStore = transaction.objectStore("decoyRecords");

        let configResult;
        let decoyResult;
        let credentialResults;

        let completedChecks = 0;

        function checkDatabaseIsEmpty() {

            completedChecks++;

            if (completedChecks !== 3) {
                return;
            }

            // Refuse restoration if any vault data already exists.
            if (
                configResult ||
                decoyResult ||
                credentialResults.length > 0
            ) {

                transaction.abort();

                reject(
                    new Error(
                        "A vault already exists on this device."
                    )
                );

                return;
            }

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
        }

        // Check all three stores inside this transaction.
        const configRequest = configStore.get("primary");
        const decoyRequest = decoyStore.get("primary");
        const credentialRequest = credentialStore.getAll();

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
            resolve(true);
        };

        transaction.onerror = function () {
            reject(
                transaction.error ||
                new Error("Unable to restore vault.")
            );
        };

        transaction.onabort = function () {
            reject(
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