/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compressToken, decompressToken } from "../src/share-codec";
// Captured from json-url 3.1.0's browser bundle, the codec that shipped up to v2.7.0.
import tokens from "./fixtures/json-url-3.1.0-tokens.json";

const cases: Record<keyof typeof tokens, [string | null, string]> = {
    simple: ["V1StGXR8_Z", 'sub main()\n    print "Hello World!"\nend sub\n'],
    named: ["V1StGXR8_Z", '@=My Snippet=@sub main()\n    print "Hi"\nend sub\n'],
    unicode: ["abcdefghij", 'print "Olá, 世界 🚀"\n'],
    empty: ["abcdefghij", ""],
    nullId: [null, "print 1"],
    str8: ["abcdefghij", "x".repeat(200)],
    str16: ["abcdefghij", "print 1\n".repeat(100)],
    str32: ["abcdefghij", "print 1\n".repeat(9000)],
    template: ["abcdefghij", readFileSync("src/templates/ball-boing.brs", "utf8")],
};
const names = Object.keys(cases) as (keyof typeof tokens)[];

describe("share link codec", () => {
    it.each(names)("decodes a link created by json-url: %s", async (name) => {
        expect(await decompressToken(tokens[name])).toEqual(cases[name]);
    });

    it.each(names)("creates the same token json-url did: %s", async (name) => {
        expect(await compressToken(cases[name])).toBe(tokens[name]);
    });

    it("creates tokens that need no URL escaping", async () => {
        const token = await compressToken(cases.template);
        expect(encodeURIComponent(token)).toBe(token);
    });

    it.each(["not a token!", "AAAA", tokens.simple.slice(0, 40)])(
        "rejects a corrupt token: %s",
        async (token) => {
            await expect(decompressToken(token)).rejects.toThrow();
        }
    );
});
