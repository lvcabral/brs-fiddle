/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetDom, resetFs, writeTree } from "./fs-helpers";
import {
    applyTreeWidth,
    buildTree,
    clampTreeWidth,
    defaultTree,
    FileTree,
    findNode,
    initTreeResizer,
    MIN_TREE_WIDTH,
    TreeNode,
} from "../src/file-tree";
import { fileTree, loadCodeSnippet, resetFileTree } from "../src/snippets";

const ID = "aaaaaaaaaa";
const OTHER_ID = "bbbbbbbbbb";

const SG_FILES = {
    ".snippet": "Scene Graph",
    manifest: "title=Test",
    "source/main.brs": "sub main()\nend sub",
    "components/MainScene.xml": "<component/>",
    "components/MainScene.brs": "sub init()\nend sub",
    "components/items/Item.xml": "<component/>",
    "images/logo.png": new Uint8Array([137, 80, 78, 71]),
};

function paths(nodes: TreeNode[]): string[] {
    return nodes.flatMap((n) => [n.path, ...paths(n.children ?? [])]);
}

function item(container: HTMLElement, path: string): HTMLLIElement {
    const found = Array.from(container.querySelectorAll<HTMLLIElement>("li")).find(
        (li) => li.dataset.path === path
    );
    if (!found) {
        throw new Error(`no tree item for ${path}`);
    }
    return found;
}

function press(target: HTMLElement, key: string) {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function newTree() {
    const container = document.createElement("div");
    document.body.append(container);
    return { container, tree: new FileTree(container) };
}

describe("buildTree", () => {
    beforeEach(async () => {
        await resetFs();
        resetDom();
    });

    it("lists folders first, sorted by name, and hides dot-files", () => {
        writeTree(ID, SG_FILES);

        expect(paths(buildTree(`/code/${ID}`))).toEqual([
            "components",
            "components/items",
            "components/items/Item.xml",
            "components/MainScene.brs",
            "components/MainScene.xml",
            "images",
            "images/logo.png",
            "source",
            "source/main.brs",
            "manifest",
        ]);
    });

    it("sorts numbered names naturally", () => {
        writeTree(ID, { "images/img10.png": "", "images/img2.png": "", "images/img1.png": "" });

        const images = findNode(buildTree(`/code/${ID}`), "images");
        expect(images?.children?.map((n) => n.name)).toEqual(["img1.png", "img2.png", "img10.png"]);
    });
});

describe("FileTree", () => {
    let container: HTMLElement;
    let tree: FileTree;

    beforeEach(() => {
        document.querySelector("div.test-tree")?.remove();
        ({ container, tree } = newTree());
        container.className = "test-tree";
        tree.setContext(ID);
    });

    const model: TreeNode[] = [
        {
            name: "components",
            path: "components",
            kind: "folder",
            children: [
                { name: "Scene.xml", path: "components/Scene.xml", kind: "file" },
                { name: "Scene.brs", path: "components/Scene.brs", kind: "file" },
            ],
        },
        ...defaultTree(),
        { name: "manifest", path: "manifest", kind: "file" },
    ];

    it("renders an ARIA tree with one tab stop", () => {
        tree.render(model, "source/main.brs");

        expect(container.querySelector('ul[role="tree"]')).not.toBeNull();
        const folder = item(container, "components");
        expect(folder.getAttribute("role")).toBe("treeitem");
        expect(folder.getAttribute("aria-expanded")).toBe("true");
        expect(folder.getAttribute("aria-level")).toBe("1");
        expect(item(container, "components/Scene.xml").getAttribute("aria-level")).toBe("2");
        expect(item(container, "manifest").hasAttribute("aria-expanded")).toBe(false);

        const main = item(container, "source/main.brs");
        expect(main.classList.contains("selected")).toBe(true);
        expect(main.getAttribute("aria-selected")).toBe("true");
        expect(container.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
        expect(main.tabIndex).toBe(0);
        expect(tree.getSelectedPath()).toBe("source/main.brs");
    });

    it("renders file names as text, never as markup", () => {
        const hostile = '<img src=x onerror="alert(1)">.brs';
        tree.render([{ name: hostile, path: hostile, kind: "file" }]);

        expect(container.querySelector("img")).toBeNull();
        expect(container.querySelector(".tree-label")?.textContent).toBe(hostile);
    });

    it("collapses and expands folders, reporting each change", () => {
        tree.render(model);
        const toggles: unknown[] = [];
        tree.on("toggle", (detail) => toggles.push(detail));

        item(container, "components")
            .querySelector(".tree-row")
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(item(container, "components").getAttribute("aria-expanded")).toBe("false");
        expect(tree.isExpanded("components")).toBe(false);

        tree.expand("components");
        tree.expand("components"); // no-op, no second event
        expect(item(container, "components").getAttribute("aria-expanded")).toBe("true");
        expect(toggles).toEqual([
            { path: "components", kind: "folder", expanded: false },
            { path: "components", kind: "folder", expanded: true },
        ]);
    });

    it("keeps collapsed folders across re-renders of the same snippet only", () => {
        tree.render(model);
        tree.collapse("components");

        tree.render(model);
        expect(tree.isExpanded("components")).toBe(false);

        tree.setContext(OTHER_ID);
        tree.render(model);
        expect(tree.isExpanded("components")).toBe(true);

        tree.setContext(ID);
        tree.render(model);
        expect(tree.isExpanded("components")).toBe(false);
    });

    it("seeds a new context from another one (Save As)", () => {
        tree.render(model);
        tree.collapse("components");

        tree.setContext(OTHER_ID, ID);
        tree.expand("source"); // already open: no-op
        tree.collapse("source");
        expect(tree.isExpanded("components")).toBe(false);

        tree.setContext(ID); // the original keeps its own state
        tree.render(model);
        expect(tree.isExpanded("components")).toBe(false);
        expect(tree.isExpanded("source")).toBe(true);
    });

    it("does not re-open a collapsed folder just because the selection is inside it", () => {
        tree.render(model);
        tree.collapse("source");

        tree.render(model, "source/main.brs");
        expect(tree.isExpanded("source")).toBe(false);
        // the tab stop moves to an item the user can actually see
        expect(item(container, "source/main.brs").tabIndex).toBe(-1);
        expect(item(container, "components").tabIndex).toBe(0);

        tree.select("source/main.brs"); // an explicit selection does reveal it
        expect(tree.isExpanded("source")).toBe(true);
    });

    it("asks to open a file on click, including on its icon, without selecting it itself", () => {
        tree.render(model);
        const onSelect = vi.fn();
        tree.on("select", onSelect);

        item(container, "manifest")
            .querySelector("i")
            ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

        expect(onSelect).toHaveBeenCalledWith(
            { path: "manifest", kind: "file" },
            expect.anything()
        );
        expect(tree.getSelectedPath()).toBe("");
    });

    it("clears the selection for an empty or unknown path", () => {
        tree.render(model, "manifest");
        tree.select("does/not/exist");

        expect(tree.getSelectedPath()).toBe("");
        expect(container.querySelector(".selected")).toBeNull();
    });

    it("navigates with the keyboard following the ARIA tree pattern", () => {
        tree.render(model);
        const onSelect = vi.fn();
        tree.on("select", onSelect);
        const focused = () => (document.activeElement as HTMLElement).dataset.path;

        item(container, "components").focus();
        press(item(container, "components"), "ArrowLeft"); // collapse
        expect(tree.isExpanded("components")).toBe(false);
        press(item(container, "components"), "ArrowDown"); // skips hidden children
        expect(focused()).toBe("source");
        press(item(container, "source"), "ArrowRight"); // already open: first child
        expect(focused()).toBe("source/main.brs");
        press(item(container, "source/main.brs"), "ArrowLeft"); // file: go to parent
        expect(focused()).toBe("source");
        press(item(container, "source"), "End");
        expect(focused()).toBe("manifest");
        press(item(container, "manifest"), "Enter");
        expect(onSelect).toHaveBeenCalledWith(
            { path: "manifest", kind: "file" },
            expect.anything()
        );
        press(item(container, "manifest"), "Home");
        expect(focused()).toBe("components");
        press(item(container, "components"), "ArrowRight"); // closed: expand
        expect(tree.isExpanded("components")).toBe(true);
        press(item(container, "components"), " "); // Space toggles a folder
        expect(tree.isExpanded("components")).toBe(false);

        expect(container.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    });

    it("lets a context-menu listener suppress the browser menu", () => {
        tree.render(model);
        tree.on("itemcontextmenu", (detail, event) => {
            expect(detail).toMatchObject({ path: "components/Scene.brs", kind: "file" });
            event.preventDefault();
        });

        const menu = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
        item(container, "components/Scene.brs").dispatchEvent(menu);

        expect(menu.defaultPrevented).toBe(true);
    });
});

describe("snippet tree", () => {
    beforeEach(async () => {
        await resetFs();
        resetDom();
    });

    it("loadCodeSnippet renders the snippet and selects its entry point", () => {
        writeTree(ID, SG_FILES);
        expect(loadCodeSnippet(ID)).toBe("source/main.brs");

        expect(fileTree.getSelectedPath()).toBe("source/main.brs");
        const labels = Array.from(document.querySelectorAll("#file-system .tree-label")).map(
            (el) => el.textContent
        );
        expect(labels).not.toContain(".snippet");
        expect(labels).toContain("logo.png");
    });

    it("loadCodeSnippet returns a root main.brs so the editor opens the file it will save", () => {
        writeTree(ID, { ".snippet": "Imported", "main.brs": "print 1", "lib/util.brs": "" });

        expect(loadCodeSnippet(ID)).toBe("main.brs");
        expect(fileTree.getSelectedPath()).toBe("main.brs");
    });

    it("loadCodeSnippet selects nothing when there is no main.brs", () => {
        writeTree(ID, { ".snippet": "No entry", "lib/util.brs": "" });

        expect(loadCodeSnippet(ID)).toBe("");
        expect(fileTree.getSelectedPath()).toBe("");
    });

    it("resetFileTree shows the new-snippet tree with main.brs addressable", () => {
        resetFileTree(OTHER_ID);

        const main = document.querySelector<HTMLLIElement>(
            '#file-system li[data-path="source/main.brs"]'
        );
        expect(main?.classList.contains("selected")).toBe(true);
    });
});

describe("tree width", () => {
    it("clamps between the minimum and half the code area", () => {
        expect(clampTreeWidth(10, 1000)).toBe(MIN_TREE_WIDTH);
        expect(clampTreeWidth(300.4, 1000)).toBe(300);
        expect(clampTreeWidth(900, 1000)).toBe(500);
        // a container too narrow for the minimum still gets the minimum
        expect(clampTreeWidth(200, 100)).toBe(MIN_TREE_WIDTH);
    });

    it("applies a dragged width and restores the stylesheet default", () => {
        const panel = document.createElement("div");

        applyTreeWidth(panel, "250px");
        expect(panel.style.width).toBe("250px");
        expect(panel.style.maxWidth).toBe("50%");

        applyTreeWidth(panel, "");
        expect(panel.style.width).toBe("");
        expect(panel.style.maxWidth).toBe("");
    });
});

describe("initTreeResizer", () => {
    function setup() {
        const area = document.createElement("div");
        const panel = document.createElement("div");
        const handle = document.createElement("div");
        area.append(panel, handle);
        document.body.append(area);
        // jsdom implements no pointer capture; the resizer only needs these three calls.
        let captured = false;
        handle.setPointerCapture = () => {
            captured = true;
        };
        handle.hasPointerCapture = () => captured;
        handle.releasePointerCapture = () => {
            captured = false;
        };
        const onResizeEnd = vi.fn();
        initTreeResizer(panel, handle, { onResizeEnd });
        return { panel, handle, onResizeEnd };
    }

    const pointer = (type: string) => new MouseEvent(type, { button: 0, bubbles: true });

    it("ends the drag exactly once when the browser takes the pointer capture away", () => {
        const { handle, onResizeEnd } = setup();

        handle.dispatchEvent(pointer("pointerdown"));
        expect(document.body.classList.contains("tree-resizing")).toBe(true);

        handle.dispatchEvent(pointer("lostpointercapture"));
        handle.dispatchEvent(pointer("pointerup"));

        expect(document.body.classList.contains("tree-resizing")).toBe(false);
        expect(handle.classList.contains("dragging")).toBe(false);
        expect(onResizeEnd).toHaveBeenCalledTimes(1);
    });

    it("exposes its range and value to assistive technology", () => {
        const { handle, panel, onResizeEnd } = setup();
        expect(handle.getAttribute("aria-valuemin")).toBe(String(MIN_TREE_WIDTH));

        handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));

        // jsdom has no layout, so the width clamps to the minimum
        expect(panel.style.width).toBe(`${MIN_TREE_WIDTH}px`);
        expect(onResizeEnd).toHaveBeenCalledWith(`${MIN_TREE_WIDTH}px`);
        expect(handle.hasAttribute("aria-valuenow")).toBe(true);
        expect(handle.getAttribute("aria-valuetext")).toMatch(/pixels$/);
    });
});
