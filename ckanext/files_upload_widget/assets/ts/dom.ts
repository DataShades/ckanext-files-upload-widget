/**
 * Showing and hiding elements. jQuery's `.hide()` sets `display: none`, the
 * widget toggles the `hidden` class instead, which its styles (and the focus
 * logic) rely on.
 */

export function hide($el: JQuery): JQuery {
    $el.each((_i, el) => el.classList.add("hidden"));
    return $el;
}

export function show($el: JQuery): JQuery {
    $el.each((_i, el) => el.classList.remove("hidden"));
    return $el;
}

export function toggle($el: JQuery, flag: unknown): JQuery {
    return flag ? show($el) : hide($el);
}

export function isShown($el: JQuery): boolean {
    return !$el.hasClass("hidden");
}
