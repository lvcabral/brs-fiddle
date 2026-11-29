/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/
import * as brs from "brs-engine";
import Codec from "json-url";
import WebTerminal, { COLOR_THEMES } from "@lvcabral/terminal";
import { getBrsConsolePatterns } from "./consoleColors";
import {
    initializeFileSystem,
    hideImage,
    highlightSelectedFile,
    showImage,
    readFileContent,
    loadZipTemplate,
    populateCodeSelector,
    updateCodeSelector,
    codeSnippetExists,
    deleteCodeSnippet,
    codeNameExists,
    renameCodeSnippet,
    loadCodeSnippet,
    saveCodeSnippet,
    saveCodeSnippetAs,
    saveCodeSnippetMaster,
    loadBrsTemplate,
    hasManifest,
    createZipFromCodeSnippet,
    exportAllCode,
    exportCodeSnippet,
    importCodeSnippet,
    fileTree,
    resetFileTree,
} from "./snippets";
import { applyTreeWidth, initTreeResizer } from "./file-tree";
import {
    generateId,
    getFileExtension,
    getOS,
    isImageFile,
    showToast,
} from "./util";
import { migrateLegacyStorage, MigrationResult } from "./legacy-storage";
import { CodeMirrorManager } from "./editor/codemirror";
import { MonacoManager } from "./editor/monaco";
import { IEditorManager } from "./editor/types";
import { templates } from "./template-list";
import packageInfo from "../package.json";

const appId = "brsFiddle";
const OS = getOS();
const isMacOS = OS === "MacOS";
const isMobile = OS === "iOS" || OS === "Android";
const codec = Codec("lzma");
const brsCodeField = document.getElementById("brsCode") as HTMLTextAreaElement;
const saveButton = document.querySelector("button.save") as HTMLButtonElement;
const runButton = document.querySelector("button.run") as HTMLButtonElement;
const clearAllButton = document.querySelector("button.clear-all") as HTMLButtonElement;
const breakButton = document.querySelector("button.break") as HTMLButtonElement;
const resumeButton = document.querySelector("button.resume") as HTMLButtonElement;
const endButton = document.querySelector("button.end") as HTMLButtonElement;
const shareButton = document.querySelector("button.share") as HTMLButtonElement;
const toggleTreeButton = document.querySelector("button.toggle-tree") as HTMLButtonElement;
const layoutContainer = document.querySelector("main.editor") as HTMLElement;
const layoutSeparator = document.querySelector("div.layout-separator") as HTMLDivElement;
const treeResizer = document.querySelector("div.tree-resizer") as HTMLDivElement;
const codeColumn = document.querySelector("div.code") as HTMLDivElement;
const consoleColumn = document.querySelector("div.console") as HTMLDivElement;
const rightContainer = document.getElementById("right-container") as HTMLDivElement;
const displayCanvas = document.getElementById("display") as HTMLCanvasElement;
const keyboardSwitch = document.getElementById("keyboard") as HTMLInputElement;
const gamePadSwitch = document.getElementById("gamepad") as HTMLInputElement;
const rendezvousSwitch = document.getElementById("rendezvousLog") as HTMLInputElement;
const consoleColorsSwitch = document.getElementById("consoleColors") as HTMLInputElement;
const audioSwitch = document.getElementById("audioSwitch") as HTMLInputElement;
const audioIcon = document.getElementById("audio-icon") as HTMLElement;
const themeSwitch = document.getElementById("darkTheme") as HTMLInputElement;
const themeIcon = document.getElementById("theme-icon") as HTMLElement;
const codeSelect = document.getElementById("code-selector") as HTMLSelectElement;
const codeDialog = document.getElementById("code-dialog") as HTMLDialogElement;
const actionType = document.getElementById("actionType") as HTMLInputElement;
const codeForm = document.getElementById("code-form") as HTMLFormElement;
const confirmDialog = document.getElementById("confirm-dialog") as HTMLDialogElement;
const dialogText = document.getElementById("dialog-text") as HTMLParagraphElement;
const confirmButton = document.getElementById("confirm-button") as HTMLButtonElement;
const cancelButton = document.getElementById("cancel-button") as HTMLButtonElement;
const moreButton = document.getElementById("more-options") as HTMLButtonElement;
const dropdown = document.getElementById("more-options-dropdown") as HTMLDivElement;
const folderStructure = document.querySelector(".folder-structure") as HTMLDivElement;
const fileSystemDiv = document.getElementById("file-system") as HTMLDivElement;
const templatesButton = document.getElementById("templates-button") as HTMLButtonElement;
const templatesDropdown = document.getElementById("templates-dropdown") as HTMLDivElement;

// Restore Last State
const lastState = loadState();
audioSwitch.checked = lastState.audio;
keyboardSwitch.checked = lastState.keys;
gamePadSwitch.checked = lastState.gamePads;
rendezvousSwitch.checked = lastState.logRendezvous;
consoleColorsSwitch.checked = lastState.colorizeConsole;
themeSwitch.checked = lastState.darkTheme;

// Terminal Setup
const prompt = "Brightscript Debugger";
const commands = {
    help: (terminal: any) => {
        brs.debug("help");
    },
    version: (terminal: any) => {
        terminal.output(`<br />BrightScript Simulation Engine v${brs.getVersion()}<br />`);
    },
};
let activeTheme = lastState.darkTheme ? "dark" : "light";
let colorizeConsoleLogs = lastState.colorizeConsole;
const terminal = new WebTerminal({
    welcome: `<span style='color: #2e71ff'>BrightScript Console - ${packageInfo.name} v${
        packageInfo.version
    } -  brs-engine v${brs.getVersion()}</span>`,
    container: "console-logs",
    commands: commands,
    prompt: prompt,
    ignoreBadCommand: true,
    autoFocus: false,
    colorTheme: activeTheme,
    customPatterns: getBrsConsolePatterns(activeTheme, COLOR_THEMES),
    useDefaultPatterns: false,
});
terminal.idle();

// Buttons Events
saveButton.addEventListener("click", saveCode);
runButton.addEventListener("click", runCode);
clearAllButton.addEventListener("click", clearTerminal);
breakButton.addEventListener("click", startDebug);
resumeButton.addEventListener("click", resumeExecution);
endButton.addEventListener("click", endExecution);
shareButton.addEventListener("click", shareCode);
toggleTreeButton.addEventListener("click", toggleFileTree);
layoutSeparator.addEventListener("mousedown", resizeColumn);
// Header dropdown menus: opening one closes the other, a click anywhere else closes both.
const headerMenus: [HTMLButtonElement, HTMLDivElement][] = [
    [moreButton, dropdown],
    [templatesButton, templatesDropdown],
];
for (const [button, menu] of headerMenus) {
    button.addEventListener("click", function (event) {
        event.stopPropagation();
        const show = menu.style.display !== "block";
        closeHeaderMenus();
        menu.style.display = show ? "block" : "none";
    });
}
document.addEventListener("click", function (event: any) {
    for (const [button, menu] of headerMenus) {
        if (!menu.contains(event.target) && event.target !== button) {
            menu.style.display = "none";
        }
    }
});
document.getElementById("rename-option")?.addEventListener("click", renameCode);
document.getElementById("saveas-option")?.addEventListener("click", saveAsCode);
document.getElementById("delete-option")?.addEventListener("click", deleteCode);
document.getElementById("export-option")?.addEventListener("click", exportCode);
document.getElementById("export-all-option")?.addEventListener("click", exportAllCode);
document.getElementById("import-option")?.addEventListener("click", importCode);

// Indentation Type Event Listeners
const indentTypeElements = document.querySelectorAll(".indent-type");
for (const element of Array.from(indentTypeElements)) {
    element.addEventListener("click", (e: Event) => {
        e.preventDefault();
        const target = e.currentTarget as HTMLElement;
        const type = target.dataset.type as "spaces" | "tabs";
        setIndentationType(type);
    });
}

// Indentation Size Event Listeners
const indentSizeElements = document.querySelectorAll(".indent-size");
for (const element of Array.from(indentSizeElements)) {
    element.addEventListener("click", (e: Event) => {
        e.preventDefault();
        const target = e.currentTarget as HTMLElement;
        const size = Number.parseInt(target.dataset.size || "4", 10);
        setIndentationSize(size);
    });
}

let currentApp = { id: "", running: false };
let consoleLogsContainer = document.getElementById("console-logs") as HTMLDivElement;
let isResizing = false;
// Widths set by dragging the column separator, reapplied when the layout returns
// to two columns (the stacked layout forces both to 100%).
let draggedCodeWidth = "";
let draggedRightWidth = "";
// Must match the .display-header/.console-header height and #console-logs
// min-height in default.css.
const HEADER_HEIGHT = 44;
const MIN_CONSOLE_HEIGHT = 60;
let editorManager: IEditorManager;
let currentId = generateId();
let isCodeChanged = false;
let unchangedCode = "";
let lastSelectedFile = "";

async function main() {
    updateButtons();
    initializeCodeEditor();
    initIndentationCheckmarks();
    initFolderStructure();
    initFileTreeState();
    await initializeFileSystem();
    // Carries snippets over from the pre-2.2 localStorage filesystem. No-op once done.
    // The result is handled at the end of main(), so a modal cannot block the rest of startup.
    const migration = await migrateLegacyStorage();
    populateTemplatesMenu();
    // Process Shared Token parameter
    const shareToken = getParameterByName("code");
    if (shareToken) {
        getCodeFromToken(shareToken).then(function (data: any) {
            if (data?.id && data?.code) {
                localStorage.setItem(data.id, data.code);
                localStorage.setItem(`${appId}.load`, data.id);
            }
            globalThis.location.href = getBaseUrl();
        });
        return;
    }
    // Process id parameter
    const paramId = getParameterByName("id");
    if (paramId?.length) {
        localStorage.setItem(`${appId}.load`, paramId);
        globalThis.location.href = getBaseUrl();
        return;
    }
    // Check saved id to load
    const loadId = localStorage.getItem(`${appId}.load`) ?? lastState.codeId;
    populateCodeSelector(loadId);
    if (loadId?.length) {
        loadCode(loadId);
    }
    localStorage.removeItem(`${appId}.load`);
    // Initialize Device Simulator
    if (displayCanvas) {
        let corsProxy = "https://cors-anywhere-brs.up.railway.app/";
        if (globalThis.location.hostname === "localhost") {
            corsProxy = "";
        }
        await brs.initialize(
            {
                developerId: appId,
                corsProxy: corsProxy,
                extensions: new Map([[brs.SupportedExtension.SceneGraph, `./brs-sg.js?v=${packageInfo.version}`]]),
            },
            {
                debugToConsole: false,
                disableKeys: !keyboardSwitch.checked,
                disableGamePads: !gamePadSwitch.checked,
            }
        );
        // Subscribe to Engine Events
        brs.subscribe(appId, handleEngineEvents);
        // Resize screen
        onResize();
        // Handle console commands
        terminal.onInput((command: string, parameters: string[], handled: boolean) => {
            if (!handled) {
                brs.debug(`${command} ${parameters.join(" ")}`);
            }
        });
    }
    editorManager.focus();
    await offerExportIfNotPersisted(migration);
}

/**
 * When the browser blocks persistent storage there is nothing to migrate *into* -- the snippets
 * were copied into memory and disappear when the page closes. A toast is too easy to miss for
 * something that loses work, so explain it properly and offer to save the snippets to a file.
 */
async function offerExportIfNotPersisted(migration: MigrationResult) {
    if (migration.persisted || migration.migrated === 0) {
        return;
    }
    const count = migration.migrated;
    const exportNow = await showDialog(
        `This browser is blocking persistent storage, so the ${count} code snippet(s) saved ` +
            `here could not be upgraded. They are available in this session, but will be lost ` +
            `when you close the page.\n\n` +
            `Export them to a file now? You can bring them back later using the Import option.`,
        "Export",
        "Not Now"
    );
    if (exportNow) {
        exportAllCode();
    }
}

function updateButtons() {
    if (saveButton) {
        saveButton.title = isMacOS ? "CMD+S" : "CTRL+S";
    }
    if (runButton) {
        runButton.title = isMacOS ? "CMD+R" : "CTRL+R";
    }
    if (clearAllButton) {
        clearAllButton.title = isMacOS ? "CMD+L" : "CTRL+L";
    }
    if (endButton) {
        endButton.title = isMacOS ? "CTRL+ESC" : "HOME";
    }
    if (breakButton) {
        breakButton.title = isMacOS ? "CTRL+C" : "CTRL+B";
    }
}

function initializeCodeEditor() {
    const theme = lastState.darkTheme ? "dark" : "light";
    if (isMobile) {
        // For mobile, use CodeMirror with the textarea
        editorManager = new CodeMirrorManager(
            brsCodeField,
            theme,
            lastState.indentationType,
            lastState.indentationSize
        );
    } else {
        // For desktop, hide textarea and create a div for Monaco
        brsCodeField.style.display = "none";
        const monacoContainer = document.createElement("div");
        monacoContainer.id = "monacoEditor";
        monacoContainer.style.height = "100%";
        monacoContainer.style.width = "100%";
        brsCodeField.parentElement?.appendChild(monacoContainer);
        editorManager = new MonacoManager(
            monacoContainer,
            theme,
            lastState.indentationType,
            lastState.indentationSize
        );
    }
    setTheme(lastState.darkTheme);
    editorManager.onDidChangeModelContent(() => {
        if (codeSelect.value === "0") {
            const code = editorManager.getValue();
            if (code && code.trim() === "") {
                isCodeChanged = false;
                return;
            }
        }
        if (editorManager.getValue() === unchangedCode) {
            markCodeAsSaved();
        } else {
            markCodeAsChanged();
        }
    });
    // Ensure layout is properly calculated after initialization
    if (isMobile) {
        setTimeout(() => {
            editorManager.layout();
        }, 100);
    }
}

function initFileTreeState() {
    // Restore file tree visibility and width from saved state
    setFileTreeVisible(lastState.showFileTree);
    applyTreeWidth(folderStructure, lastState.treeWidth);
    initTreeResizer(folderStructure, treeResizer, {
        onResize: () => editorManager.layout(),
        onResizeEnd: (width) => {
            lastState.treeWidth = width;
            saveState();
            editorManager.layout();
        },
    });
}

function setFileTreeVisible(visible: boolean) {
    folderStructure.style.display = visible ? "block" : "none";
    treeResizer.style.display = visible ? "" : "none";
}

function initIndentationCheckmarks() {
    // Set initial checkmarks for indentation type
    const spacesCheck = document.getElementById("indent-spaces-check") as HTMLElement;
    const tabsCheck = document.getElementById("indent-tabs-check") as HTMLElement;

    if (lastState.indentationType === "spaces") {
        spacesCheck.style.visibility = "visible";
        tabsCheck.style.visibility = "hidden";
    } else {
        spacesCheck.style.visibility = "hidden";
        tabsCheck.style.visibility = "visible";
    }

    // Set initial checkmarks for indentation size
    const check2 = document.getElementById("indent-size-2-check") as HTMLElement;
    const check3 = document.getElementById("indent-size-3-check") as HTMLElement;
    const check4 = document.getElementById("indent-size-4-check") as HTMLElement;

    check2.style.visibility = lastState.indentationSize === 2 ? "visible" : "hidden";
    check3.style.visibility = lastState.indentationSize === 3 ? "visible" : "hidden";
    check4.style.visibility = lastState.indentationSize === 4 ? "visible" : "hidden";
}

function handleEngineEvents(event: string, data: any) {
    if (event === "loaded") {
        currentApp = data;
        terminal.output(`<br />Executing source code...<br /><br />`);
        terminal.idle();
    } else if (event === "started") {
        currentApp = data;
        console.info(`Execution started ${appId}`);
        runButton.style.display = "none";
        endButton.style.display = "inline";
        breakButton.style.display = "inline";
    } else if (event === "debug") {
        logToTerminal(data);
        scrollToBottom();
    } else if (event === "closed" || event === "error") {
        currentApp = data;
        console.info(`Execution terminated! ${event}: ${data}`);
        terminal.idle();
        runButton.style.display = "inline";
        endButton.style.display = "none";
        resumeButton.style.display = "none";
        breakButton.style.display = "none";
    }
}

function logToTerminal(data: any) {
    if (data?.level === "stop") {
        terminal.output("<br />");
        terminal.setPrompt();
        resumeButton.style.display = "inline";
        breakButton.style.display = "none";
    } else if (data?.level === "continue") {
        terminal.idle();
        resumeButton.style.display = "none";
        breakButton.style.display = "inline";
    } else if (typeof data?.content === "string") {
        updateTerminal(data.content, data.level);
    }
}

function updateTerminal(text: string, level = "print") {
    let output = text.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    if (level === "print" || level === "debug") {
        const promptLen = `${prompt}&gt; `.length;
        if (output.endsWith(`${prompt}&gt; `)) {
            output = output.slice(0, output.length - promptLen);
        }
    }
    output = output.replaceAll(" ", "&nbsp;");
    const lines = output.trim().split(/\r?\n/);
    for (const rawLine of lines) {
        let line = rawLine || "&zwnj;";
        if (colorizeConsoleLogs) {
            if (level === "print" || level === "beacon") {
                line = terminal.highlight(line);
            } else if (level === "debug") {
                line = `<span style="color: ${COLOR_THEMES[activeTheme].debug}">${terminal.highlight(line)}</span>`;
            } else if (level === "warning") {
                line = terminal.colorize(line, COLOR_THEMES[activeTheme].warning);
            } else if (level === "error") {
                line = terminal.colorize(line, COLOR_THEMES[activeTheme].error);
            }
        }
        terminal.outputHTML(line);
        terminal.resetCommand();
    }
}

function scrollToBottom() {
    if (consoleLogsContainer.children.length) {
        const terminal = consoleLogsContainer.children[0];
        const scrollHeight = terminal.scrollHeight;
        terminal.scrollTo({
            top: scrollHeight,
            left: 0,
            behavior: "auto",
        });
    }
}

// Code Events

function markCodeAsChanged() {
    isCodeChanged = true;
    updateCodeSelector(currentId, isCodeChanged);
}

function markCodeAsSaved() {
    isCodeChanged = false;
    updateCodeSelector(currentId, isCodeChanged);
}

let savedValue = codeSelect.value;
codeSelect.addEventListener("mousedown", async (e) => {
    savedValue = codeSelect.value;
});

async function showDialog(
    message?: string,
    confirmLabel?: string,
    cancelLabel?: string
): Promise<boolean> {
    return new Promise((resolve) => {
        if (message) {
            dialogText.innerText = message;
        }
        // The dialog is shared, so remember the default Yes/No labels and put them back.
        const defaultConfirm = confirmButton.textContent;
        const defaultCancel = cancelButton.textContent;
        if (confirmLabel) {
            confirmButton.textContent = confirmLabel;
        }
        if (cancelLabel) {
            cancelButton.textContent = cancelLabel;
        }
        const finish = (result: boolean) => {
            confirmButton.textContent = defaultConfirm;
            cancelButton.textContent = defaultCancel;
            confirmDialog.close();
            resolve(result);
        };
        confirmDialog.showModal();

        confirmButton.onclick = () => finish(true);
        cancelButton.onclick = () => finish(false);
    });
}

codeSelect.addEventListener("change", async (e) => {
    if (isCodeChanged) {
        const confirmed = await showDialog(
            "There are unsaved changes, do you want to discard and continue?"
        );
        if (!confirmed) {
            e.preventDefault();
            codeSelect.value = savedValue;
            return;
        }
        const options = Array.from(codeSelect.options);
        for (const [index, option] of options.entries()) {
            const codeName = option.text.replace(/^• /, "");
            codeSelect.options[index].text = codeName;
        }
    }
    if (codeSelect.value === "0") {
        currentId = generateId();
        resetApp(false);
        resetFileTree(currentId);
    } else {
        loadCode(codeSelect.value);
    }
    hideImage();
    editorManager.clearHistory();
});

function populateTemplatesMenu() {
    const templateList = document.getElementById("template-list") as HTMLUListElement;
    templateList.innerHTML = "";
    for (const template of templates) {
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.href = "#";
        link.dataset.path = template.path;
        const icon = document.createElement("i");
        icon.className = "icon-file-archive";
        link.appendChild(icon);
        link.appendChild(document.createTextNode(template.name));
        link.addEventListener("click", async (event) => {
            event.preventDefault();
            // The menu lives inside the button; without this the toggle handler reopens it.
            event.stopPropagation();
            closeHeaderMenus();
            const existingId = codeNameExists(template.name);
            if (existingId) {
                // Snippet with this name already exists — switch to it
                if (isCodeChanged) {
                    const confirmed = await showDialog(
                        "There are unsaved changes, do you want to save before switching?"
                    );
                    if (confirmed) {
                        saveCode(false);
                    }
                }
                populateCodeSelector(existingId);
                loadCode(existingId);
                editorManager.clearHistory();
                editorManager.focus();
                return;
            }
            currentId = generateId();
            if (getFileExtension(template.path) === "zip") {
                await loadZipTemplate(currentId, template.name, template.path);
            } else {
                await loadBrsTemplate(currentId, template.name, template.path);
            }
            populateCodeSelector(currentId);
            loadCode(currentId);
            editorManager.focus();
        });
        li.appendChild(link);
        templateList.appendChild(li);
    }
}

function closeHeaderMenus() {
    for (const [, menu] of headerMenus) {
        menu.style.display = "none";
    }
}

function loadCode(id: string) {
    if (codeSnippetExists(id)) {
        if (currentApp.running) {
            brs.terminate(brs.AppExitReason.UserNav);
            clearTerminal();
        }
        currentId = id;
        // Open the file the tree selected, so the editor and the save target always agree.
        // Without any main.brs nothing is selected and saving is refused, so the fallback
        // just leaves the editor empty.
        const entry = loadCodeSnippet(id) || "source/main.brs";
        unchangedCode = loadFile(`/code/${id}/${entry}`) ?? "";
        lastState.codeId = id;
        saveState();
        markCodeAsSaved();
    } else {
        showToast("Could not find the code in the Local Storage!", 3000, true);
    }
}

function renameCode() {
    if (currentId && codeSnippetExists(currentId)) {
        actionType.value = "rename";
        const codeName = codeSelect.options[codeSelect.selectedIndex].text;
        codeForm.codeName.value = codeName.replace(/^• /, "");
        codeDialog.showModal();
    } else {
        showToast("There is no code snippet selected to rename!", 3000, true);
    }
}

function saveAsCode() {
    const code = editorManager.getValue();
    if (!code?.trim()) {
        showToast("There is no Source Code to save", 3000, true);
        return;
    }
    if (currentId && codeSnippetExists(currentId)) {
        actionType.value = "saveas";
        const codeName = codeSelect.options[codeSelect.selectedIndex].text + " (Copy)";
        codeForm.codeName.value = codeName.replace(/^• /, "");
    } else {
        actionType.value = "save";
        codeForm.codeName.value = "";
    }
    codeDialog.showModal();
}

async function deleteCode() {
    if (currentId && codeSnippetExists(currentId)) {
        const confirmed = await showDialog("Are you sure you want to delete this code?");
        if (confirmed) {
            deleteCodeSnippet(currentId);
            currentId = generateId();
            resetApp(true);
            resetFileTree(currentId);
            unchangedCode = "";
            showToast("Code deleted from the browser local storage!", 3000);
        }
    } else {
        showToast("There is no code snippet selected to delete!", 3000, true);
    }
}

function exportCode() {
    let codeContent = editorManager.getValue();
    if (codeContent && codeContent.trim() !== "") {
        exportCodeSnippet(currentId);
    } else {
        showToast("There is no Code Snippet to Export", 3000, true);
    }
}

function importCode() {
    importCodeSnippet().then(() => {
        showToast("Code snippet(s) imported to the browser local storage!", 3000);
        if (currentId) {
            populateCodeSelector(currentId);
            updateCodeSelector(currentId, isCodeChanged);
        } else {
            resetApp(true);
        }
    });
}

function resetApp(populate: boolean) {
    if (populate) {
        populateCodeSelector("");
    }
    if (currentApp.running) {
        brs.terminate(brs.AppExitReason.UserNav);
        clearTerminal();
    }
    const ctx = displayCanvas.getContext("2d", { alpha: false });
    ctx?.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
    unchangedCode = "";
    editorManager.setValue("");
    editorManager.setMode("brightscript");
    editorManager.focus();
    lastState.codeId = "";
    saveState();
    markCodeAsSaved();
}

function shareCode() {
    let code = editorManager.getValue();
    if (code && code.trim() !== "") {
        if (codeSelect.value !== "0") {
            let codeName = codeSelect.options[codeSelect.selectedIndex].text.replace(/^• /, "");
            code = `@=${codeName}=@${code}`;
        }
        const data = {
            id: currentId,
            code: code,
        };
        getShareUrl(data).then(function (shareLink: string) {
            navigator.clipboard.writeText(shareLink);
            if (shareLink.length > 2048) {
                showToast(
                    "Share URL copied to clipboard, but it's longer than 2048 bytes, consider exporting as a file instead!",
                    7000,
                    true
                );
            } else {
                showToast("Share URL copied to clipboard");
            }
        });
    } else {
        showToast("There is no Source Code to share", 3000, true);
    }
}

function toggleFileTree() {
    lastState.showFileTree = folderStructure.style.display === "none";
    setFileTreeVisible(lastState.showFileTree);
    saveState();

    editorManager.layout();
    editorManager.focus();
}

function saveCode(toast?: any) {
    const code = editorManager.getValue();
    if (!code?.trim()) {
        showToast("There is no Source Code to save", 3000, true);
        return;
    }
    if (codeSelect.value === "0") {
        actionType.value = "save";
        codeDialog.showModal();
        return;
    }
    const codeName = codeSelect.options[codeSelect.selectedIndex].text.replace(/^• /, "");
    if (saveCodeSnippet(currentId, code)) {
        codeSelect.options[codeSelect.selectedIndex].text = codeName;
        unchangedCode = code;
        if (typeof toast !== "boolean" || toast) {
            showToast(
                "Code saved in the browser local storage!\nTo share it use the Share button.",
                5000
            );
        }
        markCodeAsSaved();
    }
}

codeDialog.addEventListener("close", (e) => {
    if (codeDialog.returnValue === "ok") {
        const codeName = codeForm.codeName.value.trim();
        if (codeName.length < 3) {
            showToast("Code snippet name must have least 3 characters!", 3000, true);
            resetDialog();
            return;
        }
        if (codeNameExists(codeName)) {
            showToast("There is already a code snippet with this Name!", 3000, true);
            resetDialog();
            return;
        }
        const code = editorManager.getValue();
        if (actionType.value === "rename") {
            renameCodeSnippet(currentId, codeName);
            populateCodeSelector(currentId);
            showToast("Code snippet renamed in the browser local storage.", 5000);
            resetDialog();
            return;
        } else if (actionType.value === "saveas") {
            const oldId = currentId;
            currentId = generateId();
            saveCodeSnippetAs(oldId, currentId, codeName);
            saveCodeSnippet(currentId, code);
            // The tree now shows the copy: keep its folders as they are, under the new id.
            fileTree.setContext(currentId, oldId);
        } else {
            saveCodeSnippetMaster(currentId, codeName, code);
        }
        unchangedCode = code;
        lastState.codeId = currentId;
        saveState();
        populateCodeSelector(currentId);
        showToast(
            "Code saved in the browser local storage!\nTo share it use the Share button.",
            5000
        );
        markCodeAsSaved();
    }
    resetDialog();
});

function resetDialog() {
    codeDialog.returnValue = "";
    codeForm.codeName.value = "";
    editorManager.focus();
}

function runCode() {
    if (hasManifest(currentId)) {
        if (isCodeChanged) saveCode(false);
        const zipData = createZipFromCodeSnippet(currentId);
        if (zipData) {
            runZip(`${appId}.zip`, zipData.buffer);
        } else {
            showToast("There was an error creating the ZIP file!", 3000, true);
        }
        return;
    }
    const code = editorManager.getValue();
    if (code && code.trim() !== "") {
        try {
            if (codeSelect.value !== "0" && isCodeChanged) {
                saveCode(false);
            }
            brs.execute(`main.brs`, editorManager.getValue(), {
                clearDisplayOnExit: false,
                debugOnCrash: true,
                muteSound: !audioSwitch.checked,
                logRendezvous: rendezvousSwitch.checked,
            });
        } catch (e: any) {
            console.log(e); // Check EvalError object
            terminal.output(`${e.name}: ${e.message}`);
            scrollToBottom();
        }
    } else {
        showToast("There is no Source Code to run", 3000, true);
    }
}

function runZip(pkg: string, zipData: ArrayBufferLike) {
    brs.execute(
        pkg,
        zipData,
        {
            clearDisplayOnExit: false,
            debugOnCrash: true,
            muteSound: !audioSwitch.checked,
            logRendezvous: rendezvousSwitch.checked,
        },
        new Map([["source", "auto-run-dev"]])
    );
}

function startDebug() {
    if (currentApp.running) {
        brs.debug("break");
    } else {
        showToast("There is nothing running to debug", 3000, true);
    }
}

function resumeExecution() {
    if (currentApp.running) {
        brs.debug("cont");
    }
}

function endExecution() {
    if (currentApp.running) {
        brs.terminate(brs.AppExitReason.UserNav);
    } else {
        showToast("There is nothing running to terminate", 3000, true);
    }
}

function clearTerminal() {
    terminal.clear();
}

// Switches Events
themeSwitch.addEventListener("click", (e) => {
    themeIcon.className = themeSwitch.checked ? "icon-moon" : "icon-sun";
    lastState.darkTheme = themeSwitch.checked;
    setTheme(lastState.darkTheme);
    saveState();
});

audioSwitch.addEventListener("click", (e) => {
    audioIcon.className = audioSwitch.checked ? "icon-sound-on" : "icon-sound-off";
    lastState.audio = audioSwitch.checked;
    brs.setAudioMute(!lastState.audio);
    saveState();
});

rendezvousSwitch.addEventListener("click", (e) => {
    lastState.logRendezvous = rendezvousSwitch.checked;
    brs.setRendezvousLog(lastState.logRendezvous);
    saveState();
});

consoleColorsSwitch.addEventListener("click", (e) => {
    colorizeConsoleLogs = consoleColorsSwitch.checked;
    lastState.colorizeConsole = colorizeConsoleLogs;
    saveState();
});

keyboardSwitch.addEventListener("click", controlModeSwitch);
gamePadSwitch.addEventListener("click", controlModeSwitch);

function controlModeSwitch() {
    brs.setControlMode({
        keyboard: keyboardSwitch.checked,
        gamePads: gamePadSwitch.checked,
    });
    lastState.keys = keyboardSwitch.checked;
    lastState.gamePads = gamePadSwitch.checked;
    saveState();
    displayCanvas.focus();
}

//Keyboard Event
function hotKeys(event: KeyboardEvent) {
    // The tree and its resize handle use arrows and Home/End themselves.
    const treeFocused =
        fileSystemDiv.contains(document.activeElement) || document.activeElement === treeResizer;
    brs.setControlMode({
        // Arrow keys in the editor or the file tree navigate there, not the running app.
        keyboard: editorManager.hasFocus() || treeFocused ? false : keyboardSwitch.checked,
        gamePads: gamePadSwitch.checked,
    });
    if (isHotKey(event, "KeyR")) {
        event.preventDefault();
        runCode();
    } else if (isHotKey(event, "KeyS")) {
        event.preventDefault();
        saveCode();
    } else if (isHotKey(event, "KeyL")) {
        event.preventDefault();
        clearTerminal();
    } else if (currentApp.running) {
        if (
            (isMacOS && event.code === "KeyC" && event.ctrlKey) ||
            (!isMacOS && event.code === "KeyB" && event.ctrlKey)
        ) {
            event.preventDefault();
            startDebug();
        } else if (
            (isMacOS && event.code === "Escape" && event.ctrlKey) ||
            (!isMacOS && event.code === "Home" && !treeFocused)
        ) {
            event.preventDefault();
            endExecution();
        }
    }
}

function isHotKey(event: KeyboardEvent, keyCode: string) {
    return (
        (isMacOS && event.code === keyCode && event.metaKey) ||
        (!isMacOS && event.code === keyCode && event.ctrlKey)
    );
}

// Resize Events
function resizeColumn() {
    isResizing = true;
}

function resizeCanvas() {
    const rightRect = rightContainer.getBoundingClientRect();
    let width = rightRect.width;
    let height = Math.trunc((width * 9) / 16);
    // The display shares its column with the console, so cap its height and let
    // the 16:9 ratio give back the width. Stacked layout gets the tighter cap
    // because the column is only half as tall to begin with. The column is
    // `flex: 1 1 0`, so its height doesn't depend on the canvas — measuring it
    // here can't feed back into the size we're computing.
    const maxHeight =
        globalThis.innerWidth < 1220
            ? Math.trunc(rightRect.height / 2)
            : rightRect.height - 2 * HEADER_HEIGHT - MIN_CONSOLE_HEIGHT;
    if (height > maxHeight) {
        height = Math.max(maxHeight, 0);
        width = Math.trunc((height * 16) / 9);
    }
    brs.redraw(false, width, height);
}

function onResize() {
    if (globalThis.innerWidth < 1220) {
        codeColumn.style.width = "100%";
    } else {
        // Restore whatever the separator was last dragged to (empty string falls
        // back to the stylesheet default).
        codeColumn.style.width = draggedCodeWidth;
        rightContainer.style.width = draggedRightWidth;
    }
    resizeCanvas();
    editorManager.layout();
    scrollToBottom();
}

function onMouseMove(e: any) {
    if (!isResizing) {
        return;
    }
    e.preventDefault();
    if (layoutContainer && rightContainer && codeColumn && consoleColumn) {
        const { x, width } = layoutContainer.getBoundingClientRect();
        const separatorPosition = width - (e.clientX - x);
        const codeColumnWidth = `${width - separatorPosition}px`;

        const rightRect = rightContainer.getBoundingClientRect();
        draggedCodeWidth = codeColumnWidth;
        draggedRightWidth = `${rightRect.width}px`;
        codeColumn.style.width = draggedCodeWidth;
        rightContainer.style.width = draggedRightWidth;
        resizeCanvas();

        setTimeout(() => {
            editorManager.layout();
        }, 0);
    }
}

function onMouseUp() {
    if (isResizing) {
        resizeCanvas();
        scrollToBottom();
        editorManager.layout();
    }
    isResizing = false;
}

function onMouseDown(event: Event) {
    if (isResizing) {
        event.preventDefault();
    }
}

// Helper Functions
function getParameterByName(name: string, url = globalThis.location.href) {
    name = name.replaceAll(/[[\]]/g, "\\$&");
    const regex = new RegExp("[?&]" + name + "(=([^&#]*)|&|#|$)"),
        results = regex.exec(url);
    if (!results) return null;
    if (!results[2]) return "";
    return decodeURIComponent(results[2].replaceAll("+", " "));
}

function getCodeFromToken(token: string) {
    return codec.decompress(token).then(function (data: any[]) {
        const result = {
            id: data[0] ?? null,
            code: data[1] ?? "",
        };
        return result;
    });
}

function getShareUrl(suite: any) {
    if (!suite) {
        return Promise.resolve(null);
    }
    //compress the object
    const data = [suite.id, suite.code];
    return codec.compress(data).then(function (text: string) {
        return getBaseUrl() + "?code=" + text;
    });
}

function getBaseUrl(): string {
    let url = globalThis.location.origin + globalThis.location.pathname;
    if (url.endsWith("/")) {
        url = url.slice(0, -1);
    }
    return url;
}

function loadState() {
    let state = {
        codeId: "",
        audio: true,
        keys: true,
        gamePads: true,
        logRendezvous: false,
        colorizeConsole: true,
        darkTheme: isDarkTheme(),
        showFileTree: true,
        // Width the file tree was dragged to, as a CSS length; "" keeps the stylesheet default.
        treeWidth: "",
        indentationType: "spaces" as "spaces" | "tabs",
        indentationSize: 4,
    };
    const savedState = localStorage.getItem(`${appId}.state`);
    if (savedState) {
        state = Object.assign(state, JSON.parse(savedState));
    }
    return state;
}

function saveState() {
    localStorage.setItem(`${appId}.state`, JSON.stringify(lastState));
}

function setIndentationType(type: "spaces" | "tabs") {
    lastState.indentationType = type;
    saveState();

    // Update checkmarks
    const spacesCheck = document.getElementById("indent-spaces-check") as HTMLElement;
    const tabsCheck = document.getElementById("indent-tabs-check") as HTMLElement;

    if (type === "spaces") {
        spacesCheck.style.visibility = "visible";
        tabsCheck.style.visibility = "hidden";
    } else {
        spacesCheck.style.visibility = "hidden";
        tabsCheck.style.visibility = "visible";
    }

    // Update Monaco editor settings
    editorManager.setIndentationType(type === "spaces");
}

function setIndentationSize(size: number) {
    lastState.indentationSize = size;
    saveState();

    // Update checkmarks
    const check2 = document.getElementById("indent-size-2-check") as HTMLElement;
    const check3 = document.getElementById("indent-size-3-check") as HTMLElement;
    const check4 = document.getElementById("indent-size-4-check") as HTMLElement;

    check2.style.visibility = size === 2 ? "visible" : "hidden";
    check3.style.visibility = size === 3 ? "visible" : "hidden";
    check4.style.visibility = size === 4 ? "visible" : "hidden";

    // Update Monaco editor settings
    editorManager.setIndentationSize(size);
}

// Theme Management
function isDarkTheme() {
    return globalThis.matchMedia("(prefers-color-scheme: dark)")?.matches;
}
function setTheme(dark: boolean) {
    const theme = dark ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.body.style.colorScheme = theme;
    codeColumn.style.colorScheme = theme;
    consoleColumn.style.colorScheme = theme;
    rightContainer.style.colorScheme = theme;
    activeTheme = theme;
    terminal.setColorTheme(activeTheme);
    terminal.setCustomPatterns(getBrsConsolePatterns(activeTheme, COLOR_THEMES), false);
    if (editorManager) {
        editorManager.setTheme(theme);
    }
}

// Event Listeners
globalThis.addEventListener("load", main, false);
globalThis.addEventListener("resize", onResize, false);
document.addEventListener("keydown", hotKeys, false);
document.addEventListener("mousemove", onMouseMove, false);
document.addEventListener("mouseup", onMouseUp, false);
document.addEventListener("mousedown", onMouseDown, false);
globalThis.addEventListener("beforeunload", (event) => {
    if (isCodeChanged) {
        const confirmationMessage = "You have unsaved changes. Are you sure you want to leave?";
        event.returnValue = confirmationMessage; // Standard way to display a confirmation dialog
        return confirmationMessage; // For some browsers
    }
    return null;
});

export function initFolderStructure() {
    const codeContent = document.querySelector(".code-content");
    // Until a saved snippet loads, show the tree of the new one.
    resetFileTree(currentId);

    fileTree.on("select", ({ path }) => {
        const file = `/code/${currentId}/${path}`;
        if (isImageFile(file)) {
            showImage(file);
            return;
        }
        // Any file other than an image closes the preview, even the one already open.
        hideImage();
        // A new snippet only exists in the editor until it is saved: nothing to load.
        if (lastSelectedFile === file || !codeSnippetExists(currentId)) {
            editorManager.focus();
            return;
        }
        if (codeSelect.value !== "0" && isCodeChanged) {
            saveCode(false);
        }
        if (loadFile(file) !== undefined) {
            highlightSelectedFile(path);
        }
        editorManager.focus();
    });

    codeContent?.addEventListener("click", (event) => {
        const target = event.target as HTMLElement;
        if (
            !target.closest(".folder-structure") &&
            !target.closest(".tree-resizer") &&
            !target.closest(".monaco-editor")
        ) {
            editorManager.focus();
        }
    });
}

function loadFile(filePath: string) {
    // Load the file content based on the fileName
    const fileContent = readFileContent(filePath);
    let mode;
    const extension = getFileExtension(filePath);
    switch (extension) {
        case "brs":
            mode = "brightscript";
            break;
        case "xml":
            mode = "xml";
            break;
        case "json":
            mode = "json";
            break;
        case "":
            mode = "ini"; // Monaco uses "ini" for properties files
            break;
        default:
            showToast("Unknown file cannot be loaded in the code editor.", 3000, true);
            return;
    }
    lastSelectedFile = filePath;
    editorManager.setValue(fileContent);
    editorManager.setMode(mode);
    markCodeAsSaved();
    editorManager.focus();
    return fileContent;
}
