declare module "lzma/src/lzma_worker.js" {
    type Bytes = ArrayLike<number>;
    const LZMA_WORKER: {
        compress(
            data: string | Bytes,
            level: number,
            onFinish: (result: Bytes | null, error?: unknown) => void
        ): void;
        decompress(
            data: Bytes,
            onFinish: (result: string | Bytes | null, error?: unknown) => void
        ): void;
    };
    const lzmaModule: { LZMA_WORKER: typeof LZMA_WORKER };
    export default lzmaModule;
}
declare module "@lvcabral/terminal";
