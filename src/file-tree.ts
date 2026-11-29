/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/
import * as fs from "@zenfs/core";
import { getIcon } from "./util";

export type NodeKind = "file" | "folder";

/** One entry of a snippet's file tree. `path` is relative to the snippet root, `/`-separated. */
export interface TreeNode {
    name: string;
    path: string;
    kind: NodeKind;
    children?: TreeNode[];
}

/** Operations the tree is meant to offer later; declared now so callers can be written against it. */
export type FileTreeAction = "new-file" | "new-folder" | "rename" | "delete" | "move" | "copy";

export interface FileTreeItemDetail {
    path: string;
    kind: NodeKind;
}

export interface FileTreeEventMap {
    /**
     * The user asked to open a file (click, Enter or Space). The tree does not change its
     * selection on its own: the listener decides, and calls `select()` if it opened the file.
     */
    select: FileTreeItemDetail;
    /** A folder was expanded or collapsed. */
    toggle: FileTreeItemDetail & { expanded: boolean };
    /** Right-click on an item. Call `preventDefault()` on the event to suppress the browser menu. */
    itemcontextmenu: FileTreeItemDetail & { x: number; y: number };
}

const ITEM_SELECTOR = 'li[role="treeitem"]';

function compareNodes(a: TreeNode, b: TreeNode) {
    if (a.kind !== b.kind) {
        return a.kind === "folder" ? -1 : 1;
    }
    return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
}

/**
 * Reads `rootPath` from ZenFS into a tree model: folders first, then files, each sorted by name.
 * Dot-entries such as `.snippet` are internal and left out.
 */
export function buildTree(rootPath: string, relPath = ""): TreeNode[] {
    const nodes: TreeNode[] = [];
    const dirPath = relPath ? `${rootPath}/${relPath}` : rootPath;
    for (const name of fs.readdirSync(dirPath)) {
        if (name.startsWith(".")) {
            continue;
        }
        const path = relPath ? `${relPath}/${name}` : name;
        if (fs.statSync(`${rootPath}/${path}`).isDirectory()) {
            nodes.push({ name, path, kind: "folder", children: buildTree(rootPath, path) });
        } else {
            nodes.push({ name, path, kind: "file" });
        }
    }
    return nodes.sort(compareNodes);
}

/** The tree a new, unsaved snippet starts with. */
export function defaultTree(): TreeNode[] {
    return [
        {
            name: "source",
            path: "source",
            kind: "folder",
            children: [{ name: "main.brs", path: "source/main.brs", kind: "file" }],
        },
    ];
}

/** Depth-first search of a tree model. */
export function findNode(nodes: TreeNode[], path: string): TreeNode | undefined {
    for (const node of nodes) {
        if (node.path === path) {
            return node;
        }
        const found = node.children ? findNode(node.children, path) : undefined;
        if (found) {
            return found;
        }
    }
    return undefined;
}

/**
 * Collapsible file tree following the WAI-ARIA tree pattern. It renders a `TreeNode[]` model with
 * DOM APIs only (file names come from user imports, so they never go through `innerHTML`) and
 * reports user intent through events, leaving file system work to the caller.
 *
 * Collapsed folders are remembered per context (the snippet id) for the session, so re-rendering
 * after a save keeps the user's layout while switching snippets starts from their own state.
 */
export class FileTree extends EventTarget {
    private readonly container: HTMLElement;
    private nodes: TreeNode[] = [];
    private selectedPath = "";
    private context = "";
    private readonly collapsedByContext = new Map<string, Set<string>>();

    constructor(container: HTMLElement) {
        super();
        this.container = container;
        container.addEventListener("click", (e) => this.onClick(e));
        container.addEventListener("keydown", (e) => this.onKeyDown(e));
        container.addEventListener("contextmenu", (e) => this.onContextMenu(e));
    }

    /** Typed `addEventListener` that hands the listener the event detail. */
    on<K extends keyof FileTreeEventMap>(
        type: K,
        listener: (detail: FileTreeEventMap[K], event: CustomEvent<FileTreeEventMap[K]>) => void
    ) {
        this.addEventListener(type, (event) => {
            const custom = event as CustomEvent<FileTreeEventMap[K]>;
            listener(custom.detail, custom);
        });
    }

    /**
     * Sets whose collapsed-folder state applies from now on. `copyFrom` seeds it from another
     * context, for a snippet that is a copy of one already on screen (Save As).
     */
    setContext(context: string, copyFrom?: string) {
        this.context = context;
        const source = copyFrom === undefined ? undefined : this.collapsedByContext.get(copyFrom);
        if (source) {
            this.collapsedByContext.set(context, new Set(source));
        }
    }

    getNodes(): TreeNode[] {
        return this.nodes;
    }

    getSelectedPath(): string {
        return this.selectedPath;
    }

    render(nodes: TreeNode[], selectedPath = "") {
        this.nodes = nodes;
        const root = document.createElement("ul");
        root.setAttribute("role", "tree");
        root.setAttribute("aria-label", "Files");
        this.appendItems(root, nodes, 1);
        this.container.replaceChildren(root);
        this.selectedPath = "";
        // No reveal here: a re-render after a save must not re-open a folder the user collapsed.
        this.select(selectedPath, false);
        const visible = this.visibleItems();
        const focusable = visible.find((li) => li.tabIndex === 0) ?? visible[0];
        if (focusable) {
            this.setFocusable(focusable);
        }
    }

    /**
     * Marks `path` as the selected file and, with `reveal`, expands the folders above it. An
     * unknown or empty path clears the selection.
     */
    select(path: string, reveal = true) {
        for (const li of this.items()) {
            const isSelected = li.dataset.path === path;
            li.classList.toggle("selected", isSelected);
            li.setAttribute("aria-selected", String(isSelected));
        }
        const item = this.itemFor(path);
        this.selectedPath = item ? path : "";
        if (item && reveal) {
            this.revealItem(item);
        }
        if (item) {
            this.setFocusable(item);
        }
    }

    isExpanded(path: string): boolean {
        return !this.collapsed().has(path);
    }

    expand(path: string) {
        this.setExpanded(path, true);
    }

    collapse(path: string) {
        this.setExpanded(path, false);
    }

    toggle(path: string) {
        this.setExpanded(path, !this.isExpanded(path));
    }

    private collapsed(): Set<string> {
        let set = this.collapsedByContext.get(this.context);
        if (!set) {
            set = new Set<string>();
            this.collapsedByContext.set(this.context, set);
        }
        return set;
    }

    private setExpanded(path: string, expanded: boolean) {
        const item = this.itemFor(path);
        if (item?.dataset.kind !== "folder" || this.isExpanded(path) === expanded) {
            return;
        }
        if (expanded) {
            this.collapsed().delete(path);
        } else {
            this.collapsed().add(path);
        }
        item.setAttribute("aria-expanded", String(expanded));
        this.emit("toggle", { path, kind: "folder", expanded });
    }

    private appendItems(parent: HTMLUListElement, nodes: TreeNode[], level: number) {
        for (const node of nodes) {
            const li = document.createElement("li");
            li.setAttribute("role", "treeitem");
            li.setAttribute("aria-level", String(level));
            li.setAttribute("aria-selected", "false");
            li.tabIndex = -1;
            li.dataset.path = node.path;
            li.dataset.kind = node.kind;
            li.dataset.type = node.kind; // kept for existing `[data-type]` selectors

            const row = document.createElement("div");
            row.className = "tree-row";
            row.title = node.path;
            const twisty = document.createElement("span");
            twisty.className = "twisty";
            twisty.setAttribute("aria-hidden", "true");
            const icon = document.createElement("i");
            icon.className = node.kind === "folder" ? "icon-folder-open" : getIcon(node.name);
            const label = document.createElement("span");
            label.className = "tree-label";
            label.textContent = node.name;
            row.append(twisty, icon, label);
            li.append(row);

            if (node.kind === "folder") {
                li.setAttribute("aria-expanded", String(this.isExpanded(node.path)));
                const group = document.createElement("ul");
                group.setAttribute("role", "group");
                this.appendItems(group, node.children ?? [], level + 1);
                li.append(group);
            }
            parent.append(li);
        }
    }

    private items(): HTMLLIElement[] {
        return Array.from(this.container.querySelectorAll<HTMLLIElement>(ITEM_SELECTOR));
    }

    /** Items not hidden inside a collapsed folder, in display order. */
    private visibleItems(): HTMLLIElement[] {
        return this.items().filter((li) => !li.parentElement?.closest('li[aria-expanded="false"]'));
    }

    private itemFor(path: string): HTMLLIElement | undefined {
        // Compared in JS rather than with an attribute selector, so no path needs CSS escaping.
        return path ? this.items().find((li) => li.dataset.path === path) : undefined;
    }

    private itemFromEvent(event: Event): HTMLLIElement | null {
        const target = event.target as HTMLElement | null;
        const item = target?.closest<HTMLLIElement>(ITEM_SELECTOR) ?? null;
        return item && this.container.contains(item) ? item : null;
    }

    private detailOf(item: HTMLLIElement): FileTreeItemDetail {
        return { path: item.dataset.path ?? "", kind: item.dataset.kind as NodeKind };
    }

    /** Expands every folder above `item`. */
    private revealItem(item: HTMLLIElement) {
        let folder = item.parentElement?.closest<HTMLLIElement>(ITEM_SELECTOR);
        while (folder) {
            this.expand(folder.dataset.path ?? "");
            folder = folder.parentElement?.closest<HTMLLIElement>(ITEM_SELECTOR);
        }
    }

    /** Roving tabindex: exactly one item is reachable with Tab. */
    private setFocusable(item: HTMLLIElement) {
        for (const li of this.items()) {
            li.tabIndex = li === item ? 0 : -1;
        }
    }

    private focusItem(item: HTMLLIElement | undefined) {
        if (item) {
            this.setFocusable(item);
            item.focus();
        }
    }

    private activate(item: HTMLLIElement) {
        const detail = this.detailOf(item);
        if (detail.kind === "folder") {
            this.toggle(detail.path);
        } else {
            this.emit("select", detail);
        }
    }

    private firstChildItem(folder: HTMLLIElement): HTMLLIElement | undefined {
        const group = folder.lastElementChild;
        const first = group?.getAttribute("role") === "group" ? group.firstElementChild : null;
        return first ? (first as HTMLLIElement) : undefined;
    }

    private emit<K extends keyof FileTreeEventMap>(type: K, detail: FileTreeEventMap[K]) {
        return this.dispatchEvent(new CustomEvent(type, { detail, cancelable: true }));
    }

    private onClick(event: MouseEvent) {
        const item = this.itemFromEvent(event);
        if (item) {
            this.setFocusable(item);
            this.activate(item);
        }
    }

    private onContextMenu(event: MouseEvent) {
        const item = this.itemFromEvent(event);
        if (item) {
            const detail = { ...this.detailOf(item), x: event.clientX, y: event.clientY };
            if (!this.emit("itemcontextmenu", detail)) {
                event.preventDefault();
            }
        }
    }

    private onKeyDown(event: KeyboardEvent) {
        const item = this.itemFromEvent(event);
        if (!item || event.altKey || event.ctrlKey || event.metaKey) {
            return;
        }
        const visible = this.visibleItems();
        const index = visible.indexOf(item);
        const { path, kind } = this.detailOf(item);
        switch (event.key) {
            case "ArrowDown":
                this.focusItem(visible[index + 1]);
                break;
            case "ArrowUp":
                this.focusItem(visible[index - 1]);
                break;
            case "ArrowRight":
                if (kind === "folder" && !this.isExpanded(path)) {
                    this.expand(path);
                } else if (kind === "folder") {
                    this.focusItem(this.firstChildItem(item));
                }
                break;
            case "ArrowLeft":
                if (kind === "folder" && this.isExpanded(path)) {
                    this.collapse(path);
                } else {
                    const parent = item.parentElement?.closest<HTMLLIElement>(ITEM_SELECTOR);
                    this.focusItem(parent ?? undefined);
                }
                break;
            case "Home":
                this.focusItem(visible[0]);
                break;
            case "End":
                this.focusItem(visible.at(-1));
                break;
            case "Enter":
            case " ":
                this.activate(item);
                break;
            default:
                return;
        }
        event.preventDefault();
    }
}

export const MIN_TREE_WIDTH = 120;
/** Fraction of the code area the tree may take. Keep in sync with the inline `max-width`. */
export const MAX_TREE_RATIO = 0.5;
const KEYBOARD_RESIZE_STEP = 16;

/** Bounds a dragged tree width to `[MIN_TREE_WIDTH, MAX_TREE_RATIO * containerWidth]`. */
export function clampTreeWidth(width: number, containerWidth: number): number {
    const max = Math.max(MIN_TREE_WIDTH, Math.floor(containerWidth * MAX_TREE_RATIO));
    return Math.round(Math.min(Math.max(width, MIN_TREE_WIDTH), max));
}

/** Applies a width from `initTreeResizer` (or saved state) to the panel; `""` restores the CSS. */
export function applyTreeWidth(panel: HTMLElement, width: string) {
    panel.style.width = width;
    panel.style.maxWidth = width ? `${MAX_TREE_RATIO * 100}%` : "";
}

export interface TreeResizerOptions {
    /** Called at most once per animation frame while the width changes. */
    onResize?: (width: string) => void;
    /** Called once a drag, key press or reset is done, with the width to persist. */
    onResizeEnd?: (width: string) => void;
}

/**
 * Makes `handle` resize `panel` horizontally. Pointer events with capture cover mouse, pen and
 * touch; the handle is also focusable and moves with the arrow keys. Double-click resets the width.
 */
export function initTreeResizer(
    panel: HTMLElement,
    handle: HTMLElement,
    { onResize, onResizeEnd }: TreeResizerOptions = {}
) {
    let dragging = false;
    let startX = 0;
    let startWidth = 0;
    let pendingWidth: number | undefined;
    let frame = 0;

    const containerWidth = () => panel.parentElement?.getBoundingClientRect().width ?? 0;
    // A focusable separator must expose its value (WAI-ARIA); refreshed whenever it can change.
    const updateAria = () => {
        const width = Math.round(panel.getBoundingClientRect().width);
        handle.setAttribute("aria-valuemin", String(MIN_TREE_WIDTH));
        handle.setAttribute("aria-valuemax", String(clampTreeWidth(Infinity, containerWidth())));
        handle.setAttribute("aria-valuenow", String(width));
        handle.setAttribute("aria-valuetext", `${width} pixels`);
    };
    const setWidth = (width: number) => {
        applyTreeWidth(panel, `${clampTreeWidth(width, containerWidth())}px`);
        updateAria();
        onResize?.(panel.style.width);
    };
    const flush = () => {
        frame = 0;
        if (pendingWidth !== undefined) {
            setWidth(pendingWidth);
            pendingWidth = undefined;
        }
    };
    // Runs once per drag, however it ends: pointerup, pointercancel, or capture lost to the
    // browser (window blur, the handle being hidden). Without it the page would be left with
    // text selection disabled and the width unsaved.
    const endDrag = () => {
        if (!dragging) {
            return;
        }
        dragging = false;
        if (frame) {
            globalThis.cancelAnimationFrame(frame);
        }
        flush();
        handle.classList.remove("dragging");
        document.body.classList.remove("tree-resizing");
        onResizeEnd?.(panel.style.width);
    };
    const release = (event: PointerEvent) => {
        if (handle.hasPointerCapture(event.pointerId)) {
            handle.releasePointerCapture(event.pointerId);
        }
        endDrag();
    };

    handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) {
            return;
        }
        event.preventDefault();
        dragging = true;
        startX = event.clientX;
        startWidth = panel.getBoundingClientRect().width;
        handle.setPointerCapture(event.pointerId);
        handle.classList.add("dragging");
        document.body.classList.add("tree-resizing");
    });
    handle.addEventListener("pointermove", (event) => {
        if (!dragging) {
            return;
        }
        pendingWidth = startWidth + event.clientX - startX;
        frame ||= globalThis.requestAnimationFrame(flush);
    });
    handle.addEventListener("pointerup", release);
    handle.addEventListener("pointercancel", release);
    handle.addEventListener("lostpointercapture", endDrag);
    handle.addEventListener("focus", updateAria);
    handle.addEventListener("dblclick", () => {
        applyTreeWidth(panel, "");
        updateAria();
        onResize?.("");
        onResizeEnd?.("");
    });
    handle.addEventListener("keydown", (event) => {
        let delta = 0;
        if (event.key === "ArrowLeft") {
            delta = -KEYBOARD_RESIZE_STEP;
        } else if (event.key === "ArrowRight") {
            delta = KEYBOARD_RESIZE_STEP;
        } else {
            return;
        }
        event.preventDefault();
        setWidth(panel.getBoundingClientRect().width + delta);
        onResizeEnd?.(panel.style.width);
    });
    updateAria();
}
