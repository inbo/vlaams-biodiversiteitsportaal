import fs from "fs/promises";
import { createWriteStream } from "fs";
import { open } from "fs/promises";
import { basename, dirname, resolve, sep } from "path";
import { pipeline } from "stream/promises";
import yauzl from "yauzl";

const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

/**
 * Extracts a zip into outputFolder. Only regular files and folders are written:
 * symlinks are skipped, and every path must stay inside outputFolder
 * (yauzl already refuses absolute paths and "..").
 */
async function unzip(zipPath: string, outputFolder: string): Promise<void> {
    const root = resolve(outputFolder);
    const zip = await yauzl.openPromise(zipPath, { lazyEntries: true });
    try {
        await new Promise<void>((done, fail) => {
            zip.on("error", fail);
            zip.on("end", () => done());
            zip.on("entry", async (entry: yauzl.Entry) => {
                try {
                    const target = resolve(root, entry.fileName);
                    if (target !== root && !target.startsWith(root + sep)) {
                        throw new Error(`Zip entry outside ${root}: ${entry.fileName}`);
                    }
                    const mode = (entry.externalFileAttributes >>> 16) & S_IFMT;
                    if (entry.fileName.endsWith("/")) {
                        await fs.mkdir(target, { recursive: true });
                    } else if (mode !== S_IFLNK) {
                        await fs.mkdir(dirname(target), { recursive: true });
                        await pipeline(await zip.openReadStreamPromise(entry), createWriteStream(target));
                    }
                    zip.readEntry();
                } catch (e) {
                    fail(e);
                }
            });
            zip.readEntry();
        });
    } finally {
        zip.close();
    }
}

export async function downloadSpeciesPluginTabAssets({
    outputFolder,
    assetsS3RelativePath,
    assetsFilepath,
}: {
    outputFolder: string;
    assetsS3RelativePath: string;
    assetsFilepath: string;
}): Promise<Record<string, string>> {
    try {
        const fileHandle = await open(assetsFilepath);
        await fileHandle.close();
    } catch (e) {
        console.log(assetsFilepath + " not found, downloading...");

        const url = "https://build.natuurdata.dev.inbo.be/" + assetsS3RelativePath;
        const response = await fetch(url);
        // Fail here with the HTTP status. An error page saved as the zip would be
        // kept as the cached archive and fail later as an unclear unzip error.
        if (!response.ok) {
            throw new Error(
                `Could not download ${url}: HTTP ${response.status} ${response.statusText}`,
            );
        }
        const buffer = Buffer.from(await response.arrayBuffer());
        await fs.writeFile(assetsFilepath, buffer);
        console.log(
            assetsS3RelativePath +
                " assets downloaded from S3 successfully and written into " +
                assetsFilepath,
        );
    }

    await unzip(assetsFilepath, outputFolder);
    console.log(
        assetsFilepath + " assets unzipped successfully into " + outputFolder,
    );

    // Rollup inputs: "<folder>/<page>" -> path of the HTML file
    const directoryName = basename(outputFolder);
    const files = await fs.readdir(outputFolder);
    return Object.fromEntries(
        files
            .filter((file) => file.endsWith(".html"))
            .map((file) => [
                `${directoryName}/${basename(file, ".html")}`,
                outputFolder + "/" + file,
            ]),
    );
}
