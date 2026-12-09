/**
 * The translate function of the widget. CKAN hands it to the module factory,
 * which registers it here, so the parts can import it.
 *
 * Messages with %(name)s placeholders are called as `_(text, {name: value})`.
 * `ckan.i18n._` formats the text itself and throws if a placeholder has no
 * value, so the values must be passed to it, not applied later.
 */
import type { Translate } from "./types";
import { fmt } from "./utils";

let translate: Translate = fmt;

export const _: Translate = (text, params) => translate(text, params);

export function setTranslate(fn: Translate): void {
    translate = fn;
}
