/*---------------------------------------------------------------------------------------------
 *  BrightScript Fiddle (https://github.com/lvcabral/brs-fiddle)
 *
 *  Copyright (c) 2023-2026 Marcelo Lv Cabral. All Rights Reserved.
 *
 *  Licensed under the MIT License. See LICENSE in the repository root for license information.
 *--------------------------------------------------------------------------------------------*/
import { decode, encode } from "@msgpack/msgpack";
// The package entry point needs Node's `path` and `__dirname`, so load the implementation directly.
import lzmaModule from "lzma/src/lzma_worker.js";

const lzma = lzmaModule.LZMA_WORKER;

/**
 * Codec for the `?code=` share links: MessagePack, then LZMA, then unpadded URL-safe base64.
 *
 * This is the wire format of `json-url`'s "lzma" codec, which created every link shared up to
 * v2.7.0. It must not change, or links already published stop working.
 */
const LZMA_LEVEL = 9;

export async function compressToken(data: unknown): Promise<string> {
    const packed = encode(data);
    const compressed = await new Promise<ArrayLike<number>>((resolve, reject) => {
        lzma.compress(packed, LZMA_LEVEL, (result, error) => {
            if (error || !result) {
                reject(toError(error, "Unable to compress the shared code"));
            } else {
                resolve(result);
            }
        });
    });
    return toBase64Url(Uint8Array.from(compressed));
}

export async function decompressToken(token: string): Promise<unknown> {
    const compressed = fromBase64Url(token);
    const packed = await new Promise<string | ArrayLike<number>>((resolve, reject) => {
        lzma.decompress(compressed, (result, error) => {
            if (error || result === null) {
                reject(toError(error, "Unable to decompress the shared code"));
            } else {
                resolve(result);
            }
        });
    });
    // LZMA-JS returns a string whenever the bytes happen to be valid UTF-8
    return decode(
        typeof packed === "string" ? new TextEncoder().encode(packed) : Uint8Array.from(packed)
    );
}

function toError(error: unknown, fallback: string): Error {
    return error instanceof Error ? error : new Error(fallback);
}

function toBase64Url(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) {
        binary += String.fromCodePoint(byte);
    }
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(text: string): Uint8Array {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (char) => char.codePointAt(0) ?? 0);
}
