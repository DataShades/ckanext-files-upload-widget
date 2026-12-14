/**
 * Types shared by the modules of the widget, and the globals of CKAN and
 * ckanext-files the widget relies on. CKAN ships no typings, so only the
 * parts that are used here are described.
 */

export const TYPE = { file: "file", url: "url", media: "media" } as const;

export type ItemType = (typeof TYPE)[keyof typeof TYPE];

/** A file of the selection, see state.ts */
export interface Item {
    id: string;
    name: string;
    size: number | string;
    type: ItemType;
    /** Saved: the ID is a real file ID that goes into the field value */
    uploaded: boolean;
    uploading: boolean;
    contentType?: string;
    /** name:size:lastModified of a local file, to find duplicates */
    signature: string | null;
    /** The local file, until it's uploaded */
    file: TrackedFile | null;
    /** Object URL of a local image */
    previewUrl: string | null;
    /**
     * ID of the incomplete multipart upload of the file. Kept after a failed
     * attempt, so the next attempt resumes it instead of starting over.
     */
    uploadId: string | null;
}

/** What is needed to add an item, the rest has defaults */
export type NewItem = Pick<Item, "id" | "name" | "size"> & Partial<Omit<Item, "id" | "name" | "size">>;

/** A file given to an adapter. The adapter's events carry it back. */
export type TrackedFile = File & { id?: string; fuw_type?: ItemType };

/** File details returned by `files_file_show` and `files_file_scan` */
export interface FileDetails {
    id: string;
    name: string;
    size: number;
    content_type: string;
    /** `multipart` is set while the file is an incomplete multipart upload */
    storage_data?: Record<string, unknown> | null;
}

export interface UploadEventDetail {
    file: TrackedFile;
    loaded: number;
    total: number;
    result: FileDetails;
    /** `fail`: validation errors of the API */
    reasons?: Record<string, unknown>;
    /** `error`: the request didn't get a usable answer */
    message?: string;
    /** `multipartid`: ID of the started multipart upload */
    id?: string;
}

export type UploadEvent = CustomEvent<UploadEventDetail>;

/**
 * An upload adapter of ckanext-files (`ckan.sandbox().files.adapters.*`).
 * `Multipart` can also resume an upload and stop it between the parts.
 */
export interface Adapter extends EventTarget {
    upload(file: File, params: object): unknown;
    resume?(file: File, id: string): unknown;
    pause?(file: File): void;
}

export type AdapterClass<A extends Adapter = Adapter> = new (settings: Record<string, unknown>) => A;

export interface ApiClient {
    call(
        method: "GET" | "POST",
        action: string,
        query: string | object,
        success: (data: { result: any }) => void,
        error: (resp: { responseJSON?: { error?: { message?: string } } }) => void,
    ): void;
}

export interface Sandbox {
    client: ApiClient;
    files: {
        adapters: Record<string, AdapterClass | undefined>;
    };
}

/** `t` of the templates: `ckan.i18n._` */
export type Translate = (text: string, params?: Record<string, unknown>) => string;

/** `ckan.toast` of CKAN >= 2.12 */
export type CkanToast = (options: {
    type: string;
    title: string;
    message: string;
    delay: number;
    position: string;
}) => void;

/** Jed's translate object, the deprecated second argument of a module factory */
type JedTranslate = (text: string) => { fetch?: () => string } | string;

/** Properties of a CKAN module; CKAN creates instances with them as the prototype */
type ModuleFactory = (
    $: JQueryStatic,
    translate: JedTranslate,
    i18n?: { _: Translate },
) => Record<string, unknown>;

declare global {
    interface Window {
        ckan: {
            module(name: string, factory: ModuleFactory): void;
            toast?: CkanToast;
        };
        bootstrap?: {
            Modal?: { getInstance(el: Element): { hide(): void } | null };
        };
    }

    interface JQueryStatic {
        /** CKAN: bind every method of `obj` whose name matches `re` to `obj` */
        proxyAll(obj: object, re: RegExp): void;
    }

    interface JQuery {
        /** Bootstrap 3 */
        modal?(action: string): JQuery;
    }
}
